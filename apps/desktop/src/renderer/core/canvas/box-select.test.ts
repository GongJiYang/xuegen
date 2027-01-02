import { describe, expect, it } from "vitest";
import {
  boxBetween,
  boxHitsCard,
  canvasBoxToScreen,
  hitCardIds,
  mergeBoxSelection,
  screenRectToCanvas,
} from "./box-select.js";

describe("box select geometry", () => {
  const card = { left: 10, top: 10, right: 110, bottom: 60 };

  it("hits overlapping cards including edges, a corner, enclosing and inside boxes", () => {
    expect(boxHitsCard({ left: 0, top: 0, right: 100, bottom: 100 }, card)).toBe(true);
    expect(boxHitsCard({ left: 110, top: 0, right: 130, bottom: 100 }, card)).toBe(true);
    expect(boxHitsCard({ left: 110, top: 60, right: 130, bottom: 80 }, card)).toBe(true);
    expect(boxHitsCard({ left: -20, top: -20, right: 200, bottom: 200 }, card)).toBe(true);
    expect(boxHitsCard({ left: 20, top: 20, right: 40, bottom: 40 }, card)).toBe(true);
    expect(boxHitsCard({ left: 111, top: 0, right: 130, bottom: 100 }, card)).toBe(false);
    expect(boxHitsCard({ left: 0, top: 61, right: 200, bottom: 90 }, card)).toBe(false);
  });

  it("normalizes a drag from bottom right to top left", () => {
    const box = boxBetween({ x: 200, y: 150 }, { x: 50, y: 20 });
    expect(box).toEqual({ left: 50, top: 20, right: 200, bottom: 150 });
  });

  it("converts screen rectangles to canvas coordinates at 10%, 50% and 100% zoom", () => {
    for (const scale of [0.1, 0.5, 1]) {
      const view = { x: 30, y: -20, scale };
      const origin = { x: 20, y: 10 };
      const box = { left: -140, top: -30, right: 60, bottom: 90 };
      const screen = canvasBoxToScreen(box, origin, view);
      expect(screen.left).toBeCloseTo(20 + 30 + -140 * scale);
      expect(screen.top).toBeCloseTo(10 - 20 + -30 * scale);
      const back = screenRectToCanvas(screen, origin, view);
      expect(back.left).toBeCloseTo(box.left);
      expect(back.top).toBeCloseTo(box.top);
      expect(back.right).toBeCloseTo(box.right);
      expect(back.bottom).toBeCloseTo(box.bottom);
      const cardScreen = canvasBoxToScreen(card, origin, view);
      const cardCanvas = screenRectToCanvas(cardScreen, origin, view);
      expect(boxHitsCard(back, cardCanvas)).toBe(true);
    }
  });

  it("handles negative coordinates", () => {
    const box = { left: -120, top: -80, right: -20, bottom: -10 };
    expect(boxHitsCard(box, { left: -100, top: -60, right: 0, bottom: 0 })).toBe(true);
    expect(boxHitsCard(box, { left: -10, top: -60, right: 100, bottom: 0 })).toBe(false);
    const converted = screenRectToCanvas(
      { left: -150, top: -90, right: -30, bottom: -20 },
      { x: 10, y: 10 },
      { x: 100, y: 100, scale: 1 },
    );
    expect(converted).toEqual({ left: -260, top: -200, right: -140, bottom: -130 });
  });

  it("returns hit ids in card order and merges original selection first", () => {
    const cards = [
      { id: "a", left: 0, top: 0, right: 100, bottom: 100 },
      { id: "b", left: 200, top: 0, right: 300, bottom: 100 },
      { id: "c", left: 50, top: 50, right: 250, bottom: 150 },
    ];
    expect(hitCardIds({ left: 40, top: 40, right: 60, bottom: 60 }, cards)).toEqual(["a", "c"]);
    expect(mergeBoxSelection(["c", "a"], ["a", "b", "c"])).toEqual(["c", "a", "b"]);
    expect(mergeBoxSelection([], ["b"])).toEqual(["b"]);
    expect(mergeBoxSelection(["a"], [])).toEqual(["a"]);
  });
});
