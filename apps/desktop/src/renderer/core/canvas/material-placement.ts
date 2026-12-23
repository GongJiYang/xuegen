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

function candidateAt(start: CanvasPoint, attempt: number): PlacementRect {
  const row = Math.floor(attempt / PER_ROW);
  const column = attempt % PER_ROW;
  return {
    x: Math.round(start.x + column * STEP),
    y: Math.round(start.y + row * ROW_STEP),
    w: MATERIAL_WIDTH,
    h: MATERIAL_HEIGHT_MAX,
  };
}

export function findMaterialPoint(start: CanvasPoint, obstacles: readonly PlacementRect[]): CanvasPoint {
  let last = { x: Math.round(start.x), y: Math.round(start.y) };
  for (let attempt = 0; attempt <= MAX_TRIES; attempt += 1) {
    const candidate = candidateAt(start, attempt);
    last = { x: candidate.x, y: candidate.y };
    if (!obstacles.some((rect) => overlaps(candidate, rect))) return last;
  }
  return last;
}

export function placeMaterialPoints(
  start: CanvasPoint,
  count: number,
  obstacles: readonly PlacementRect[],
): CanvasPoint[] {
  const occupied: PlacementRect[] = [...obstacles];
  const points: CanvasPoint[] = [];
  for (let index = 0; index < count; index += 1) {
    const point = findMaterialPoint(start, occupied);
    occupied.push({ x: point.x, y: point.y, w: MATERIAL_WIDTH, h: MATERIAL_HEIGHT_MAX });
    points.push(point);
  }
  return points;
}
