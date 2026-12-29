import { findEmptyPoint, placementOverlaps, type PlacementRect } from "./canvas-placement.js";
import { TEACH_CARD_WIDTH, type TeachCard } from "./canvas-teach.js";

const CHARS_PER_LINE = 30;
const LINE_HEIGHT = 22;
const PARAGRAPH_GAP = 8;
const HEAD_TAIL = 120;
const CARD_GAP_X = 96;
const CARD_GAP_Y = 48;

export interface TeachMaterialRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TeachCardRect extends PlacementRect {
  moved?: boolean;
}

export interface TeachStartPoint {
  x: number;
  y: number;
}

export interface TeachCardPlacementInput {
  material?: TeachMaterialRect | null;
  start?: TeachStartPoint | null;
  previous: PlacementRect | null;
  sectionHasCards: boolean;
  materialCards: readonly PlacementRect[];
  obstacles: readonly PlacementRect[];
  card: TeachCard;
  sectionCards?: readonly TeachCardRect[];
  answerCards?: readonly PlacementRect[];
  materialAnswerCards?: readonly PlacementRect[];
}

export interface TeachCardPlacement {
  x: number;
  y: number;
  height: number;
}

export function estimateTeachCardHeight(card: TeachCard): number {
  let lines = 0;
  for (const paragraph of card.paragraphs) {
    const length = [...paragraph].length;
    lines += Math.max(1, Math.ceil(length / CHARS_PER_LINE));
  }
  const gapCount = Math.max(0, card.paragraphs.length - 1);
  return HEAD_TAIL + lines * LINE_HEIGHT + gapCount * PARAGRAPH_GAP;
}

function rightOf(rects: readonly PlacementRect[]): number {
  let right = -Infinity;
  for (const rect of rects) right = Math.max(right, rect.x + rect.w);
  return right;
}

function firstColumnPoint(input: TeachCardPlacementInput): { x: number; y: number } {
  if (input.start !== null && input.start !== undefined) {
    return { x: input.start.x, y: input.start.y };
  }
  const all = [...input.materialCards, ...(input.materialAnswerCards ?? input.answerCards ?? [])];
  if (input.material === null || input.material === undefined) {
    const top = Math.min(...all.map((rect) => rect.y));
    return { x: rightOf(all) + CARD_GAP_X, y: Number.isFinite(top) ? top : 0 };
  }
  if (input.materialCards.length === 0) {
    return {
      x: input.material.x + input.material.width + CARD_GAP_X,
      y: input.material.y,
    };
  }
  return { x: rightOf(all) + CARD_GAP_X, y: input.material.y };
}

export function firstLessonCardPoint(obstacles: readonly PlacementRect[]): TeachStartPoint {
  if (obstacles.length === 0) return { x: 0, y: 0 };
  let right = Number.NEGATIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  for (const rect of obstacles) {
    right = Math.max(right, rect.x + rect.w);
    top = Math.min(top, rect.y);
  }
  return { x: right + CARD_GAP_X, y: top };
}

const CARDS_PER_COLUMN = 3;
const COLUMN_STEP = TEACH_CARD_WIDTH + CARD_GAP_X;

function fallbackAnchor(input: TeachCardPlacementInput, previous: PlacementRect): PlacementRect {
  const candidates = input.materialCards.filter((rect) => rect.y <= previous.y);
  if (candidates.length === 0) return previous;
  let best = candidates[0] ?? previous;
  for (const rect of candidates) {
    if (rect.y < best.y || (rect.y === best.y && rect.x < best.x)) best = rect;
  }
  return best;
}

function rulePoint(input: TeachCardPlacementInput): { x: number; y: number } {
  const n = input.card.n;
  const sectionCards = input.sectionCards;
  if (sectionCards !== undefined && sectionCards.length > 0) {
    const anchor = sectionCards[0];
    if (anchor === undefined) return firstColumnPoint(input);
    const column = Math.floor((n - 1) / CARDS_PER_COLUMN);
    const row = (n - 1) % CARDS_PER_COLUMN;
    const allRight = rightOf([...sectionCards, ...(input.answerCards ?? [])]);
    const columnStart = sectionCards[column * CARDS_PER_COLUMN];
    const x = column === 0 ? anchor.x : row === 0 ? allRight + CARD_GAP_X : (columnStart?.x ?? allRight + CARD_GAP_X);
    if (row === 0) return { x, y: anchor.y };
    const previousInColumn = sectionCards.slice(column * CARDS_PER_COLUMN, n - 1);
    let y = anchor.y;
    for (const rect of previousInColumn) y += rect.h + CARD_GAP_Y;
    return { x, y };
  }
  if (input.previous === null) return firstColumnPoint(input);
  const column = Math.floor((n - 1) / CARDS_PER_COLUMN);
  const row = (n - 1) % CARDS_PER_COLUMN;
  if (row === 0 && column > 0) {
    const anchor = fallbackAnchor(input, input.previous);
    const allRight = rightOf([...input.materialCards, ...(input.materialAnswerCards ?? input.answerCards ?? [])]);
    const x = Number.isFinite(allRight) ? allRight + CARD_GAP_X : anchor.x + column * COLUMN_STEP;
    return { x, y: anchor.y };
  }
  return { x: input.previous.x, y: input.previous.y + input.previous.h + CARD_GAP_Y };
}

export function placeTeachCard(input: TeachCardPlacementInput): TeachCardPlacement {
  const height = estimateTeachCardHeight(input.card);
  const computed = rulePoint(input);
  const rect: PlacementRect = {
    x: Math.round(computed.x),
    y: Math.round(computed.y),
    w: TEACH_CARD_WIDTH,
    h: height,
  };
  if (!input.obstacles.some((obstacle) => placementOverlaps(rect, obstacle))) {
    return { x: rect.x, y: rect.y, height };
  }
  const point = findEmptyPoint({ x: rect.x, y: rect.y }, { w: TEACH_CARD_WIDTH, h: height }, input.obstacles);
  return { x: point.x, y: point.y, height };
}
