import { describe, expect, it } from "vitest";
import {
  STACK_OVERLAP_RATIO,
  expandStackLayout,
  findStacks,
  overlapArea,
  stackCapsuleScale,
  type CardRect,
} from "./stack.js";

function rect(id: string, x: number, y: number, w = 100, h = 100): CardRect {
  return { id, x, y, w, h };
}

describe("findStacks", () => {
  it("overlap area reaches 30% of the smaller card", () => {
    const left = rect("a", 0, 0);
    expect(STACK_OVERLAP_RATIO).toBe(0.3);
    expect(overlapArea(left, rect("b", 70, 0))).toBe(3000);
    expect(findStacks([left, rect("b", 70, 0)], ["a", "b"]).map((stack) => stack.members)).toEqual([["a", "b"]]);
    expect(findStacks([left, rect("b", 71, 0)], ["a", "b"])).toEqual([]);

    const big = rect("big", 0, 0, 200, 100);
    const small = rect("small", 150, 0, 100, 100);
    expect(overlapArea(big, small)).toBe(5000);
    expect(findStacks([big, small], ["big", "small"]).map((stack) => stack.members)).toEqual([["big", "small"]]);
  });

  it("chains overlapping cards into one stack and top follows order", () => {
    const cards = [rect("a", 0, 0), rect("b", 50, 0), rect("c", 100, 0), rect("d", 500, 0), rect("e", 550, 0)];
    const stacks = findStacks(cards, ["a", "b", "c", "d", "e"]);
    expect(stacks.map((stack) => ({ top: stack.top, members: stack.members }))).toEqual([
      { top: "c", members: ["a", "b", "c"] },
      { top: "e", members: ["d", "e"] },
    ]);
    const reordered = findStacks(cards, ["c", "b", "a", "e", "d"]);
    expect(reordered.find((stack) => stack.members.includes("a"))?.top).toBe("a");
    expect(reordered.find((stack) => stack.members.includes("d"))?.top).toBe("d");
  });

  it("single cards are not stacks", () => {
    expect(findStacks([rect("a", 0, 0), rect("b", 400, 0)], ["a", "b"])).toEqual([]);
  });

  it("300 cards stays under the relaxed 200ms budget", () => {
    const cards = Array.from({ length: 300 }, (_, index) =>
      rect(`n${index}`, (index % 15) * 60, Math.floor(index / 15) * 40, 100, 100),
    );
    const order = cards.map((card) => card.id);
    const start = performance.now();
    const stacks = findStacks(cards, order);
    const elapsed = performance.now() - start;
    expect(stacks.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(200);
  });
});

describe("expandStackLayout", () => {
  it("lays the top card first, spreads right 24px, and skips the unchanged top", () => {
    const cards = [rect("a", 100, 100, 340, 80), rect("b", 100, 100, 340, 80), rect("c", 100, 100, 340, 80)];
    const stack = findStacks(cards, ["a", "b", "c"])[0]!;
    const result = expandStackLayout(stack, cards);
    expect(result.moves).toEqual([
      { id: "b", from: { x: 100, y: 100 }, to: { x: 464, y: 100 } },
      { id: "a", from: { x: 100, y: 100 }, to: { x: 828, y: 100 } },
    ]);
    expect(result.rects.map((item) => [item.id, item.x, item.y])).toEqual([
      ["c", 100, 100],
      ["b", 464, 100],
      ["a", 828, 100],
    ]);
  });

  it("wraps after four cards and starts the next row below the tallest card", () => {
    const cards = [
      rect("a", 0, 0, 100, 50),
      rect("b", 0, 0, 100, 80),
      rect("c", 0, 0, 100, 60),
      rect("d", 0, 0, 100, 70),
      rect("e", 0, 0, 100, 40),
    ];
    const stack = findStacks(cards, ["a", "b", "c", "d", "e"])[0]!;
    const result = expandStackLayout(stack, cards);
    expect(result.rects.map((item) => [item.id, item.x, item.y])).toEqual([
      ["e", 0, 0],
      ["d", 124, 0],
      ["c", 248, 0],
      ["b", 372, 0],
      ["a", 0, 104],
    ]);
  });

  it("shifts the whole block down until it clears other cards", () => {
    const cards = [rect("a", 0, 0), rect("b", 0, 0), rect("other", 150, 50)];
    const stack = findStacks(cards, ["a", "b", "other"])[0]!;
    const result = expandStackLayout(stack, cards);
    expect(result.rects[0]?.y).toBeGreaterThan(0);
    for (const placed of result.rects) {
      expect(
        placed.x < 250 && placed.x + placed.w > 150 && placed.y < 150 && placed.y + placed.h > 50,
      ).toBe(false);
    }
  });
});

describe("stackCapsuleScale", () => {
  it("keeps inverse scale below 50%, capped at 2", () => {
    expect(stackCapsuleScale(1)).toBe(1);
    expect(stackCapsuleScale(0.6)).toBe(1);
    expect(stackCapsuleScale(0.4)).toBe(2);
    expect(stackCapsuleScale(0.3)).toBe(2);
  });
});
