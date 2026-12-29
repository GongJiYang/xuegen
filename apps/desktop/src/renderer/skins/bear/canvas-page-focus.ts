import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import {
  focusCardAt100,
  type CanvasRect,
} from "../../core/lesson-canvas/viewport.js";
import { viewportSize } from "./canvas-view-parts.js";

export function focusRectAt100({
  rect,
  viewportRef,
  live,
}: {
  rect: CanvasRect;
  viewportRef: RefObject<HTMLDivElement | null>;
  live: LiveView;
}): boolean {
  const viewport = viewportSize(viewportRef.current);
  if (viewport.w <= 0 || viewport.h <= 0) return false;
  live.animateTo(focusCardAt100(rect, viewport));
  return true;
}

export function useCanvasPageFocusCard({
  doc,
  sizes,
  live,
  viewportRef,
  far,
}: {
  doc: CanvasDoc;
  sizes: ReadonlyMap<string, CanvasSize>;
  live: LiveView;
  viewportRef: RefObject<HTMLDivElement | null>;
  far: boolean;
}): {
  focusCard: (id: string) => void;
  onCardDoubleClick: (id: string, target: Element) => boolean;
} {
  const docRef = useRef(doc);
  const sizesRef = useRef(sizes);
  const liveRef = useRef(live);
  const farRef = useRef(far);
  useEffect(() => {
    docRef.current = doc;
    sizesRef.current = sizes;
    liveRef.current = live;
    farRef.current = far;
  }, [doc, sizes, live, far]);

  const focusCard = useCallback(
    (id: string): void => {
      const node = docRef.current.nodes.find((entry) => entry.id === id);
      if (node === undefined) return;
      const size = sizesRef.current.get(id);
      const rect = { x: node.x, y: node.y, w: node.width, h: size?.h ?? node.height };
      focusRectAt100({ rect, viewportRef, live: liveRef.current });
    },
    [viewportRef],
  );

  const onCardDoubleClick = useCallback(
    (id: string, target: Element): boolean => {
      if (target.closest("input, textarea, select, [contenteditable='true']") !== null) return false;
      const node = docRef.current.nodes.find((entry) => entry.id === id);
      if (node === undefined) return false;
      if (!farRef.current && node.xuegen.kind === "note") return false;
      if (
        node.xuegen.kind === "concept" ||
        node.xuegen.kind === "card" ||
        node.xuegen.kind === "answer" ||
        node.xuegen.kind === "material"
      ) {
        window.getSelection()?.removeAllRanges();
      }
      focusCard(id);
      return true;
    },
    [focusCard],
  );

  return { focusCard, onCardDoubleClick };
}

export function useCanvasPageFocusTextarea({
  focusTextarea,
  setFocusTextarea,
  doc,
  sizes,
  viewportRef,
}: {
  focusTextarea: string | null;
  setFocusTextarea: (id: string | null) => void;
  doc: CanvasDoc;
  sizes: ReadonlyMap<string, CanvasSize>;
  viewportRef: RefObject<HTMLDivElement | null>;
}): void {
  useEffect(() => {
    if (focusTextarea === null) return;
    const slot = viewportRef.current?.querySelector(`[data-node-slot="${focusTextarea}"]`);
    const area = slot?.querySelector("textarea");
    if (!(area instanceof HTMLTextAreaElement)) return;
    area.focus({ preventScroll: true });
    if (document.activeElement === area) {
      const end = area.value.length;
      area.setSelectionRange(end, end);
      setFocusTextarea(null);
    }
  }, [focusTextarea, doc, sizes, viewportRef, setFocusTextarea]);
}
