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
  const previousRef = useRef<{ hasEndBar: boolean; top: number } | null>(null);
  const { get, set } = live;
  useLayoutEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    const top = element.getBoundingClientRect().top;
    const previous = previousRef.current;
    previousRef.current = { hasEndBar, top };
    if (previous === null || previous.hasEndBar === hasEndBar) return;
    const measured = top - previous.top;
    const delta = measured !== 0 ? measured : hasEndBar ? END_BAR_OFFSET : -END_BAR_OFFSET;
    if (delta === 0) return;
    const current = get();
    const next = { ...current, y: current.y - delta };
    set(next);
    const world = element.querySelector<HTMLElement>(".bear-canvas-world");
    if (world !== null) {
      world.style.transform = `translate(${next.x}px, ${next.y}px) scale(${next.scale})`;
    }
  }, [viewportRef, hasEndBar, get, set]);
}
