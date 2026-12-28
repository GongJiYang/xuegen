import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { clearCanvasBar, publishCanvasBar } from "../../core/lesson-canvas/canvas-bar.js";
import { fitCanvas, zoomCanvas } from "./canvas-view-fit.js";

export function useCanvasBarPublisher({
  active,
  article,
  shown,
  total,
  outlineOpen,
  toggleOutline,
  live,
  viewportRef,
  nodes,
  positions,
  sizes,
  held,
  viewOnly,
  toggleView,
}: {
  active: boolean;
  article: ArticleState;
  shown: number;
  total: number | null;
  outlineOpen: boolean;
  toggleOutline(): void;
  live: LiveView;
  viewportRef: RefObject<HTMLDivElement | null>;
  nodes: readonly CanvasNodeView[];
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  held: boolean;
  viewOnly: boolean;
  toggleView(): void;
}): void {
  const liveRef = useRef(live);
  const fitDataRef = useRef({ nodes, positions, sizes });
  const nextRef = useRef(article.next);
  useEffect(() => {
    liveRef.current = live;
  }, [live]);
  useEffect(() => {
    fitDataRef.current = { nodes, positions, sizes };
  }, [nodes, positions, sizes]);
  useEffect(() => {
    nextRef.current = article.next;
  }, [article.next]);
  const barNext = useCallback(() => nextRef.current(), []);
  const barZoomIn = useCallback(() => zoomCanvas(liveRef.current, viewportRef, 1.2), [viewportRef]);
  const barZoomOut = useCallback(() => zoomCanvas(liveRef.current, viewportRef, 1 / 1.2), [viewportRef]);
  const barFitAll = useCallback(() => {
    const data = fitDataRef.current;
    fitCanvas(liveRef.current, viewportRef, data.nodes, data.positions, data.sizes);
  }, [viewportRef]);
  const canGenerate = !article.writing && !held && article.canAsk !== false;
  const scale = live.committed.scale;
  useEffect(() => {
    if (!active) return;
    const published = publishCanvasBar({
      shown,
      total,
      outlineOpen,
      scale,
      writing: article.writing,
      canGenerate,
      viewOnly,
      toggleOutline,
      toggleView,
      next: barNext,
      zoomIn: barZoomIn,
      zoomOut: barZoomOut,
      fitAll: barFitAll,
    });
    return () => clearCanvasBar(published);
  }, [
    active,
    shown,
    total,
    outlineOpen,
    scale,
    article.writing,
    canGenerate,
    viewOnly,
    toggleOutline,
    toggleView,
    barNext,
    barZoomIn,
    barZoomOut,
    barFitAll,
  ]);
}
