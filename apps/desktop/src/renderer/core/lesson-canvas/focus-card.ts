import type { CanvasRect, CanvasView } from "./viewport.js";

export interface FocusCard {
  n: number;
  rect: CanvasRect;
}

export interface FocusArea {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface FocusCardInput {
  selected: number | null;
  current: number | null;
  cards: readonly FocusCard[];
  view: CanvasView;
  area: FocusArea;
}

interface ScreenBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function screenBox(rect: CanvasRect, view: CanvasView): ScreenBox {
  return {
    left: rect.x * view.scale + view.x,
    top: rect.y * view.scale + view.y,
    right: (rect.x + rect.w) * view.scale + view.x,
    bottom: (rect.y + rect.h) * view.scale + view.y,
  };
}

function overlap(box: ScreenBox, area: FocusArea): number {
  const width = Math.min(box.right, area.right) - Math.max(box.left, area.left);
  const height = Math.min(box.bottom, area.bottom) - Math.max(box.top, area.top);
  return width > 0 && height > 0 ? width * height : 0;
}

function inside(box: ScreenBox, area: FocusArea): boolean {
  return (
    box.left >= area.left &&
    box.right <= area.right &&
    box.top >= area.top &&
    box.bottom <= area.bottom
  );
}

export function focusCardN({ selected, current, cards, view, area }: FocusCardInput): number | null {
  const boxes = new Map<number, ScreenBox>();
  for (const card of cards) boxes.set(card.n, screenBox(card.rect, view));
  if (selected !== null) {
    const box = boxes.get(selected);
    if (box !== undefined && overlap(box, area) > 0) return selected;
  }
  if (current !== null) {
    const box = boxes.get(current);
    if (box !== undefined && inside(box, area)) return current;
  }
  let best: number | null = null;
  let bestArea = 0;
  let bestTop = Number.POSITIVE_INFINITY;
  for (const card of cards) {
    const box = boxes.get(card.n);
    if (box === undefined) continue;
    const visible = overlap(box, area);
    if (visible <= 0) continue;
    if (visible > bestArea || (visible === bestArea && box.top < bestTop)) {
      best = card.n;
      bestArea = visible;
      bestTop = box.top;
    }
  }
  return best ?? current;
}
