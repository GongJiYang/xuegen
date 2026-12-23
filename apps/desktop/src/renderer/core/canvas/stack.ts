export interface CardRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CardMove {
  id: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

export interface CanvasStack {
  top: string;
  members: string[];
}

export const STACK_OVERLAP_RATIO = 0.3;
export const EXPAND_GAP = 24;
export const EXPAND_PER_ROW = 4;

export function overlapArea(a: CardRect, b: CardRect): number {
  const width = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (width <= 0 || height <= 0) return 0;
  return width * height;
}

function areaOf(card: CardRect): number {
  return card.w * card.h;
}

export function isStackPair(a: CardRect, b: CardRect): boolean {
  const smaller = Math.min(areaOf(a), areaOf(b));
  if (smaller <= 0) return false;
  return overlapArea(a, b) >= smaller * STACK_OVERLAP_RATIO;
}

function orderedCards(cards: readonly CardRect[], order: readonly string[]): CardRect[] {
  const byId = new Map(cards.map((card) => [card.id, card]));
  const out: CardRect[] = [];
  const seen = new Set<string>();
  for (const id of order) {
    const card = byId.get(id);
    if (card === undefined || seen.has(id)) continue;
    seen.add(id);
    out.push(card);
  }
  for (const card of cards) {
    if (seen.has(card.id)) continue;
    seen.add(card.id);
    out.push(card);
  }
  return out;
}

export function findStacks(cards: readonly CardRect[], order: readonly string[]): CanvasStack[] {
  const ordered = orderedCards(cards, order);
  const parent = ordered.map((_, index) => index);
  const find = (index: number): number => {
    let current = index;
    while (parent[current] !== current) {
      parent[current] = parent[parent[current] ?? current] ?? current;
      current = parent[current] ?? current;
    }
    return current;
  };
  const union = (left: number, right: number): void => {
    const a = find(left);
    const b = find(right);
    if (a === b) return;
    parent[b] = a;
  };
  for (let i = 0; i < ordered.length; i += 1) {
    for (let j = i + 1; j < ordered.length; j += 1) {
      if (isStackPair(ordered[i]!, ordered[j]!)) union(i, j);
    }
  }
  const groups = new Map<number, number[]>();
  for (let index = 0; index < ordered.length; index += 1) {
    const root = find(index);
    const list = groups.get(root);
    if (list === undefined) groups.set(root, [index]);
    else list.push(index);
  }
  const stacks: CanvasStack[] = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const members = list.map((index) => ordered[index]!.id);
    stacks.push({ top: members[members.length - 1]!, members });
  }
  return stacks;
}

function overlaps(left: CardRect, right: CardRect): boolean {
  return (
    left.x < right.x + right.w &&
    left.x + left.w > right.x &&
    left.y < right.y + right.h &&
    left.y + left.h > right.y
  );
}

export function expandStackLayout(
  stack: CanvasStack,
  cards: readonly CardRect[],
): { moves: CardMove[]; rects: CardRect[] } {
  const byId = new Map(cards.map((card) => [card.id, card]));
  const memberSet = new Set(stack.members);
  const topToBottom = [...stack.members].reverse().filter((id) => byId.has(id));
  const topCard = topToBottom[0] === undefined ? undefined : byId.get(topToBottom[0]);
  if (topCard === undefined) return { moves: [], rects: [] };
  const slots: Array<{ card: CardRect; dx: number; dy: number }> = [];
  let cursorX = 0;
  let rowY = 0;
  let rowMax = 0;
  let column = 0;
  for (const id of topToBottom) {
    const card = byId.get(id)!;
    if (column === EXPAND_PER_ROW) {
      column = 0;
      cursorX = 0;
      rowY += rowMax + EXPAND_GAP;
      rowMax = 0;
    }
    slots.push({ card, dx: cursorX, dy: rowY });
    cursorX += card.w + EXPAND_GAP;
    rowMax = Math.max(rowMax, card.h);
    column += 1;
  }
  const obstacles = cards.filter((card) => !memberSet.has(card.id));
  let shift = 0;
  for (let tries = 0; tries < 10_000; tries += 1) {
    const rects = slots.map((slot) => ({
      id: slot.card.id,
      x: topCard.x + slot.dx,
      y: topCard.y + shift + slot.dy,
      w: slot.card.w,
      h: slot.card.h,
    }));
    if (!rects.some((rect) => obstacles.some((obstacle) => overlaps(rect, obstacle)))) {
      const moves: CardMove[] = [];
      for (const rect of rects) {
        const original = byId.get(rect.id)!;
        if (rect.x === original.x && rect.y === original.y) continue;
        moves.push({ id: rect.id, from: { x: original.x, y: original.y }, to: { x: rect.x, y: rect.y } });
      }
      return { moves, rects };
    }
    shift += EXPAND_GAP;
  }
  const rects = slots.map((slot) => ({
    id: slot.card.id,
    x: topCard.x + slot.dx,
    y: topCard.y + shift + slot.dy,
    w: slot.card.w,
    h: slot.card.h,
  }));
  return { moves: [], rects };
}

export function stackCapsuleScale(scale: number): number {
  if (scale < 0.5) return Math.min(2, 1 / scale);
  return 1;
}
