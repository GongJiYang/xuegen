import { useEffect, useRef, type RefObject } from "react";
import { panBy, SCALE_MIN, zoomAt } from "../../core/lesson-canvas/viewport.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { scrollOwner, wheelOwner, type WheelOwnerMemory } from "../../core/lesson-canvas/wheel-owner.js";

export function useCanvasWheel(
  viewportRef: RefObject<HTMLDivElement | null>,
  live: LiveView,
  minScale = SCALE_MIN,
  withColumn = false,
  viewOnly = false,
): void {
  const { get, set } = live;
  const memory = useRef<WheelOwnerMemory>({ owner: null, time: null });
  useEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    const column = withColumn ? element.closest<HTMLElement>(".bear-column") : null;
    const host = column ?? element;
    memory.current = { owner: null, time: null };
    const onWheel = (event: WheelEvent): void => {
      if (!(event.target instanceof Element)) return;
      const target = event.target;
      const region = column === null
        ? element.contains(target) ? element : null
        : target.closest<HTMLElement>(".bear-canvas, .bear-composer, .bear-term-pop");
      if (region === null) return;
      const root = region.classList.contains("bear-term-pop") ? region.parentElement : region;
      if (root === null) return;
      const zoomKey = event.ctrlKey || event.metaKey;
      if (viewOnly) {
        if (zoomKey) {
          event.preventDefault();
          return;
        }
        const world = target.closest<HTMLElement>(".bear-canvas-world");
        if (world !== null && element.contains(world)) {
          if (event.deltaY === 0 && event.deltaX !== 0) {
            const horizontalOwner = scrollOwner(target, world, event.deltaX, 0);
            if (horizontalOwner !== null) return;
            event.preventDefault();
            return;
          }
          event.preventDefault();
          if (event.deltaY !== 0) set(panBy(get(), 0, -event.deltaY));
          return;
        }
        const axisX = event.deltaY === 0 ? event.deltaX : 0;
        const owner = wheelOwner(
          memory.current,
          target,
          root,
          axisX,
          event.deltaY,
          event.timeStamp,
        );
        if (owner !== null) return;
        event.preventDefault();
        if (event.deltaY !== 0) set(panBy(get(), 0, -event.deltaY));
        return;
      }
      const owner = wheelOwner(
        memory.current,
        target,
        root,
        event.deltaX,
        event.deltaY,
        event.timeStamp,
      );
      if (owner !== null) {
        if (event.ctrlKey || event.metaKey) event.preventDefault();
        return;
      }
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        const rect = element.getBoundingClientRect();
        const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
        set(zoomAt(get(), Math.exp(-event.deltaY * 0.01), point, minScale));
        return;
      }
      set(panBy(get(), -event.deltaX, -event.deltaY));
    };
    host.addEventListener("wheel", onWheel, { passive: false });
    return () => host.removeEventListener("wheel", onWheel);
  }, [viewportRef, get, set, minScale, withColumn, viewOnly]);
}

