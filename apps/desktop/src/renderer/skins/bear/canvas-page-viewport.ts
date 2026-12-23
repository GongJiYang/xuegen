import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasPageNode } from "../../core/canvas/page-model.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import {
  CANVAS_PAGE_FIT_INSETS,
  CANVAS_PAGE_SCALE_MIN,
  fitAllIn,
  zoomAt,
  type CanvasView,
} from "../../core/lesson-canvas/viewport.js";
import { viewportSize } from "./canvas-view-parts.js";

export function useCanvasPageViewport({
  nodes,
  positions,
  sizes,
  viewportRef,
  storedView,
  setView,
  live,
}: {
  nodes: readonly CanvasPageNode[];
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  viewportRef: RefObject<HTMLDivElement | null>;
  storedView: CanvasView | null;
  setView: (view: CanvasView) => void;
  live: LiveView;
}): {
  zoomBy: (factor: number) => void;
  resetZoom: () => void;
  fitAllNodes: () => void;
} {
  const initialisedRef = useRef(storedView !== null);

  useEffect(() => {
    if (initialisedRef.current) return;
    const viewport = viewportSize(viewportRef.current);
    if (viewport.w === 0 || viewport.h === 0) return;
    if (nodes.length === 0) {
      initialisedRef.current = true;
      setView({ x: viewport.w / 2, y: viewport.h / 2, scale: 1 });
      return;
    }
    if (!nodes.every((node) => sizes.has(node.id))) return;
    initialisedRef.current = true;
    const rects = nodes.flatMap((node) => {
      const point = positions.get(node.id);
      const size = sizes.get(node.id);
      if (point === undefined || size === undefined) return [];
      return [{ x: point.x, y: point.y, w: size.w, h: size.h }];
    });
    setView(fitAllIn(rects, viewport, CANVAS_PAGE_FIT_INSETS, CANVAS_PAGE_SCALE_MIN));
  }, [nodes, positions, sizes, setView, viewportRef]);

  const zoomBy = useCallback(
    (factor: number): void => {
      const viewport = viewportSize(viewportRef.current);
      setView(zoomAt(live.get(), factor, { x: viewport.w / 2, y: viewport.h / 2 }, CANVAS_PAGE_SCALE_MIN));
    },
    [live, setView, viewportRef],
  );
  const resetZoom = useCallback((): void => {
    const viewport = viewportSize(viewportRef.current);
    const current = live.get();
    setView(zoomAt(current, 1 / current.scale, { x: viewport.w / 2, y: viewport.h / 2 }, CANVAS_PAGE_SCALE_MIN));
  }, [live, setView, viewportRef]);
  const fitAllNodes = useCallback((): void => {
    const viewport = viewportSize(viewportRef.current);
    const rects = nodes.flatMap((node) => {
      const point = positions.get(node.id);
      const size = sizes.get(node.id);
      if (point === undefined || size === undefined) return [];
      return [{ x: point.x, y: point.y, w: size.w, h: size.h }];
    });
    if (rects.length === 0) {
      setView({ x: viewport.w / 2, y: viewport.h / 2, scale: 1 });
      return;
    }
    setView(fitAllIn(rects, viewport, CANVAS_PAGE_FIT_INSETS, CANVAS_PAGE_SCALE_MIN));
  }, [nodes, positions, sizes, setView, viewportRef]);

  return { zoomBy, resetZoom, fitAllNodes };
}
