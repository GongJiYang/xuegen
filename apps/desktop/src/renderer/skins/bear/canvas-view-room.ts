import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { centerShift, fitCard } from "../../core/lesson-canvas/viewport.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { SCROLL, type CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import { CARD_WIDTH, viewportSize } from "./canvas-view-parts.js";

interface CanvasGeometry {
  width: number;
}

export function useFirstCardFit({
  nodes,
  sizes,
  live,
  viewportRef,
}: {
  nodes: readonly CanvasNodeView[];
  sizes: ReadonlyMap<string, CanvasSize>;
  live: LiveView;
  viewportRef: RefObject<HTMLElement | null>;
}): boolean {
  const { get, set } = live;
  const [fitted, setFitted] = useState(false);
  const fittedRef = useRef(false);
  const geometryRef = useRef<CanvasGeometry | null>(null);
  useEffect(() => {
    if (fittedRef.current || nodes.length === 0) return;
    if (!nodes.every((node) => sizes.has(node.id))) return;
    const viewport = viewportSize(viewportRef.current);
    if (viewport.w === 0 || viewport.h === 0) return;
    fittedRef.current = true;
    geometryRef.current = { width: viewport.w };
    set(fitCard(CARD_WIDTH, SCROLL.left, viewport));
    setFitted(true);
  }, [nodes, sizes, set, viewportRef]);
  useLayoutEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    const update = (): void => {
      const width = element.clientWidth;
      if (width <= 0) return;
      const previous = geometryRef.current;
      if (previous === null) return;
      if (previous.width === width) return;
      geometryRef.current = { width };
      const dx = centerShift(previous.width, width);
      if (dx === 0) return;
      const current = get();
      set({ ...current, x: current.x + dx });
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [viewportRef, get, set]);
  return fitted;
}
