import { describe, expect, it } from "vitest";
import { edgeMidpoint, edgePath } from "./edges.js";

describe("edgePath", () => {
  it("目标在右边时从源右边连到目标左边上方 18 的水平贝塞尔", () => {
    const from = { x: 0, y: 0, w: 200, h: 100 };
    const to = { x: 300, y: 50, w: 100, h: 80 };
    expect(edgePath(from, to)).toBe("M200,40 C250,40 250,68 300,68");
    expect(edgePath(from, to, 30)).toBe("M200,30 C250,30 250,68 300,68");
  });

  it("目标在下面时从源底边加 40 连到目标顶边加 40 的垂直贝塞尔", () => {
    const from = { x: 100, y: 100, w: 200, h: 100 };
    const to = { x: 150, y: 400, w: 400, h: 100 };
    expect(edgePath(from, to)).toBe("M140,200 C140,300 190,300 190,400");
  });

  it("其他情况连中心到中心的直线", () => {
    const from = { x: 100, y: 100, w: 200, h: 100 };
    const to = { x: 50, y: 50, w: 100, h: 100 };
    expect(edgePath(from, to)).toBe("M200,150 L100,100");
  });

  it("坐标四舍五入到一位小数", () => {
    const from = { x: 0.04, y: 0, w: 200, h: 100 };
    const to = { x: 300.05, y: 50.55, w: 100, h: 80 };
    expect(edgePath(from, to, 12.345)).toBe("M200,12.3 C250,12.3 250,68.6 300.1,68.6");
  });
});

describe("edgeMidpoint", () => {
  it("向右的水平贝塞尔取中点", () => {
    const from = { x: 0, y: 0, w: 200, h: 100 };
    const to = { x: 300, y: 50, w: 100, h: 80 };
    expect(edgeMidpoint(from, to)).toEqual({ x: 250, y: 54 });
  });

  it("向下的垂直贝塞尔取中点", () => {
    const from = { x: 100, y: 100, w: 200, h: 100 };
    const to = { x: 150, y: 400, w: 400, h: 100 };
    expect(edgeMidpoint(from, to)).toEqual({ x: 165, y: 300 });
  });

  it("斜线取中心连线中点", () => {
    const from = { x: 100, y: 100, w: 200, h: 100 };
    const to = { x: 50, y: 50, w: 100, h: 100 };
    expect(edgeMidpoint(from, to)).toEqual({ x: 150, y: 125 });
  });
});
