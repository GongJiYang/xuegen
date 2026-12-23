import type { CanvasPoint } from "@shared/lesson-canvas.js";
import { findEmptyPoint, type PlacementRect } from "@shared/canvas-placement.js";
import { MATERIAL_HEIGHT_MAX, MATERIAL_WIDTH } from "@shared/material.js";

export type { PlacementRect };

const MATERIAL_SIZE = { w: MATERIAL_WIDTH, h: MATERIAL_HEIGHT_MAX };

export function findMaterialPoint(start: CanvasPoint, obstacles: readonly PlacementRect[]): CanvasPoint {
  return findEmptyPoint(start, MATERIAL_SIZE, obstacles);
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
