export interface PlacementRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PlacementPoint {
  x: number;
  y: number;
}

export interface PlacementSize {
  w: number;
  h: number;
}

export interface PlacementOptions {
  perRow?: number;
  maxTries?: number;
  gapX?: number;
  gapY?: number;
}

const DEFAULT_PER_ROW = 4;
const DEFAULT_MAX_TRIES = 40;
const DEFAULT_GAP_X = 24;
const DEFAULT_GAP_Y = 80;

export function placementOverlaps(left: PlacementRect, right: PlacementRect): boolean {
  return (
    left.x < right.x + right.w &&
    left.x + left.w > right.x &&
    left.y < right.y + right.h &&
    left.y + left.h > right.y
  );
}

export function findEmptyPoint(
  start: PlacementPoint,
  size: PlacementSize,
  obstacles: readonly PlacementRect[],
  options: PlacementOptions = {},
): PlacementPoint {
  const perRow = options.perRow ?? DEFAULT_PER_ROW;
  const maxTries = options.maxTries ?? DEFAULT_MAX_TRIES;
  const stepX = size.w + (options.gapX ?? DEFAULT_GAP_X);
  const stepY = size.h + (options.gapY ?? DEFAULT_GAP_Y);
  let last = { x: Math.round(start.x), y: Math.round(start.y) };
  for (let attempt = 0; attempt <= maxTries; attempt += 1) {
    const row = Math.floor(attempt / perRow);
    const column = attempt % perRow;
    const candidate: PlacementRect = {
      x: Math.round(start.x + column * stepX),
      y: Math.round(start.y + row * stepY),
      w: size.w,
      h: size.h,
    };
    last = { x: candidate.x, y: candidate.y };
    if (!obstacles.some((rect) => placementOverlaps(candidate, rect))) return last;
  }
  return last;
}
