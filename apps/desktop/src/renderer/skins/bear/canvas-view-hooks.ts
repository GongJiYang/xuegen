import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import { prefersReducedMotion } from "../../core/motion/index.js";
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

function nFromCardId(id: string): number | null {
  if (!id.startsWith("card:")) return null;
  const n = Number(id.slice("card:".length));
  return Number.isFinite(n) ? n : null;
}

export function cardNOfNode(
  node: CanvasNodeView,
  byId: ReadonlyMap<string, CanvasNodeView>,
): number | null {
  if (node.kind === "card") return node.card.card.n;
  if (node.kind === "ask" || node.kind === "question") return nFromCardId(node.cardId);
  if (node.kind === "note") {
    const seen = new Set<string>();
    let parent = node.note.parent;
    while (parent !== null && !seen.has(parent)) {
      seen.add(parent);
      const entry = byId.get(parent);
      if (entry === undefined) return nFromCardId(parent);
      if (entry.kind === "card") return entry.card.card.n;
      if (entry.kind === "ask" || entry.kind === "question") return nFromCardId(entry.cardId);
      parent = entry.kind === "note" ? entry.note.parent : null;
    }
  }
  return null;
}

export function useCanvasFlash(): { flash: string | null; flashNode: (id: string) => void } {
  const [flash, setFlash] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
  const flashNode = useCallback((id: string) => {
    if (prefersReducedMotion()) return;
    if (timer.current !== null) clearTimeout(timer.current);
    setFlash(id);
    timer.current = setTimeout(() => {
      setFlash(null);
      timer.current = null;
    }, 900);
  }, []);
  return { flash, flashNode };
}

export function useCanvasFocusCard(
  selected: string | null,
  nodesById: ReadonlyMap<string, CanvasNodeView>,
  focus: (n: number) => void,
): void {
  useEffect(() => {
    if (selected === null) return;
    const node = nodesById.get(selected);
    if (node === undefined) return;
    const n = cardNOfNode(node, nodesById);
    if (n !== null) focus(n);
  }, [selected, nodesById, focus]);
}

export function useCanvasGo({
  view,
  animateTo,
  positions,
  sizes,
  viewportRef,
  setSelected,
  flashNode,
}: {
  view: CanvasView;
  animateTo: (view: CanvasView) => void;
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  viewportRef: RefObject<HTMLDivElement | null>;
  setSelected: (id: string | null) => void;
  flashNode: (id: string) => void;
}): (id: string) => void {
  return (id: string): void => {
    const point = positions.get(id);
    const size = sizes.get(id);
    if (point !== undefined && size !== undefined) {
      const viewport = viewportSize(viewportRef.current);
      if (viewport.w > 0 && viewport.h > 0) {
        animateTo(focusOn(view, { x: point.x, y: point.y, w: size.w, h: size.h }, viewport));
      }
    }
    setSelected(id);
    flashNode(id);
  };
}
