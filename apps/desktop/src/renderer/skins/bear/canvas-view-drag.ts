import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import { edgeMidpoint, edgePath } from "../../core/lesson-canvas/edges.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { VIEW_SETTLE_MS } from "../../core/lesson-canvas/use-live-view.js";
import type { CanvasView } from "../../core/lesson-canvas/viewport.js";
import { isCanvasOwnEvent, isInteractiveTarget } from "./canvas-events.js";
import { capturePointer, dragWorldPoint, releasePointer } from "./canvas-view-parts.js";

function slotRect(
  root: HTMLElement,
  id: string,
  point: CanvasPoint,
): { x: number; y: number; w: number; h: number } | null {
  const slot = root.querySelector<HTMLElement>(`[data-node-slot="${id}"]`);
  if (slot === null) return null;
  const node = slot.querySelector<HTMLElement>(".bear-node") ?? slot;
  return { x: point.x, y: point.y, w: node.offsetWidth, h: node.offsetHeight };
}

function updateConnectedEdges(root: HTMLElement, id: string, point: CanvasPoint, pointOf: (id: string) => CanvasPoint | undefined): void {
  const paths = root.querySelectorAll<SVGPathElement>(".bear-canvas-edge[data-edge-id], .bear-canvas-edge-hit[data-edge-id]");
  const tags = root.querySelectorAll<HTMLElement>(".bear-canvas-edge-tag[data-edge-id]");
  for (const path of paths) {
    const from = path.dataset.edgeFrom;
    const to = path.dataset.edgeTo;
    if (from === undefined || to === undefined) continue;
    if (from !== id && to !== id) continue;
    const fromPoint = from === id ? point : pointOf(from);
    const toPoint = to === id ? point : pointOf(to);
    if (fromPoint === undefined || toPoint === undefined) continue;
    const fromRect = slotRect(root, from, fromPoint);
    const toRect = slotRect(root, to, toPoint);
    if (fromRect === null || toRect === null) continue;
    const offset = path.dataset.fromOffset;
    const fromY = offset === undefined ? undefined : fromPoint.y + Number(offset);
    const d = edgePath(fromRect, toRect, fromY);
    path.setAttribute("d", d);
    if (path.dataset.linkId === undefined) continue;
    for (const tag of tags) {
      if (tag.dataset.edgeId !== path.dataset.edgeId) continue;
      const mid = edgeMidpoint(fromRect, toRect, fromY);
      tag.style.left = `${mid.x}px`;
      tag.style.top = `${mid.y}px`;
    }
  }
}

export type DragState =
  | { kind: "pan"; pointerId: number; startX: number; startY: number; from: CanvasView; moved: boolean }
  | {
      kind: "node";
      pointerId: number;
      startX: number;
      startY: number;
      from: CanvasPoint;
      id: string;
      slot: HTMLElement | null;
      moved: boolean;
      point: CanvasPoint | null;
    };

interface PointerOptions {
  live: LiveView;
  positions: ReadonlyMap<string, CanvasPoint>;
  dispatch: (action: CanvasAction) => void;
  stack: { panes: readonly unknown[]; close(index: number): void };
  selected: string | null;
  setSelected: (id: string | null) => void;
  onNodeDown?: ((id: string) => void) | undefined;
}

export interface CanvasPointer {
  pointOf: (id: string) => CanvasPoint | undefined;
  panning: boolean;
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
}: PointerOptions): CanvasPointer {
  const { get, set } = live;
  const [panning, setPanning] = useState(false);
  const dragRef = useRef<DragState | null>(null);
  const movingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointOf = useCallback((id: string): CanvasPoint | undefined => positions.get(id), [positions]);

  useEffect(
    () => () => {
      if (movingTimerRef.current !== null) clearTimeout(movingTimerRef.current);
    },
    [],
  );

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
        ".bear-canvas-tools, .bear-canvas-outline, .bear-article-stack, .bear-canvas-error, .bear-canvas-failure, .bear-canvas-ending, .bear-canvas-float, .bear-canvas-page-title, .bear-canvas-toast, .bear-canvas-handle, .bear-canvas-edge-hit",
      ) !== null
    ) {
      return;
    }
    const nodeElement = target.closest<HTMLElement>(".bear-node");
    if (nodeElement !== null) {
      const handle = target.closest("[data-drag]");
      if (handle === null || target.closest("button") !== null) return;
      const slot = nodeElement.closest<HTMLElement>("[data-node-slot]");
      const id = slot?.dataset.nodeSlot ?? nodeElement.dataset.node ?? null;
      if (id === null) return;
      onNodeDown?.(id);
      const start = pointOf(id);
      if (start === undefined) return;
      dragRef.current = {
        kind: "node",
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        from: start,
        id,
        slot,
        moved: false,
        point: null,
      };
      capturePointer(event);
      return;
    }
    dragRef.current = {
      kind: "pan",
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      from: get(),
      moved: false,
    };
    setPanning(true);
    capturePointer(event);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) <= 3) return;
    drag.moved = true;
    if (drag.kind === "pan") {
      set({ x: drag.from.x + dx, y: drag.from.y + dy, scale: drag.from.scale });
      return;
    }
    const point = dragWorldPoint(drag.from, dx, dy, get().scale);
    drag.point = point;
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
    releasePointer(event);
    setPanning(false);
    if (drag.kind === "pan") {
      if (!drag.moved) setSelected(null);
      return;
    }
    if (drag.moved && drag.point !== null) {
      dispatch({ type: "move", id: drag.id, to: drag.point });
    } else if (!drag.moved) {
      setSelected(drag.id);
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
    if (selected !== null) {
      event.preventDefault();
      setSelected(null);
    }
  };

  return { pointOf, panning, onPointerDown, onPointerMove, onPointerUp, onKeyDown };
}
