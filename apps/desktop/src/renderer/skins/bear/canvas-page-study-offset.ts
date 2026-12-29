import { useLayoutEffect, useRef, type RefObject } from "react";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { centerShift } from "../../core/lesson-canvas/viewport.js";

export function useCanvasPageWidthRoom({
  viewportRef,
  live,
}: {
  viewportRef: RefObject<HTMLDivElement | null>;
  live: LiveView;
}): void {
  const previousRef = useRef<number | null>(null);
  const { get, set } = live;
  useLayoutEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    const update = (): void => {
      const width = element.clientWidth;
      if (width <= 0) return;
      const previous = previousRef.current;
      if (previous === null) {
        previousRef.current = width;
        return;
      }
      if (previous === width) return;
      previousRef.current = width;
      const dx = centerShift(previous, width);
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
}
