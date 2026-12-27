import { useLayoutEffect, useRef, type RefObject } from "react";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";

const END_BAR_OFFSET = 40;

export function useCanvasEndBarOffset({
  viewportRef,
  hasEndBar,
  live,
}: {
  viewportRef: RefObject<HTMLElement | null>;
  hasEndBar: boolean;
  live: LiveView;
}): void {
  const previousRef = useRef<boolean | null>(null);
  const { get, set } = live;
  useLayoutEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    const previous = previousRef.current;
    previousRef.current = hasEndBar;
    if (previous === null || previous === hasEndBar) return;
    const delta = hasEndBar ? END_BAR_OFFSET : -END_BAR_OFFSET;
    const current = get();
    const next = { ...current, y: current.y - delta };
    set(next);
    const world = element.querySelector<HTMLElement>(".bear-canvas-world");
    if (world !== null) {
      world.style.transform = `translate(${next.x}px, ${next.y}px) scale(${next.scale})`;
    }
  }, [viewportRef, hasEndBar, get, set]);
}
