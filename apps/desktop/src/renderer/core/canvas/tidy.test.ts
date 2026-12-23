import { describe, expect, it } from "vitest";
import { TIDY_GAP, hasOverlap, tidyCards } from "./tidy.js";
import { overlapArea, type CardRect } from "./stack.js";

function rect(id: string, x: number, y: number, w = 100, h = 100): CardRect {
  return { id, x, y, w, h };
}

function separatedWithGap(a: CardRect, b: CardRect, gap: number): boolean {
  return (
    a.x + a.w + gap <= b.x ||
    b.x + b.w + gap <= a.x ||
    a.y + a.h + gap <= b.y ||
    b.y + b.h + gap <= a.y
  );
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe("hasOverlap", () => {
  it("is true only for positive intersection area", () => {
    expect(hasOverlap([rect("a", 0, 0), rect("b", 50, 0)])).toBe(true);
    expect(hasOverlap([rect("a", 0, 0), rect("b", 100, 0)])).toBe(false);
    expect(hasOverlap([rect("a", 0, 0), rect("b", 10, 10), rect("c", 500, 500)])).toBe(true);
    expect(hasOverlap([rect("a", 0, 0), rect("c", 500, 500)])).toBe(false);
  });
});

describe("tidyCards", () => {
  it("is deterministic", () => {
    const cards = [rect("a", 0, 0), rect("b", 30, 20), rect("c", 55, 10), rect("far", 900, 0)];
    const first = tidyCards(cards);
    const second = tidyCards(cards);
    expect(second).toEqual(first);
    expect(cards[0]?.x).toBe(0);
  });

  it("leaves cards that do not overlap untouched", () => {
    const cards = [rect("a", 0, 0), rect("b", 300, 0), rect("c", 0, 300)];
    const result = tidyCards(cards);
    expect(result.moves).toEqual([]);
    expect(result.cards).toEqual(cards);
  });

  it("pushes overlapping cards apart with at least 16px gap and never moves isolated cards", () => {
    expect(TIDY_GAP).toBe(16);
    const cards = [rect("a", 0, 0), rect("b", 50, 0), rect("fixed", 1000, 0)];
    const result = tidyCards(cards);
    expect(result.moves.map((move) => move.id).sort()).toEqual(["a", "b"]);
    expect(result.cards.find((card) => card.id === "fixed")).toEqual(cards[2]);
    const byId = new Map(result.cards.map((card) => [card.id, card]));
    const a = byId.get("a")!;
    const b = byId.get("b")!;
    const fixed = byId.get("fixed")!;
    expect(overlapArea(a, b)).toBe(0);
    expect(separatedWithGap(a, b, TIDY_GAP)).toBe(true);
    expect(separatedWithGap(a, fixed, TIDY_GAP)).toBe(true);
    expect(separatedWithGap(b, fixed, TIDY_GAP)).toBe(true);
  });

  it("keeps the rough left/right and top/bottom relation", () => {
    const horizontal = tidyCards([rect("left", 0, 0), rect("right", 60, 0)]).cards;
    const hLeft = horizontal.find((card) => card.id === "left")!;
    const hRight = horizontal.find((card) => card.id === "right")!;
    expect(hLeft.x + hLeft.w / 2).toBeLessThan(hRight.x + hRight.w / 2);

    const vertical = tidyCards([rect("top", 0, 0), rect("bottom", 0, 60)]).cards;
    const vTop = vertical.find((card) => card.id === "top")!;
    const vBottom = vertical.find((card) => card.id === "bottom")!;
    expect(vTop.y + vTop.h / 2).toBeLessThan(vBottom.y + vBottom.h / 2);
  });

  it("does not push a moved card into a nearby unmoved card", () => {
    const cards = [rect("a", 0, 0), rect("b", 50, 0), rect("near", 180, 0)];
    const result = tidyCards(cards);
    const byId = new Map(result.cards.map((card) => [card.id, card]));
    const b = byId.get("b")!;
    const near = byId.get("near")!;
    expect(near).toEqual(cards[2]);
    expect(overlapArea(b, near)).toBe(0);
    expect(separatedWithGap(b, near, TIDY_GAP)).toBe(true);
  });

  it("is deterministic and ends with zero overlap on 200 random groups of 60 cards", () => {
    const random = seeded(20261222);
    for (let group = 0; group < 200; group += 1) {
      const cards: CardRect[] = Array.from({ length: 60 }, (_, index) => ({
        id: `c${index}`,
        x: Math.round(random() * 1200 - 200),
        y: Math.round(random() * 800 - 100),
        w: Math.round(40 + random() * 220),
        h: Math.round(30 + random() * 160),
      }));
      const initialOverlap = new Set<string>();
      for (let i = 0; i < cards.length; i += 1) {
        for (let j = i + 1; j < cards.length; j += 1) {
          if (overlapArea(cards[i]!, cards[j]!) > 0) {
            initialOverlap.add(cards[i]!.id);
            initialOverlap.add(cards[j]!.id);
          }
        }
      }
      const result = tidyCards(cards);
      const byId = new Map(result.cards.map((card) => [card.id, card]));
      for (const card of cards) {
        if (!initialOverlap.has(card.id)) {
          expect(byId.get(card.id)).toEqual(card);
        }
      }
      for (let i = 0; i < result.cards.length; i += 1) {
        for (let j = i + 1; j < result.cards.length; j += 1) {
          const a = result.cards[i]!;
          const b = result.cards[j]!;
          expect(overlapArea(a, b), `group ${group} ${a.id}/${b.id}`).toBe(0);
          if (initialOverlap.has(a.id) || initialOverlap.has(b.id)) {
            expect(separatedWithGap(a, b, TIDY_GAP), `gap group ${group} ${a.id}/${b.id}`).toBe(true);
          }
        }
      }
      if (group < 5) {
        expect(tidyCards(cards)).toEqual(result);
      }
    }
  }, 30_000);
});
