import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { startNoteEdit, stopNoteEdit } from "../../core/canvas/note-edit-store.js";
import {
  focusCardAt100,
  type CanvasRect,
} from "../../core/lesson-canvas/viewport.js";
import { viewportSize } from "./canvas-view-parts.js";

export function useCanvasPageEditingReset(canvasId: string, viewOnly: boolean): void {
  useEffect(() => {
    stopNoteEdit();
    return () => stopNoteEdit();
  }, [canvasId]);
  useEffect(() => {
    if (viewOnly) stopNoteEdit();
  }, [viewOnly]);
}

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
  viewOnly = false,
}: {
  doc: CanvasDoc;
  sizes: ReadonlyMap<string, CanvasSize>;
  live: LiveView;
  viewportRef: RefObject<HTMLDivElement | null>;
  far: boolean;
  viewOnly?: boolean | undefined;
}): {
  focusCard: (id: string) => void;
  onCardDoubleClick: (id: string, target: Element) => boolean;
} {
  const docRef = useRef(doc);
  const sizesRef = useRef(sizes);
  const liveRef = useRef(live);
  const farRef = useRef(far);
  const viewOnlyRef = useRef(viewOnly);
  useEffect(() => {
    docRef.current = doc;
    sizesRef.current = sizes;
    liveRef.current = live;
    farRef.current = far;
    viewOnlyRef.current = viewOnly;
  }, [doc, sizes, live, far, viewOnly]);

  const focusCard = useCallback(
    (id: string): void => {
      const node = docRef.current.nodes.find((entry) => entry.id === id);
      if (node === undefined) return;
      const size = sizesRef.current.get(id);
      const pill = node.xuegen.kind === "note" && node.xuegen.shape === "pill";
      const width = pill ? (size?.w ?? node.width) : node.width;
      const rect = { x: node.x, y: node.y, w: width, h: size?.h ?? node.height };
      focusRectAt100({ rect, viewportRef, live: liveRef.current });
    },
    [viewportRef],
  );

  const onCardDoubleClick = useCallback(
    (id: string, target: Element): boolean => {
      if (target.closest("input, textarea, select, a, [contenteditable='true']") !== null) return false;
      const node = docRef.current.nodes.find((entry) => entry.id === id);
      if (node === undefined) return false;
      if (!farRef.current && !viewOnlyRef.current && node.xuegen.kind === "note") {
        startNoteEdit(id);
        return true;
      }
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
