import type { CanvasInsets, CanvasRect, CanvasView } from "../lesson-canvas/viewport.js";
import { edgeMidpoint, edgeSamples } from "../lesson-canvas/edges.js";

export interface WhyBadgeRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface WhyPoint {
  x: number;
  y: number;
}

export interface WhyAvoid {
  curve: readonly WhyPoint[];
  rects: readonly WhyBadgeRect[];
}

export type WhyAnchorTarget =
  | { mid: { x: number; y: number }; avoid?: WhyAvoid }
  | { badge: WhyBadgeRect };

export type WhyAnchorInput =
  | {
      mid: { x: number; y: number };
      size: { w: number; h: number };
      viewport: { w: number; h: number };
      insets: CanvasInsets;
      avoid?: WhyAvoid;
    }
  | {
      badge: WhyBadgeRect;
      size: { w: number; h: number };
      viewport: { w: number; h: number };
      insets: CanvasInsets;
    };

export interface WhyMidPlaceInput {
  mid: { x: number; y: number };
  size: { w: number; h: number };
  viewport: { w: number; h: number };
  insets: CanvasInsets;
  avoid: WhyAvoid;
  keep?: number;
}

export interface WhyMidPlacement {
  left: number;
  top: number;
  kind: number;
}

interface Candidate {
  kind: number;
  rect: WhyBadgeRect;
  hits: number;
  overlap: number;
  rectHit: boolean;
}

const GAP = 8;
const SAMPLE_COUNT = 25;
const LABEL_HEIGHT = 22;
const LABEL_CHAR_WIDTH = 12;
const LABEL_PADDING = 32;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function pointCollides(rect: WhyBadgeRect, point: WhyPoint): boolean {
  return (
    point.x > rect.left - GAP &&
    point.x < rect.right + GAP &&
    point.y > rect.top - GAP &&
    point.y < rect.bottom + GAP
  );
}

function rectCollides(rect: WhyBadgeRect, other: WhyBadgeRect): boolean {
  return (
    rect.left - GAP < other.right &&
    rect.right + GAP > other.left &&
    rect.top - GAP < other.bottom &&
    rect.bottom + GAP > other.top
  );
}

function overlapArea(rect: WhyBadgeRect, other: WhyBadgeRect): number {
  const width = Math.min(rect.right, other.right) - Math.max(rect.left, other.left);
  const height = Math.min(rect.bottom, other.bottom) - Math.max(rect.top, other.top);
  return width > 0 && height > 0 ? width * height : 0;
}

function verticalRange(
  avoid: WhyAvoid,
  left: number,
  right: number,
): { top: number; bottom: number } | null {
  let top = Number.POSITIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const point of avoid.curve) {
    if (point.x < left || point.x > right) continue;
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y);
  }
  for (const rect of avoid.rects) {
    if (rect.right < left || rect.left > right) continue;
    top = Math.min(top, rect.top);
    bottom = Math.max(bottom, rect.bottom);
  }
  if (!Number.isFinite(top)) return null;
  return { top, bottom };
}

function buildCandidate(
  kind: number,
  rawLeft: number,
  input: WhyMidPlaceInput,
  minLeft: number,
  maxLeft: number,
  minTop: number,
  maxTop: number,
): Candidate {
  const { size, mid, avoid } = input;
  const above = kind % 2 === 0;
  const left = clamp(rawLeft, minLeft, maxLeft);
  const right = left + size.w;
  const range = verticalRange(avoid, left, right);
  const rawTop = above
    ? (range === null ? mid.y - GAP : range.top - GAP) - size.h
    : range === null
      ? mid.y + GAP
      : range.bottom + GAP;
  const top = clamp(rawTop, minTop, maxTop);
  const rect: WhyBadgeRect = { left, top, right, bottom: top + size.h };
  let hits = 0;
  for (const point of avoid.curve) {
    if (pointCollides(rect, point)) hits += 1;
  }
  let overlap = 0;
  let rectHit = false;
  for (const other of avoid.rects) {
    if (rectCollides(rect, other)) rectHit = true;
    overlap += overlapArea(rect, other);
  }
  return { kind, rect, hits, overlap, rectHit };
}

function placementOf(candidate: Candidate, size: { w: number; h: number }): WhyMidPlacement {
  return {
    left: candidate.rect.left + size.w / 2,
    top: candidate.rect.top + size.h + GAP,
    kind: candidate.kind,
  };
}

function fallbackOf(candidates: readonly Candidate[], size: { w: number; h: number }): WhyMidPlacement {
  let best = candidates[0];
  if (best === undefined) {
    return { left: 0, top: 0, kind: 0 };
  }
  for (const candidate of candidates) {
    if (candidate.hits < best.hits) best = candidate;
    else if (candidate.hits === best.hits && candidate.overlap < best.overlap) best = candidate;
  }
  return placementOf(best, size);
}

export function whyMidPlace(input: WhyMidPlaceInput): WhyMidPlacement {
  const { mid, size, viewport, insets, avoid } = input;
  const minLeft = insets.left;
  const maxLeft = Math.max(minLeft, viewport.w - insets.right - size.w);
  const minTop = insets.top;
  const maxTop = Math.max(minTop, viewport.h - insets.bottom - size.h);
  const first = avoid.curve[0] ?? { x: mid.x, y: mid.y };
  const last = avoid.curve[avoid.curve.length - 1] ?? first;
  const gapLeft = Math.min(first.x, last.x);
  const gapRight = Math.max(first.x, last.x);
  const rawLefts = [
    mid.x - size.w / 2,
    mid.x - size.w / 2,
    gapLeft,
    gapLeft,
    gapRight - size.w,
    gapRight - size.w,
  ];
  const candidates = rawLefts.map((rawLeft, kind) =>
    buildCandidate(kind, rawLeft, input, minLeft, maxLeft, minTop, maxTop),
  );
  const kept = input.keep === undefined ? undefined : candidates[input.keep];
  if (kept !== undefined && kept.hits === 0 && !kept.rectHit) {
    return placementOf(kept, size);
  }
  const free = candidates.find((candidate) => candidate.hits === 0 && !candidate.rectHit);
  if (free !== undefined) return placementOf(free, size);
  return fallbackOf(candidates, size);
}

function screenRect(rect: CanvasRect, view: CanvasView): WhyBadgeRect {
  const left = rect.x * view.scale + view.x;
  const top = rect.y * view.scale + view.y;
  return {
    left,
    top,
    right: left + rect.w * view.scale,
    bottom: top + rect.h * view.scale,
  };
}

export function whyLineAvoid(input: {
  from: CanvasRect;
  to: CanvasRect;
  label: string;
  view: CanvasView;
}): WhyAvoid {
  const { from, to, label, view } = input;
  const curve = edgeSamples(from, to, SAMPLE_COUNT).map((point) => ({
    x: point.x * view.scale + view.x,
    y: point.y * view.scale + view.y,
  }));
  const rects: WhyBadgeRect[] = [screenRect(from, view), screenRect(to, view)];
  if (label !== "") {
    const mid = edgeMidpoint(from, to);
    const centerX = mid.x * view.scale + view.x;
    const centerY = mid.y * view.scale + view.y;
    const width = [...label].length * LABEL_CHAR_WIDTH + LABEL_PADDING;
    rects.push({
      left: centerX - width / 2,
      right: centerX + width / 2,
      top: centerY - LABEL_HEIGHT / 2,
      bottom: centerY + LABEL_HEIGHT / 2,
    });
  }
  return { curve, rects };
}

export function whyBadgeRect(input: {
  origin: { x: number; y: number };
  offset: WhyBadgeRect;
  view: { x: number; y: number; scale: number };
}): WhyBadgeRect {
  const { origin, offset, view } = input;
  return {
    left: (origin.x + offset.left) * view.scale + view.x,
    right: (origin.x + offset.right) * view.scale + view.x,
    top: (origin.y + offset.top) * view.scale + view.y,
    bottom: (origin.y + offset.bottom) * view.scale + view.y,
  };
}

export function whyAnchor(input: WhyAnchorInput): { left: number; top: number } {
  const { size, viewport, insets } = input;
  const gap = 8;
  const minLeft = insets.left;
  const maxLeft = Math.max(minLeft, viewport.w - insets.right - size.w);
  const minTop = insets.top;
  const maxTop = Math.max(minTop, viewport.h - insets.bottom - size.h);
  if ("badge" in input) {
    const { badge } = input;
    const cardLeft = Math.min(Math.max(badge.right - size.w, minLeft), maxLeft);
    const below = badge.bottom + gap;
    const above = badge.top - gap - size.h;
    let cardTop = below + size.h > viewport.h - insets.bottom ? above : below;
    cardTop = Math.min(Math.max(cardTop, minTop), maxTop);
    return { left: cardLeft + size.w / 2, top: cardTop + size.h + gap };
  }
  if (input.avoid !== undefined) {
    const placed = whyMidPlace({
      mid: input.mid,
      size,
      viewport,
      insets,
      avoid: input.avoid,
    });
    return { left: placed.left, top: placed.top };
  }
  const { mid } = input;
  const cardLeft = Math.min(Math.max(mid.x - size.w / 2, minLeft), maxLeft);
  const cardTop = Math.min(Math.max(mid.y - gap - size.h, minTop), maxTop);
  return { left: cardLeft + size.w / 2, top: cardTop + size.h + gap };
}
