import type { CanvasListItem } from "@shared/canvas-doc.js";
import { compareText } from "@shared/text-order.js";

export const CANVAS_CURRENT_KEY = "xuegen.canvas.current";

export function readCurrentCanvasId(): string | null {
  try {
    const value = window.localStorage.getItem(CANVAS_CURRENT_KEY);
    return value === null || value === "" ? null : value;
  } catch {
    return null;
  }
}

export function writeCurrentCanvasId(id: string | null): void {
  try {
    if (id === null) window.localStorage.removeItem(CANVAS_CURRENT_KEY);
    else window.localStorage.setItem(CANVAS_CURRENT_KEY, id);
  } catch {
    return;
  }
}

export function recentCanvasId(items: readonly CanvasListItem[]): string | null {
  if (items.length === 0) return null;
  const sorted = [...items].sort((left, right) => {
    const leftTime = Date.parse(typeof left.worked === "string" ? left.worked : left.updated);
    const rightTime = Date.parse(typeof right.worked === "string" ? right.worked : right.updated);
    const a = Number.isNaN(leftTime) ? 0 : leftTime;
    const b = Number.isNaN(rightTime) ? 0 : rightTime;
    if (a !== b) return b - a;
    return compareText(left.id, right.id);
  });
  return sorted[0]?.id ?? null;
}

export function resolveCurrentCanvasId(items: readonly CanvasListItem[]): string | null {
  const stored = readCurrentCanvasId();
  if (stored !== null && items.some((item) => item.id === stored)) return stored;
  return recentCanvasId(items);
}
