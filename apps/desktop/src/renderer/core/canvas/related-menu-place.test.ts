import { describe, expect, it } from "vitest";
import { placeRelatedMenu } from "./related-menu-place.js";

const canvas = { left: 100, top: 50, right: 900, bottom: 650 };
const menu = { w: 240, h: 120 };

describe("placeRelatedMenu", () => {
  it("attaches below the button and stays inside the canvas", () => {
    const placed = placeRelatedMenu({
      trigger: { left: 300, top: 100, right: 360, bottom: 124 },
      menu,
      canvas,
    });
    expect(placed).toEqual({ left: 300, top: 130 });
  });

  it("opens above when there is no room below", () => {
    const placed = placeRelatedMenu({
      trigger: { left: 300, top: 580, right: 360, bottom: 604 },
      menu,
      canvas,
    });
    expect(placed).toEqual({ left: 300, top: 454 });
  });

  it("clamps left and top inside the canvas margins", () => {
    const right = placeRelatedMenu({
      trigger: { left: 850, top: 100, right: 900, bottom: 124 },
      menu,
      canvas,
    });
    expect(right.left).toBe(652);
    const left = placeRelatedMenu({
      trigger: { left: 20, top: 100, right: 80, bottom: 124 },
      menu,
      canvas,
    });
    expect(left.left).toBe(108);
    const top = placeRelatedMenu({
      trigger: { left: 300, top: 60, right: 360, bottom: 84 },
      menu: { w: 240, h: 560 },
      canvas,
    });
    expect(top.top).toBe(82);
  });
});
