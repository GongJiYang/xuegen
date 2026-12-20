import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import { focusOn, panBy, zoomAt, type CanvasView } from "../../core/lesson-canvas/viewport.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import { nextFrame, viewportSize } from "./canvas-view-parts.js";

export interface CanvasSizing {
  sizes: ReadonlyMap<string, CanvasSize>;
  paragraphTops: ReadonlyMap<string, readonly number[]>;
  measure: (id: string, element: HTMLElement) => void;
}

export function useCanvasSizing(): CanvasSizing {
  const [sizes, setSizes] = useState<ReadonlyMap<string, CanvasSize>>(() => new Map());
  const [paragraphTops, setParagraphTops] = useState<ReadonlyMap<string, readonly number[]>>(
    () => new Map(),
  );
  const measure = useCallback((id: string, element: HTMLElement) => {
    const node = element.querySelector<HTMLElement>(".bear-node") ?? element;
    const w = node.offsetWidth || element.offsetWidth;
    const h = node.offsetHeight || element.offsetHeight;
    if (w > 0 || h > 0) {
      setSizes((previous) => {
        const current = previous.get(id);
        if (current !== undefined && current.w === w && current.h === h) return previous;
        const next = new Map(previous);
        next.set(id, { w, h });
        return next;
      });
    }
    const paragraphs = Array.from(element.querySelectorAll<HTMLElement>("[data-para]"));
    if (paragraphs.length === 0) return;
    const tops = paragraphs.map((paragraph) => paragraph.offsetTop);
    setParagraphTops((previous) => {
      const current = previous.get(id);
      if (
        current !== undefined &&
        current.length === tops.length &&
        current.every((value, index) => value === tops[index])
      ) {
        return previous;
      }
      const next = new Map(previous);
      next.set(id, tops);
      return next;
    });
  }, []);
  return { sizes, paragraphTops, measure };
}

export function useCanvasWheel(
  viewportRef: RefObject<HTMLDivElement | null>,
  view: CanvasView,
  setView: (view: CanvasView) => void,
): void {
  useEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    const onWheel = (event: WheelEvent): void => {
      if (event.target instanceof Element && event.target.closest("textarea, input")) return;
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        const rect = element.getBoundingClientRect();
        const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
        setView(zoomAt(view, Math.exp(-event.deltaY * 0.01), point));
        return;
      }
      setView(panBy(view, -event.deltaX, -event.deltaY));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [viewportRef, view, setView]);
}

export interface CanvasFocusOptions {
  view: CanvasView;
  animateTo: (view: CanvasView) => void;
  pendingFocus: string | null;
  setPendingFocus: (id: string | null) => void;
  focusTextarea: string | null;
  setFocusTextarea: (id: string | null) => void;
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  viewportRef: RefObject<HTMLDivElement | null>;
}

export function useCanvasFocus({
  view,
  animateTo,
  pendingFocus,
  setPendingFocus,
  focusTextarea,
  setFocusTextarea,
  positions,
  sizes,
  viewportRef,
}: CanvasFocusOptions): void {
  const latestView = useRef(view);

  useEffect(() => {
    latestView.current = view;
  }, [view]);

  useEffect(() => {
    if (pendingFocus === null) return;
    const point = positions.get(pendingFocus);
    const size = sizes.get(pendingFocus);
    if (point === undefined || size === undefined) return;
    const viewport = viewportSize(viewportRef.current);
    if (viewport.w > 0 && viewport.h > 0) {
      const rect = { x: point.x, y: point.y, w: size.w, h: size.h };
      animateTo(focusOn(latestView.current, rect, viewport));
    }
    setPendingFocus(null);
  }, [pendingFocus, positions, sizes, animateTo, setPendingFocus, viewportRef]);

  useEffect(() => {
    if (focusTextarea === null) return;
    return nextFrame(() => {
      const slot = viewportRef.current?.querySelector(`[data-node-slot="${focusTextarea}"]`);
      const area = slot?.querySelector("textarea");
      if (area instanceof HTMLTextAreaElement) area.focus();
      setFocusTextarea(null);
    });
  }, [focusTextarea, setFocusTextarea, viewportRef]);
}
