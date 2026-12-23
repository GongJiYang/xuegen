import { useCallback, useEffect, useMemo, useState, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import { reveal, type CanvasInsets, type CanvasView } from "../../core/lesson-canvas/viewport.js";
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
  sizes,
  displayView,
  viewportRef,
  far,
  setView,
  setSelected,
  visibleInsets,
}: {
  canvasId: string;
  doc: CanvasDoc;
  sizes: ReadonlyMap<string, CanvasSize>;
  displayView: CanvasView;
  viewportRef: RefObject<HTMLDivElement | null>;
  far: boolean;
  setView: (view: CanvasView) => void;
  setSelected: (id: string | null) => void;
  visibleInsets: CanvasInsets;
}): {
  learningId: string | null;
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

  const learningNode = learningId === null ? undefined : doc.nodes.find((entry) => entry.id === learningId);
  const size = learningId === null ? undefined : sizes.get(learningId);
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
  if (learningNode !== undefined && !outside && dismissed === learningId) setDismissed(null);
  const back = useMemo<CanvasPageBack | null>(() => {
    if (learningNode === undefined || rect === null || !outside || far || dismissed === learningId) {
      return null;
    }
    return { nodeId: learningNode.id, title: truncateBackTitle(cardTitleForAsk(learningNode) ?? "", 16) };
  }, [learningNode, rect, outside, far, dismissed, learningId]);

  const onBack = useCallback((): void => {
    if (back === null || rect === null) return;
    if (viewport.w > 0 && viewport.h > 0) setView(reveal(displayView, rect, viewport, visibleInsets));
    setSelected(back.nodeId);
  }, [back, rect, viewport, setView, displayView, setSelected, visibleInsets]);

  const onDismissBack = useCallback((): void => {
    setDismissed(learningId);
  }, [learningId]);

  return { learningId, recordLearned, back, onBack, onDismissBack };
}
