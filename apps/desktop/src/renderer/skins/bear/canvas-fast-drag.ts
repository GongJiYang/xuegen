import type { CanvasPoint } from "@shared/lesson-canvas.js";
import { edgeMidpoint, edgePath } from "../../core/lesson-canvas/edges.js";

export interface FastEdge {
  path: SVGPathElement;
  draggedIsFrom: boolean;
  other: { x: number; y: number; w: number; h: number };
  fromOffset: number | undefined;
  updateTags: boolean;
  tags: HTMLElement[];
}

export interface FastDrag {
  root: HTMLElement;
  w: number;
  h: number;
  edges: FastEdge[];
}

export function captureFastDrag(
  root: HTMLElement,
  id: string,
  pointOf: (id: string) => CanvasPoint | undefined,
  slot: HTMLElement | null,
): FastDrag | null {
  if (slot === null) return null;
  const node = slot.querySelector<HTMLElement>(".bear-node") ?? slot;
  const w = node.offsetWidth;
  const h = node.offsetHeight;
  const paths = root.querySelectorAll<SVGPathElement>(
    ".bear-canvas-edge[data-edge-id], .bear-canvas-edge-hit[data-edge-id]",
  );
  const allTags = root.querySelectorAll<HTMLElement>(".bear-canvas-edge-tag[data-edge-id]");
  const edges: FastEdge[] = [];
  for (const path of paths) {
    const from = path.dataset.edgeFrom;
    const to = path.dataset.edgeTo;
    if (from === undefined || to === undefined) continue;
    if (from !== id && to !== id) continue;
    const draggedIsFrom = from === id;
    const otherId = draggedIsFrom ? to : from;
    const otherPoint = pointOf(otherId);
    if (otherPoint === undefined) continue;
    const otherSlot = root.querySelector<HTMLElement>(`[data-node-slot="${otherId}"]`);
    if (otherSlot === null) continue;
    const otherNode = otherSlot.querySelector<HTMLElement>(".bear-node") ?? otherSlot;
    const other = {
      x: otherPoint.x,
      y: otherPoint.y,
      w: otherNode.offsetWidth,
      h: otherNode.offsetHeight,
    };
    const edgeId = path.dataset.edgeId;
    const tags = Array.from(allTags).filter((tag) => tag.dataset.edgeId === edgeId);
    const offset = path.dataset.fromOffset;
    edges.push({
      path,
      draggedIsFrom,
      other,
      fromOffset: offset === undefined ? undefined : Number(offset),
      updateTags: path.dataset.linkId !== undefined,
      tags,
    });
  }
  return { root, w, h, edges };
}

function updateEdges(drag: FastDrag, point: CanvasPoint): void {
  const dragged = { x: point.x, y: point.y, w: drag.w, h: drag.h };
  for (const edge of drag.edges) {
    const fromRect = edge.draggedIsFrom ? dragged : edge.other;
    const toRect = edge.draggedIsFrom ? edge.other : dragged;
    const fromY =
      edge.fromOffset === undefined
        ? undefined
        : (edge.draggedIsFrom ? point.y : edge.other.y) + edge.fromOffset;
    edge.path.setAttribute("d", edgePath(fromRect, toRect, fromY));
    if (!edge.updateTags) continue;
    const mid = edgeMidpoint(fromRect, toRect, fromY);
    for (const tag of edge.tags) {
      tag.style.left = `${mid.x}px`;
      tag.style.top = `${mid.y}px`;
    }
  }
}

export function applyFastDrag(
  slot: HTMLElement | null,
  drag: FastDrag,
  point: CanvasPoint,
  from: CanvasPoint,
): void {
  if (slot !== null) {
    slot.style.transform = `translate3d(${point.x - from.x}px, ${point.y - from.y}px, 0)`;
  }
  updateEdges(drag, point);
}

export function finishFastDrag(
  slot: HTMLElement | null,
  drag: FastDrag,
  point: CanvasPoint,
): void {
  const finalPoint = { x: Math.round(point.x), y: Math.round(point.y) };
  if (slot !== null) {
    slot.style.left = `${finalPoint.x}px`;
    slot.style.top = `${finalPoint.y}px`;
    slot.style.transform = "";
  }
  updateEdges(drag, finalPoint);
}
