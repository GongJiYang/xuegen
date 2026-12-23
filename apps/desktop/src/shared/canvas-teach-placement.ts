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

export interface TeachCardPlacementInput {
  material: TeachMaterialRect;
  previous: PlacementRect | null;
  sectionHasCards: boolean;
  materialCards: readonly PlacementRect[];
  obstacles: readonly PlacementRect[];
  card: TeachCard;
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

function firstColumnPoint(input: TeachCardPlacementInput): { x: number; y: number } {
  if (input.materialCards.length === 0) {
    return {
      x: input.material.x + input.material.width + CARD_GAP_X,
      y: input.material.y,
    };
  }
  let right = -Infinity;
  for (const rect of input.materialCards) right = Math.max(right, rect.x + rect.w);
  return { x: right + CARD_GAP_X, y: input.material.y };
}

export function placeTeachCard(input: TeachCardPlacementInput): TeachCardPlacement {
  const height = estimateTeachCardHeight(input.card);
  const computed =
    input.previous !== null
      ? {
          x: input.previous.x,
          y: input.previous.y + input.previous.h + CARD_GAP_Y,
        }
      : firstColumnPoint(input);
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
