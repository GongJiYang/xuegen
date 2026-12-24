import type { CanvasDoc, CanvasDocNode } from "../../shared/canvas-doc.js";
import type {
  CanvasTeachReply,
  CanvasTeachRequest,
  TeachCard,
  TeachReadyCard,
  TeachSectionState,
  TeachState,
} from "../../shared/canvas-teach.js";
import { teachStateFrom } from "../../shared/canvas-teach.js";
import { sectionReleaseTone } from "../../shared/canvas-tone.js";
import { learningValue, normalizeLearning } from "../../shared/learning-flow/settings.js";
import { canvasPluginOn } from "../../shared/plugins.js";
import type { MaterialSection, MaterialXuegen } from "../../shared/material.js";
import { cardLengthProblem, cardVisibleLength } from "../canvas/text.js";
import { cardRange, linkedCardsFrom, otherCardsFrom, priorCardsFrom, releaseCard } from "./cards.js";
import {
  findMaterialNode,
  materialOf,
  type CanvasTeachDeps,
} from "./deps.js";
import { completeValidated, type ValidationResult } from "../canvas/limit.js";
import { parseFirstTeach, parseNextTeach } from "./parse.js";
import { firstTeachPrompt, nextTeachPrompt } from "./prompt.js";

interface OperationContext {
  doc: CanvasDoc;
  materialNode: CanvasDocNode;
  material: MaterialXuegen;
  section: MaterialSection;
  teach: TeachState;
  state: TeachSectionState | undefined;
}

interface LatestContext {
  doc: CanvasDoc;
  node: CanvasDocNode;
  material: MaterialXuegen;
  section: MaterialSection;
  teach: TeachState;
  state: TeachSectionState | undefined;
}

function okReply(request: CanvasTeachRequest, done: boolean, nodeId?: string): CanvasTeachReply {
  if (nodeId === undefined) {
    return { type: "canvas-teach-reply", requestId: request.requestId, ok: true, done };
  }
  return { type: "canvas-teach-reply", requestId: request.requestId, ok: true, nodeId, done };
}

function failReply(request: CanvasTeachRequest, error: string): CanvasTeachReply {
  return { type: "canvas-teach-reply", requestId: request.requestId, ok: false, error };
}

function withLengthCheck<T extends { ok: true; card: TeachCard; lengthProblem?: string }>(
  parsed: T | { ok: false; reason: string },
): ValidationResult<T> {
  if (!parsed.ok) return parsed;
  const problem = parsed.lengthProblem ?? cardLengthProblem(parsed.card.paragraphs);
  return problem === null ? { ok: true, value: parsed } : { ok: "retry", reason: problem, value: parsed };
}

function shorterTeach<T extends { ok: true; card: TeachCard }>(first: T, second: T): T {
  return cardVisibleLength(second.card.paragraphs) < cardVisibleLength(first.card.paragraphs) ? second : first;
}

function readLatest(
  request: CanvasTeachRequest,
  deps: CanvasTeachDeps,
  sectionId: string,
): LatestContext | string {
  const doc = deps.readDoc(request.canvasId);
  const node = findMaterialNode(doc, request.materialId);
  if (node === null) return "这份资料已经不在画布上了";
  const material = materialOf(node);
  if (material === null) return "这份资料已经不在画布上了";
  const section = material.sections.find((item) => item.id === sectionId);
  if (section === undefined) return "找不到这一节";
  const teach = teachStateFrom(node.xuegen.teach);
  return { doc, node, material, section, teach, state: teach[section.id] };
}

function nextPromptInput(
  context: OperationContext | LatestContext,
  sectionText: string,
  index: number,
  settings: ReturnType<CanvasTeachDeps["settings"]>,
): Parameters<typeof nextTeachPrompt>[0] {
  const state = context.state;
  if (state === undefined) throw new Error("找不到这一节");
  return {
    materialTitle: context.material.title,
    sectionTitle: context.section.title,
    sectionText,
    format: context.material.format,
    plan: state.plan,
    index,
    priorCards: priorCardsFrom(context.doc, state),
    otherCards: otherCardsFrom(context.doc, state),
    linkedCards: linkedCardsFrom(context.doc, state),
    settings,
  };
}

async function runFirst(
  request: CanvasTeachRequest,
  deps: CanvasTeachDeps,
  context: OperationContext,
): Promise<CanvasTeachReply> {
  const { material, section } = context;
  const settings = deps.settings();
  const think = learningValue(normalizeLearning(settings), "think");
  const sectionText = await deps.readSection(material, section);
  const prompt = firstTeachPrompt({
    materialTitle: material.title,
    sectionTitle: section.title,
    sectionText,
    format: material.format,
    settings,
  });
  const result = await completeValidated(
    deps,
    prompt.systemPrompt,
    prompt.user,
    (raw) => withLengthCheck(parseFirstTeach(raw, think)),
    shorterTeach,
  );
  if (!result.ok) return failReply(request, `没写出来：${result.reason}`);
  const latest = readLatest(request, deps, section.id);
  if (typeof latest === "string") return failReply(request, latest);
  const baseState: TeachSectionState = { status: "teaching", plan: result.value.plan, cards: [] };
  const released = releaseCard({
    canvasId: request.canvasId,
    doc: latest.doc,
    materialNode: latest.node,
    section: latest.section,
    teach: latest.teach,
    state: baseState,
    card: result.value.card,
    summary: result.value.summary,
    deps,
  });
  return okReply(request, released.done, released.nodeId);
}

async function runNextCard(
  request: CanvasTeachRequest,
  deps: CanvasTeachDeps,
  context: OperationContext,
  state: TeachSectionState,
  index: number,
): Promise<CanvasTeachReply> {
  const planItem = state.plan[state.cards.length];
  if (planItem === undefined) return okReply(request, true);
  const settings = deps.settings();
  const think = learningValue(normalizeLearning(settings), "think");
  const sectionText = await deps.readSection(
    context.material,
    context.section,
    cardRange(context.material, context.section, planItem),
  );
  const prompt = nextTeachPrompt(nextPromptInput(context, sectionText, index, settings));
  const result = await completeValidated(
    deps,
    prompt.systemPrompt,
    prompt.user,
    (raw) => withLengthCheck(parseNextTeach(raw, index, state.plan.length, think)),
    shorterTeach,
  );
  if (!result.ok) return failReply(request, `没写出来：${result.reason}`);
  const latest = readLatest(request, deps, context.section.id);
  if (typeof latest === "string") return failReply(request, latest);
  if (latest.state === undefined) return failReply(request, "找不到这一节");
  if (latest.state.status === "done") return okReply(request, true);
  const released = releaseCard({
    canvasId: request.canvasId,
    doc: latest.doc,
    materialNode: latest.node,
    section: latest.section,
    teach: latest.teach,
    state: latest.state,
    card: result.value.card,
    summary: result.value.summary,
    deps,
  });
  return okReply(request, released.done, released.nodeId);
}

async function runNext(
  request: CanvasTeachRequest,
  deps: CanvasTeachDeps,
  context: OperationContext,
): Promise<CanvasTeachReply> {
  const { doc, materialNode, section, teach, state } = context;
  if (state?.status === "done") return okReply(request, true);
  if (state !== undefined && state.plan.length > 0 && state.cards.length >= state.plan.length) {
    const nextTeach: TeachState = {
      ...teach,
      [section.id]: {
        status: "done",
        plan: state.plan,
        cards: state.cards,
        tone: state.tone ?? sectionReleaseTone(teach, section.id),
      },
    };
    deps.patchDoc(
      request.canvasId,
      { setNodes: [{ id: materialNode.id, xuegen: { teach: nextTeach } }] },
      deps.now(),
    );
    return okReply(request, true);
  }
  if (state?.ready !== undefined) {
    const released = releaseCard({
      canvasId: request.canvasId,
      doc,
      materialNode,
      section,
      teach,
      state,
      card: state.ready.card,
      summary: state.ready.summary,
      deps,
    });
    return okReply(request, released.done, released.nodeId);
  }
  if (state === undefined || state.plan.length === 0) return await runFirst(request, deps, context);
  return await runNextCard(request, deps, context, state, state.cards.length + 1);
}

async function runPrepare(
  request: CanvasTeachRequest,
  deps: CanvasTeachDeps,
  context: OperationContext,
): Promise<CanvasTeachReply> {
  if (!canvasPluginOn(context.doc.xuegen.plugins, "teach")) return okReply(request, false);
  const { material, section, state } = context;
  if (state === undefined || state.plan.length === 0 || state.cards.length === 0) {
    return okReply(request, false);
  }
  if (state.status === "done" || state.cards.length >= state.plan.length) return okReply(request, true);
  if (state.ready !== undefined) return okReply(request, false);
  const index = state.cards.length + 1;
  const planItem = state.plan[state.cards.length];
  if (planItem === undefined) return okReply(request, true);
  const settings = deps.settings();
  const think = learningValue(normalizeLearning(settings), "think");
  const sectionText = await deps.readSection(
    material,
    section,
    cardRange(material, section, planItem),
  );
  const prompt = nextTeachPrompt(nextPromptInput(context, sectionText, index, settings));
  const result = await completeValidated(
    deps,
    prompt.systemPrompt,
    prompt.user,
    (raw) => withLengthCheck(parseNextTeach(raw, index, state.plan.length, think)),
    shorterTeach,
  );
  if (!result.ok) return failReply(request, `没写出来：${result.reason}`);
  const latest = readLatest(request, deps, section.id);
  if (typeof latest === "string") return failReply(request, latest);
  if (!canvasPluginOn(latest.doc.xuegen.plugins, "teach")) return okReply(request, false);
  const latestState = latest.state;
  if (latestState === undefined) return failReply(request, "找不到这一节");
  if (latestState.status === "done" || latestState.cards.length >= latestState.plan.length) {
    return okReply(request, true);
  }
  if (latestState.ready !== undefined) return okReply(request, false);
  const ready: TeachReadyCard = { card: result.value.card, summary: result.value.summary };
  const nextTeach: TeachState = { ...latest.teach, [section.id]: { ...latestState, ready } };
  deps.patchDoc(
    request.canvasId,
    { setNodes: [{ id: latest.node.id, xuegen: { teach: nextTeach } }] },
    deps.now(),
  );
  return okReply(request, false);
}

export async function runOperation(
  request: CanvasTeachRequest,
  deps: CanvasTeachDeps,
): Promise<CanvasTeachReply> {
  try {
    const doc = deps.readDoc(request.canvasId);
    const materialNode = findMaterialNode(doc, request.materialId);
    if (materialNode === null) return failReply(request, "这份资料已经不在画布上了");
    const material = materialOf(materialNode);
    if (material === null) return failReply(request, "这个节点不是资料");
    const section = material.sections.find((item) => item.id === request.sectionId);
    if (section === undefined) return failReply(request, "找不到这一节");
    const teach = teachStateFrom(materialNode.xuegen.teach);
    const context: OperationContext = {
      doc,
      materialNode,
      material,
      section,
      teach,
      state: teach[section.id],
    };
    if (request.action === "prepare") return await runPrepare(request, deps, context);
    return await runNext(request, deps, context);
  } catch (error) {
    return failReply(request, error instanceof Error ? error.message : String(error));
  }
}
