import { describe, expect, it } from "vitest";
import { edgeMidpoint, edgePath, edgeSamples, edgeSpotPath } from "./edges.js";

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

describe("edgeSpotPath", () => {
  it("两种曲线与 edgePath 相同", () => {
    const horizontalFrom = { x: 0, y: 0, w: 200, h: 100 };
    const horizontalTo = { x: 300, y: 50, w: 100, h: 80 };
    expect(edgeSpotPath(horizontalFrom, horizontalTo)).toBe(edgePath(horizontalFrom, horizontalTo));
    const verticalFrom = { x: 100, y: 100, w: 200, h: 100 };
    const verticalTo = { x: 150, y: 400, w: 400, h: 100 };
    expect(edgeSpotPath(verticalFrom, verticalTo)).toBe(edgePath(verticalFrom, verticalTo));
  });

  it("直线左上、正左、正上三种端点正好落在边框上", () => {
    expect(
      edgeSpotPath(
        { x: 200, y: 200, w: 200, h: 100 },
        { x: 0, y: 0, w: 200, h: 100 },
      ),
    ).toBe("M250,200 L150,100");
    expect(
      edgeSpotPath(
        { x: 300, y: 100, w: 200, h: 100 },
        { x: 0, y: 100, w: 200, h: 100 },
      ),
    ).toBe("M300,150 L200,150");
    expect(
      edgeSpotPath(
        { x: 0, y: 300, w: 200, h: 100 },
        { x: 0, y: 0, w: 200, h: 100 },
      ),
    ).toBe("M100,300 L100,100");
  });

  it("两张卡重叠时退回 edgePath", () => {
    const from = { x: 100, y: 100, w: 200, h: 100 };
    const to = { x: 50, y: 50, w: 100, h: 100 };
    expect(edgeSpotPath(from, to)).toBe(edgePath(from, to));
    expect(edgeSpotPath(from, to)).toBe("M200,150 L100,100");
  });
});

describe("edgeSamples", () => {
  it("水平贝塞尔按数量取样，含两端和中点", () => {
    const from = { x: 0, y: 0, w: 200, h: 100 };
    const to = { x: 300, y: 50, w: 100, h: 80 };
    const samples = edgeSamples(from, to, 25);
    expect(samples).toHaveLength(25);
    expect(samples[0]).toEqual({ x: 200, y: 40 });
    expect(samples[24]).toEqual({ x: 300, y: 68 });
    expect(samples[12]).toEqual(edgeMidpoint(from, to));
  });

  it("直线按数量取样，含两端", () => {
    const from = { x: 100, y: 100, w: 200, h: 100 };
    const to = { x: 50, y: 50, w: 100, h: 100 };
    const samples = edgeSamples(from, to, 3);
    expect(samples).toEqual([
      { x: 200, y: 150 },
      { x: 150, y: 125 },
      { x: 100, y: 100 },
    ]);
  });
});
