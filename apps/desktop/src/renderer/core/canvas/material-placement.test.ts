import { describe, expect, it } from "vitest";
import { placeMaterialPoints } from "./material-placement.js";

describe("placeMaterialPoints", () => {
  it("lays out up to four per row to the right, wrapping down 560", () => {
    const points = placeMaterialPoints({ x: 10, y: 20 }, 5, []);
    expect(points).toEqual([
      { x: 10, y: 20 },
      { x: 354, y: 20 },
      { x: 698, y: 20 },
      { x: 1042, y: 20 },
      { x: 10, y: 580 },
    ]);
  });

  it("shifts right when an existing node occupies the spot and skips placed cards", () => {
    const points = placeMaterialPoints(
      { x: 0, y: 0 },
      2,
      [
        { x: 0, y: 0, w: 320, h: 240 },
        { x: 344, y: 0, w: 320, h: 240 },
      ],
    );
    expect(points).toEqual([
      { x: 688, y: 0 },
      { x: 1032, y: 0 },
    ]);
  });

  it("does not overlap nodes that only sit below the row gap", () => {
    const points = placeMaterialPoints({ x: 0, y: 0 }, 2, [{ x: 0, y: 560, w: 320, h: 200 }]);
    expect(points).toEqual([
      { x: 0, y: 0 },
      { x: 344, y: 0 },
    ]);
  });

  it("wraps to the next row down when the row is occupied", () => {
    const obstacles = Array.from({ length: 4 }, (_, index) => ({
      x: index * 344,
      y: 0,
      w: 320,
      h: 480,
    }));
    expect(placeMaterialPoints({ x: 0, y: 0 }, 1, obstacles)).toEqual([{ x: 0, y: 560 }]);
  });

  it("stops after 40 candidate positions", () => {
    const obstacles = Array.from({ length: 40 }, (_, index) => ({
      x: (index % 4) * 344,
      y: Math.floor(index / 4) * 560,
      w: 320,
      h: 480,
    }));
    const points = placeMaterialPoints({ x: 0, y: 0 }, 1, obstacles);
    expect(points).toEqual([{ x: 0, y: 10 * 560 }]);
  });
});
