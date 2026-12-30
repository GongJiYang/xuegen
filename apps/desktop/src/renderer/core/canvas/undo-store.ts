import type { StepChange, StepKind, UndoStep } from "./undo-step.js";

export const MAX_UNDO_STEPS = 100;

interface History {
  undo: UndoStep[];
  redo: UndoStep[];
  sealed: boolean;
}

const histories = new Map<string, History>();
let counter = 0;

function historyOf(canvasId: string): History {
  const existing = histories.get(canvasId);
  if (existing !== undefined) return existing;
  const created: History = { undo: [], redo: [], sealed: false };
  histories.set(canvasId, created);
  return created;
}

function nextId(): string {
  counter += 1;
  return `step-${counter}`;
}

function trim(list: UndoStep[]): void {
  while (list.length > MAX_UNDO_STEPS) list.shift();
}

interface TextChange {
  type: "node-field";
  id: string;
  field: "text";
  before: string | null;
  after: string | null;
}

function isTextChange(change: StepChange): change is TextChange {
  return change.type === "node-field" && change.field === "text";
}

function textChangeOf(kind: StepKind, changes: readonly StepChange[]): TextChange | null {
  if (kind !== "edit" || changes.length !== 1) return null;
  const change = changes[0];
  if (change === undefined || !isTextChange(change)) return null;
  return change;
}

export function recordStep(canvasId: string, kind: StepKind, changes: readonly StepChange[]): string | null {
  if (changes.length === 0) return null;
  const history = historyOf(canvasId);
  history.redo = [];
  const next = textChangeOf(kind, changes);
  if (!history.sealed && next !== null) {
    const previous = history.undo[history.undo.length - 1];
    const previousChange = previous === undefined ? null : textChangeOf(previous.kind, previous.changes);
    if (previous !== undefined && previousChange !== null && previousChange.id === next.id) {
      if (previousChange.before === next.after) {
        history.undo.pop();
        history.sealed = true;
        return null;
      }
      history.undo[history.undo.length - 1] = {
        ...previous,
        changes: [{ ...next, before: previousChange.before }],
      };
      history.sealed = false;
      return previous.id;
    }
  }
  const step: UndoStep = { id: nextId(), kind, changes: [...changes] };
  history.undo.push(step);
  trim(history.undo);
  history.sealed = false;
  return step.id;
}

export function selectUndoStep(canvasId: string, id?: string | undefined): UndoStep | null {
  const history = histories.get(canvasId);
  if (history === undefined) return null;
  if (id === undefined) return history.undo[history.undo.length - 1] ?? null;
  return history.undo.find((step) => step.id === id) ?? null;
}

export function removeUndoStep(canvasId: string, id: string): void {
  const history = histories.get(canvasId);
  if (history === undefined) return;
  history.undo = history.undo.filter((step) => step.id !== id);
}

export function selectRedoStep(canvasId: string): UndoStep | null {
  const history = histories.get(canvasId);
  if (history === undefined) return null;
  return history.redo[history.redo.length - 1] ?? null;
}

export function removeRedoStep(canvasId: string, id: string): void {
  const history = histories.get(canvasId);
  if (history === undefined) return;
  history.redo = history.redo.filter((step) => step.id !== id);
}

export function pushRedoStep(canvasId: string, kind: StepKind, changes: readonly StepChange[]): string | null {
  if (changes.length === 0) return null;
  const history = historyOf(canvasId);
  const step: UndoStep = { id: nextId(), kind, changes: [...changes] };
  history.redo.push(step);
  trim(history.redo);
  return step.id;
}

export function pushUndoStep(canvasId: string, kind: StepKind, changes: readonly StepChange[]): string | null {
  if (changes.length === 0) return null;
  const history = historyOf(canvasId);
  const step: UndoStep = { id: nextId(), kind, changes: [...changes] };
  history.undo.push(step);
  trim(history.undo);
  return step.id;
}

export function recordAddedNode(canvasId: string, id: string): string | null {
  return recordStep(canvasId, "material", [{ type: "node-add", id }]);
}

export function sealSteps(canvasId: string): void {
  historyOf(canvasId).sealed = true;
}

export function clearUndoStore(canvasId?: string): void {
  if (canvasId === undefined) histories.clear();
  else histories.delete(canvasId);
}
