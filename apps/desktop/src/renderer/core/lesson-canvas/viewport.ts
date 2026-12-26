import type { CanvasPoint } from "@shared/lesson-canvas.js";

export interface CanvasView {
  x: number;
  y: number;
  scale: number;
}

export interface CanvasRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CanvasSize {
  w: number;
  h: number;
}

export interface CanvasInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const REVEAL_INSETS: CanvasInsets = { top: 64, right: 24, bottom: 140, left: 24 };
export const CANVAS_PAGE_FIT_INSETS: CanvasInsets = { top: 72, right: 32, bottom: 120, left: 32 };
export const CANVAS_PAGE_TOP_INSET = 56;
export const CANVAS_PAGE_SIDE_INSET = 24;
export const CANVAS_PAGE_ASK_GAP = 16;
export const CANVAS_PAGE_ASK_BOTTOM = 16;

export const SCALE_MIN = 0.3;
export const CANVAS_PAGE_SCALE_MIN = 0.1;
export const SCALE_MAX = 1.6;

function clampScale(scale: number, minScale: number): number {
  return Math.min(SCALE_MAX, Math.max(minScale, scale));
}

export function toWorld(view: CanvasView, screen: CanvasPoint): CanvasPoint {
  return {
    x: (screen.x - view.x) / view.scale,
    y: (screen.y - view.y) / view.scale,
  };
}

export function zoomAt(
  view: CanvasView,
  factor: number,
  screen: CanvasPoint,
  minScale = SCALE_MIN,
): CanvasView {
  const scale = clampScale(view.scale * factor, minScale);
  const world = toWorld(view, screen);
  return {
    x: screen.x - world.x * scale,
    y: screen.y - world.y * scale,
    scale,
  };
}

export function panBy(view: CanvasView, dx: number, dy: number): CanvasView {
  return { x: view.x + dx, y: view.y + dy, scale: view.scale };
}

export function centerShift(
  previousWidth: number,
  previousInset: number,
  nextWidth: number,
  nextInset: number,
): number {
  const previousCenter = previousInset + (previousWidth - previousInset) / 2;
  const nextCenter = nextInset + (nextWidth - nextInset) / 2;
  return nextCenter - previousCenter;
}

export function focusCardAt100(rect: CanvasRect, viewport: CanvasSize, top = 64): CanvasView {
  return {
    x: viewport.w / 2 - (rect.x + rect.w / 2),
    y: top - rect.y,
    scale: 1,
  };
}

export function focusOn(
  view: CanvasView,
  rect: CanvasRect,
  viewport: CanvasSize,
  topPad = 60,
  inset = 0,
): CanvasView {
  const scale = view.scale < 0.7 ? 0.9 : view.scale;
  const x = inset + (viewport.w - inset) / 2 - (rect.x + rect.w / 2) * scale;
  const y =
    rect.h * scale > viewport.h - 140
      ? topPad - rect.y * scale
      : viewport.h / 2 - (rect.y + rect.h / 2) * scale;
  return { x, y, scale };
}

function revealAxis(
  start: number,
  size: number,
  viewportSize: number,
  insetStart: number,
  insetEnd: number,
): number {
  const available = viewportSize - insetStart - insetEnd;
  if (size > available) return insetStart - start;
  if (start < insetStart) return insetStart - start;
  if (start + size > insetStart + available) return insetStart + available - size - start;
  return 0;
}

export function reveal(
  view: CanvasView,
  rect: CanvasRect,
  viewport: CanvasSize,
  insets: CanvasInsets = REVEAL_INSETS,
  inset = 0,
): CanvasView {
  const left = rect.x * view.scale + view.x;
  const top = rect.y * view.scale + view.y;
  const dx = revealAxis(left, rect.w * view.scale, viewport.w, insets.left + inset, insets.right);
  const dy = revealAxis(top, rect.h * view.scale, viewport.h, insets.top, insets.bottom);
  if (dx === 0 && dy === 0) return view;
  return { x: view.x + dx, y: view.y + dy, scale: view.scale };
}

export function canvasPageVisibleInsets(askBoxHeight: number): CanvasInsets {
  return {
    top: CANVAS_PAGE_TOP_INSET,
    right: CANVAS_PAGE_SIDE_INSET,
    bottom: Math.max(0, askBoxHeight) + CANVAS_PAGE_ASK_BOTTOM + CANVAS_PAGE_ASK_GAP,
    left: CANVAS_PAGE_SIDE_INSET,
  };
}

export function revealVertical(
  view: CanvasView,
  rect: CanvasRect,
  viewport: CanvasSize,
  insets: CanvasInsets,
): CanvasView {
  const top = rect.y * view.scale + view.y;
  const dy = revealAxis(top, rect.h * view.scale, viewport.h, insets.top, insets.bottom);
  if (dy === 0) return view;
  return { x: view.x, y: view.y + dy, scale: view.scale };
}

export function boundsOf(rects: readonly CanvasRect[]): CanvasRect | null {
  if (rects.length === 0) return null;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const rect of rects) {
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.w);
    maxY = Math.max(maxY, rect.y + rect.h);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function fitAll(
  rects: readonly CanvasRect[],
  viewport: CanvasSize,
  pad = 40,
  minScale = SCALE_MIN,
  inset = 0,
): CanvasView {
  const bounds = boundsOf(rects);
  if (bounds === null) return { x: 0, y: 0, scale: 1 };
  const availableW = viewport.w - inset - pad * 2;
  const widthRatio = bounds.w > 0 ? availableW / bounds.w : Infinity;
  const heightRatio = bounds.h > 0 ? (viewport.h - pad * 2) / bounds.h : Infinity;
  const scale = Math.min(1, Math.max(minScale, Math.min(widthRatio, heightRatio)));
  return {
    x: inset + pad + (availableW - bounds.w * scale) / 2 - bounds.x * scale,
    y: pad - bounds.y * scale,
    scale,
  };
}

export function fitAllIn(
  rects: readonly CanvasRect[],
  viewport: CanvasSize,
  insets: CanvasInsets,
  minScale = SCALE_MIN,
): CanvasView {
  const bounds = boundsOf(rects);
  if (bounds === null) return { x: 0, y: 0, scale: 1 };
  const availableW = viewport.w - insets.left - insets.right;
  const availableH = viewport.h - insets.top - insets.bottom;
  const widthRatio = bounds.w > 0 ? availableW / bounds.w : Infinity;
  const heightRatio = bounds.h > 0 ? availableH / bounds.h : Infinity;
  const scale = Math.min(1, Math.max(minScale, Math.min(widthRatio, heightRatio)));
  return {
    x: insets.left + (availableW - bounds.w * scale) / 2 - bounds.x * scale,
    y: insets.top + (availableH - bounds.h * scale) / 2 - bounds.y * scale,
    scale,
  };
}

export function fitCard(
  cardWidth: number,
  cardLeft: number,
  inset: number,
  viewport: CanvasSize,
): CanvasView {
  const scale = cardWidth > 0 ? Math.min(1, Math.max(0, (viewport.w - inset - 48) / cardWidth)) : 1;
  const free = Math.max(0, viewport.w - inset - cardWidth * scale);
  const x = inset + free / 2 - cardLeft * scale;
  return { x, y: 0, scale };
}
