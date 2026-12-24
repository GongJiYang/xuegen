import type { CanvasDocNode } from "./canvas-doc.js";
import { isCardKind } from "./canvas-concept.js";

export const SAME_COLUMN_TOLERANCE = 8;

export interface PushSize {
  w: number;
  h: number;
}

export function isColumnNode(node: CanvasDocNode): boolean {
  return node.xuegen.kind !== "material";
}

export function isPushableNode(node: CanvasDocNode): boolean {
  return isColumnNode(node) && node.xuegen.moved !== true;
}

export function compareNodeOrder(left: CanvasDocNode, right: CanvasDocNode): number {
  if (left.y !== right.y) return left.y - right.y;
  if (left.x !== right.x) return left.x - right.x;
  if (left.id < right.id) return -1;
  if (left.id > right.id) return 1;
  return 0;
}

export function originalGap(previous: { y: number; height: number }, node: { y: number }): number {
  return Math.max(0, node.y - (previous.y + previous.height));
}

export function pushMovesForHeightChanges(
  nodes: readonly CanvasDocNode[],
  changes: ReadonlyMap<string, number>,
): Map<string, number> {
  const changed = new Map<string, number>();
  for (const node of nodes) {
    if (!isColumnNode(node)) continue;
    const next = changes.get(node.id);
    if (next !== undefined && next > node.height) changed.set(node.id, next);
  }
  const moves = new Map<string, number>();
  if (changed.size === 0) return moves;
  const effectiveY = new Map(nodes.map((node) => [node.id, node.y]));
  const effectiveHeight = new Map(nodes.map((node) => [node.id, changes.get(node.id) ?? node.height]));
  const orderedChanged = nodes
    .filter((node) => changed.has(node.id))
    .sort(compareNodeOrder);
  for (const source of orderedChanged) {
    const column = nodes
      .filter((node) => Math.abs(node.x - source.x) <= SAME_COLUMN_TOLERANCE)
      .sort(compareNodeOrder);
    const sourceIndex = column.findIndex((node) => node.id === source.id);
    if (sourceIndex < 0) continue;
    let previous = column[sourceIndex];
    if (previous === undefined) continue;
    let lowestBottom =
      (effectiveY.get(previous.id) ?? previous.y) + (effectiveHeight.get(previous.id) ?? previous.height);
    for (let index = sourceIndex + 1; index < column.length; index += 1) {
      const node = column[index];
      if (node === undefined || node.y <= source.y) continue;
      const gap = originalGap(previous, node);
      const currentY = effectiveY.get(node.id) ?? node.y;
      if (isPushableNode(node)) {
        const requiredTop = lowestBottom + gap;
        if (requiredTop > currentY + 0.5) {
          const nextY = Math.round(requiredTop);
          effectiveY.set(node.id, nextY);
          moves.set(node.id, nextY);
        }
      }
      const nodeBottom =
        (effectiveY.get(node.id) ?? node.y) + (effectiveHeight.get(node.id) ?? node.height);
      if (nodeBottom > lowestBottom) lowestBottom = nodeBottom;
      previous = node;
    }
  }
  return moves;
}

export function temporaryCardMoves(
  nodes: readonly CanvasDocNode[],
  sizes: ReadonlyMap<string, PushSize>,
): Map<string, number> {
  const changes = new Map<string, number>();
  for (const node of nodes) {
    if (!isCardKind(node.xuegen.kind)) continue;
    if (node.xuegen.kind === "concept") continue;
    const size = sizes.get(node.id);
    if (size === undefined) continue;
    const height = Math.round(size.h);
    if (height > node.height) changes.set(node.id, height);
  }
  return pushMovesForHeightChanges(nodes, changes);
}
