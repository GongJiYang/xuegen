import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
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
  const [assignedKey, setAssignedKey] = useState<string | null>(null);
  const docLearningKey = doc.xuegen.learning ?? null;
  const learningKey =
    doc.xuegen.free !== undefined && assignedKey !== null ? assignedKey : docLearningKey;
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
  const onAssign = useCallback(
    (course: string, lesson: string): void => {
      const key = `${course}/${lesson}`;
      setAssignedKey(key);
      void assignAndFinish(canvasId, course, lesson, () => stopRef.current(), deps);
    },
    [canvasId, deps],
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
    void undoFinish(canvasId, learningKey, deps);
  }, [canvasId, learningKey, deps]);
  return { state, onFinish, onAssign, onSkip, onRetry, onUndo };
}
