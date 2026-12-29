import { useCallback, useRef, type RefObject } from "react";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import {
  focusCardAt,
  reveal,
  type CanvasInsets,
  type CanvasRect,
  type CanvasView,
} from "../../core/lesson-canvas/viewport.js";
import { sameView } from "./canvas-page-teach-helpers.js";
import { viewportSize } from "./canvas-view-parts.js";

export function useTeachPan({
  liveRef,
  viewportRefLatest,
  setView,
  visibleInsets,
}: {
  liveRef: RefObject<LiveView>;
  viewportRefLatest: RefObject<RefObject<HTMLDivElement | null>>;
  setView: (view: CanvasView) => void;
  visibleInsets: CanvasInsets;
}): {
  panRect: (rect: CanvasRect, zoomTo100?: boolean) => boolean;
  panTarget: () => CanvasView | null;
} {
  const targetRef = useRef<CanvasView | null>(null);
  const panRect = useCallback(
    (rect: CanvasRect, zoomTo100?: boolean): boolean => {
      const viewport = viewportSize(viewportRefLatest.current.current);
      if (viewport.w <= 0 || viewport.h <= 0) return false;
      const current = liveRef.current.get();
      if (zoomTo100 === true) {
        const target = focusCardAt(rect, viewport, 1);
        targetRef.current = target;
        liveRef.current.animateTo(target);
        return true;
      }
      const next =
        zoomTo100 === undefined
          ? reveal(current, rect, viewport, visibleInsets)
          : focusCardAt(rect, viewport, current.scale);
      targetRef.current = next;
      if (!sameView(next, current)) setView(next);
      return true;
    },
    [liveRef, viewportRefLatest, setView, visibleInsets],
  );
  const panTarget = useCallback((): CanvasView | null => targetRef.current, []);
  return { panRect, panTarget };
}
