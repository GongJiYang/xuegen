import { findEmptyPoint, placementOverlaps, type PlacementRect } from "./canvas-placement.js";
import { ANSWER_CARD_WIDTH } from "./canvas-ask.js";
import type { CanvasDocNode } from "./canvas-doc.js";

export const ANSWER_GAP_RIGHT = 48;
export const ANSWER_GAP_DOWN = 32;
export const ANSWER_COLUMN_GAP = 48;
export const ANSWER_CANVAS_GAP = 48;

export interface AnswerPlacementMove {
  id: string;
  x: number;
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

function placementBelowLast(
  nodes: readonly CanvasDocNode[],
  asked: CanvasDocNode,
  last: CanvasDocNode,
  height: number,
): AnswerPlacement {
  const start = answerRect(last.x, last.y + last.height + ANSWER_GAP_DOWN, height);
  const obstacles = nodes.filter((node) => node.id !== asked.id).map(rectOf);
  if (!collides(start, obstacles)) {
    return { x: start.x, y: start.y, width: ANSWER_CARD_WIDTH, height, moves: [] };
  }
  const point = findEmptyPoint({ x: start.x, y: start.y }, { w: ANSWER_CARD_WIDTH, h: height }, obstacles);
  return { x: point.x, y: point.y, width: ANSWER_CARD_WIDTH, height, moves: [] };
}

function insertionPlacement(
  nodes: readonly CanvasDocNode[],
  asked: CanvasDocNode,
  height: number,
): AnswerPlacement {
  const right = asked.x + asked.width;
  const startX = right + ANSWER_GAP_RIGHT;
  const start = answerRect(startX, asked.y, height);
  const obstacles = nodes.filter((node) => node.id !== asked.id).map(rectOf);
  if (!collides(start, obstacles)) {
    return { x: start.x, y: start.y, width: ANSWER_CARD_WIDTH, height, moves: [] };
  }
  const movable = nodes.filter((node) => node.id !== asked.id && node.x >= right);
  if (movable.length === 0) {
    const point = findEmptyPoint({ x: start.x, y: start.y }, { w: ANSWER_CARD_WIDTH, h: height }, obstacles);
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
  const nonMovable = nodes
    .filter((node) => node.id !== asked.id && !movedById.has(node.id))
    .map(rectOf);
  const movedRects = nodes
    .filter((node) => node.id !== asked.id && movedById.has(node.id))
    .map((node) => ({ x: movedById.get(node.id) ?? node.x, y: node.y, w: node.width, h: node.height }));
  if (movedRects.some((rect) => collides(rect, nonMovable))) {
    const point = findEmptyPoint({ x: start.x, y: start.y }, { w: ANSWER_CARD_WIDTH, h: height }, obstacles);
    return { x: point.x, y: point.y, width: ANSWER_CARD_WIDTH, height, moves: [] };
  }
  const after = nodes
    .filter((node) => node.id !== asked.id)
    .map((node) => {
      const movedX = movedById.get(node.id);
      return { x: movedX ?? node.x, y: node.y, w: node.width, h: node.height };
    });
  if (!collides(start, after)) {
    return { x: start.x, y: start.y, width: ANSWER_CARD_WIDTH, height, moves };
  }
  const point = findEmptyPoint({ x: start.x, y: start.y }, { w: ANSWER_CARD_WIDTH, h: height }, after);
  return { x: point.x, y: point.y, width: ANSWER_CARD_WIDTH, height, moves };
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
