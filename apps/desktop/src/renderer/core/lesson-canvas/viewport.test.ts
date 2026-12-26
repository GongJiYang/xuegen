import { describe, expect, it } from "vitest";
import {
  CANVAS_PAGE_SCALE_MIN,
  SCALE_MAX,
  canvasPageVisibleInsets,
  SCALE_MIN,
  boundsOf,
  centerShift,
  fitAll,
  fitAllIn,
  fitCard,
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

  it("centerShift 按去掉 inset 后的可用区中心差值算", () => {
    expect(centerShift(1200, 0, 852, 0)).toBe(-174);
    expect(centerShift(852, 0, 1200, 0)).toBe(174);
    expect(centerShift(1200, 264, 1200, 0)).toBe(-132);
    expect(centerShift(1200, 0, 1200, 264)).toBe(132);
    expect(centerShift(1200, 264, 852, 0)).toBe(-306);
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

  it("fitCard 画布 852 时缩放 1，卡片左右留白相等", () => {
    const view = fitCard(640, 60, 0, { w: 852, h: 800 });
    expect(view.scale).toBe(1);
    expect(view.y).toBe(0);
    const left = 60 + view.x;
    expect(left).toBeCloseTo(106);
    expect(852 - (left + 640)).toBeCloseTo(left);
  });

  it("fitCard 画布 634 时缩放约 0.92，左右各留 24", () => {
    const view = fitCard(640, 60, 0, { w: 634, h: 800 });
    expect(view.scale).toBeCloseTo(586 / 640);
    expect(view.scale).toBeCloseTo(0.92, 2);
    const left = 60 * view.scale + view.x;
    expect(left).toBeCloseTo(24);
    expect(634 - (left + 640 * view.scale)).toBeCloseTo(24);
  });

  it("fitCard 画布 954、inset 264 时卡片在目录右边，左边不小于 264", () => {
    const view = fitCard(640, 60, 264, { w: 954, h: 800 });
    expect(view.scale).toBe(1);
    expect(60 * view.scale + view.x).toBeGreaterThanOrEqual(264);
    expect(60 * view.scale + view.x).toBeCloseTo(289);
  });

  it("fitCard 任何宽度下卡片都不进 inset", () => {
    for (const width of [200, 300, 500, 634, 852, 954, 1200, 1600]) {
      const view = fitCard(640, 60, 264, { w: width, h: 800 });
      expect(60 * view.scale + view.x).toBeGreaterThanOrEqual(264);
      expect(view.y).toBe(0);
    }
  });

  it("focusOn、reveal、fitAll 传 inset 时让开左边，不传时结果不变", () => {
    const rect = { x: 60, y: 60, w: 640, h: 300 };
    const viewport = { w: 1200, h: 800 };
    expect(focusOn({ x: 0, y: 0, scale: 1 }, rect, viewport, 60, 264)).toEqual({
      x: 264 + (1200 - 264) / 2 - 380,
      y: 400 - 210,
      scale: 1,
    });
    expect(reveal({ x: -400, y: 0, scale: 1 }, rect, viewport, undefined, 264).x).toBe(228);
    const inset = fitAll([rect], viewport, 40, SCALE_MIN, 264);
    expect(inset.x).toBe(264 + 40 + (1200 - 264 - 80 - 640) / 2 - 60);
    expect(inset.y).toBe(-20);
    expect(inset.scale).toBe(1);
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
