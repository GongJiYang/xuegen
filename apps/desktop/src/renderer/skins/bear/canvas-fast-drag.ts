import type { CanvasPoint } from "@shared/lesson-canvas.js";
import { edgeMidpoint, edgePath } from "../../core/lesson-canvas/edges.js";

export interface DragMove {
  id: string;
  x: number;
  y: number;
}

interface FastNode {
  id: string;
  slot: HTMLElement;
  start: CanvasPoint;
  w: number;
  h: number;
}

interface EdgePath {
  element: SVGPathElement;
  originalD: string;
}

interface EdgeTag {
  element: HTMLElement;
  originalLeft: string;
  originalTop: string;
}

interface InsideEdge {
  kind: "inside";
  paths: EdgePath[];
  tags: EdgeTag[];
  from: FastNode;
  to: FastNode;
  fromOffset: number | undefined;
}

interface OutsideEdge {
  kind: "outside";
  paths: EdgePath[];
  tags: EdgeTag[];
  dragged: FastNode;
  draggedIsFrom: boolean;
  other: { x: number; y: number; w: number; h: number };
  fromOffset: number | undefined;
}

export type FastEdge = InsideEdge | OutsideEdge;

export interface FastDrag {
  root: HTMLElement;
  nodes: FastNode[];
  byId: Map<string, FastNode>;
  edges: FastEdge[];
}

function translate3d(dx: number, dy: number): string {
  return `translate3d(${dx}px, ${dy}px, 0)`;
}

function translateTag(dx: number, dy: number): string {
  return `${translate3d(dx, dy)} translate(-50%, -50%)`;
}

function nodeElementOf(slot: HTMLElement): HTMLElement {
  const child = slot.firstElementChild;
  if (child instanceof HTMLElement && child.classList.contains("bear-node")) return child;
  return slot;
}

export function captureFastDrag(
  root: HTMLElement,
  ids: readonly string[],
  pointOf: (id: string) => CanvasPoint | undefined,
): FastDrag | null {
  const slotById = new Map<string, HTMLElement>();
  for (const slot of root.querySelectorAll<HTMLElement>("[data-node-slot]")) {
    const id = slot.dataset.nodeSlot;
    if (id !== undefined && !slotById.has(id)) slotById.set(id, slot);
  }
  const sizes = new Map<string, { w: number; h: number }>();
  const measure = (id: string): { w: number; h: number } | null => {
    const cached = sizes.get(id);
    if (cached !== undefined) return cached;
    const slot = slotById.get(id);
    if (slot === undefined) return null;
    const node = nodeElementOf(slot);
    const size = { w: node.offsetWidth, h: node.offsetHeight };
    sizes.set(id, size);
    return size;
  };
  const nodes: FastNode[] = [];
  const byId = new Map<string, FastNode>();
  for (const id of ids) {
    if (byId.has(id)) continue;
    const start = pointOf(id);
    if (start === undefined) continue;
    const slot = slotById.get(id);
    if (slot === undefined) continue;
    const size = measure(id);
    if (size === null) continue;
    const entry: FastNode = { id, slot, start, w: size.w, h: size.h };
    nodes.push(entry);
    byId.set(id, entry);
  }
  if (nodes.length === 0) return null;
  const elements = root.querySelectorAll<HTMLElement>("[data-edge-id]");
  const pathGroups = new Map<string, EdgePath[]>();
  const tagGroups = new Map<string, EdgeTag[]>();
  for (const element of elements) {
    const edgeId = element.dataset.edgeId;
    if (edgeId === undefined) continue;
    const classes = element.classList;
    if (classes.contains("bear-canvas-edge-tag")) {
      const tags = tagGroups.get(edgeId) ?? [];
      tags.push({ element, originalLeft: element.style.left, originalTop: element.style.top });
      tagGroups.set(edgeId, tags);
      continue;
    }
    if (!classes.contains("bear-canvas-edge") && !classes.contains("bear-canvas-edge-hit")) continue;
    const path = element as unknown as SVGPathElement;
    const paths = pathGroups.get(edgeId) ?? [];
    paths.push({ element: path, originalD: path.getAttribute("d") ?? "" });
    pathGroups.set(edgeId, paths);
  }
  const edges: FastEdge[] = [];
  for (const [edgeId, paths] of pathGroups) {
    const first = paths[0]?.element;
    if (first === undefined) continue;
    const fromId = first.dataset.edgeFrom;
    const toId = first.dataset.edgeTo;
    if (fromId === undefined || toId === undefined) continue;
    const fromIn = byId.has(fromId);
    const toIn = byId.has(toId);
    if (!fromIn && !toIn) continue;
    const tags = tagGroups.get(edgeId) ?? [];
    const rawOffset = first.dataset.fromOffset;
    const fromOffset = rawOffset === undefined ? undefined : Number(rawOffset);
    if (fromIn && toIn) {
      const from = byId.get(fromId);
      const to = byId.get(toId);
      if (from === undefined || to === undefined) continue;
      edges.push({ kind: "inside", paths, tags, from, to, fromOffset });
      continue;
    }
    const draggedIsFrom = fromIn;
    const draggedId = draggedIsFrom ? fromId : toId;
    const otherId = draggedIsFrom ? toId : fromId;
    const dragged = byId.get(draggedId);
    const otherPoint = pointOf(otherId);
    const otherSize = measure(otherId);
    if (dragged === undefined || otherPoint === undefined || otherSize === null) continue;
    edges.push({
      kind: "outside",
      paths,
      tags,
      dragged,
      draggedIsFrom,
      other: { x: otherPoint.x, y: otherPoint.y, w: otherSize.w, h: otherSize.h },
      fromOffset,
    });
  }
  return { root, nodes, byId, edges };
}

function rectOf(point: CanvasPoint, node: FastNode): { x: number; y: number; w: number; h: number } {
  return { x: point.x, y: point.y, w: node.w, h: node.h };
}

function updateOutsideEdge(edge: OutsideEdge, dx: number, dy: number): void {
  const point = { x: edge.dragged.start.x + dx, y: edge.dragged.start.y + dy };
  const draggedRect = rectOf(point, edge.dragged);
  const fromRect = edge.draggedIsFrom ? draggedRect : edge.other;
  const toRect = edge.draggedIsFrom ? edge.other : draggedRect;
  const fromY =
    edge.fromOffset === undefined
      ? undefined
      : (edge.draggedIsFrom ? point.y : edge.other.y) + edge.fromOffset;
  const d = edgePath(fromRect, toRect, fromY);
  for (const path of edge.paths) {
    path.element.setAttribute("d", d);
    path.element.style.transform = "";
  }
  if (edge.tags.length === 0) return;
  const mid = edgeMidpoint(fromRect, toRect, fromY);
  for (const tag of edge.tags) {
    tag.element.style.left = `${mid.x}px`;
    tag.element.style.top = `${mid.y}px`;
    tag.element.style.transform = "";
  }
}

export function applyFastDrag(drag: FastDrag, point: CanvasPoint, from: CanvasPoint): void {
  const dx = point.x - from.x;
  const dy = point.y - from.y;
  for (const node of drag.nodes) {
    node.slot.style.transform = translate3d(dx, dy);
  }
  for (const edge of drag.edges) {
    if (edge.kind === "inside") {
      for (const path of edge.paths) path.element.style.transform = translate3d(dx, dy);
      for (const tag of edge.tags) tag.element.style.transform = translateTag(dx, dy);
      continue;
    }
    updateOutsideEdge(edge, dx, dy);
  }
}

export function finishFastDrag(
  drag: FastDrag,
  point: CanvasPoint,
  from: CanvasPoint,
): { dx: number; dy: number } {
  const dx = Math.round(point.x - from.x);
  const dy = Math.round(point.y - from.y);
  for (const node of drag.nodes) {
    node.slot.style.left = `${node.start.x + dx}px`;
    node.slot.style.top = `${node.start.y + dy}px`;
    node.slot.style.transform = "";
  }
  for (const edge of drag.edges) {
    if (edge.kind === "outside") {
      updateOutsideEdge(edge, dx, dy);
      continue;
    }
    const fromPoint = { x: edge.from.start.x + dx, y: edge.from.start.y + dy };
    const toPoint = { x: edge.to.start.x + dx, y: edge.to.start.y + dy };
    const fromRect = rectOf(fromPoint, edge.from);
    const toRect = rectOf(toPoint, edge.to);
    const fromY = edge.fromOffset === undefined ? undefined : fromPoint.y + edge.fromOffset;
    const d = edgePath(fromRect, toRect, fromY);
    for (const path of edge.paths) {
      path.element.setAttribute("d", d);
      path.element.style.transform = "";
    }
    if (edge.tags.length === 0) continue;
    const mid = edgeMidpoint(fromRect, toRect, fromY);
    for (const tag of edge.tags) {
      tag.element.style.left = `${mid.x}px`;
      tag.element.style.top = `${mid.y}px`;
      tag.element.style.transform = "";
    }
  }
  return { dx, dy };
}

export function cancelFastDrag(drag: FastDrag): void {
  for (const node of drag.nodes) {
    node.slot.style.transform = "";
  }
  for (const edge of drag.edges) {
    if (edge.kind === "inside") {
      for (const path of edge.paths) path.element.style.transform = "";
      for (const tag of edge.tags) tag.element.style.transform = "";
      continue;
    }
    for (const path of edge.paths) {
      path.element.setAttribute("d", path.originalD);
      path.element.style.transform = "";
    }
    for (const tag of edge.tags) {
      tag.element.style.left = tag.originalLeft;
      tag.element.style.top = tag.originalTop;
      tag.element.style.transform = "";
    }
  }
}

export function fastDragMoves(drag: FastDrag, dx: number, dy: number): DragMove[] {
  return drag.nodes.map((node) => ({
    id: node.id,
    x: node.start.x + dx,
    y: node.start.y + dy,
  }));
}
