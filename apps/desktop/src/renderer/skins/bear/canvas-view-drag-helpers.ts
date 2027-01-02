import type { CanvasPoint } from "@shared/lesson-canvas.js";
import {
  cancelFastDrag,
  fastDragMoves,
  finishFastDrag,
  type DragMove,
  type FastDrag,
} from "./canvas-fast-drag.js";
import { updateConnectedEdges } from "./canvas-view-drag-edge.js";

export interface NodeDragView {
  id: string;
  ids: readonly string[];
  slot: HTMLElement | null;
  from: CanvasPoint;
  fast: FastDrag | null;
  root: HTMLElement;
}

export function restoreNodeDrag(
  drag: NodeDragView,
  pointOf: (id: string) => CanvasPoint | undefined,
): void {
  delete drag.root.dataset.moving;
  if (drag.fast !== null) {
    cancelFastDrag(drag.fast);
    return;
  }
  if (drag.slot !== null) {
    drag.slot.style.left = `${drag.from.x}px`;
    drag.slot.style.top = `${drag.from.y}px`;
    drag.slot.style.transform = "";
  }
  updateConnectedEdges(drag.root, drag.id, drag.from, pointOf);
}

export function finishFastNodeDrag(
  drag: NodeDragView,
  point: CanvasPoint,
  pointOf: (id: string) => CanvasPoint | undefined,
): readonly DragMove[] {
  const dx = Math.round(point.x - drag.from.x);
  const dy = Math.round(point.y - drag.from.y);
  if (drag.fast !== null) finishFastDrag(drag.fast, point, drag.from);
  if (dx === 0 && dy === 0) return [];
  if (drag.fast !== null) return fastDragMoves(drag.fast, dx, dy);
  const moves: DragMove[] = [];
  for (const id of drag.ids) {
    const start = pointOf(id);
    if (start === undefined) continue;
    moves.push({ id, x: start.x + dx, y: start.y + dy });
  }
  return moves;
}
