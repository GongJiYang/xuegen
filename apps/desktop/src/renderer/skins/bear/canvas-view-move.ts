import { useCallback, useEffect, type RefObject } from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { focusOn } from "../../core/lesson-canvas/viewport.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import { nextFrame, viewportSize } from "./canvas-view-parts.js";

export interface CanvasFocusOptions {
  live: LiveView;
  pendingFocus: string | null;
  setPendingFocus: (id: string | null) => void;
  focusTextarea: string | null;
  setFocusTextarea: (id: string | null) => void;
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  viewportRef: RefObject<HTMLDivElement | null>;
  inset?: number | undefined;
}

export function useCanvasFocus({
  live,
  pendingFocus,
  setPendingFocus,
  focusTextarea,
  setFocusTextarea,
  positions,
  sizes,
  viewportRef,
  inset = 0,
}: CanvasFocusOptions): void {
  const { get, animateTo } = live;

  useEffect(() => {
    if (pendingFocus === null) return;
    const point = positions.get(pendingFocus);
    const size = sizes.get(pendingFocus);
    if (point === undefined || size === undefined) return;
    const viewport = viewportSize(viewportRef.current);
    if (viewport.w > 0 && viewport.h > 0) {
      const rect = { x: point.x, y: point.y, w: size.w, h: size.h };
      animateTo(focusOn(get(), rect, viewport, 60, inset));
    }
    setPendingFocus(null);
  }, [pendingFocus, positions, sizes, get, animateTo, setPendingFocus, viewportRef, inset]);

  useEffect(() => {
    if (focusTextarea === null) return;
    if (!sizes.has(focusTextarea)) return;
    return nextFrame(() => {
      const slot = viewportRef.current?.querySelector(`[data-node-slot="${focusTextarea}"]`);
      const area = slot?.querySelector("textarea");
      if (area instanceof HTMLTextAreaElement) area.focus({ preventScroll: true });
      setFocusTextarea(null);
    });
  }, [focusTextarea, sizes, setFocusTextarea, viewportRef]);
}

export function useCanvasGo({
  live,
  positions,
  sizes,
  viewportRef,
  setSelected,
  flashNode,
  inset = 0,
}: {
  live: LiveView;
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  viewportRef: RefObject<HTMLDivElement | null>;
  setSelected: (id: string | null) => void;
  flashNode: (id: string) => void;
  inset?: number | undefined;
}): (id: string) => void {
  const { get, animateTo } = live;
  return useCallback(
    (id: string): void => {
      const point = positions.get(id);
      const size = sizes.get(id);
      let animated = false;
      if (point !== undefined && size !== undefined) {
        const viewport = viewportSize(viewportRef.current);
        if (viewport.w > 0 && viewport.h > 0) {
          animateTo(focusOn(get(), { x: point.x, y: point.y, w: size.w, h: size.h }, viewport, 60, inset), () =>
            flashNode(id),
          );
          animated = true;
        }
      }
      setSelected(id);
      if (!animated) flashNode(id);
    },
    [get, animateTo, positions, sizes, viewportRef, setSelected, flashNode, inset],
  );
}
