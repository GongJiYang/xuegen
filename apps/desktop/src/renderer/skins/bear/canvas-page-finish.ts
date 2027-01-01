import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import { foldNodeOf } from "@shared/canvas-fold.js";
import { lessonContentOf } from "@shared/canvas-lesson-content.js";
import type { CanvasView } from "../../core/lesson-canvas/viewport.js";
import { createFinishDeps } from "../../core/canvas/finish-deps.js";
import {
  assignAndFinish,
  checkFinish,
  finishLesson,
  retryFinish,
  skipFree,
  undoFinish,
  useFinishState,
  type FinishState,
} from "../../core/canvas/finish-store.js";

export interface CanvasPageFinish {
  state: FinishState;
  onFinish: () => void;
  onAssign: (course: string, lesson: string) => void;
  onSkip: () => void;
  onRetry: () => void;
  onUndo: () => void;
}

function sameView(left: CanvasView, right: CanvasView): boolean {
  return left.x === right.x && left.y === right.y && left.scale === right.scale;
}

export function useCanvasPageFinish({
  canvasId,
  doc,
  onStopLesson,
  showToast,
  getView,
  revealNode,
}: {
  canvasId: string;
  doc: CanvasDoc;
  onStopLesson: () => void;
  showToast: (message: string) => void;
  getView: () => CanvasView;
  revealNode: (nodeId: string) => boolean;
}): CanvasPageFinish {
  const deps = useMemo(() => createFinishDeps(showToast, canvasId), [showToast, canvasId]);
  const [assignedKey, setAssignedKey] = useState<string | null>(null);
  const docLearningKey = doc.xuegen.learning ?? null;
  const learningKey =
    doc.xuegen.free !== undefined && assignedKey !== null ? assignedKey : docLearningKey;
  const state = useFinishState(canvasId, learningKey ?? "");
  const stopRef = useRef(onStopLesson);
  const pendingFinishRef = useRef<{ key: string; baseline: CanvasView } | null>(null);
  const pendingUndoRef = useRef<string | null>(null);
  const sawUndoRef = useRef(false);
  const prevPhaseRef = useRef(state.phase);
  useEffect(() => {
    stopRef.current = onStopLesson;
  }, [onStopLesson]);
  const finish = learningKey === null ? undefined : doc.xuegen.lessons?.[learningKey]?.finish;
  const hasFinish = finish !== undefined;
  const record = finish?.record ?? null;
  useEffect(() => {
    if (!hasFinish || learningKey === null || record === null) return;
    void checkFinish(canvasId, learningKey, deps);
  }, [canvasId, learningKey, hasFinish, record, deps]);
  const onFinish = useCallback((): void => {
    if (learningKey === null) return;
    pendingFinishRef.current = { key: learningKey, baseline: getView() };
    void finishLesson(canvasId, learningKey, () => stopRef.current(), deps);
  }, [canvasId, learningKey, deps, getView]);
  const onAssign = useCallback(
    (course: string, lesson: string): void => {
      const key = `${course}/${lesson}`;
      pendingFinishRef.current = { key, baseline: getView() };
      setAssignedKey(key);
      void assignAndFinish(canvasId, course, lesson, () => stopRef.current(), deps);
    },
    [canvasId, deps, getView],
  );
  const onSkip = useCallback((): void => {
    setAssignedKey(null);
    void skipFree(canvasId, deps);
  }, [canvasId, deps]);
  const onRetry = useCallback((): void => {
    if (learningKey === null) return;
    void retryFinish(canvasId, learningKey, deps);
  }, [canvasId, learningKey, deps]);
  const onUndo = useCallback((): void => {
    if (learningKey === null) return;
    pendingUndoRef.current = learningKey;
    sawUndoRef.current = false;
    void undoFinish(canvasId, learningKey, deps);
  }, [canvasId, learningKey, deps]);
  useEffect(() => {
    const previous = prevPhaseRef.current;
    prevPhaseRef.current = state.phase;
    if (pendingFinishRef.current !== null && state.phase === "none" && previous === "starting") {
      pendingFinishRef.current = null;
    }
    if (pendingUndoRef.current === null) return;
    if (state.phase === "undoing") {
      sawUndoRef.current = true;
      return;
    }
    if (sawUndoRef.current && state.phase !== "none") {
      pendingUndoRef.current = null;
      sawUndoRef.current = false;
    }
  }, [state.phase]);
  useEffect(() => {
    const pending = pendingFinishRef.current;
    if (pending !== null) {
      const fold = foldNodeOf(doc, pending.key);
      if (fold !== null) {
        pendingFinishRef.current = null;
        if (sameView(getView(), pending.baseline)) revealNode(fold.id);
      }
    }
    const undoing = pendingUndoRef.current;
    if (undoing !== null && sawUndoRef.current && state.phase === "none") {
      if (foldNodeOf(doc, undoing) !== null) return;
      pendingUndoRef.current = null;
      sawUndoRef.current = false;
      const cards = lessonContentOf(doc, undoing).cards;
      const last = cards[cards.length - 1]?.nodeId;
      if (last !== undefined) revealNode(last);
    }
  }, [doc, state.phase, getView, revealNode]);
  return { state, onFinish, onAssign, onSkip, onRetry, onUndo };
}
