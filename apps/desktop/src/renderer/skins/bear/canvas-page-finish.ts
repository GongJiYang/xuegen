import { useCallback, useEffect, useMemo, useRef } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import { createFinishDeps } from "../../core/canvas/finish-deps.js";
import {
  checkFinish,
  finishLesson,
  retryFinish,
  undoFinish,
  useFinishState,
  type FinishState,
} from "../../core/canvas/finish-store.js";

export interface CanvasPageFinish {
  state: FinishState;
  onFinish: () => void;
  onRetry: () => void;
  onUndo: () => void;
}

export function useCanvasPageFinish({
  canvasId,
  doc,
  onStopLesson,
  showToast,
}: {
  canvasId: string;
  doc: CanvasDoc;
  onStopLesson: () => void;
  showToast: (message: string) => void;
}): CanvasPageFinish {
  const deps = useMemo(() => createFinishDeps(showToast), [showToast]);
  const learningKey = doc.xuegen.learning ?? null;
  const state = useFinishState(canvasId, learningKey ?? "");
  const stopRef = useRef(onStopLesson);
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
    void finishLesson(canvasId, learningKey, () => stopRef.current(), deps);
  }, [canvasId, learningKey, deps]);
  const onRetry = useCallback((): void => {
    if (learningKey === null) return;
    void retryFinish(canvasId, learningKey, deps);
  }, [canvasId, learningKey, deps]);
  const onUndo = useCallback((): void => {
    if (learningKey === null) return;
    void undoFinish(canvasId, learningKey, deps);
  }, [canvasId, learningKey, deps]);
  return { state, onFinish, onRetry, onUndo };
}
