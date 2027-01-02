import {
  useCallback,
  useEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import { VIEW_SETTLE_MS } from "../../core/lesson-canvas/use-live-view.js";
import { isCanvasOwnEvent, isInteractiveTarget } from "./canvas-events.js";
import { capturePointer, dragWorldPoint, releasePointer } from "./canvas-view-parts.js";
import { applyFastDrag, captureFastDrag, type DragMove } from "./canvas-fast-drag.js";
import { finishFastNodeDrag, restoreNodeDrag } from "./canvas-view-drag-helpers.js";
import type { DragState, PointerOptions } from "./canvas-view-drag-types.js";
import { cancelFrame, releaseCapture, requestFrame, updateConnectedEdges } from "./canvas-view-drag-edge.js";

export type { DragState } from "./canvas-view-drag-types.js";

export interface CanvasPointer {
  pointOf: (id: string) => CanvasPoint | undefined;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onLostPointerCapture: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
}

export function useCanvasPointer({
  live,
  positions,
  dispatch,
  stack,
  selected,
  setSelected,
  selectedIds,
  onNodeDown,
  onNodeClick,
  onNodeDrop,
  onNodesDrop,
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

  const cancelDrag = useCallback(
    (pointerId?: number, release = true): void => {
      const drag = dragRef.current;
      if (drag === null) return;
      if (pointerId !== undefined && drag.pointerId !== pointerId) return;
      dragRef.current = null;
      if (fastFrameRef.current !== null) {
        cancelFrame(fastFrameRef.current);
        fastFrameRef.current = null;
      }
      if (movingTimerRef.current !== null) {
        clearTimeout(movingTimerRef.current);
        movingTimerRef.current = null;
      }
      if (drag.captured && release) releaseCapture(drag.root, drag.pointerId);
      if (drag.kind === "pan") {
        delete drag.root.dataset.panning;
        return;
      }
      restoreNodeDrag(drag, pointOf);
    },
    [pointOf],
  );

  const cancelRef = useRef(cancelDrag);
  useEffect(() => {
    cancelRef.current = cancelDrag;
  }, [cancelDrag]);

  useEffect(() => {
    const abort = (): void => cancelRef.current();
    window.addEventListener("blur", abort);
    window.addEventListener("pointercancel", abort);
    return () => {
      window.removeEventListener("blur", abort);
      window.removeEventListener("pointercancel", abort);
    };
  }, []);

  useEffect(
    () => () => {
      cancelRef.current();
    },
    [],
  );

  useEffect(() => {
    if (!viewOnly) return;
    cancelDrag();
  }, [viewOnly, cancelDrag]);

  const markMoving = (element: HTMLElement): void => {
    element.dataset.moving = "";
    if (movingTimerRef.current !== null) clearTimeout(movingTimerRef.current);
    movingTimerRef.current = setTimeout(() => {
      movingTimerRef.current = null;
      if (fastDrag && dragRef.current?.kind === "node") return;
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
      if (target.closest("button") !== null) return;
      const slot = nodeElement.closest<HTMLElement>("[data-node-slot]");
      const id = slot?.dataset.nodeSlot ?? nodeElement.dataset.node ?? null;
      if (id === null) return;
      const farPage = fastDrag && event.currentTarget.hasAttribute("data-far");
      const draggable = farPage ? selectedIds?.includes(id) === true : target.closest("[data-drag]") !== null;
      if (!draggable) return;
      const group = selectedIds !== undefined ? selectedIds : selected !== null ? [selected] : [];
      const keepGroup = selectedIds !== undefined && group.length >= 2 && group.includes(id);
      if (!keepGroup) onNodeDown?.(id);
      const start = pointOf(id);
      if (start === undefined) return;
      dragRef.current = {
        kind: "node",
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        from: start,
        id,
        ids: keepGroup ? [...group] : [id],
        slot,
        moved: false,
        captured: false,
        point: null,
        fast: null,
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
    if (fastDrag) {
      if (fastFrameRef.current === null) {
        const pendingDrag = drag;
        fastFrameRef.current = requestFrame(() => {
          fastFrameRef.current = null;
          if (dragRef.current !== pendingDrag) return;
          if (pendingDrag.point === null) return;
          if (pendingDrag.fast === null) {
            pendingDrag.fast = captureFastDrag(pendingDrag.root, pendingDrag.ids, pointOf);
          }
          if (pendingDrag.fast === null) return;
          applyFastDrag(pendingDrag.fast, pendingDrag.point, pendingDrag.from);
        });
      }
      markMoving(drag.root);
      return;
    }
    if (drag.slot !== null) {
      drag.slot.style.left = `${point.x}px`;
      drag.slot.style.top = `${point.y}px`;
    }
    updateConnectedEdges(drag.root, drag.id, point, pointOf);
    markMoving(drag.root);
  };

  const finishFastDrop = (drag: Extract<DragState, { kind: "node" }>, point: CanvasPoint): void => {
    const moves: readonly DragMove[] = finishFastNodeDrag(drag, point, pointOf);
    if (onNodesDrop !== undefined) {
      if (moves.length > 0) onNodesDrop(moves);
      return;
    }
    if (onNodeDrop !== undefined) {
      onNodeDrop(drag.id, point);
      return;
    }
    dispatch({ type: "move", id: drag.id, to: point });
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
      if (fastDrag) {
        markMoving(drag.root);
        finishFastDrop(drag, drag.point);
      }
      else if (onNodeDrop !== undefined) onNodeDrop(drag.id, drag.point);
      else dispatch({ type: "move", id: drag.id, to: drag.point });
      return;
    }
    if (!drag.moved && !viewOnly) {
      if (onNodeClick !== undefined) onNodeClick(drag.id);
      else setSelected(drag.id);
    }
  };

  const onPointerCancel = (event: ReactPointerEvent<HTMLDivElement>): void => {
    cancelDrag(event.pointerId);
  };

  const onLostPointerCapture = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    cancelDrag(event.pointerId, false);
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

  return {
    pointOf,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onLostPointerCapture,
    onKeyDown,
  };
}
