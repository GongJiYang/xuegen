import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasEdgeView, CanvasNodeView } from "./graph.js";

export interface CanvasSize {
  w: number;
  h: number;
}

export interface LayoutInput {
  nodes: readonly CanvasNodeView[];
  edges: readonly CanvasEdgeView[];
  sizes: ReadonlyMap<string, CanvasSize>;
  paragraphTops: ReadonlyMap<string, readonly number[]>;
  pinned: Readonly<Record<string, CanvasPoint>>;
}

export const SCROLL = { left: 60, top: 60, gapY: 64, sideGap: 64, stackGap: 14 } as const;

const DEFAULT_SIZE: CanvasSize = { w: 340, h: 120 };

interface LayoutContext {
  nodeById: ReadonlyMap<string, CanvasNodeView>;
  cardChildren: ReadonlyMap<string, CanvasNodeView[]>;
  noteChildren: ReadonlyMap<string, CanvasNodeView[]>;
  sizes: ReadonlyMap<string, CanvasSize>;
  paragraphTops: ReadonlyMap<string, readonly number[]>;
  pinned: Readonly<Record<string, CanvasPoint>>;
  positions: Map<string, CanvasPoint>;
}

function sizeOf(ctx: LayoutContext, id: string): CanvasSize {
  return ctx.sizes.get(id) ?? DEFAULT_SIZE;
}

function pinnedOf(ctx: LayoutContext, id: string): CanvasPoint | null {
  if (!Object.hasOwn(ctx.pinned, id)) return null;
  const point = ctx.pinned[id];
  return point === undefined ? null : { x: point.x, y: point.y };
}

function pushChild(map: Map<string, CanvasNodeView[]>, from: string, node: CanvasNodeView): void {
  const list = map.get(from);
  if (list === undefined) map.set(from, [node]);
  else list.push(node);
}

function buildChildren(
  nodes: readonly CanvasNodeView[],
  edges: readonly CanvasEdgeView[],
): { cardChildren: Map<string, CanvasNodeView[]>; noteChildren: Map<string, CanvasNodeView[]> } {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const cardChildren = new Map<string, CanvasNodeView[]>();
  const noteChildren = new Map<string, CanvasNodeView[]>();
  for (const edge of edges) {
    if (edge.kind !== "ask" && edge.kind !== "note") continue;
    const child = nodeById.get(edge.to);
    if (child === undefined) continue;
    pushChild(cardChildren, edge.from, child);
    if (edge.kind === "note") pushChild(noteChildren, edge.from, child);
  }
  return { cardChildren, noteChildren };
}

function paragraphOf(node: CanvasNodeView): number | null {
  if (node.kind === "ask") return node.paragraph;
  if (node.kind === "note") return node.note.paragraph;
  return null;
}

function compareParagraph(a: CanvasNodeView, b: CanvasNodeView): number {
  const left = paragraphOf(a);
  const right = paragraphOf(b);
  if (left === right) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return left - right;
}

function paragraphTop(ctx: LayoutContext, cardId: string, node: CanvasNodeView): number {
  const paragraph = paragraphOf(node);
  if (paragraph === null) return 0;
  const tops = ctx.paragraphTops.get(cardId);
  const top = tops?.[paragraph];
  if (typeof top !== "number" || !Number.isFinite(top)) return 0;
  return top;
}

function stackY(aligned: number, stackBottom: number | null): number {
  if (stackBottom === null) return aligned;
  return Math.max(aligned, stackBottom + SCROLL.stackGap);
}

function placeNoteTree(ctx: LayoutContext, parentId: string): void {
  const parent = ctx.positions.get(parentId);
  if (parent === undefined) return;
  const parentSize = sizeOf(ctx, parentId);
  let stackBottom: number | null = null;
  for (const child of ctx.noteChildren.get(parentId) ?? []) {
    if (ctx.positions.has(child.id)) continue;
    const size = sizeOf(ctx, child.id);
    const fixed = pinnedOf(ctx, child.id);
    let point: CanvasPoint;
    if (fixed !== null) {
      point = fixed;
    } else {
      const x = parent.x + parentSize.w + SCROLL.sideGap;
      const y = stackY(parent.y, stackBottom);
      point = { x, y };
      stackBottom = y + size.h;
    }
    ctx.positions.set(child.id, point);
    placeNoteTree(ctx, child.id);
  }
}

function placeCardChildren(
  ctx: LayoutContext,
  cardId: string,
  cardPoint: CanvasPoint,
  cardSize: CanvasSize,
): number {
  const children = [...(ctx.cardChildren.get(cardId) ?? [])].sort(compareParagraph);
  let stackBottom: number | null = null;
  let maxBottom = cardPoint.y + cardSize.h;
  for (const child of children) {
    const size = sizeOf(ctx, child.id);
    const fixed = pinnedOf(ctx, child.id);
    let point: CanvasPoint;
    if (fixed !== null) {
      point = fixed;
    } else {
      const aligned = cardPoint.y + paragraphTop(ctx, cardId, child);
      const y = stackY(aligned, stackBottom);
      point = { x: cardPoint.x + cardSize.w + SCROLL.sideGap, y };
      stackBottom = y + size.h;
      maxBottom = Math.max(maxBottom, stackBottom);
    }
    ctx.positions.set(child.id, point);
    if (child.kind === "note") placeNoteTree(ctx, child.id);
  }
  return maxBottom;
}

function isNoteParent(node: CanvasNodeView, nodeById: ReadonlyMap<string, CanvasNodeView>): boolean {
  if (node.kind !== "note") return false;
  const parent = node.note.parent;
  return parent !== null && nodeById.get(parent)?.kind === "note";
}

export function layoutScroll(input: LayoutInput): Map<string, CanvasPoint> {
  const nodeById = new Map(input.nodes.map((node) => [node.id, node]));
  const { cardChildren, noteChildren } = buildChildren(input.nodes, input.edges);
  const ctx: LayoutContext = {
    nodeById,
    cardChildren,
    noteChildren,
    sizes: input.sizes,
    paragraphTops: input.paragraphTops,
    pinned: input.pinned,
    positions: new Map(),
  };
  const cards = input.nodes
    .filter((node): node is Extract<CanvasNodeView, { kind: "card" }> => node.kind === "card")
    .sort((a, b) => a.card.card.n - b.card.card.n);
  let flowY = SCROLL.top;
  for (const card of cards) {
    const size = sizeOf(ctx, card.id);
    const fixed = pinnedOf(ctx, card.id);
    const point = fixed ?? { x: SCROLL.left, y: flowY };
    ctx.positions.set(card.id, point);
    const maxBottom = placeCardChildren(ctx, card.id, point, size);
    if (fixed === null) flowY = maxBottom + SCROLL.gapY;
  }
  let rowX = SCROLL.left;
  for (const node of input.nodes) {
    if (node.kind !== "note" || ctx.positions.has(node.id)) continue;
    if (isNoteParent(node, nodeById)) continue;
    const size = sizeOf(ctx, node.id);
    const fixed = pinnedOf(ctx, node.id);
    let point: CanvasPoint;
    if (fixed !== null) {
      point = fixed;
    } else {
      point = { x: rowX, y: flowY };
      rowX += size.w + SCROLL.sideGap;
    }
    ctx.positions.set(node.id, point);
    placeNoteTree(ctx, node.id);
  }
  return ctx.positions;
}
