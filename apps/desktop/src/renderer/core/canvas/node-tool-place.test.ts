import { describe, expect, it } from "vitest";
import {
  dropBelowTopRow,
  placeLinkTool,
  placeNodeTool,
  type NodeToolPlaceInput,
  type PlaceRect,
} from "./node-tool-place.js";

const canvas = { w: 800, h: 600 };
const tool = { w: 260, h: 40 };
const visible: PlaceRect = { left: 8, top: 44, right: 792, bottom: 568 };
const topRow: PlaceRect[] = [
  { left: 20, top: 12, right: 300, bottom: 40 },
  { left: 620, top: 12, right: 784, bottom: 44 },
];

function input(card: PlaceRect, over: Partial<NodeToolPlaceInput> = {}): NodeToolPlaceInput {
  return { card, tool, canvas, visible, topRow, ...over };
}

describe("placeNodeTool", () => {
  it("卡完全移出四个方向时不显示，回到可见区再显示", () => {
    expect(placeNodeTool(input({ left: -400, top: 100, right: -60, bottom: 400 }))).toBeNull();
    expect(placeNodeTool(input({ left: 900, top: 100, right: 1240, bottom: 400 }))).toBeNull();
    expect(placeNodeTool(input({ left: 200, top: -200, right: 540, bottom: -20 }))).toBeNull();
    expect(placeNodeTool(input({ left: 200, top: 650, right: 540, bottom: 850 }))).toBeNull();
    expect(placeNodeTool(input({ left: 200, top: 100, right: 540, bottom: 400 }))).not.toBeNull();
  });

  it("只露一条边、露出的宽不到 120 或高不到 60 时不显示", () => {
    expect(placeNodeTool(input({ left: -200, top: 100, right: 100, bottom: 400 }))).toBeNull();
    expect(placeNodeTool(input({ left: 700, top: 100, right: 1000, bottom: 400 }))).toBeNull();
    expect(placeNodeTool(input({ left: 200, top: -20, right: 540, bottom: 100 }))).toBeNull();
    expect(placeNodeTool(input({ left: 200, top: 540, right: 540, bottom: 700 }))).toBeNull();
    expect(placeNodeTool(input({ left: -200, top: 100, right: 128, bottom: 400 }))).not.toBeNull();
    expect(placeNodeTool(input({ left: 200, top: -20, right: 540, bottom: 104 }))).not.toBeNull();
  });

  it("默认放在卡上方，按露出部分的中间居中，整条留在画布里", () => {
    const placed = placeNodeTool(input({ left: 230, top: 100, right: 570, bottom: 400 }));
    expect(placed).toEqual({ left: 270, top: 52, where: "above" });
    const clamped = placeNodeTool(
      input(
        { left: 500, top: 100, right: 840, bottom: 400 },
        { canvas: { w: 640, h: 600 }, visible: { left: 8, top: 44, right: 632, bottom: 568 } },
      ),
    );
    expect(clamped).toEqual({ left: 372, top: 52, where: "above" });
    const leftClamped = placeNodeTool(input({ left: -200, top: 100, right: 128, bottom: 400 }));
    expect(leftClamped?.left).toBe(8);
  });

  it("窗口 1440 且卡顶边离画布顶 64 时仍在卡上方居中", () => {
    const placed = placeNodeTool({
      card: { left: 550, top: 64, right: 890, bottom: 464 },
      tool,
      canvas: { w: 1440, h: 900 },
      visible: { left: 8, top: 44, right: 1432, bottom: 868 },
      topRow: [
        { left: 20, top: 12, right: 300, bottom: 40 },
        { left: 1280, top: 12, right: 1424, bottom: 44 },
      ],
    });
    expect(placed).toEqual({ left: 590, top: 16, where: "above" });
  });

  it("上方被标题挡住就放到卡下方", () => {
    const placed = placeNodeTool(
      input({ left: 20, top: 80, right: 360, bottom: 380 }, { topRow: [topRow[0]!] }),
    );
    expect(placed).toEqual({ left: 60, top: 388, where: "below" });
  });

  it("卡下方要避开其他浮层，但可以碰到找资料小卡", () => {
    const card = { left: 230, top: 80, right: 570, bottom: 380 };
    const blocked = placeNodeTool(
      input(card, {
        topRow: [topRow[0]!],
        belowAvoid: [{ left: 200, top: 390, right: 700, bottom: 440 }],
      }),
    );
    expect(blocked?.where).toBe("top");
    expect(blocked?.top).toBe(52);
    const allowed = placeNodeTool(input(card, { topRow: [topRow[0]!] }));
    expect(allowed).toEqual({ left: 270, top: 388, where: "below" });
  });

  it("上下边都看不见时贴在顶部那一行下面 8px", () => {
    const placed = placeNodeTool(input({ left: 230, top: -100, right: 570, bottom: 800 }));
    expect(placed).toEqual({ left: 270, top: 52, where: "top" });
  });

  it("同一位置算出来的结果稳定", () => {
    const first = placeNodeTool(input({ left: 230, top: 100, right: 570, bottom: 400 }));
    const second = placeNodeTool(input({ left: 230, top: 100, right: 570, bottom: 400 }));
    expect(second).toEqual(first);
  });
});

describe("placeLinkTool", () => {
  const base = { tool: { w: 200, h: 36 }, canvas, visible, topRow };

  it("线中点不在可见区里就不显示，不夹到边上", () => {
    expect(placeLinkTool({ ...base, mid: { x: 0, y: 300 } })).toBeNull();
    expect(placeLinkTool({ ...base, mid: { x: 800, y: 300 } })).toBeNull();
    expect(placeLinkTool({ ...base, mid: { x: 400, y: 20 } })).toBeNull();
    expect(placeLinkTool({ ...base, mid: { x: 400, y: 590 } })).toBeNull();
    expect(placeLinkTool({ ...base, mid: { x: 400, y: 300 } })).toEqual({
      left: 300,
      top: 256,
      where: "above",
    });
  });

  it("上方碰到标题就放到线中点下方", () => {
    const placed = placeLinkTool({
      tool: { w: 200, h: 36 },
      canvas,
      visible: { left: 8, top: 44, right: 792, bottom: 568 },
      topRow: [{ left: 0, top: 12, right: 800, bottom: 44 }],
      mid: { x: 400, y: 80 },
    });
    expect(placed).toEqual({ left: 300, top: 88, where: "below" });
  });
});

describe("dropBelowTopRow", () => {
  const topRow: PlaceRect[] = [
    { left: 20, top: 12, right: 120, bottom: 40 },
    { left: 560, top: 12, right: 884, bottom: 40 },
  ];

  it("工具不碰到顶上按钮时位置不变", () => {
    expect(dropBelowTopRow({ anchor: { left: 300, top: 120 }, tool: { w: 260, h: 40 }, topRow })).toBeNull();
  });

  it("碰到顶上那排按钮或目录按钮时挪到那排下面 8，压在卡片头上也可以", () => {
    expect(dropBelowTopRow({ anchor: { left: 600, top: 60 }, tool: { w: 260, h: 40 }, topRow })).toBe(48);
    expect(dropBelowTopRow({ anchor: { left: 60, top: 60 }, tool: { w: 260, h: 40 }, topRow })).toBe(48);
  });

  it("只横向重叠但上下不碰时不动", () => {
    const anchor = { left: 600, top: 120 };
    expect(dropBelowTopRow({ anchor, tool: { w: 260, h: 40 }, topRow })).toBeNull();
  });
});
