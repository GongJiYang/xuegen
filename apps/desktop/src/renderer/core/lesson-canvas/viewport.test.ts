import { describe, expect, it } from "vitest";
import {
  CANVAS_PAGE_SCALE_MIN,
  SCALE_MAX,
  canvasPageVisibleInsets,
  SCALE_MIN,
  boundsOf,
  fitAll,
  fitAllIn,
  fitWidth,
  focusOn,
  panBy,
  reveal,
  revealVertical,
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

  it("allows the canvas page minimum of 0.1 when asked, while the lesson canvas stays at 0.3", () => {
    const rects = [{ x: 0, y: 0, w: 40000, h: 40000 }];
    expect(CANVAS_PAGE_SCALE_MIN).toBe(0.1);
    expect(zoomAt({ x: 0, y: 0, scale: 1 }, 0.01, { x: 0, y: 0 }, CANVAS_PAGE_SCALE_MIN).scale).toBe(0.1);
    expect(fitAllIn(rects, { w: 1000, h: 800 }, { top: 0, right: 0, bottom: 0, left: 0 }, CANVAS_PAGE_SCALE_MIN).scale).toBe(0.1);
    expect(fitAllIn(rects, { w: 1000, h: 800 }, { top: 0, right: 0, bottom: 0, left: 0 }).scale).toBe(0.3);
  });

  it("fitAllIn uses four insets, centers both axes and caps scale at 1", () => {
    const rects = [{ x: 100, y: 50, w: 200, h: 100 }];
    expect(fitAllIn(rects, { w: 800, h: 600 }, { top: 72, right: 32, bottom: 48, left: 32 })).toEqual({
      x: 32 + (800 - 32 - 32 - 200) / 2 - 100,
      y: 72 + (600 - 72 - 48 - 100) / 2 - 50,
      scale: 1,
    });
    const small = fitAllIn([{ x: 0, y: 0, w: 50, h: 50 }], { w: 800, h: 600 }, { top: 72, right: 32, bottom: 48, left: 32 });
    expect(small.scale).toBe(1);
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

describe("reveal", () => {
  it("已在可用区内时返回同一个 view 对象", () => {
    const view = { x: 0, y: 0, scale: 1 };
    const rect = { x: 100, y: 100, w: 200, h: 100 };
    expect(reveal(view, rect, { w: 1000, h: 800 })).toBe(view);
  });

  it("被底部挡住时上移到贴边，缩放不变", () => {
    const view = { x: 10, y: 20, scale: 0.5 };
    const rect = { x: 200, y: 1400, w: 400, h: 200 };
    expect(reveal(view, rect, { w: 1000, h: 800 })).toEqual({ x: 10, y: -140, scale: 0.5 });
  });

  it("被左边挡住时右移到贴边", () => {
    const view = { x: 100, y: 100, scale: 1 };
    const rect = { x: -200, y: 100, w: 100, h: 100 };
    expect(reveal(view, rect, { w: 1000, h: 800 })).toEqual({ x: 224, y: 100, scale: 1 });
  });

  it("被上边挡住时下移到贴边", () => {
    const view = { x: 0, y: 0, scale: 1 };
    const rect = { x: 100, y: 10, w: 200, h: 100 };
    expect(reveal(view, rect, { w: 1000, h: 800 })).toEqual({ x: 0, y: 54, scale: 1 });
  });

  it("被右边挡住时左移到贴边", () => {
    const view = { x: 0, y: 0, scale: 1 };
    const rect = { x: 900, y: 100, w: 200, h: 100 };
    expect(reveal(view, rect, { w: 1000, h: 800 })).toEqual({ x: -124, y: 0, scale: 1 });
  });

  it("画布页可见区扣掉顶部 56 和底部输入框实际高度加离底与间隔各 16", () => {
    expect(canvasPageVisibleInsets(80)).toEqual({ top: 56, right: 24, bottom: 112, left: 24 });
    expect(canvasPageVisibleInsets(0)).toEqual({ top: 56, right: 24, bottom: 32, left: 24 });
  });

  it("revealVertical 只上下移动，放不下时对齐顶边", () => {
    const view = { x: 10, y: 0, scale: 1 };
    const insets = canvasPageVisibleInsets(80);
    const below = revealVertical(view, { x: 200, y: 500, w: 200, h: 100 }, { w: 1000, h: 600 }, insets);
    expect(below).toEqual({ x: 10, y: -112, scale: 1 });
    const above = revealVertical(view, { x: 200, y: 10, w: 200, h: 100 }, { w: 1000, h: 600 }, insets);
    expect(above).toEqual({ x: 10, y: 46, scale: 1 });
    const tall = revealVertical(view, { x: 200, y: 200, w: 200, h: 800 }, { w: 1000, h: 600 }, insets);
    expect(tall).toEqual({ x: 10, y: -144, scale: 1 });
  });

  it("比可用区还大时贴左上边", () => {
    const view = { x: 0, y: 0, scale: 1 };
    const rect = { x: 100, y: 100, w: 1200, h: 900 };
    expect(reveal(view, rect, { w: 1000, h: 800 })).toEqual({ x: -76, y: -36, scale: 1 });
  });
});
