import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { fitCard, type CanvasView as CanvasViewState } from "../../core/lesson-canvas/viewport.js";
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

export function useFirstCardFit({
  nodes,
  sizes,
  setView,
  viewportRef,
  inset,
}: {
  nodes: readonly CanvasNodeView[];
  sizes: ReadonlyMap<string, CanvasSize>;
  setView: (view: CanvasViewState) => void;
  viewportRef: RefObject<HTMLElement | null>;
  inset: number;
}): void {
  const fittedRef = useRef(false);
  useEffect(() => {
    if (fittedRef.current || nodes.length === 0) return;
    if (!nodes.every((node) => sizes.has(node.id))) return;
    const viewport = viewportSize(viewportRef.current);
    if (viewport.w === 0 || viewport.h === 0) return;
    fittedRef.current = true;
    setView(fitCard(CARD_WIDTH, SCROLL.left, inset, viewport));
  }, [nodes, sizes, setView, inset, viewportRef]);
}
