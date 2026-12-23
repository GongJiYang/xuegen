import type { CanvasPoint } from "@shared/lesson-canvas.js";
import { MATERIAL_HEIGHT_MAX, MATERIAL_WIDTH } from "@shared/material.js";

export interface PlacementRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const STEP = MATERIAL_WIDTH + 24;
const ROW_STEP = 560;
const PER_ROW = 4;
const MAX_TRIES = 40;

function overlaps(left: PlacementRect, right: PlacementRect): boolean {
  return (
    left.x < right.x + right.w &&
    left.x + left.w > right.x &&
    left.y < right.y + right.h &&
    left.y + left.h > right.y
  );
}

export function placeMaterialPoints(
  start: CanvasPoint,
  count: number,
  obstacles: readonly PlacementRect[],
): CanvasPoint[] {
  const occupied: PlacementRect[] = [...obstacles];
  const points: CanvasPoint[] = [];
  for (let index = 0; index < count; index += 1) {
    const row = Math.floor(index / PER_ROW);
    const column = index % PER_ROW;
    let x = start.x + column * STEP;
    const y = start.y + row * ROW_STEP;
    for (let attempt = 0; attempt <= MAX_TRIES; attempt += 1) {
      const candidate: PlacementRect = { x, y, w: MATERIAL_WIDTH, h: MATERIAL_HEIGHT_MAX };
      if (!occupied.some((rect) => overlaps(candidate, rect))) break;
      if (attempt === MAX_TRIES) break;
      x += STEP;
    }
    const point = { x: Math.round(x), y: Math.round(y) };
    const rect: PlacementRect = { x: point.x, y: point.y, w: MATERIAL_WIDTH, h: MATERIAL_HEIGHT_MAX };
    occupied.push(rect);
    points.push(point);
  }
  return points;
}
