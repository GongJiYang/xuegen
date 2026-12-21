import { describe, expect, it } from "vitest";
import {
  CANVAS_COLORS,
  CANVAS_LIMIT,
  CANVAS_NOTE_MAX,
  CANVAS_QUOTE_MAX,
  canvasStateFrom,
  emptyCanvasState,
} from "./lesson-canvas.js";

function validState(): Record<string, unknown> {
  return {
    version: 1,
    positions: { "card:1": { x: 10, y: 20 }, "note:a": { x: -5.5, y: 3.25 } },
    colors: { "card:1": "2", "note:a": "6" },
    notes: [
      {
        id: "note:a",
        parent: "card:1",
        paragraph: 1,
        quote: "引用",
        text: "正文",
        shape: "sticky",
      },
    ],
    links: [{ id: "link:1", from: "card:1", to: "note:a", color: "4", label: "相关" }],
  };
}

describe("lesson canvas state", () => {
  it("空状态有固定版本和空的容器", () => {
    expect(emptyCanvasState()).toEqual({ version: 1, positions: {}, colors: {}, notes: [], links: [] });
    expect(CANVAS_COLORS).toEqual(["1", "2", "3", "4", "5", "6"]);
  });

  it("读出合法的完整状态", () => {
    expect(canvasStateFrom(validState())).toEqual(validState());
  });

  it("不是对象、数组或版本不对时返回空状态", () => {
    for (const value of [null, undefined, 1, "x", [], { version: 2 }, { version: "1" }, {}]) {
      expect(canvasStateFrom(value), JSON.stringify(value)).toEqual(emptyCanvasState());
    }
  });

  it("positions 丢掉坐标不是有限数的条目与非法值", () => {
    const state = canvasStateFrom({
      version: 1,
      positions: {
        "card:1": { x: 1, y: 2 },
        "card:2": { x: Number.NaN, y: 2 },
        "card:3": { x: 1, y: Number.POSITIVE_INFINITY },
        "card:4": { x: "1", y: 2 },
        "card:5": null,
        "card:6": [1, 2],
        "": { x: 1, y: 2 },
      },
    });
    expect(state.positions).toEqual({ "card:1": { x: 1, y: 2 } });
  });

  it("colors 只收六种预设颜色并丢掉其他键", () => {
    const state = canvasStateFrom({
      version: 1,
      colors: {
        a: "1",
        b: "2",
        c: "3",
        d: "4",
        e: "5",
        f: "6",
        g: "7",
        h: 1,
        i: null,
        "": "1",
      },
    });
    expect(state.colors).toEqual({ a: "1", b: "2", c: "3", d: "4", e: "5", f: "6" });
  });

  it("notes 逐项校验，坏的丢掉，shape 不认识当 box，字符串截断", () => {
    const state = canvasStateFrom({
      version: 1,
      notes: [
        null,
        "note",
        { id: "", text: "空 id" },
        { id: 7, text: "非字符串 id" },
        { id: "note:ok", parent: 3, paragraph: 1.5, quote: 9, text: 4, shape: "weird" },
        {
          id: "note:long",
          parent: "card:1",
          paragraph: 2,
          quote: "引".repeat(CANVAS_QUOTE_MAX + 5),
          text: "文".repeat(CANVAS_NOTE_MAX + 5),
          shape: "pill",
        },
        { id: "note:shape", parent: null, paragraph: null, quote: null, text: "x", shape: "box" },
      ],
    });
    expect(state.notes).toEqual([
      { id: "note:ok", parent: null, paragraph: null, quote: null, text: "", shape: "box" },
      {
        id: "note:long",
        parent: "card:1",
        paragraph: 2,
        quote: `${"引".repeat(CANVAS_QUOTE_MAX)}…`,
        text: `${"文".repeat(CANVAS_NOTE_MAX)}…`,
        shape: "pill",
      },
      { id: "note:shape", parent: null, paragraph: null, quote: null, text: "x", shape: "box" },
    ]);
  });

  it("links 逐项校验，颜色非法或端点无效的丢掉，label 截到 80", () => {
    const state = canvasStateFrom({
      version: 1,
      links: [
        null,
        { id: "", from: "a", to: "b", color: null, label: "" },
        { id: "l1", from: "", to: "b", color: null, label: "" },
        { id: "l2", from: "a", to: 7, color: null, label: "" },
        { id: "l3", from: "a", to: "b", color: "9", label: "" },
        { id: "l4", from: "a", to: "b", color: null, label: 5 },
        { id: "l5", from: "a", to: "b", color: "3", label: "标".repeat(90) },
      ],
    });
    expect(state.links).toEqual([
      { id: "l4", from: "a", to: "b", color: null, label: "" },
      { id: "l5", from: "a", to: "b", color: "3", label: `${"标".repeat(80)}…` },
    ]);
  });

  it("notes / links 最多各收 CANVAS_LIMIT 条，positions / colors 最多 CANVAS_LIMIT * 3 个键", () => {
    const positions: Record<string, unknown> = {};
    const colors: Record<string, unknown> = {};
    for (let index = 0; index < CANVAS_LIMIT * 3 + 5; index += 1) {
      positions[`p${index}`] = { x: index, y: index };
      colors[`c${index}`] = "1";
    }
    const notes = Array.from({ length: CANVAS_LIMIT + 5 }, (_, index) => ({
      id: `note:${index}`,
      parent: null,
      paragraph: null,
      quote: null,
      text: "",
      shape: "box",
    }));
    const links = Array.from({ length: CANVAS_LIMIT + 5 }, (_, index) => ({
      id: `link:${index}`,
      from: "a",
      to: "b",
      color: null,
      label: "",
    }));
    const state = canvasStateFrom({ version: 1, positions, colors, notes, links });
    expect(Object.keys(state.positions)).toHaveLength(CANVAS_LIMIT * 3);
    expect(Object.keys(state.colors)).toHaveLength(CANVAS_LIMIT * 3);
    expect(state.notes).toHaveLength(CANVAS_LIMIT);
    expect(state.links).toHaveLength(CANVAS_LIMIT);
    expect(state.notes[CANVAS_LIMIT - 1]?.id).toBe(`note:${CANVAS_LIMIT - 1}`);
    expect(state.links[CANVAS_LIMIT - 1]?.id).toBe(`link:${CANVAS_LIMIT - 1}`);
  });

  it("缺失或类型不对的顶层容器按空处理", () => {
    const state = canvasStateFrom({
      version: 1,
      positions: [],
      colors: "red",
      notes: {},
      links: "x",
    });
    expect(state).toEqual(emptyCanvasState());
  });
});
