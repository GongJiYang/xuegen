import { useCallback, useEffect, useMemo, useState, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasInsets, CanvasView } from "../../core/lesson-canvas/viewport.js";
import { cardTitleForAsk, rectIntersectsArea, truncateBackTitle } from "../../core/canvas/ask-view.js";
import { readLearningCardId, writeLearningCardId } from "../../core/canvas/learning-store.js";
import { viewportSize } from "./canvas-view-parts.js";

export interface CanvasPageBack {
  nodeId: string;
  title: string;
}

export function useCanvasPageLearning({
  canvasId,
  doc,
  folded,
  sizes,
  displayView,
  viewportRef,
  far,
  visibleInsets,
  revealNode,
}: {
  canvasId: string;
  doc: CanvasDoc;
  folded: CanvasDoc;
  sizes: ReadonlyMap<string, CanvasSize>;
  displayView: CanvasView;
  viewportRef: RefObject<HTMLDivElement | null>;
  far: boolean;
  visibleInsets: CanvasInsets;
  revealNode: (id: string) => boolean;
}): {
  learningId: string | null;
  viewport: CanvasSize;
  recordLearned: (id: string) => void;
  back: CanvasPageBack | null;
  onBack: () => void;
  onDismissBack: () => void;
} {
  const [learningId, setLearningId] = useState<string | null>(() => readLearningCardId(canvasId));
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [viewport, setViewport] = useState<CanvasSize>({ w: 0, h: 0 });
  useEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    const update = (): void => setViewport(viewportSize(element));
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [viewportRef]);

  const recordLearned = useCallback(
    (id: string): void => {
      writeLearningCardId(canvasId, id);
      setLearningId(id);
      setDismissed(null);
    },
    [canvasId],
  );

  const learningNodeOriginal =
    learningId === null ? undefined : doc.nodes.find((entry) => entry.id === learningId);
  const learningKey =
    learningNodeOriginal !== undefined && typeof learningNodeOriginal.xuegen.lesson === "string"
      ? learningNodeOriginal.xuegen.lesson
      : null;
  const cleared =
    learningId !== null &&
    learningKey !== null &&
    doc.xuegen.lessons?.[learningKey]?.finish !== undefined;
  useEffect(() => {
    if (!cleared) return;
    writeLearningCardId(canvasId, null);
    const timer = setTimeout(() => setLearningId(null), 0);
    return () => clearTimeout(timer);
  }, [cleared, canvasId]);
  const activeLearningId = cleared ? null : learningId;
  const learningNode =
    activeLearningId === null ? undefined : folded.nodes.find((entry) => entry.id === activeLearningId);
  const size = activeLearningId === null ? undefined : sizes.get(activeLearningId);
  const rect = useMemo(() => {
    if (learningNode === undefined) return null;
    return {
      x: learningNode.x,
      y: learningNode.y,
      w: size?.w ?? learningNode.width,
      h: size?.h ?? learningNode.height,
    };
  }, [learningNode, size]);
  const outside =
    rect !== null &&
    viewport.w > 0 &&
    viewport.h > 0 &&
    !rectIntersectsArea(rect, displayView, viewport, visibleInsets);
  if (learningNode !== undefined && !outside && dismissed === activeLearningId) setDismissed(null);
  const back = useMemo<CanvasPageBack | null>(() => {
    if (learningNode === undefined || rect === null || !outside || far || dismissed === activeLearningId) {
      return null;
    }
    return { nodeId: learningNode.id, title: truncateBackTitle(cardTitleForAsk(learningNode) ?? "", 16) };
  }, [learningNode, rect, outside, far, dismissed, activeLearningId]);

  const onBack = useCallback((): void => {
    if (back === null) return;
    revealNode(back.nodeId);
  }, [back, revealNode]);

  const onDismissBack = useCallback((): void => {
    setDismissed(activeLearningId);
  }, [activeLearningId]);

  return { learningId: activeLearningId, viewport, recordLearned, back, onBack, onDismissBack };
}
