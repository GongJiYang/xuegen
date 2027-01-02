import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasView } from "../lesson-canvas/viewport.js";

export interface CanvasBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface BoxCardRect extends CanvasBox {
  id: string;
}

export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function boxBetween(start: CanvasPoint, end: CanvasPoint): CanvasBox {
  return {
    left: Math.min(start.x, end.x),
    top: Math.min(start.y, end.y),
    right: Math.max(start.x, end.x),
    bottom: Math.max(start.y, end.y),
  };
}

export function boxHitsCard(box: CanvasBox, card: CanvasBox): boolean {
  return (
    box.left <= card.right &&
    box.right >= card.left &&
    box.top <= card.bottom &&
    box.bottom >= card.top
  );
}

export function hitCardIds(box: CanvasBox, cards: readonly BoxCardRect[]): string[] {
  const ids: string[] = [];
  for (const card of cards) {
    if (boxHitsCard(box, card)) ids.push(card.id);
  }
  return ids;
}

export function mergeBoxSelection(original: readonly string[], hits: readonly string[]): string[] {
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const id of original) {
    if (seen.has(id)) continue;
    seen.add(id);
    merged.push(id);
  }
  for (const id of hits) {
    if (seen.has(id)) continue;
    seen.add(id);
    merged.push(id);
  }
  return merged;
}

export function screenRectToCanvas(rect: ScreenRect, origin: CanvasPoint, view: CanvasView): CanvasBox {
  return {
    left: (rect.left - origin.x - view.x) / view.scale,
    top: (rect.top - origin.y - view.y) / view.scale,
    right: (rect.right - origin.x - view.x) / view.scale,
    bottom: (rect.bottom - origin.y - view.y) / view.scale,
  };
}

export function canvasBoxToScreen(box: CanvasBox, origin: CanvasPoint, view: CanvasView): ScreenRect {
  return {
    left: origin.x + view.x + box.left * view.scale,
    top: origin.y + view.y + box.top * view.scale,
    right: origin.x + view.x + box.right * view.scale,
    bottom: origin.y + view.y + box.bottom * view.scale,
  };
}
