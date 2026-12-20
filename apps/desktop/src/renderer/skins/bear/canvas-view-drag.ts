import { useCallback, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import type { CanvasView } from "../../core/lesson-canvas/viewport.js";
import { capturePointer, dragWorldPoint, releasePointer } from "./canvas-view-parts.js";

export type DragState =
  | { kind: "pan"; pointerId: number; startX: number; startY: number; from: CanvasView; moved: boolean }
  | {
      kind: "node";
      pointerId: number;
      startX: number;
      startY: number;
      from: CanvasPoint;
      id: string;
      moved: boolean;
      point: CanvasPoint | null;
    };

interface PointerOptions {
  view: CanvasView;
  setView: (view: CanvasView) => void;
  positions: ReadonlyMap<string, CanvasPoint>;
  dispatch: (action: CanvasAction) => void;
  stack: ArticleState["stack"];
  selected: string | null;
  setSelected: (id: string | null) => void;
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
  view,
  setView,
  positions,
  dispatch,
  stack,
  selected,
  setSelected,
}: PointerOptions): CanvasPointer {
  const [override, setOverride] = useState<{ id: string; point: CanvasPoint } | null>(null);
  const [panning, setPanning] = useState(false);
  const dragRef = useRef<DragState | null>(null);
  const pointOf = useCallback(
    (id: string): CanvasPoint | undefined => {
      if (override !== null && override.id === id) return override.point;
      return positions.get(id);
    },
    [override, positions],
  );

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (
      target.closest(
        ".bear-canvas-tools, .bear-canvas-outline, .bear-article-stack, .bear-canvas-error, .bear-canvas-failure, .bear-canvas-ending",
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
      const start = pointOf(id);
      if (start === undefined) return;
      dragRef.current = {
        kind: "node",
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        from: start,
        id,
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
      from: view,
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
      setView({ x: drag.from.x + dx, y: drag.from.y + dy, scale: drag.from.scale });
      return;
    }
    const point = dragWorldPoint(drag.from, dx, dy, view.scale);
    drag.point = point;
    setOverride({ id: drag.id, point });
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
    setOverride(null);
    if (drag.moved && drag.point !== null) {
      dispatch({ type: "move", id: drag.id, to: drag.point });
    } else if (!drag.moved) {
      setSelected(drag.id);
    }
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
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
