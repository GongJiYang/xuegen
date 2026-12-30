import { useEffect, useRef, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { isTextTarget, undoShortcutOf } from "../../core/canvas/undo-shortcut.js";
import type { StepKind } from "../../core/canvas/undo-step.js";
import { sealSteps } from "../../core/canvas/undo-store.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { SHORTCUT_BLOCKERS } from "../../core/canvas/view-mode.js";

type ShowToast = (message: string, undo?: (() => void) | undefined, undoLabel?: string | undefined) => void;

export function undoStepName(kind: StepKind): string {
  return canvasStrings.undoStepName[kind];
}

export function undoToastStep({
  undoStep,
  stepId,
  showToast,
  clearToast,
  markMoving,
}: {
  undoStep: CanvasDocStore["undoStep"];
  stepId: string | null;
  showToast: ShowToast;
  clearToast: () => void;
  markMoving?: ((ids: readonly string[]) => void) | undefined;
}): void {
  if (stepId === null) {
    clearToast();
    return;
  }
  const result = undoStep(stepId);
  if (result === null) {
    clearToast();
    return;
  }
  if (result.status === "blocked") {
    showToast(canvasStrings.undoBlocked(undoStepName(result.kind)));
    return;
  }
  markMoving?.(result.movedIds);
  clearToast();
}

export interface CanvasPageUndoOptions {
  canvasId: string;
  doc: CanvasDoc;
  viewportRef: RefObject<HTMLDivElement | null>;
  viewOnly: boolean;
  undoStep: CanvasDocStore["undoStep"];
  redoStep: CanvasDocStore["redoStep"];
  markMoving: (ids: readonly string[]) => void;
  showToast: ShowToast;
  selected: string | null;
  setSelected: (id: string | null) => void;
  selectedLink: string | null;
  setSelectedLink: (id: string | null) => void;
}

export function useCanvasPageUndo({
  canvasId,
  doc,
  viewportRef,
  viewOnly,
  undoStep,
  redoStep,
  markMoving,
  showToast,
  selected,
  setSelected,
  selectedLink,
  setSelectedLink,
}: CanvasPageUndoOptions): void {
  const latestRef = useRef({
    viewportRef,
    viewOnly,
    undoStep,
    redoStep,
    markMoving,
    showToast,
  });
  const checkSelectionRef = useRef(false);
  useEffect(() => {
    latestRef.current = { viewportRef, viewOnly, undoStep, redoStep, markMoving, showToast };
  }, [viewportRef, viewOnly, undoStep, redoStep, markMoving, showToast]);
  useEffect(() => {
    if (!checkSelectionRef.current) return;
    checkSelectionRef.current = false;
    if (selected !== null && !doc.nodes.some((node) => node.id === selected)) setSelected(null);
    if (selectedLink !== null && !doc.edges.some((edge) => edge.id === selectedLink)) setSelectedLink(null);
  }, [doc, selected, selectedLink, setSelected, setSelectedLink]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const action = undoShortcutOf(event);
      if (action === null || event.defaultPrevented) return;
      const latest = latestRef.current;
      if (isTextTarget(event.target) || isTextTarget(document.activeElement)) return;
      if (document.querySelector(SHORTCUT_BLOCKERS) !== null) return;
      const root = latest.viewportRef.current;
      if (root !== null && root.closest("[hidden]") !== null) return;
      if (latest.viewOnly) return;
      event.preventDefault();
      const outcome = action === "undo" ? latest.undoStep() : latest.redoStep();
      if (outcome === null) return;
      if (outcome.status !== "blocked") checkSelectionRef.current = true;
      const name = undoStepName(outcome.kind);
      latest.markMoving(outcome.movedIds);
      if (outcome.status === "blocked") {
        latest.showToast(action === "undo" ? canvasStrings.undoBlocked(name) : canvasStrings.redoBlocked(name));
        return;
      }
      const done = action === "undo" ? canvasStrings.undoDone(name) : canvasStrings.redoDone(name);
      latest.showToast(outcome.status === "partial" ? done + canvasStrings.undoPartialSuffix : done);
    };
    const onFocusOut = (event: FocusEvent): void => {
      const target = event.target;
      if (!(target instanceof HTMLTextAreaElement)) return;
      const root = latestRef.current.viewportRef.current;
      if (root !== null && !root.contains(target)) return;
      sealSteps(canvasId);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("focusout", onFocusOut);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("focusout", onFocusOut);
    };
  }, [canvasId]);
}
