import { describe, expect, it } from "vitest";
import { whyAnchor, whyLineAvoid, whyMidPlace, type WhyAvoid } from "./link-view.js";

const viewport = { w: 800, h: 800 };
const insets = { top: 56, right: 16, bottom: 120, left: 16 };
const size = { w: 320, h: 200 };

function lineCurve(from: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number }[] {
  return Array.from({ length: 25 }, (_, index) => {
    const t = index / 24;
    return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
  });
}

describe("whyAnchor avoid", () => {
  it("线往右上走、上方没地方时放到下方，不碰线", () => {
    const curve = lineCurve({ x: 100, y: 450 }, { x: 700, y: 150 });
    const avoid: WhyAvoid = { curve, rects: [] };
    const placement = whyMidPlace({ mid: { x: 400, y: 300 }, size, viewport, insets, avoid });
    expect(placement.kind).toBe(1);
    const anchor = whyAnchor({ mid: { x: 400, y: 300 }, size, viewport, insets, avoid });
    expect(anchor).toEqual({ left: placement.left, top: placement.top });
    const cardTop = anchor.top - size.h - 8;
    expect(cardTop).toBeGreaterThanOrEqual(300);
  });

  it("平线时仍放在上方", () => {
    const avoid: WhyAvoid = { curve: lineCurve({ x: 100, y: 300 }, { x: 700, y: 300 }), rects: [] };
    const placement = whyMidPlace({ mid: { x: 400, y: 300 }, size, viewport, insets, avoid });
    expect(placement.kind).toBe(0);
    expect(placement.left).toBe(400);
    expect(placement.top).toBe(300);
  });

  it("上下都窄时左右挪", () => {
    const shortViewport = { w: 800, h: 300 };
    const shortInsets = { top: 56, right: 16, bottom: 40, left: 16 };
    const avoid: WhyAvoid = { curve: lineCurve({ x: 100, y: 500 }, { x: 700, y: 100 }), rects: [] };
    const placement = whyMidPlace({
      mid: { x: 400, y: 300 },
      size,
      viewport: shortViewport,
      insets: shortInsets,
      avoid,
    });
    expect(placement.kind).toBe(2);
    expect(placement.left - size.w / 2).toBe(100);
  });

  it("全都放不下时选碰到曲线取样点最少的，再按 rects 重叠面积和顺序", () => {
    const tightViewport = { w: 800, h: 200 };
    const tightInsets = { top: 0, right: 0, bottom: 0, left: 0 };
    const curve = Array.from({ length: 25 }, () => ({ x: 400, y: 150 }));
    const avoid: WhyAvoid = {
      curve,
      rects: [{ left: 0, top: 0, right: 300, bottom: 200 }],
    };
    const placement = whyMidPlace({
      mid: { x: 400, y: 150 },
      size,
      viewport: tightViewport,
      insets: tightInsets,
      avoid,
    });
    expect(placement.kind).toBe(2);
  });

  it("不传 avoid 时结果和原来一样", () => {
    const withoutAvoid = whyAnchor({ mid: { x: 400, y: 300 }, size, viewport, insets });
    expect(withoutAvoid).toEqual({ left: 400, top: 300 });
  });

  it("平移时保持打开时选定的位置种类", () => {
    const avoid: WhyAvoid = { curve: lineCurve({ x: 100, y: 400 }, { x: 700, y: 400 }), rects: [] };
    const freeAbove = whyMidPlace({ mid: { x: 400, y: 400 }, size, viewport, insets, avoid });
    expect(freeAbove.kind).toBe(0);
    const kept = whyMidPlace({ mid: { x: 400, y: 400 }, size, viewport, insets, avoid, keep: 1 });
    expect(kept.kind).toBe(1);
    expect(kept.top).toBe(400 + 8 + size.h + 8);
  });

  it("保持的位置碰到线时重新选", () => {
    const avoid: WhyAvoid = { curve: lineCurve({ x: 100, y: 300 }, { x: 700, y: 300 }), rects: [] };
    const reselected = whyMidPlace({
      mid: { x: 400, y: 300 },
      size,
      viewport: { w: 800, h: 500 },
      insets,
      avoid,
      keep: 1,
    });
    expect(reselected.kind).toBe(0);
  });
});

describe("whyLineAvoid", () => {
  it("取 25 个曲线点，rects 是两头卡和按字数估算的标签", () => {
    const avoid = whyLineAvoid({
      from: { x: 0, y: 0, w: 200, h: 100 },
      to: { x: 300, y: 50, w: 100, h: 80 },
      label: "反过来的流",
      view: { x: 0, y: 0, scale: 1 },
    });
    expect(avoid.curve).toHaveLength(25);
    expect(avoid.curve[0]).toEqual({ x: 200, y: 40 });
    expect(avoid.curve[24]).toEqual({ x: 300, y: 68 });
    expect(avoid.rects).toHaveLength(3);
    expect(avoid.rects[0]).toEqual({ left: 0, top: 0, right: 200, bottom: 100 });
    expect(avoid.rects[1]).toEqual({ left: 300, top: 50, right: 400, bottom: 130 });
    expect(avoid.rects[2]).toEqual({ left: 204, top: 43, right: 296, bottom: 65 });
  });
});
