import { describe, expect, it } from "vitest";
import { emptyCanvasState } from "@shared/lesson-canvas.js";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import { canvasGraph } from "./graph.js";
import type { CanvasEdgeView, CanvasNodeView } from "./graph.js";
import { SCROLL, layoutScroll } from "./layout-scroll.js";
import type { CanvasSize } from "./layout-scroll.js";
import type { ArticleCard } from "../lesson-article/cards.js";

function cardNode(n: number): CanvasNodeView {
  const card: ArticleCard = {
    toolCallId: `t${n}`,
    messageId: `m${n}`,
    status: "success",
    card: { n, title: `卡 ${n}`, covers: [], paragraphs: ["…"], terms: [] },
  };
  return { id: `card:${n}`, kind: "card", card };
}

function askNode(n: number, paragraph: number): CanvasNodeView {
  return { id: `ask:${n}:${paragraph}`, kind: "ask", cardId: `card:${n}`, paragraph, asks: [] };
}

function questionNode(n: number, key: string): CanvasNodeView {
  return {
    id: `q:${key}`,
    kind: "question",
    cardId: `card:${n}`,
    note: { key, cardN: n, question: "问", answer: "", streaming: false },
  };
}

function noteNode(id: string, parent: string | null, paragraph: number | null = null): CanvasNodeView {
  return {
    id,
    kind: "note",
    note: { id, parent, paragraph, quote: null, text: "", shape: "box" },
  };
}

function edge(
  from: string,
  to: string,
  kind: CanvasEdgeView["kind"],
  paragraph: number | null = null,
): CanvasEdgeView {
  return { id: `${kind}:${to}`, from, to, kind, paragraph, color: null, label: "", ai: false };
}

function sizeMap(entries: Record<string, CanvasSize>): Map<string, CanvasSize> {
  return new Map(Object.entries(entries));
}

function positions(entries: Record<string, CanvasPoint>): Readonly<Record<string, CanvasPoint>> {
  return entries;
}

describe("layoutScroll", () => {
  it("三张卡从上往下排，每张占卡高再加 gapY", () => {
    const nodes = [cardNode(1), cardNode(2), cardNode(3)];
    const sizes = sizeMap({
      "card:1": { w: 400, h: 100 },
      "card:2": { w: 400, h: 200 },
      "card:3": { w: 400, h: 150 },
    });
    const result = layoutScroll({
      nodes,
      edges: [],
      sizes,
      paragraphTops: new Map(),
      pinned: {},
    });
    expect(result.get("card:1")).toEqual({ x: SCROLL.left, y: SCROLL.top });
    expect(result.get("card:2")).toEqual({ x: 60, y: 24 + 100 + SCROLL.gapY });
    expect(result.get("card:3")).toEqual({ x: 60, y: 24 + 100 + SCROLL.gapY + 200 + SCROLL.gapY });
  });

  it("子节点按段落升序对齐段落顶、互相不重叠，最后一张卡按子节点底边往下接", () => {
    const nodes = [
      cardNode(1),
      askNode(1, 0),
      askNode(1, 1),
      questionNode(1, "u1"),
      cardNode(2),
      cardNode(3),
    ];
    const edges = [
      edge("card:1", "q:u1", "ask", null),
      edge("card:1", "ask:1:1", "ask", 1),
      edge("card:1", "ask:1:0", "ask", 0),
    ];
    const sizes = sizeMap({
      "card:1": { w: 400, h: 100 },
      "ask:1:0": { w: 300, h: 50 },
      "ask:1:1": { w: 300, h: 80 },
      "q:u1": { w: 300, h: 60 },
      "card:2": { w: 400, h: 100 },
    });
    const result = layoutScroll({
      nodes,
      edges,
      sizes,
      paragraphTops: new Map([["card:1", [10, 40]]]),
      pinned: {},
    });
    expect(result.get("ask:1:0")).toEqual({ x: 524, y: 34 });
    expect(result.get("ask:1:1")).toEqual({ x: 524, y: 98 });
    expect(result.get("q:u1")).toEqual({ x: 524, y: 192 });
    expect(result.get("card:2")).toEqual({ x: 60, y: 316 });
  });

  it("段落顶取不到或段落为 null 时按卡顶算", () => {
    const nodes = [cardNode(1), askNode(1, 7)];
    const edges = [edge("card:1", "ask:1:7", "ask", 7)];
    const result = layoutScroll({
      nodes,
      edges,
      sizes: sizeMap({ "card:1": { w: 400, h: 100 }, "ask:1:7": { w: 300, h: 50 } }),
      paragraphTops: new Map(),
      pinned: {},
    });
    expect(result.get("ask:1:7")).toEqual({ x: 524, y: 24 });
  });

  it("固定卡用固定坐标，且不占流，后面的卡接在上一张自动卡后面", () => {
    const nodes = [cardNode(1), cardNode(2), cardNode(3)];
    const sizes = sizeMap({
      "card:1": { w: 400, h: 100 },
      "card:2": { w: 400, h: 100 },
      "card:3": { w: 400, h: 100 },
      "ask:1:0": { w: 300, h: 50 },
    });
    const result = layoutScroll({
      nodes,
      edges: [],
      sizes,
      paragraphTops: new Map(),
      pinned: positions({ "card:2": { x: 500, y: 777 } }),
    });
    expect(result.get("card:1")).toEqual({ x: 60, y: 24 });
    expect(result.get("card:2")).toEqual({ x: 500, y: 777 });
    expect(result.get("card:3")).toEqual({ x: 60, y: 188 });
  });

  it("固定的子节点用固定坐标且不参与堆叠", () => {
    const nodes = [cardNode(1), askNode(1, 0), askNode(1, 1), cardNode(2)];
    const edges = [edge("card:1", "ask:1:0", "ask", 0), edge("card:1", "ask:1:1", "ask", 1)];
    const sizes = sizeMap({
      "card:1": { w: 400, h: 100 },
      "ask:1:0": { w: 300, h: 200 },
      "ask:1:1": { w: 300, h: 40 },
      "card:2": { w: 400, h: 100 },
    });
    const result = layoutScroll({
      nodes,
      edges,
      sizes,
      paragraphTops: new Map([["card:1", [10, 10]]]),
      pinned: positions({ "ask:1:0": { x: 900, y: 900 } }),
    });
    expect(result.get("ask:1:0")).toEqual({ x: 900, y: 900 });
    expect(result.get("ask:1:1")).toEqual({ x: 524, y: 34 });
    expect(result.get("card:2")).toEqual({ x: 60, y: 188 });
  });

  it("子笔记放在父笔记右边、与父笔记顶对齐，多个往下堆", () => {
    const nodes = [
      cardNode(1),
      noteNode("note:p", "card:1", null),
      noteNode("note:c1", "note:p", null),
      noteNode("note:c2", "note:p", null),
    ];
    const edges = [
      edge("card:1", "note:p", "note", null),
      edge("note:p", "note:c1", "note", null),
      edge("note:p", "note:c2", "note", null),
    ];
    const sizes = sizeMap({
      "card:1": { w: 400, h: 100 },
      "note:p": { w: 200, h: 80 },
      "note:c1": { w: 300, h: 60 },
      "note:c2": { w: 300, h: 50 },
    });
    const result = layoutScroll({
      nodes,
      edges,
      sizes,
      paragraphTops: new Map(),
      pinned: {},
    });
    expect(result.get("note:p")).toEqual({ x: 524, y: 24 });
    expect(result.get("note:c1")).toEqual({ x: 788, y: 24 });
    expect(result.get("note:c2")).toEqual({ x: 788, y: 24 + 60 + SCROLL.stackGap });
  });

  it("没有 parent 的笔记放在所有卡下面一行，固定的不占行", () => {
    const nodes = [
      cardNode(1),
      noteNode("note:free1", null),
      noteNode("note:free2", null),
      noteNode("note:free3", null),
    ];
    const sizes = sizeMap({
      "card:1": { w: 400, h: 100 },
      "note:free1": { w: 200, h: 80 },
      "note:free2": { w: 250, h: 80 },
      "note:free3": { w: 300, h: 80 },
    });
    const result = layoutScroll({
      nodes,
      edges: [],
      sizes,
      paragraphTops: new Map(),
      pinned: positions({ "note:free2": { x: 800, y: 900 } }),
    });
    expect(result.get("note:free1")).toEqual({ x: 60, y: 188 });
    expect(result.get("note:free2")).toEqual({ x: 800, y: 900 });
    expect(result.get("note:free3")).toEqual({ x: 60 + 200 + SCROLL.sideGap, y: 188 });
  });

  it("缺尺寸的节点按 340 x 120 算，root 不布局", () => {
    const nodes: CanvasNodeView[] = [
      { id: "root", kind: "root", title: "根" },
      cardNode(1),
      cardNode(2),
      askNode(1, 0),
    ];
    const result = layoutScroll({
      nodes,
      edges: [edge("card:1", "ask:1:0", "ask", 0)],
      sizes: new Map(),
      paragraphTops: new Map([["card:1", [5]]]),
      pinned: {},
    });
    expect(result.has("root")).toBe(false);
    expect(result.get("card:1")).toEqual({ x: 60, y: 24 });
    expect(result.get("ask:1:0")).toEqual({ x: 60 + 340 + SCROLL.sideGap, y: 29 });
    expect(result.get("card:2")).toEqual({ x: 60, y: 29 + 120 + SCROLL.gapY });
  });

  it("从画布图直接派生时也能排出父子位置", () => {
    const state = {
      ...emptyCanvasState(),
      notes: [
        { id: "note:a", parent: "card:1", paragraph: 0, quote: null, text: "甲", shape: "box" as const },
      ],
      links: [{ id: "l1", from: "note:a", to: "card:2", color: null, label: "" }],
    };
    const graph = canvasGraph({
      cards: [
        {
          toolCallId: "t1",
          messageId: "m1",
          status: "success",
          card: { n: 1, title: "卡 1", covers: [], paragraphs: ["…"], terms: [] },
        },
        {
          toolCallId: "t2",
          messageId: "m2",
          status: "success",
          card: { n: 2, title: "卡 2", covers: [], paragraphs: ["…"], terms: [] },
        },
      ],
      asksOf: () => [],
      questions: [],
      state,
      root: null,
    });
    const result = layoutScroll({
      nodes: graph.nodes,
      edges: graph.edges,
      sizes: sizeMap({ "card:1": { w: 400, h: 100 }, "note:a": { w: 200, h: 80 } }),
      paragraphTops: new Map([["card:1", [20]]]),
      pinned: {},
    });
    expect(result.get("note:a")).toEqual({ x: 524, y: 44 });
    expect(result.get("card:2")).toEqual({ x: 60, y: 24 + 100 + SCROLL.gapY });
  });
});

describe("layoutScroll overlay", () => {
  it("放不下时段落提问浮在卡片右边内边距里，顶边在这一段下面，下一节不被推下去", () => {
    const nodes = [cardNode(1), askNode(1, 1), cardNode(2)];
    const sizes = sizeMap({
      "card:1": { w: 640, h: 300 },
      "ask:1:1": { w: 340, h: 100 },
      "card:2": { w: 640, h: 300 },
    });
    const result = layoutScroll({
      nodes,
      edges: [edge("card:1", "ask:1:1", "ask", 1)],
      sizes,
      paragraphTops: new Map([["card:1", [10, 40, 80]]]),
      paragraphBottoms: new Map([["card:1", [30, 120, 150]]]),
      pinned: {},
      overlayIds: ["ask:1:1"],
    });
    expect(result.get("ask:1:1")).toEqual({ x: 320, y: 148 });
    expect(result.get("card:2")).toEqual({ x: 60, y: 388 });
  });

  it("贴这一节的浮层从第一段上面开始，后面几条依次往下", () => {
    const nodes = [cardNode(1), questionNode(1, "u1"), questionNode(1, "u2"), cardNode(2)];
    const sizes = sizeMap({
      "card:1": { w: 640, h: 300 },
      "q:u1": { w: 340, h: 80 },
      "q:u2": { w: 340, h: 100 },
      "card:2": { w: 640, h: 300 },
    });
    const result = layoutScroll({
      nodes,
      edges: [edge("card:1", "q:u1", "ask"), edge("card:1", "q:u2", "ask")],
      sizes,
      paragraphTops: new Map([["card:1", [50]]]),
      paragraphBottoms: new Map([["card:1", [100]]]),
      pinned: {},
      overlayIds: ["q:u1", "q:u2"],
    });
    expect(result.get("q:u1")).toEqual({ x: 320, y: 74 });
    expect(result.get("q:u2")).toEqual({ x: 320, y: 168 });
    expect(result.get("card:2")).toEqual({ x: 60, y: 388 });
  });

  it("最后一段和只有一段的卡浮层位置也对", () => {
    const nodes = [cardNode(1), askNode(1, 0), questionNode(1, "u1")];
    const sizes = sizeMap({
      "card:1": { w: 640, h: 200 },
      "ask:1:0": { w: 340, h: 100 },
      "q:u1": { w: 340, h: 80 },
    });
    const result = layoutScroll({
      nodes,
      edges: [edge("card:1", "ask:1:0", "ask", 0), edge("card:1", "q:u1", "ask")],
      sizes,
      paragraphTops: new Map([["card:1", [50]]]),
      paragraphBottoms: new Map([["card:1", [100]]]),
      pinned: {},
      overlayIds: ["ask:1:0", "q:u1"],
    });
    expect(result.get("ask:1:0")).toEqual({ x: 320, y: 128 });
    expect(result.get("q:u1")).toEqual({ x: 320, y: 74 });
  });

  it("还没量到段落或卡片时不画浮层", () => {
    const nodes = [cardNode(1), askNode(1, 0), questionNode(1, "u1")];
    const sizes = sizeMap({ "card:1": { w: 640, h: 200 }, "ask:1:0": { w: 340, h: 100 } });
    const noBottoms = layoutScroll({
      nodes,
      edges: [edge("card:1", "ask:1:0", "ask", 0)],
      sizes,
      paragraphTops: new Map([["card:1", [50]]]),
      paragraphBottoms: new Map(),
      pinned: {},
      overlayIds: ["ask:1:0"],
    });
    expect(noBottoms.has("ask:1:0")).toBe(false);
    const noTops = layoutScroll({
      nodes,
      edges: [edge("card:1", "q:u1", "ask")],
      sizes,
      paragraphTops: new Map(),
      paragraphBottoms: new Map(),
      pinned: {},
      overlayIds: ["q:u1"],
    });
    expect(noTops.has("q:u1")).toBe(false);
    const noCardSize = layoutScroll({
      nodes,
      edges: [edge("card:1", "ask:1:0", "ask", 0)],
      sizes: sizeMap({ "ask:1:0": { w: 340, h: 100 } }),
      paragraphTops: new Map([["card:1", [50]]]),
      paragraphBottoms: new Map([["card:1", [100]]]),
      pinned: {},
      overlayIds: ["ask:1:0"],
    });
    expect(noCardSize.has("ask:1:0")).toBe(false);
  });
});
