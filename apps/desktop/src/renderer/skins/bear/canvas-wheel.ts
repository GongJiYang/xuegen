import { useEffect, useRef, type RefObject } from "react";
import { panBy, SCALE_MIN, zoomAt } from "../../core/lesson-canvas/viewport.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import {
  scrollOwner,
  wheelOwner,
  type OwnerFinder,
  type WheelOwnerMemory,
} from "../../core/lesson-canvas/wheel-owner.js";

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
      const world = target.closest<HTMLElement>(".bear-canvas-world");
      const inWorld = world !== null && element.contains(world);
      const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY) * 2;
      const ownerX = viewOnly ? (horizontal ? event.deltaX : 0) : event.deltaX;
      const ownerY = viewOnly ? (horizontal ? 0 : event.deltaY) : event.deltaY;
      const findOwner: OwnerFinder = viewOnly
        ? (node, boundary, deltaX, deltaY) => {
            if (horizontal) return scrollOwner(node, boundary, deltaX, 0);
            if (inWorld) return null;
            return scrollOwner(node, boundary, 0, deltaY);
          }
        : scrollOwner;
      const owner = wheelOwner(
        memory.current,
        target,
        root,
        ownerX,
        ownerY,
        event.timeStamp,
        findOwner,
      );
      if (owner !== null) {
        if (zoomKey) event.preventDefault();
        return;
      }
      event.preventDefault();
      if (zoomKey) {
        if (viewOnly) return;
        const rect = element.getBoundingClientRect();
        const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
        set(zoomAt(get(), Math.exp(-event.deltaY * 0.01), point, minScale));
        return;
      }
      const panX = viewOnly ? 0 : event.deltaX;
      if (panX !== 0 || ownerY !== 0) set(panBy(get(), -panX, -ownerY));
    };
    host.addEventListener("wheel", onWheel, { passive: false });
    return () => host.removeEventListener("wheel", onWheel);
  }, [viewportRef, get, set, minScale, withColumn, viewOnly]);
}

