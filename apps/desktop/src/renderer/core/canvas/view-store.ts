import type { CanvasView } from "../lesson-canvas/viewport.js";

export function canvasViewKey(id: string): string {
  return `xuegen.canvas.view.${id}`;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function readCanvasView(id: string): CanvasView | null {
  try {
    const raw = window.localStorage.getItem(canvasViewKey(id));
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    if (!isFiniteNumber(record.x) || !isFiniteNumber(record.y)) return null;
    if (!isFiniteNumber(record.scale) || record.scale <= 0) return null;
    return { x: record.x, y: record.y, scale: record.scale };
  } catch {
    return null;
  }
}

export function writeCanvasView(id: string, view: CanvasView): void {
  try {
    window.localStorage.setItem(canvasViewKey(id), JSON.stringify(view));
  } catch {
    return;
  }
}
