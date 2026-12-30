import { useCallback } from "react";
import type { CanvasDoc, CanvasPatch } from "@shared/canvas-doc.js";
import { diffStep, revertStep, type RevertStatus, type StepKind } from "./undo-step.js";
import {
  pushRedoStep,
  pushUndoStep,
  recordStep,
  removeRedoStep,
  removeUndoStep,
  sealSteps,
  selectRedoStep,
  selectUndoStep,
} from "./undo-store.js";

export interface UndoOutcome {
  kind: StepKind;
  status: RevertStatus;
  movedIds: string[];
}

export interface ApplyPatchResult {
  changed: boolean;
  doc: CanvasDoc | null;
}

export interface UndoDeps {
  canvasId: string;
  getDoc: () => CanvasDoc | null;
  applyPatch: (patch: CanvasPatch) => ApplyPatchResult;
}

export function runApplyStep(
  deps: UndoDeps,
  patch: CanvasPatch,
  kind: StepKind,
): string | null {
  const before = deps.getDoc();
  if (before === null) {
    deps.applyPatch(patch);
    return null;
  }
  const result = deps.applyPatch(patch);
  if (!result.changed || result.doc === null) return null;
  const changes = diffStep(before, result.doc, patch);
  if (changes.length === 0) return null;
  return recordStep(deps.canvasId, kind, changes);
}

export function runUndoStep(deps: UndoDeps, id?: string | undefined): UndoOutcome | null {
  const step = selectUndoStep(deps.canvasId, id);
  if (step === null) return null;
  const before = deps.getDoc();
  if (before === null) return null;
  const result = revertStep(before, step);
  if (result.status !== "blocked") {
    const applied = deps.applyPatch(result.patch);
    if (applied.changed && applied.doc !== null) {
      const changes = diffStep(before, applied.doc, result.patch);
      if (changes.length > 0) pushRedoStep(deps.canvasId, step.kind, changes);
    }
  }
  removeUndoStep(deps.canvasId, step.id);
  sealSteps(deps.canvasId);
  return { kind: step.kind, status: result.status, movedIds: result.movedIds };
}

export function runRedoStep(deps: UndoDeps): UndoOutcome | null {
  const step = selectRedoStep(deps.canvasId);
  if (step === null) return null;
  const before = deps.getDoc();
  if (before === null) return null;
  const result = revertStep(before, step);
  if (result.status !== "blocked") {
    const applied = deps.applyPatch(result.patch);
    if (applied.changed && applied.doc !== null) {
      const changes = diffStep(before, applied.doc, result.patch);
      if (changes.length > 0) pushUndoStep(deps.canvasId, step.kind, changes);
    }
  }
  removeRedoStep(deps.canvasId, step.id);
  sealSteps(deps.canvasId);
  return { kind: step.kind, status: result.status, movedIds: result.movedIds };
}


export interface CanvasUndoActions {
  applyStep(patch: CanvasPatch, kind: StepKind): string | null;
  undoStep(id?: string | undefined): UndoOutcome | null;
  redoStep(): UndoOutcome | null;
}

export function useCanvasUndo({
  canvasId,
  docRef,
  applyPatch,
}: {
  canvasId: string | null;
  docRef: { current: CanvasDoc | null };
  applyPatch: (patch: CanvasPatch) => ApplyPatchResult;
}): CanvasUndoActions {
  const applyStep = useCallback(
    (patch: CanvasPatch, kind: StepKind): string | null => {
      if (canvasId === null) return null;
      return runApplyStep({ canvasId, getDoc: () => docRef.current, applyPatch }, patch, kind);
    },
    [canvasId, docRef, applyPatch],
  );
  const undoStep = useCallback(
    (id?: string | undefined): UndoOutcome | null => {
      if (canvasId === null) return null;
      return runUndoStep({ canvasId, getDoc: () => docRef.current, applyPatch }, id);
    },
    [canvasId, docRef, applyPatch],
  );
  const redoStep = useCallback((): UndoOutcome | null => {
    if (canvasId === null) return null;
    return runRedoStep({ canvasId, getDoc: () => docRef.current, applyPatch });
  }, [canvasId, docRef, applyPatch]);
  return { applyStep, undoStep, redoStep };
}
