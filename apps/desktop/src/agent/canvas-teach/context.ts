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
import type { MaterialSection, MaterialXuegen } from "../../shared/material.js";
import { cardLengthProblem, cardVisibleLength } from "../canvas/text.js";
import { linkedCardsFrom, otherCardsFrom, priorCardsFrom } from "./cards.js";
import { findMaterialNode, materialOf, type CanvasTeachDeps } from "./deps.js";
import type { ValidationResult } from "../canvas/limit.js";
import type { nextTeachPrompt } from "./prompt.js";

export interface OperationContext {
  doc: CanvasDoc;
  materialNode: CanvasDocNode;
  material: MaterialXuegen;
  section: MaterialSection;
  teach: TeachState;
  state: TeachSectionState | undefined;
}

export interface LatestContext {
  doc: CanvasDoc;
  node: CanvasDocNode;
  material: MaterialXuegen;
  section: MaterialSection;
  teach: TeachState;
  state: TeachSectionState | undefined;
}

export interface OperationControl {
  stopped(): boolean;
}

export function okReply(request: CanvasTeachRequest, done: boolean, nodeId?: string): CanvasTeachReply {
  if (nodeId === undefined) {
    return { type: "canvas-teach-reply", requestId: request.requestId, ok: true, done };
  }
  return { type: "canvas-teach-reply", requestId: request.requestId, ok: true, nodeId, done };
}

export function failReply(request: CanvasTeachRequest, error: string): CanvasTeachReply {
  return { type: "canvas-teach-reply", requestId: request.requestId, ok: false, error };
}

export function withLengthCheck<T extends { ok: true; card: TeachCard; lengthProblem?: string }>(
  parsed: T | { ok: false; reason: string },
): ValidationResult<T> {
  if (!parsed.ok) return parsed;
  const problem = parsed.lengthProblem ?? cardLengthProblem(parsed.card.paragraphs);
  return problem === null ? { ok: true, value: parsed } : { ok: "retry", reason: problem, value: parsed };
}

export function shorterTeach<T extends { ok: true; card: TeachCard }>(first: T, second: T): T {
  return cardVisibleLength(second.card.paragraphs) < cardVisibleLength(first.card.paragraphs) ? second : first;
}

export function saveReady(input: {
  request: CanvasTeachRequest;
  deps: CanvasTeachDeps;
  latest: LatestContext;
  sectionId: string;
  state: TeachSectionState;
  card: TeachCard;
  summary: string;
}): void {
  const ready: TeachReadyCard = { card: input.card, summary: input.summary };
  const nextTeach: TeachState = { ...input.latest.teach, [input.sectionId]: { ...input.state, ready } };
  input.deps.patchDoc(
    input.request.canvasId,
    { setNodes: [{ id: input.latest.node.id, xuegen: { teach: nextTeach } }] },
    input.deps.now(),
  );
}

export function readLatest(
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

export function nextPromptInput(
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

