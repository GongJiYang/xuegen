import type {
  CanvasTeachReply,
  CanvasTeachRequest,
  TeachCard,
  TeachReadyCard,
  TeachSectionState,
} from "../../shared/canvas-teach.js";
import { cardLengthProblem, cardVisibleLength, selfCorrectionProblem } from "../canvas/text.js";
import type { ValidationResult } from "../canvas/limit.js";
import type { CanvasTeachDeps } from "./deps.js";
import { progressPatch, readTeachTarget, type TeachTarget } from "./target.js";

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

function cardRewriteProblem(card: TeachCard): string | null {
  const body = selfCorrectionProblem(card.paragraphs.join("\n"));
  if (body !== null) return body;
  return card.check === undefined ? null : selfCorrectionProblem(card.check);
}

export function withLengthCheck<T extends { ok: true; card: TeachCard; lengthProblem?: string }>(
  parsed: T | { ok: false; reason: string },
): ValidationResult<T> {
  if (!parsed.ok) return parsed;
  const problem =
    parsed.lengthProblem ??
    cardLengthProblem(parsed.card.paragraphs) ??
    cardRewriteProblem(parsed.card);
  return problem === null ? { ok: true, value: parsed } : { ok: "retry", reason: problem, value: parsed };
}

export function withLessonCheck<
  T extends { ok: true; card: TeachCard; lengthProblem?: string; citationProblem?: string },
>(parsed: T | { ok: false; reason: string }): ValidationResult<T> {
  if (!parsed.ok) return parsed;
  if (parsed.citationProblem !== undefined) return { ok: false, reason: parsed.citationProblem };
  const problem =
    parsed.lengthProblem ??
    cardLengthProblem(parsed.card.paragraphs) ??
    cardRewriteProblem(parsed.card);
  return problem === null ? { ok: true, value: parsed } : { ok: "retry", reason: problem, value: parsed };
}

export function shorterTeach<T extends { ok: true; card: TeachCard }>(first: T, second: T): T {
  const firstBad = cardRewriteProblem(first.card) !== null;
  const secondBad = cardRewriteProblem(second.card) !== null;
  if (firstBad && secondBad) return second;
  if (firstBad !== secondBad) return firstBad ? second : first;
  return cardVisibleLength(second.card.paragraphs) < cardVisibleLength(first.card.paragraphs) ? second : first;
}

export function stateOf(target: TeachTarget): TeachSectionState | undefined {
  return target.state;
}

export function saveReady(input: {
  request: CanvasTeachRequest;
  deps: CanvasTeachDeps;
  target: TeachTarget;
  state: TeachSectionState;
  card: TeachCard;
  summary: string;
}): void {
  const ready: TeachReadyCard = { card: input.card, summary: input.summary };
  input.deps.patchDoc(
    input.request.canvasId,
    progressPatch(input.target, { ...input.state, ready }),
    input.deps.now(),
  );
}

export function readLatest(
  request: CanvasTeachRequest,
  deps: CanvasTeachDeps,
): TeachTarget | string {
  return readTeachTarget(deps.readDoc(request.canvasId), request);
}
