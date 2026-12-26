import { useCallback, useEffect, useState, type RefObject } from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { reveal } from "../../core/lesson-canvas/viewport.js";
import { viewportSize } from "./canvas-view-parts.js";

export interface CanvasNewNoteOptions {
  live: LiveView;
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  viewportRef: RefObject<HTMLDivElement | null>;
  setSelected: (id: string | null) => void;
  setFocusTextarea: (id: string | null) => void;
  inset?: number | undefined;
}

export function useCanvasNewNote({
  live,
  positions,
  sizes,
  viewportRef,
  setSelected,
  setFocusTextarea,
  inset = 0,
}: CanvasNewNoteOptions): (id: string) => void {
  const [pendingReveal, setPendingReveal] = useState<string | null>(null);
  const { get, animateTo } = live;

  useEffect(() => {
    if (pendingReveal === null) return;
    const point = positions.get(pendingReveal);
    const size = sizes.get(pendingReveal);
    if (point === undefined || size === undefined) return;
    const viewport = viewportSize(viewportRef.current);
    if (viewport.w <= 0 || viewport.h <= 0) return;
    const rect = { x: point.x, y: point.y, w: size.w, h: size.h };
    const next = reveal(get(), rect, viewport, undefined, inset);
    if (next !== get()) animateTo(next);
    setPendingReveal(null);
  }, [pendingReveal, positions, sizes, get, animateTo, viewportRef, inset]);

  return useCallback(
    (id: string) => {
      setSelected(id);
      setFocusTextarea(id);
      setPendingReveal(id);
    },
    [setSelected, setFocusTextarea],
  );
}
