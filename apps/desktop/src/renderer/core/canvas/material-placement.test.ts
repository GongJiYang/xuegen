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

  it("stops searching after 40 shifts", () => {
    const obstacles = Array.from({ length: 50 }, (_, index) => ({
      x: index * 344,
      y: 0,
      w: 320,
      h: 480,
    }));
    const points = placeMaterialPoints({ x: 0, y: 0 }, 1, obstacles);
    expect(points[0]?.x).toBe(40 * 344);
  });
});
