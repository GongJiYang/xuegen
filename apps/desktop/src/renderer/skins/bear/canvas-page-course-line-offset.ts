import { useLayoutEffect, useRef, type RefObject } from "react";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";

const COURSE_LINE_OFFSET = 40;

export function useCanvasCourseLineOffset({
  viewportRef,
  hasCourseLine,
  live,
}: {
  viewportRef: RefObject<HTMLElement | null>;
  hasCourseLine: boolean;
  live: LiveView;
}): void {
  const previousRef = useRef<boolean | null>(null);
  const { get, set } = live;
  useLayoutEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    const previous = previousRef.current;
    previousRef.current = hasCourseLine;
    if (previous === null || previous === hasCourseLine) return;
    const delta = hasCourseLine ? COURSE_LINE_OFFSET : -COURSE_LINE_OFFSET;
    const current = get();
    const next = { ...current, y: current.y - delta };
    set(next);
    const world = element.querySelector<HTMLElement>(".bear-canvas-world");
    if (world !== null) {
      world.style.transform = `translate(${next.x}px, ${next.y}px) scale(${next.scale})`;
    }
  }, [viewportRef, hasCourseLine, get, set]);
}
