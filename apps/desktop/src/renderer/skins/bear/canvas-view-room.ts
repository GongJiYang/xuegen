import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { centerShift, fitCard } from "../../core/lesson-canvas/viewport.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { SCROLL, type CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import { canvasRoom, type CanvasRoom } from "../../core/lesson-canvas/room.js";
import type { CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import { useOutlineOpen } from "./canvas-outline.js";
import { CARD_WIDTH, viewportSize } from "./canvas-view-parts.js";

export function useCanvasRoom(
  viewportRef: RefObject<HTMLElement | null>,
  outlineOpen: boolean,
  ready: boolean,
): CanvasRoom {
  const [paneWidth, setPaneWidth] = useState<number | null>(null);

  useLayoutEffect(() => {
    if (!ready) return;
    const canvas = viewportRef.current;
    const column = canvas?.closest<HTMLElement>(".bear-column") ?? null;
    if (column === null) return;
    const setWidth = (width: number): void => {
      if (width > 0) setPaneWidth(width);
    };
    setWidth(column.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries.find((item) => item.target === column) ?? entries[0];
      const measured = entry?.contentRect?.width ?? 0;
      setWidth(measured > 0 ? measured : column.clientWidth);
    });
    observer.observe(column);
    return () => observer.disconnect();
  }, [viewportRef, ready]);

  return useMemo(() => canvasRoom(paneWidth ?? Number.POSITIVE_INFINITY, outlineOpen), [paneWidth, outlineOpen]);
}

export function useCanvasOutlineRoom(
  viewportRef: RefObject<HTMLElement | null>,
  hasCanvas: boolean,
): {
  room: CanvasRoom;
  outlineOpen: boolean;
  toggleOutline(): void;
  closeOutline(): void;
} {
  const { persistedOpen, narrowOpen, togglePersisted, toggleNarrow, closeNarrow } = useOutlineOpen();
  const room = useCanvasRoom(viewportRef, persistedOpen, hasCanvas);
  useEffect(() => {
    closeNarrow();
  }, [room.narrow, closeNarrow]);
  return {
    room,
    outlineOpen: room.narrow ? narrowOpen : persistedOpen,
    toggleOutline: room.narrow ? toggleNarrow : togglePersisted,
    closeOutline: closeNarrow,
  };
}

interface CanvasGeometry {
  width: number;
  inset: number;
}

export function useFirstCardFit({
  nodes,
  sizes,
  live,
  viewportRef,
  room,
}: {
  nodes: readonly CanvasNodeView[];
  sizes: ReadonlyMap<string, CanvasSize>;
  live: LiveView;
  viewportRef: RefObject<HTMLElement | null>;
  room: CanvasRoom;
}): boolean {
  const { inset, narrow } = room;
  const { get, set } = live;
  const [fitted, setFitted] = useState(false);
  const fittedRef = useRef(false);
  const geometryRef = useRef<CanvasGeometry | null>(null);
  useEffect(() => {
    if (fittedRef.current || nodes.length === 0) return;
    if (!nodes.every((node) => sizes.has(node.id))) return;
    const pane = viewportRef.current?.closest(".bear-column")?.clientWidth ?? 0;
    if (pane > 0 && canvasRoom(pane, false).narrow !== narrow) return;
    const viewport = viewportSize(viewportRef.current);
    if (viewport.w === 0 || viewport.h === 0) return;
    fittedRef.current = true;
    geometryRef.current = { width: viewport.w, inset };
    set(fitCard(CARD_WIDTH, SCROLL.left, inset, viewport));
    setFitted(true);
  }, [nodes, sizes, set, inset, narrow, viewportRef]);
  useLayoutEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    const update = (): void => {
      const width = element.clientWidth;
      if (width <= 0) return;
      const previous = geometryRef.current;
      if (previous === null) return;
      if (previous.width === width && previous.inset === inset) return;
      geometryRef.current = { width, inset };
      const dx = centerShift(previous.width, previous.inset, width, inset);
      if (dx === 0) return;
      const current = get();
      set({ ...current, x: current.x + dx });
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [viewportRef, inset, get, set]);
  return fitted;
}
