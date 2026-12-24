import { useEffect, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasInsets, CanvasView } from "../../core/lesson-canvas/viewport.js";
import { rectInsideArea } from "../../core/canvas/ask-view.js";
import { viewportSize } from "./canvas-view-parts.js";

export const READY_HINT_MS = 8000;

export function useReadyHintDismiss({
  nodeId,
  clear,
  doc,
  sizes,
  displayView,
  viewportRef,
  visibleInsets,
}: {
  nodeId: string | null;
  clear: (nodeId: string | null) => void;
  doc: CanvasDoc;
  sizes: ReadonlyMap<string, CanvasSize>;
  displayView: CanvasView;
  viewportRef: RefObject<HTMLDivElement | null>;
  visibleInsets: CanvasInsets;
}): void {
  useEffect(() => {
    if (nodeId === null) return;
    const timer = setTimeout(() => clear(null), READY_HINT_MS);
    return () => clearTimeout(timer);
  }, [nodeId, clear]);

  useEffect(() => {
    if (nodeId === null) return;
    const node = doc.nodes.find((entry) => entry.id === nodeId);
    if (node === undefined) return;
    const viewport = viewportSize(viewportRef.current);
    if (viewport.w <= 0 || viewport.h <= 0) return;
    const size = sizes.get(node.id);
    const rect = { x: node.x, y: node.y, w: size?.w ?? node.width, h: size?.h ?? node.height };
    if (rectInsideArea(rect, displayView, viewport, visibleInsets)) clear(null);
  }, [nodeId, clear, displayView, doc, sizes, viewportRef, visibleInsets]);
}
