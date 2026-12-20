import { describe, expect, it } from "vitest";
import {
  SCALE_MAX,
  SCALE_MIN,
  boundsOf,
  fitAll,
  fitWidth,
  focusOn,
  panBy,
  toWorld,
  zoomAt,
} from "./viewport.js";

describe("viewport", () => {
  it("toWorld 把屏幕坐标换回世界坐标", () => {
    expect(toWorld({ x: 100, y: 50, scale: 0.5 }, { x: 300, y: 250 })).toEqual({ x: 400, y: 400 });
    expect(toWorld({ x: 0, y: 0, scale: 1 }, { x: 12, y: 34 })).toEqual({ x: 12, y: 34 });
  });

  it("panBy 只移动平移量", () => {
    expect(panBy({ x: 10, y: 20, scale: 1.2 }, -5, 7)).toEqual({ x: 5, y: 27, scale: 1.2 });
  });

  it("zoomAt 夹在 0.3–1.6，鼠标下的点不动", () => {
    const view = { x: 100, y: 50, scale: 1 };
    const screen = { x: 200, y: 100 };
    const before = toWorld(view, screen);
    const zoomed = zoomAt(view, 2, screen);
    expect(zoomed).toEqual({ x: 40, y: 20, scale: 1.6 });
    const after = toWorld(zoomed, screen);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
    expect(zoomAt(view, 10, screen).scale).toBe(SCALE_MAX);
    expect(zoomAt(view, 0.01, screen).scale).toBe(SCALE_MIN);
  });

  it("focusOn 在缩放太小时调到 0.9，水平居中，常规高度垂直居中", () => {
    const rect = { x: 100, y: 200, w: 100, h: 100 };
    const viewport = { w: 800, h: 600 };
    expect(focusOn({ x: 0, y: 0, scale: 0.5 }, rect, viewport)).toEqual({
      x: 400 - 150 * 0.9,
      y: 300 - 250 * 0.9,
      scale: 0.9,
    });
    expect(focusOn({ x: 0, y: 0, scale: 0.7 }, rect, viewport).scale).toBe(0.7);
  });

  it("focusOn 对太高的矩形顶部对齐 topPad，且不改已有 scale", () => {
    const rect = { x: 100, y: 200, w: 100, h: 600 };
    const viewport = { w: 800, h: 600 };
    expect(focusOn({ x: 0, y: 0, scale: 0.8 }, rect, viewport)).toEqual({
      x: 400 - 150 * 0.8,
      y: 60 - 200 * 0.8,
      scale: 0.8,
    });
    expect(focusOn({ x: 0, y: 0, scale: 0.8 }, rect, viewport, 20).y).toBe(20 - 200 * 0.8);
  });

  it("focusOn 目标缩放与当前相差不到 5% 时保持当前缩放", () => {
    const rect = { x: 100, y: 200, w: 100, h: 100 };
    const viewport = { w: 800, h: 600 };
    expect(focusOn({ x: 0, y: 0, scale: 0.88 }, rect, viewport).scale).toBe(0.88);
    expect(focusOn({ x: 0, y: 0, scale: 0.5 }, rect, viewport).scale).toBe(0.9);
  });

  it("fitAll 空数组返回初始视图", () => {
    expect(fitAll([], { w: 1000, h: 800 })).toEqual({ x: 0, y: 0, scale: 1 });
  });

  it("fitAll 把所有框进去、水平居中、顶部留 pad、scale 不超过 1", () => {
    const rects = [
      { x: 100, y: 200, w: 200, h: 100 },
      { x: 400, y: 300, w: 100, h: 100 },
    ];
    expect(fitAll(rects, { w: 1000, h: 800 })).toEqual({ x: 200, y: -160, scale: 1 });
    expect(fitAll(rects, { w: 1000, h: 800 }, 20)).toEqual({ x: 200, y: -180, scale: 1 });
  });

  it("fitAll scale 不低于 0.3", () => {
    const rects = [{ x: 0, y: 0, w: 4000, h: 4000 }];
    const view = fitAll(rects, { w: 1000, h: 800 });
    expect(view).toEqual({ x: -100, y: 40, scale: 0.3 });
  });

  it("fitWidth 让内容从 left 起左右留 pad，scale 不超过 1", () => {
    expect(fitWidth(1104, 60, { w: 592, h: 800 })).toEqual({ x: -10, y: 0, scale: 0.5 });
    expect(fitWidth(1104, 60, { w: 1600, h: 800 })).toEqual({ x: -40, y: 0, scale: 1 });
    expect(fitWidth(500, 60, { w: 1000, h: 800 }, 10)).toEqual({ x: -50, y: 0, scale: 1 });
  });

  it("boundsOf 求所有矩形的外接框，空数组返回 null", () => {
    expect(boundsOf([])).toBeNull();
    expect(
      boundsOf([
        { x: 100, y: 200, w: 200, h: 100 },
        { x: 50, y: 120, w: 20, h: 300 },
        { x: 400, y: 300, w: 100, h: 100 },
      ]),
    ).toEqual({ x: 50, y: 120, w: 450, h: 300 });
  });
});
