import { articleStrings } from "./strings.js";

export type PaneTarget =
  | { kind: "term"; term: string; subject: string | null }
  | { kind: "book"; from: number; to: number }
  | { kind: "card"; n: number };

export interface Pane {
  key: string;
  target: PaneTarget;
  from: string | null;
}

export interface PaneBox {
  left: number;
  visible: number;
  spine: boolean;
}

const PANE_WIDTH = 420;
const SPINE_STEP = 40;
const SPINE_AT = 90;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function paneKey(target: PaneTarget): string {
  switch (target.kind) {
    case "term":
      return `term:${target.subject ?? ""}:${target.term}`;
    case "book":
      return `book:${target.from}-${target.to}`;
    case "card":
      return `card:${target.n}`;
  }
}

export function openPane(
  stack: readonly Pane[],
  target: PaneTarget,
  fromIndex: number,
  linkKey: string | null,
): Pane[] {
  const kept = stack.slice(0, fromIndex + 1);
  const key = paneKey(target);
  const existing = kept.findIndex((pane) => pane.key === key);
  if (existing !== -1) return kept.slice(0, existing + 1);
  return [...kept, { key, target, from: linkKey }];
}

export function closePane(stack: readonly Pane[], index: number): Pane[] {
  return stack.slice(0, index);
}

export function paneTitle(target: PaneTarget): string {
  switch (target.kind) {
    case "term":
      return target.term;
    case "book":
      return articleStrings.bookPane(target.from, target.to);
    case "card":
      return articleStrings.cardLabel(target.n);
  }
}

function paneLeft(index: number, scrollLeft: number, width: number, step: number): number {
  return Math.max(index * step, index * width - scrollLeft);
}

export function paneBoxes(
  count: number,
  scrollLeft: number,
  viewport: number,
  width = PANE_WIDTH,
  step = SPINE_STEP,
  spineAt = SPINE_AT,
): PaneBox[] {
  const lefts = Array.from({ length: count }, (_, index) =>
    paneLeft(index, scrollLeft, width, step),
  );
  return lefts.map((left, index) => {
    const nextLeft = lefts[index + 1];
    const raw =
      nextLeft === undefined ? Math.min(width, viewport - left) : nextLeft - left;
    const visible = clamp(raw, 0, width);
    return { left, visible, spine: visible < spineAt };
  });
}

export function scrollToShow(
  index: number,
  count: number,
  viewport: number,
  width = PANE_WIDTH,
  step = SPINE_STEP,
): number {
  const wanted = Math.max(0, index * width - index * step);
  const maxScroll = Math.max(0, count * width - viewport);
  return clamp(wanted, 0, maxScroll);
}
