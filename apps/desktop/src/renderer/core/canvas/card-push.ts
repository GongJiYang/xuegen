import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { CanvasSize } from "../lesson-canvas/layout-scroll.js";

export const SAME_COLUMN_TOLERANCE = 8;

function isCardLike(node: CanvasDocNode): boolean {
  return node.xuegen.kind === "card" || node.xuegen.kind === "answer";
}

export function pushMovesForHeightChanges(
  nodes: readonly CanvasDocNode[],
  changes: ReadonlyMap<string, number>,
): Map<string, number> {
  const changed = new Map<string, number>();
  for (const node of nodes) {
    if (!isCardLike(node)) continue;
    const next = changes.get(node.id);
    if (next !== undefined && next > node.height) changed.set(node.id, next);
  }
  const moves = new Map<string, number>();
  if (changed.size === 0) return moves;
  const effectiveY = new Map(nodes.map((node) => [node.id, node.y]));
  const effectiveHeight = new Map(nodes.map((node) => [node.id, changes.get(node.id) ?? node.height]));
  const orderedChanged = nodes
    .filter((node) => changed.has(node.id))
    .sort((left, right) => left.y - right.y || left.x - right.x || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  for (const source of orderedChanged) {
    const column = nodes
      .filter((node) => isCardLike(node) && Math.abs(node.x - source.x) <= SAME_COLUMN_TOLERANCE)
      .sort((left, right) => left.y - right.y || left.x - right.x || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
    const sourceIndex = column.findIndex((node) => node.id === source.id);
    if (sourceIndex < 0) continue;
    let previous = column[sourceIndex];
    if (previous === undefined) continue;
    for (let index = sourceIndex + 1; index < column.length; index += 1) {
      const node = column[index];
      if (node === undefined || node.y <= source.y) continue;
      const gap = Math.max(0, node.y - (previous.y + previous.height));
      const previousBottom =
        (effectiveY.get(previous.id) ?? previous.y) + (effectiveHeight.get(previous.id) ?? previous.height);
      const requiredTop = previousBottom + gap;
      const currentY = effectiveY.get(node.id) ?? node.y;
      if (node.xuegen.moved !== true && requiredTop > currentY + 0.5) {
        const nextY = Math.round(requiredTop);
        effectiveY.set(node.id, nextY);
        moves.set(node.id, nextY);
      }
      previous = node;
    }
  }
  return moves;
}

export function temporaryCardMoves(
  nodes: readonly CanvasDocNode[],
  sizes: ReadonlyMap<string, CanvasSize>,
): Map<string, number> {
  const changes = new Map<string, number>();
  for (const node of nodes) {
    if (!isCardLike(node)) continue;
    const size = sizes.get(node.id);
    if (size === undefined) continue;
    const height = Math.round(size.h);
    if (height > node.height) changes.set(node.id, height);
  }
  return pushMovesForHeightChanges(nodes, changes);
}
