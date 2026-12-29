import type {
  CanvasTeachReply,
  CanvasTeachRequest,
  TeachSectionState,
  TeachState,
} from "../../shared/canvas-teach.js";
import { teachStateFrom } from "../../shared/canvas-teach.js";
import { sectionReleaseTone } from "../../shared/canvas-tone.js";
import { learningValue, normalizeLearning } from "../../shared/learning-flow/settings.js";
import { canvasPluginOn } from "../../shared/plugins.js";
import { cardRange, releaseCard } from "./cards.js";
import {
  failReply,
  nextPromptInput,
  okReply,
  readLatest,
  saveReady,
  shorterTeach,
  withLengthCheck,
  type OperationContext,
  type OperationControl,
} from "./context.js";
import { findMaterialNode, materialOf, type CanvasTeachDeps } from "./deps.js";
import { completeValidated } from "../canvas/limit.js";
import { parseFirstTeach, parseNextTeach } from "./parse.js";
import { firstTeachPrompt, nextTeachPrompt } from "./prompt.js";

async function runFirst(
  request: CanvasTeachRequest,
  deps: CanvasTeachDeps,
  context: OperationContext,
  control: OperationControl,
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
  if (!result.ok) {
    if (control.stopped()) return okReply(request, false);
    return failReply(request, `没写出来：${result.reason}`);
  }
  const baseState: TeachSectionState = { status: "teaching", plan: result.value.plan, cards: [] };
  if (control.stopped()) {
    const latest = readLatest(request, deps, section.id);
    if (typeof latest === "string") return okReply(request, false);
    saveReady({
      request,
      deps,
      latest,
      sectionId: section.id,
      state: baseState,
      card: result.value.card,
      summary: result.value.summary,
    });
    return okReply(request, false);
  }
  const latest = readLatest(request, deps, section.id);
  if (typeof latest === "string") return failReply(request, latest);
  const released = releaseCard({
    canvasId: request.canvasId,
    doc: latest.doc,
    materialNode: latest.node,
    section: latest.section,
    teach: latest.teach,
    state: baseState,
    card: result.value.card,
    summary: result.value.summary,
    lesson: request.lesson,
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
  control: OperationControl,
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
  if (!result.ok) {
    if (control.stopped()) return okReply(request, false);
    return failReply(request, `没写出来：${result.reason}`);
  }
  if (control.stopped()) {
    const latest = readLatest(request, deps, context.section.id);
    if (typeof latest === "string" || latest.state === undefined || latest.state.status === "done") {
      return okReply(request, false);
    }
    saveReady({
      request,
      deps,
      latest,
      sectionId: context.section.id,
      state: latest.state,
      card: result.value.card,
      summary: result.value.summary,
    });
    return okReply(request, false);
  }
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
    lesson: request.lesson,
    deps,
  });
  return okReply(request, released.done, released.nodeId);
}

async function runNext(
  request: CanvasTeachRequest,
  deps: CanvasTeachDeps,
  context: OperationContext,
  control: OperationControl,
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
      lesson: request.lesson,
      deps,
    });
    return okReply(request, released.done, released.nodeId);
  }
  if (state === undefined || state.plan.length === 0) return await runFirst(request, deps, context, control);
  return await runNextCard(request, deps, context, state, state.cards.length + 1, control);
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
  const latestState = latest.state;
  if (latestState === undefined) return failReply(request, "找不到这一节");
  if (latestState.status === "done" || latestState.cards.length >= latestState.plan.length) {
    return okReply(request, true);
  }
  if (latestState.ready !== undefined) return okReply(request, false);
  saveReady({
    request,
    deps,
    latest,
    sectionId: section.id,
    state: latestState,
    card: result.value.card,
    summary: result.value.summary,
  });
  return okReply(request, false);
}

export async function runOperation(
  request: CanvasTeachRequest,
  deps: CanvasTeachDeps,
  control: OperationControl,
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
    return await runNext(request, deps, context, control);
  } catch (error) {
    if (control.stopped()) return okReply(request, false);
    return failReply(request, error instanceof Error ? error.message : String(error));
  }
}
