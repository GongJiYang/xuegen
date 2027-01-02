import {
  useCallback,
  useEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { VIEW_SETTLE_MS } from "../../core/lesson-canvas/use-live-view.js";
import type { CanvasView } from "../../core/lesson-canvas/viewport.js";
import { isCanvasOwnEvent, isInteractiveTarget } from "./canvas-events.js";
import { capturePointer, dragWorldPoint, releasePointer } from "./canvas-view-parts.js";
import { applyFastDrag, captureFastDrag, finishFastDrag, type FastDrag } from "./canvas-fast-drag.js";
import {
  cancelFrame,
  releaseCapture,
  requestFrame,
  updateConnectedEdges,
} from "./canvas-view-drag-edge.js";

export type DragState =
  | {
      kind: "pan";
      pointerId: number;
      startX: number;
      startY: number;
      from: CanvasView;
      moved: boolean;
      captured: boolean;
      root: HTMLDivElement;
    }
  | {
      kind: "node";
      pointerId: number;
      startX: number;
      startY: number;
      from: CanvasPoint;
      id: string;
      slot: HTMLElement | null;
      moved: boolean;
      captured: boolean;
      point: CanvasPoint | null;
      fast: FastDrag | null;
      root: HTMLDivElement;
    };

interface PointerOptions {
  live: LiveView;
  positions: ReadonlyMap<string, CanvasPoint>;
  dispatch: (action: CanvasAction) => void;
  stack: { panes: readonly unknown[]; close(index: number): void };
  selected: string | null;
  setSelected: (id: string | null) => void;
  onNodeDown?: ((id: string) => void) | undefined;
  onNodeClick?: ((id: string) => void) | undefined;
  onNodeDrop?: ((id: string, to: CanvasPoint) => void) | undefined;
  onBlankClick?: (() => void) | undefined;
  onEscape?: (() => boolean) | undefined;
  fastDrag?: boolean | undefined;
  viewOnly?: boolean | undefined;
}

export interface CanvasPointer {
  pointOf: (id: string) => CanvasPoint | undefined;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
}

export function useCanvasPointer({
  live,
  positions,
  dispatch,
  stack,
  selected,
  setSelected,
  onNodeDown,
  onNodeClick,
  onNodeDrop,
  onBlankClick,
  onEscape,
  fastDrag = false,
  viewOnly = false,
}: PointerOptions): CanvasPointer {
  const { get, set } = live;
  const dragRef = useRef<DragState | null>(null);
  const fastFrameRef = useRef<number | null>(null);
  const movingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointOf = useCallback((id: string): CanvasPoint | undefined => positions.get(id), [positions]);

  useEffect(
    () => () => {
      if (movingTimerRef.current !== null) clearTimeout(movingTimerRef.current);
      if (fastFrameRef.current !== null) cancelFrame(fastFrameRef.current);
    },
    [],
  );

  useEffect(() => {
    if (!viewOnly) return;
    const drag = dragRef.current;
    if (drag === null) return;
    dragRef.current = null;
    if (fastFrameRef.current !== null) {
      cancelFrame(fastFrameRef.current);
      fastFrameRef.current = null;
    }
    if (movingTimerRef.current !== null) {
      clearTimeout(movingTimerRef.current);
      movingTimerRef.current = null;
    }
    if (drag.captured) releaseCapture(drag.root, drag.pointerId);
    if (drag.kind === "pan") {
      delete drag.root.dataset.panning;
      return;
    }
    delete drag.root.dataset.moving;
    if (drag.slot !== null) {
      drag.slot.style.left = `${drag.from.x}px`;
      drag.slot.style.top = `${drag.from.y}px`;
      drag.slot.style.transform = "";
    }
    updateConnectedEdges(drag.root, drag.id, drag.from, pointOf);
  }, [viewOnly, pointOf]);

  const markMoving = (element: HTMLElement): void => {
    element.dataset.moving = "";
    if (movingTimerRef.current !== null) clearTimeout(movingTimerRef.current);
    movingTimerRef.current = setTimeout(() => {
      movingTimerRef.current = null;
      delete element.dataset.moving;
    }, VIEW_SETTLE_MS);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    const target = event.target;
    if (!isCanvasOwnEvent(event.currentTarget, target)) return;
    if (isInteractiveTarget(target)) return;
    if (
      target.closest(
        ".bear-canvas-tools, .bear-canvas-outline, .bear-article-stack, .bear-canvas-error, .bear-canvas-ending, .bear-canvas-float, .bear-canvas-multi, .bear-canvas-page-title, .bear-canvas-toast, .bear-canvas-handle, .bear-canvas-edge-hit, .bear-canvas-ask, .bear-canvas-back, .bear-canvas-sel-float, .bear-answer-skeleton",
      ) !== null
    ) {
      return;
    }
    const nodeElement = target.closest<HTMLElement>(".bear-node");
    if (nodeElement !== null) {
      if (viewOnly) return;
      const handle = target.closest("[data-drag]");
      if (handle === null || target.closest("button") !== null) return;
      const slot = nodeElement.closest<HTMLElement>("[data-node-slot]");
      const id = slot?.dataset.nodeSlot ?? nodeElement.dataset.node ?? null;
      if (id === null) return;
      onNodeDown?.(id);
      const start = pointOf(id);
      if (start === undefined) return;
      const fast = fastDrag ? captureFastDrag(event.currentTarget, id, pointOf, slot) : null;
      dragRef.current = {
        kind: "node",
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        from: start,
        id,
        slot,
        moved: false,
        captured: false,
        point: null,
        fast,
        root: event.currentTarget,
      };
      return;
    }
    dragRef.current = {
      kind: "pan",
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      from: get(),
      moved: false,
      captured: true,
      root: event.currentTarget,
    };
    event.currentTarget.dataset.panning = "";
    capturePointer(event);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) <= 3) return;
    drag.moved = true;
    if (!drag.captured) {
      capturePointer(event);
      drag.captured = true;
    }
    if (drag.kind === "pan") {
      set({ x: drag.from.x + dx, y: drag.from.y + dy, scale: drag.from.scale });
      return;
    }
    const point = dragWorldPoint(drag.from, dx, dy, get().scale);
    drag.point = point;
    if (fastDrag && drag.fast !== null) {
      if (fastFrameRef.current === null) {
        const pendingDrag = drag;
        fastFrameRef.current = requestFrame(() => {
          fastFrameRef.current = null;
          if (dragRef.current !== pendingDrag) return;
          if (pendingDrag.point === null || pendingDrag.fast === null) return;
          applyFastDrag(pendingDrag.slot, pendingDrag.fast, pendingDrag.point, pendingDrag.from);
        });
      }
      markMoving(event.currentTarget);
      return;
    }
    if (drag.slot !== null) {
      drag.slot.style.left = `${point.x}px`;
      drag.slot.style.top = `${point.y}px`;
    }
    updateConnectedEdges(event.currentTarget, drag.id, point, pointOf);
    markMoving(event.currentTarget);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (fastFrameRef.current !== null) {
      cancelFrame(fastFrameRef.current);
      fastFrameRef.current = null;
    }
    if (drag.captured) releasePointer(event);
    delete event.currentTarget.dataset.panning;
    if (drag.kind === "pan") {
      if (!drag.moved) {
        setSelected(null);
        onBlankClick?.();
      }
      return;
    }
    if (drag.moved && drag.point !== null) {
      if (drag.fast !== null) finishFastDrag(drag.slot, drag.fast, drag.point);
      if (onNodeDrop !== undefined) onNodeDrop(drag.id, drag.point);
      else dispatch({ type: "move", id: drag.id, to: drag.point });
    } else if (!drag.moved && !viewOnly) {
      if (onNodeClick !== undefined) onNodeClick(drag.id);
      else setSelected(drag.id);
    }
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (!isCanvasOwnEvent(event.currentTarget, event.target)) return;
    if (event.key !== "Escape") return;
    if (stack.panes.length > 0) {
      event.preventDefault();
      stack.close(stack.panes.length - 1);
      return;
    }
    if (onEscape?.() === true) {
      event.preventDefault();
      return;
    }
    if (selected !== null) {
      event.preventDefault();
      setSelected(null);
    }
  };

  return { pointOf, onPointerDown, onPointerMove, onPointerUp, onKeyDown };
}
