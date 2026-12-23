import { placementOverlaps, type PlacementRect } from "./canvas-placement.js";
import {
  SAME_COLUMN_TOLERANCE,
  compareNodeOrder,
  isPushableNode,
  originalGap,
} from "./canvas-card-push.js";
import { ANSWER_CARD_WIDTH } from "./canvas-ask.js";
import type { CanvasDocNode } from "./canvas-doc.js";

export const ANSWER_GAP_RIGHT = 48;
export const ANSWER_GAP_DOWN = 32;
export const ANSWER_COLUMN_GAP = 48;
export const ANSWER_CANVAS_GAP = 48;

export interface AnswerPlacementMove {
  id: string;
  x?: number;
  y?: number;
}

export interface AnswerPlacementInput {
  nodes: readonly CanvasDocNode[];
  askedId: string | null;
  height: number;
}

export interface AnswerPlacement {
  x: number;
  y: number;
  width: number;
  height: number;
  moves: AnswerPlacementMove[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sourceNodeOf(node: CanvasDocNode): string | null {
  if (node.xuegen.kind !== "answer") return null;
  const source = node.xuegen.source;
  if (!isRecord(source) || typeof source.node !== "string") return null;
  return source.node;
}

function rectOf(node: CanvasDocNode): PlacementRect {
  return { x: node.x, y: node.y, w: node.width, h: node.height };
}

function answerRect(x: number, y: number, height: number): PlacementRect {
  return { x: Math.round(x), y: Math.round(y), w: ANSWER_CARD_WIDTH, h: height };
}

function collides(rect: PlacementRect, obstacles: readonly PlacementRect[]): boolean {
  return obstacles.some((obstacle) => placementOverlaps(rect, obstacle));
}

function existingAnswers(nodes: readonly CanvasDocNode[], askedId: string): CanvasDocNode[] {
  return nodes
    .filter((node) => node.xuegen.kind === "answer" && sourceNodeOf(node) === askedId)
    .sort((left, right) => {
      const bottomDiff = left.y + left.height - (right.y + right.height);
      if (bottomDiff !== 0) return bottomDiff;
      if (left.y !== right.y) return left.y - right.y;
      return left.x - right.x;
    });
}

function bottomPlacement(nodes: readonly CanvasDocNode[], height: number): AnswerPlacement {
  if (nodes.length === 0) {
    return { x: 0, y: 0, width: ANSWER_CARD_WIDTH, height, moves: [] };
  }
  let left = Number.POSITIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const node of nodes) {
    left = Math.min(left, node.x);
    bottom = Math.max(bottom, node.y + node.height);
  }
  return {
    x: Math.round(left),
    y: Math.round(bottom + ANSWER_CANVAS_GAP),
    width: ANSWER_CARD_WIDTH,
    height,
    moves: [],
  };
}

function resolvePushedY(
  node: CanvasDocNode,
  startY: number,
  others: readonly CanvasDocNode[],
  skipIds: ReadonlySet<string>,
): number {
  let y = startY;
  for (let step = 0; step <= others.length; step += 1) {
    const rect: PlacementRect = { x: node.x, y, w: node.width, h: node.height };
    let bottom = Number.NEGATIVE_INFINITY;
    for (const other of others) {
      if (other.id === node.id || skipIds.has(other.id)) continue;
      if (placementOverlaps(rectOf(node), rectOf(other))) continue;
      if (!placementOverlaps(rect, rectOf(other))) continue;
      bottom = Math.max(bottom, other.y + other.height);
    }
    if (!Number.isFinite(bottom)) return y;
    y = Math.round(bottom + ANSWER_GAP_DOWN);
  }
  return y;
}

interface ColumnComputation {
  restartY: number | null;
  moves: Map<string, number>;
}

function computeBelowColumn(
  others: readonly CanvasDocNode[],
  last: CanvasDocNode,
  baseX: number,
  newY: number,
  height: number,
): ColumnComputation {
  const column = others
    .filter((node) => Math.abs(node.x - baseX) <= SAME_COLUMN_TOLERANCE)
    .sort(compareNodeOrder);
  const after = column.filter((node) => {
    if (node.id === last.id) return false;
    if (node.y !== last.y) return node.y > last.y;
    if (node.x !== last.x) return node.x > last.x;
    return node.id > last.id;
  });
  const laterPushable = new Set(after.filter(isPushableNode).map((node) => node.id));
  const moves = new Map<string, number>();
  let cursorRect: PlacementRect = { x: baseX, y: newY, w: ANSWER_CARD_WIDTH, h: height };
  let cursorId: string | null = null;
  let cursorMoved = false;
  let cursorIsNew = true;
  let previousOriginal = last;
  const byId = new Map(others.map((node) => [node.id, node]));
  for (const node of after) {
    const gap = originalGap(previousOriginal, node);
    previousOriginal = node;
    const nodeRect = rectOf(node);
    const cursorNode = cursorId === null ? null : (byId.get(cursorId) ?? null);
    const ignoreOriginal = cursorNode !== null && placementOverlaps(nodeRect, rectOf(cursorNode));
    const overlaps = placementOverlaps(nodeRect, cursorRect);
    if (isPushableNode(node)) {
      laterPushable.delete(node.id);
      if (overlaps && !ignoreOriginal) {
        const startY = Math.round(cursorRect.y + cursorRect.h + gap);
        const y = resolvePushedY(node, startY, others, laterPushable);
        moves.set(node.id, y);
        const effective: PlacementRect = { x: node.x, y, w: node.width, h: node.height };
        if (effective.y + effective.h >= cursorRect.y + cursorRect.h) {
          cursorRect = effective;
          cursorId = node.id;
          cursorMoved = true;
          cursorIsNew = false;
        }
      } else {
        const bottom = node.y + node.height;
        if (bottom > cursorRect.y + cursorRect.h) {
          cursorRect = nodeRect;
          cursorId = node.id;
          cursorMoved = false;
          cursorIsNew = false;
        }
      }
      continue;
    }
    if (overlaps && !ignoreOriginal) {
      if (cursorIsNew) {
        return { restartY: Math.round(node.y + node.height + ANSWER_GAP_DOWN), moves: new Map() };
      }
      if (cursorId !== null && cursorMoved && cursorNode !== null) {
        const crossed = Math.round(node.y + node.height + ANSWER_GAP_DOWN);
        const resolved = resolvePushedY(cursorNode, crossed, others, laterPushable);
        moves.set(cursorId, resolved);
        cursorRect = { x: cursorRect.x, y: resolved, w: cursorRect.w, h: cursorRect.h };
      }
    }
    const bottom = node.y + node.height;
    if (bottom > cursorRect.y + cursorRect.h) {
      cursorRect = nodeRect;
      cursorId = node.id;
      cursorMoved = false;
      cursorIsNew = false;
    }
  }
  return { restartY: null, moves };
}

function placementBelowLast(
  nodes: readonly CanvasDocNode[],
  asked: CanvasDocNode,
  last: CanvasDocNode,
  height: number,
): AnswerPlacement {
  const others = nodes.filter((node) => node.id !== asked.id);
  const baseX = Math.round(last.x);
  const startY = Math.round(last.y + last.height + ANSWER_GAP_DOWN);
  const maxAttempts = Math.max(1, nodes.length) + 1;
  let newY = startY;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const computed = computeBelowColumn(others, last, baseX, newY, height);
    if (computed.restartY !== null) {
      newY = computed.restartY;
      continue;
    }
    const newRect = answerRect(baseX, newY, height);
    const blockers = others.filter((node) => {
      const y = computed.moves.get(node.id) ?? node.y;
      return placementOverlaps(newRect, { x: node.x, y, w: node.width, h: node.height });
    });
    if (blockers.length > 0) {
      let bottom = Number.NEGATIVE_INFINITY;
      for (const blocker of blockers) {
        const y = computed.moves.get(blocker.id) ?? blocker.y;
        bottom = Math.max(bottom, y + blocker.height);
      }
      newY = Math.round(bottom + ANSWER_GAP_DOWN);
      continue;
    }
    return {
      x: baseX,
      y: newY,
      width: ANSWER_CARD_WIDTH,
      height,
      moves: [...computed.moves.entries()].map(([id, y]) => ({ id, y })),
    };
  }
  let bottom = Number.NEGATIVE_INFINITY;
  for (const node of others) bottom = Math.max(bottom, node.y + node.height);
  const finalY = Number.isFinite(bottom) ? Math.round(bottom + ANSWER_GAP_DOWN) : startY;
  return { x: baseX, y: finalY, width: ANSWER_CARD_WIDTH, height, moves: [] };
}

function placeBelowObstacles(
  startX: number,
  startY: number,
  height: number,
  obstacles: readonly PlacementRect[],
): { x: number; y: number } {
  let y = Math.round(startY);
  for (let attempt = 0; attempt <= obstacles.length; attempt += 1) {
    const rect = answerRect(startX, y, height);
    const blockers = obstacles.filter((obstacle) => placementOverlaps(rect, obstacle));
    if (blockers.length === 0) return { x: Math.round(startX), y };
    let bottom = Number.NEGATIVE_INFINITY;
    for (const blocker of blockers) bottom = Math.max(bottom, blocker.y + blocker.h);
    y = Math.round(bottom + ANSWER_GAP_DOWN);
  }
  let bottom = Number.NEGATIVE_INFINITY;
  for (const obstacle of obstacles) bottom = Math.max(bottom, obstacle.y + obstacle.h);
  return {
    x: Math.round(startX),
    y: Number.isFinite(bottom) ? Math.round(bottom + ANSWER_GAP_DOWN) : y,
  };
}

function insertionPlacement(
  nodes: readonly CanvasDocNode[],
  asked: CanvasDocNode,
  height: number,
): AnswerPlacement {
  const right = asked.x + asked.width;
  const startX = right + ANSWER_GAP_RIGHT;
  const start = answerRect(startX, asked.y, height);
  const obstacles = nodes.filter((node) => node.id !== asked.id);
  const obstacleRects = obstacles.map(rectOf);
  if (!collides(start, obstacleRects)) {
    return { x: start.x, y: start.y, width: ANSWER_CARD_WIDTH, height, moves: [] };
  }
  const movable = obstacles.filter((node) => node.x >= right);
  if (movable.length === 0) {
    const point = placeBelowObstacles(startX, asked.y, height, obstacleRects);
    return { x: point.x, y: point.y, width: ANSWER_CARD_WIDTH, height, moves: [] };
  }
  let nearestLeft = Number.POSITIVE_INFINITY;
  for (const node of movable) nearestLeft = Math.min(nearestLeft, node.x);
  const existingGap = nearestLeft - right;
  const shift = ANSWER_CARD_WIDTH + ANSWER_GAP_RIGHT + ANSWER_COLUMN_GAP - existingGap;
  const movedById = new Map<string, number>();
  if (shift > 0) {
    for (const node of movable) movedById.set(node.id, Math.round(node.x + shift));
  }
  const moves: AnswerPlacementMove[] = [...movedById.entries()].map(([id, x]) => ({ id, x }));
  const nonMovable = obstacles.filter((node) => !movedById.has(node.id)).map(rectOf);
  const movedRects = obstacles
    .filter((node) => movedById.has(node.id))
    .map((node) => ({ x: movedById.get(node.id) ?? node.x, y: node.y, w: node.width, h: node.height }));
  if (movedRects.some((rect) => collides(rect, nonMovable))) {
    const point = placeBelowObstacles(startX, asked.y, height, obstacleRects);
    return { x: point.x, y: point.y, width: ANSWER_CARD_WIDTH, height, moves: [] };
  }
  const after = obstacles.map((node) => {
    const movedX = movedById.get(node.id);
    return { x: movedX ?? node.x, y: node.y, w: node.width, h: node.height };
  });
  if (!collides(start, after)) {
    return { x: start.x, y: start.y, width: ANSWER_CARD_WIDTH, height, moves };
  }
  return { ...placeBelowObstacles(startX, asked.y, height, after), width: ANSWER_CARD_WIDTH, height, moves };
}

export function placeAnswerCard(input: AnswerPlacementInput): AnswerPlacement {
  const height = Math.round(input.height);
  if (input.askedId === null) return bottomPlacement(input.nodes, height);
  const asked = input.nodes.find((node) => node.id === input.askedId);
  if (asked === undefined) return bottomPlacement(input.nodes, height);
  const answers = existingAnswers(input.nodes, asked.id);
  const last = answers[answers.length - 1];
  if (asked.xuegen.kind === "answer") {
    return placementBelowLast(input.nodes, asked, last ?? asked, height);
  }
  if (last !== undefined) return placementBelowLast(input.nodes, asked, last, height);
  return insertionPlacement(input.nodes, asked, height);
}
