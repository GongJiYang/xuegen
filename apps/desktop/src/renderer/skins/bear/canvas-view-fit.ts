import type { RefObject } from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { fitAll, SCALE_MIN, zoomAt, type CanvasRect } from "../../core/lesson-canvas/viewport.js";
import type { CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import { viewportSize } from "./canvas-view-parts.js";

export function zoomCanvas(
  live: LiveView,
  viewportRef: RefObject<HTMLDivElement | null>,
  factor: number,
): void {
  const viewport = viewportSize(viewportRef.current);
  live.animateTo(zoomAt(live.get(), factor, { x: viewport.w / 2, y: viewport.h / 2 }));
}

export function fitCanvas(
  live: LiveView,
  viewportRef: RefObject<HTMLDivElement | null>,
  nodes: readonly CanvasNodeView[],
  positions: ReadonlyMap<string, CanvasPoint>,
  sizes: ReadonlyMap<string, CanvasSize>,
  inset = 0,
): void {
  const viewport = viewportSize(viewportRef.current);
  const rects: CanvasRect[] = [];
  for (const node of nodes) {
    const point = positions.get(node.id);
    const size = sizes.get(node.id);
    if (point === undefined || size === undefined) continue;
    rects.push({ x: point.x, y: point.y, w: size.w, h: size.h });
  }
  live.animateTo(fitAll(rects, viewport, 40, SCALE_MIN, inset));
}
