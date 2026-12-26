export interface PlaceRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PlaceSize {
  w: number;
  h: number;
}

export type NodeToolWhere = "above" | "below" | "top";

export interface NodeToolPlacement {
  left: number;
  top: number;
  where: NodeToolWhere;
}

export interface NodeToolPlaceInput {
  card: PlaceRect;
  tool: PlaceSize;
  canvas: PlaceSize;
  visible: PlaceRect;
  topRow: readonly PlaceRect[];
  belowAvoid?: readonly PlaceRect[];
}

export interface LinkToolPlaceInput {
  mid: { x: number; y: number };
  tool: PlaceSize;
  canvas: PlaceSize;
  visible: PlaceRect;
  topRow: readonly PlaceRect[];
  belowAvoid?: readonly PlaceRect[];
}

const GAP = 8;
const MARGIN = 8;
const MIN_VISIBLE_WIDTH = 120;
const MIN_VISIBLE_HEIGHT = 60;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function clearOf(rect: PlaceRect, obstacles: readonly PlaceRect[]): boolean {
  for (const obstacle of obstacles) {
    if (
      rect.left - GAP < obstacle.right &&
      rect.right + GAP > obstacle.left &&
      rect.top - GAP < obstacle.bottom &&
      rect.bottom + GAP > obstacle.top
    ) {
      return false;
    }
  }
  return true;
}

function inCanvas(rect: PlaceRect, canvas: PlaceSize): boolean {
  return (
    rect.left >= MARGIN &&
    rect.top >= MARGIN &&
    rect.right <= canvas.w - MARGIN &&
    rect.bottom <= canvas.h - MARGIN
  );
}

function placeAround(input: {
  topEdge: number;
  bottomEdge: number;
  center: number;
  tool: PlaceSize;
  canvas: PlaceSize;
  visible: PlaceRect;
  topRow: readonly PlaceRect[];
  belowAvoid: readonly PlaceRect[];
}): NodeToolPlacement {
  const { topEdge, bottomEdge, center, tool, canvas, visible, topRow, belowAvoid } = input;
  const left = clamp(center - tool.w / 2, MARGIN, canvas.w - MARGIN - tool.w);
  const above: PlaceRect = {
    left,
    top: topEdge - GAP - tool.h,
    right: left + tool.w,
    bottom: topEdge - GAP,
  };
  if (inCanvas(above, canvas) && clearOf(above, topRow)) {
    return { left, top: above.top, where: "above" };
  }
  const belowTop = bottomEdge + GAP;
  const below: PlaceRect = {
    left,
    top: belowTop,
    right: left + tool.w,
    bottom: belowTop + tool.h,
  };
  if (
    inCanvas(below, canvas) &&
    below.bottom <= visible.bottom &&
    clearOf(below, topRow) &&
    clearOf(below, belowAvoid)
  ) {
    return { left, top: belowTop, where: "below" };
  }
  const fallback = clamp(
    visible.top + GAP,
    MARGIN,
    canvas.h - MARGIN - tool.h,
  );
  return { left, top: fallback, where: "top" };
}

export function placeNodeTool(input: NodeToolPlaceInput): NodeToolPlacement | null {
  const { card, tool, canvas, visible, topRow } = input;
  const exposedLeft = Math.max(card.left, visible.left);
  const exposedTop = Math.max(card.top, visible.top);
  const exposedRight = Math.min(card.right, visible.right);
  const exposedBottom = Math.min(card.bottom, visible.bottom);
  if (
    exposedRight - exposedLeft < MIN_VISIBLE_WIDTH ||
    exposedBottom - exposedTop < MIN_VISIBLE_HEIGHT
  ) {
    return null;
  }
  return placeAround({
    topEdge: card.top,
    bottomEdge: card.bottom,
    center: (exposedLeft + exposedRight) / 2,
    tool,
    canvas,
    visible,
    topRow,
    belowAvoid: input.belowAvoid ?? [],
  });
}

export function placeLinkTool(input: LinkToolPlaceInput): NodeToolPlacement | null {
  const { mid, tool, canvas, visible, topRow } = input;
  if (
    mid.x < visible.left ||
    mid.x > visible.right ||
    mid.y < visible.top ||
    mid.y > visible.bottom
  ) {
    return null;
  }
  return placeAround({
    topEdge: mid.y,
    bottomEdge: mid.y,
    center: mid.x,
    tool,
    canvas,
    visible,
    topRow,
    belowAvoid: input.belowAvoid ?? [],
  });
}

export interface TopRowDropInput {
  anchor: { left: number; top: number };
  tool: PlaceSize;
  topRow: readonly PlaceRect[];
}

export function dropBelowTopRow(input: TopRowDropInput): number | null {
  const { anchor, tool, topRow } = input;
  if (topRow.length === 0 || tool.w <= 0 || tool.h <= 0) return null;
  const left = anchor.left - tool.w / 2;
  const right = anchor.left + tool.w / 2;
  const bottom = anchor.top - GAP;
  const top = bottom - tool.h;
  let rowBottom: number | null = null;
  for (const obstacle of topRow) {
    if (
      left < obstacle.right &&
      right > obstacle.left &&
      top < obstacle.bottom &&
      bottom > obstacle.top
    ) {
      rowBottom = rowBottom === null ? obstacle.bottom : Math.max(rowBottom, obstacle.bottom);
    }
  }
  return rowBottom === null ? null : rowBottom + GAP;
}

export const nodeToolPlace = placeNodeTool;
export const linkToolPlace = placeLinkTool;
