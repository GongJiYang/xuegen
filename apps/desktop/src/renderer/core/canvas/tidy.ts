import { overlapArea, type CardMove, type CardRect } from "./stack.js";

export const TIDY_GAP = 16;
const MAX_ROUNDS = 160;

function overlaps(a: CardRect, b: CardRect): boolean {
  return overlapArea(a, b) > 0;
}

export function hasOverlap(cards: readonly CardRect[]): boolean {
  for (let i = 0; i < cards.length; i += 1) {
    for (let j = i + 1; j < cards.length; j += 1) {
      if (overlaps(cards[i]!, cards[j]!)) return true;
    }
  }
  return false;
}

function separatedWithGap(a: CardRect, b: CardRect, gap: number): boolean {
  return (
    a.x + a.w + gap <= b.x ||
    b.x + b.w + gap <= a.x ||
    a.y + a.h + gap <= b.y ||
    b.y + b.h + gap <= a.y
  );
}

function axisNeed(
  aStart: number,
  aSize: number,
  bStart: number,
  bSize: number,
): { total: number; dir: 1 | -1 } {
  const aEnd = aStart + aSize;
  const bEnd = bStart + bSize;
  if (aEnd <= bStart) {
    const gap = bStart - aEnd;
    if (gap >= TIDY_GAP) return { total: 0, dir: 1 };
    return { total: TIDY_GAP - gap, dir: 1 };
  }
  if (bEnd <= aStart) {
    const gap = aStart - bEnd;
    if (gap >= TIDY_GAP) return { total: 0, dir: -1 };
    return { total: TIDY_GAP - gap, dir: -1 };
  }
  const overlap = Math.min(aEnd, bEnd) - Math.max(aStart, bStart);
  const aCenter = aStart + aSize / 2;
  const bCenter = bStart + bSize / 2;
  const dir: 1 | -1 = aCenter <= bCenter ? 1 : -1;
  return { total: overlap + TIDY_GAP, dir };
}

function stillViolating(work: readonly CardRect[], movable: readonly boolean[]): boolean {
  for (let i = 0; i < work.length; i += 1) {
    for (let j = i + 1; j < work.length; j += 1) {
      if (!movable[i] && !movable[j]) continue;
      if (!separatedWithGap(work[i]!, work[j]!, TIDY_GAP)) return true;
    }
  }
  return false;
}

function settle(work: CardRect[], movable: readonly boolean[], original: readonly CardRect[]): void {
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    let any = false;
    for (let i = 0; i < work.length; i += 1) {
      for (let j = i + 1; j < work.length; j += 1) {
        if (!movable[i] && !movable[j]) continue;
        const a = work[i]!;
        const b = work[j]!;
        if (separatedWithGap(a, b, TIDY_GAP)) continue;
        const xNeed = axisNeed(a.x, a.w, b.x, b.w);
        const yNeed = axisNeed(a.y, a.h, b.y, b.h);
        const useX = xNeed.total <= yNeed.total;
        const need = useX ? xNeed : yNeed;
        if (need.total <= 0) continue;
        const property: "x" | "y" = useX ? "x" : "y";
        if (movable[i] && movable[j]) {
          const first = Math.floor(need.total / 2);
          const second = need.total - first;
          a[property] += -need.dir * first;
          b[property] += need.dir * second;
        } else if (movable[i]) {
          a[property] += -need.dir * need.total;
        } else {
          b[property] += need.dir * need.total;
        }
        any = true;
      }
    }
    if (!any) return;
  }
  if (!stillViolating(work, movable)) return;
  const fixedBottom = work
    .filter((_, index) => !movable[index])
    .reduce((max, card) => Math.max(max, card.y + card.h), Number.NEGATIVE_INFINITY);
  const movableIndexes = work
    .map((_, index) => index)
    .filter((index) => movable[index])
    .sort((left, right) => {
      const a = original[left]!;
      const b = original[right]!;
      if (a.y !== b.y) return a.y - b.y;
      if (a.x !== b.x) return a.x - b.x;
      return left - right;
    });
  let cursorY = Number.isFinite(fixedBottom)
    ? fixedBottom + TIDY_GAP
    : Math.min(...movableIndexes.map((index) => original[index]!.y));
  for (const index of movableIndexes) {
    const card = work[index]!;
    card.x = original[index]!.x;
    card.y = cursorY;
    cursorY = card.y + card.h + TIDY_GAP;
  }
}

export function tidyCards(cards: readonly CardRect[]): { cards: CardRect[]; moves: CardMove[] } {
  const original = cards.map((card) => ({ ...card }));
  const work = cards.map((card) => ({ ...card }));
  const movable = new Array<boolean>(cards.length).fill(false);
  for (let i = 0; i < cards.length; i += 1) {
    for (let j = i + 1; j < cards.length; j += 1) {
      if (!overlaps(cards[i]!, cards[j]!)) continue;
      movable[i] = true;
      movable[j] = true;
    }
  }
  if (movable.some(Boolean)) settle(work, movable, original);
  const moves: CardMove[] = [];
  for (let index = 0; index < work.length; index += 1) {
    const from = original[index]!;
    const to = work[index]!;
    if (from.x === to.x && from.y === to.y) continue;
    moves.push({ id: to.id, from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y } });
  }
  return { cards: work, moves };
}
