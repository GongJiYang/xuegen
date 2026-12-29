import { useCallback, useEffect, useRef, useState } from "react";
import type { CanvasDoc, CanvasNodePatch, CanvasPatch } from "@shared/canvas-doc.js";
import type { CanvasReviewBefore } from "@shared/canvas-review.js";
import type { LearningSettings } from "@shared/learning-flow/settings.js";
import { normalizeLearning, learningValue } from "@shared/learning-flow/settings.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import { reviewableLessonCard } from "../../core/canvas/review-view.js";
import {
  dropCanvasReviews,
  getAllReviewStates,
  startReview,
  useReviewVersion,
} from "../../core/canvas/review-store.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";

function undoFixPatch(nodeId: string, before: CanvasReviewBefore): CanvasPatch {
  const xuegen: Record<string, unknown> = {
    card: before.card,
    summary: before.summary,
    review: before.review,
  };
  const node: CanvasNodePatch = {
    id: nodeId,
    ...(before.text === undefined ? {} : { text: before.text }),
    xuegen,
  };
  return { setNodes: [node] };
}

export function useCanvasPageReviews({
  canvasId,
  doc,
  learningSettings,
  apply,
  reload,
  showToast,
  clearToast,
}: {
  canvasId: string;
  doc: CanvasDoc;
  learningSettings: LearningSettings;
  apply: CanvasDocStore["apply"];
  reload: () => Promise<CanvasDoc | null>;
  showToast: (message: string, undo?: (() => void) | undefined, undoLabel?: string | undefined) => void;
  clearToast: () => void;
}): { noteNextReleased: (nodeId: string) => void } {
  const version = useReviewVersion();
  const reviewEnabled = learningValue(normalizeLearning(learningSettings), "review");
  const enabledRef = useRef(reviewEnabled);
  const pendingRef = useRef(new Set<string>());
  const [pendingTick, setPendingTick] = useState(0);
  const seenRef = useRef(new Map<string, number>());
  const reloadRef = useRef(reload);
  const showToastRef = useRef(showToast);
  const clearToastRef = useRef(clearToast);
  const applyRef = useRef(apply);
  useEffect(() => {
    enabledRef.current = reviewEnabled;
  }, [reviewEnabled]);
  useEffect(() => {
    reloadRef.current = reload;
    showToastRef.current = showToast;
    clearToastRef.current = clearToast;
    applyRef.current = apply;
  }, [reload, showToast, clearToast, apply]);

  const noteNextReleased = useCallback((nodeId: string): void => {
    if (!enabledRef.current) return;
    if (pendingRef.current.has(nodeId)) return;
    pendingRef.current.add(nodeId);
    setPendingTick((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!reviewEnabled) {
      if (pendingRef.current.size === 0) return;
      pendingRef.current.clear();
      setPendingTick((value) => value + 1);
      return;
    }
    if (pendingRef.current.size === 0) return;
    let changed = false;
    for (const nodeId of [...pendingRef.current]) {
      const node = doc.nodes.find((item) => item.id === nodeId);
      if (node === undefined) continue;
      pendingRef.current.delete(nodeId);
      changed = true;
      if (reviewableLessonCard(doc, node)) {
        startReview({ canvasId, nodeId, action: "check" });
      }
    }
    if (changed) setPendingTick((value) => value + 1);
  }, [doc, reviewEnabled, pendingTick, canvasId]);

  useEffect(
    () => () => {
      dropCanvasReviews(canvasId);
      pendingRef.current.clear();
    },
    [canvasId],
  );

  useEffect(() => {
    for (const entry of getAllReviewStates()) {
      if (entry.canvasId !== canvasId) continue;
      const previous = seenRef.current.get(entry.key);
      const replySeq = entry.state.replySeq;
      if (previous === replySeq) continue;
      if (previous === undefined && replySeq === 0) {
        seenRef.current.set(entry.key, 0);
        continue;
      }
      seenRef.current.set(entry.key, replySeq);
      const reply = entry.state.lastReply;
      if (reply === null || !reply.ok) continue;
      if (reply.action === "fix" && reply.before !== undefined) {
        const before = reply.before;
        const nodeId = entry.nodeId;
        void reloadRef.current().then(() => {
          showToastRef.current(articleStrings.reviewFixed, () => {
            applyRef.current(undoFixPatch(nodeId, before));
            clearToastRef.current();
          });
        });
        continue;
      }
      if (reply.action === "check" || reply.action === "keep") {
        void reloadRef.current();
      }
    }
  }, [version, canvasId]);

  return { noteNextReleased };
}
