import { describe, expect, it } from "vitest";
import { emptyCanvasState } from "@shared/lesson-canvas.js";
import type { CanvasState } from "@shared/lesson-canvas.js";
import type { ArticleCard } from "../lesson-article/cards.js";
import type { ArticleNote } from "../lesson-article/layout.js";
import type { ParagraphAsk } from "../lesson-article/use-lesson-asks.js";
import { canvasGraph, cardNodeId } from "./graph.js";

function card(n: number): ArticleCard {
  return {
    toolCallId: `t${n}`,
    messageId: `m${n}`,
    status: "success",
    card: { n, title: `卡 ${n}`, covers: [], paragraphs: ["…"], terms: [] },
  };
}

function ask(paragraph: number, question: string, at: string): ParagraphAsk {
  return { paragraph, question, answer: "答", error: null, at };
}

function question(key: string, cardN: number): ArticleNote {
  return { key, cardN, question: `问 ${key}`, answer: "答", streaming: false };
}

describe("canvasGraph", () => {
  it("两张卡、一段提问、一条输入框提问、一个笔记、一条手动连线的完整图", () => {
    const asks = [ask(1, "问一", "2026-12-01T00:00:00Z"), ask(1, "问二", "2026-12-01T00:01:00Z")];
    const state: CanvasState = {
      ...emptyCanvasState(),
      colors: { "card:2": "2", "ask:1:1": "3", "q:u1": "1", "note:n1": "5" },
      notes: [
        {
          id: "note:n1",
          parent: "card:1",
          paragraph: 1,
          quote: "引用",
          text: "笔记",
          shape: "box",
        },
      ],
      links: [
        { id: "l1", from: "ask:1:1", to: "card:2", color: "4", label: "追问" },
        { id: "l2", from: "card:1", to: "note:missing", color: null, label: "断的" },
      ],
    };
    const graph = canvasGraph({
      cards: [card(2), card(1)],
      asksOf: (entry) => (entry.card.n === 1 ? asks : []),
      questions: [question("u1", 1)],
      state,
      root: null,
    });
    expect(graph.nodes.map((node) => node.id)).toEqual(["card:1", "ask:1:1", "q:u1", "note:n1", "card:2"]);
    expect(graph.nodes[0]).toMatchObject({ kind: "card", card: { card: { n: 1 } } });
    expect(graph.nodes[1]).toMatchObject({
      id: "ask:1:1",
      kind: "ask",
      cardId: "card:1",
      paragraph: 1,
      asks,
    });
    expect(graph.nodes[2]).toMatchObject({
      id: "q:u1",
      kind: "question",
      cardId: "card:1",
      note: { key: "u1" },
    });
    expect(graph.nodes[3]).toMatchObject({ id: "note:n1", kind: "note" });
    expect(graph.edges).toEqual([
      {
        id: "seq:card:1:card:2",
        from: "card:1",
        to: "card:2",
        kind: "seq",
        paragraph: null,
        color: "2",
        label: "",
        ai: false,
      },
      {
        id: "ask:ask:1:1",
        from: "card:1",
        to: "ask:1:1",
        kind: "ask",
        paragraph: 1,
        color: "3",
        label: "",
        ai: false,
      },
      {
        id: "ask:q:u1",
        from: "card:1",
        to: "q:u1",
        kind: "ask",
        paragraph: null,
        color: "1",
        label: "",
        ai: false,
      },
      {
        id: "note:note:n1",
        from: "card:1",
        to: "note:n1",
        kind: "note",
        paragraph: 1,
        color: "5",
        label: "",
        ai: false,
      },
      {
        id: "link:l1",
        from: "ask:1:1",
        to: "card:2",
        kind: "link",
        paragraph: null,
        color: "4",
        label: "追问",
        ai: false,
      },
    ]);
  });

  it("note 的 parent 被删后挂到末尾、连线消失", () => {
    const state: CanvasState = {
      ...emptyCanvasState(),
      notes: [
        { id: "note:a", parent: "card:1", paragraph: null, quote: null, text: "甲", shape: "box" },
        { id: "note:b", parent: "note:gone", paragraph: null, quote: null, text: "乙", shape: "box" },
      ],
    };
    const graph = canvasGraph({
      cards: [card(1)],
      asksOf: () => [],
      questions: [],
      state,
      root: null,
    });
    expect(graph.nodes.map((node) => node.id)).toEqual(["card:1", "note:a", "note:b"]);
    expect(graph.edges).toEqual([
      {
        id: "note:note:a",
        from: "card:1",
        to: "note:a",
        kind: "note",
        paragraph: null,
        color: null,
        label: "",
        ai: false,
      },
    ]);
  });

  it("子笔记跟在父笔记后面，父笔记存在时连线保留", () => {
    const state: CanvasState = {
      ...emptyCanvasState(),
      notes: [
        { id: "note:a", parent: "card:1", paragraph: 0, quote: null, text: "父", shape: "box" },
        { id: "note:b", parent: "note:a", paragraph: null, quote: null, text: "子", shape: "box" },
      ],
    };
    const graph = canvasGraph({
      cards: [card(1)],
      asksOf: () => [],
      questions: [],
      state,
      root: null,
    });
    expect(graph.nodes.map((node) => node.id)).toEqual(["card:1", "note:a", "note:b"]);
    expect(graph.edges.map((edge) => [edge.kind, edge.from, edge.to])).toEqual([
      ["note", "card:1", "note:a"],
      ["note", "note:a", "note:b"],
    ]);
  });

  it("root 不为 null 时有 root 节点并连到每张卡，为 null 时没有 root 连线", () => {
    const withRoot = canvasGraph({
      cards: [card(1), card(2)],
      asksOf: () => [],
      questions: [],
      state: { ...emptyCanvasState(), colors: { "card:1": "6" } },
      root: "数列与求和",
    });
    expect(withRoot.nodes[0]).toEqual({ id: "root", kind: "root", title: "数列与求和" });
    expect(withRoot.nodes.map((node) => node.id)).toEqual(["root", "card:1", "card:2"]);
    expect(withRoot.edges.map((edge) => [edge.kind, edge.from, edge.to, edge.color])).toEqual([
      ["seq", "card:1", "card:2", null],
      ["root", "root", "card:1", "6"],
      ["root", "root", "card:2", null],
    ]);
    const withoutRoot = canvasGraph({
      cards: [card(1)],
      asksOf: () => [],
      questions: [],
      state: emptyCanvasState(),
      root: null,
    });
    expect(withoutRoot.edges.some((edge) => edge.kind === "root")).toBe(false);
    expect(withoutRoot.nodes.some((node) => node.kind === "root")).toBe(false);
  });

  it("cardNodeId 生成 card:<n>", () => {
    expect(cardNodeId(3)).toBe("card:3");
  });

  it("存档里对不上的旧编号不报错，提问卡还在，旧编号上的笔记仍显示", () => {
    const state: CanvasState = {
      ...emptyCanvasState(),
      positions: { "q:old-id": { x: 1, y: 2 } },
      colors: { "q:old-id": "3" },
      notes: [
        { id: "note:n1", parent: "q:old-id", paragraph: null, quote: null, text: "旧笔记", shape: "box" },
      ],
      links: [
        { id: "l1", from: "q:old-id", to: "card:1", color: "4", label: "旧线" },
        { id: "l2", from: "q:new-id", to: "q:old-id", color: null, label: "半截" },
      ],
    };
    const graph = canvasGraph({
      cards: [card(1)],
      asksOf: () => [],
      questions: [question("new-id", 1)],
      state,
      root: null,
    });
    expect(graph.nodes.map((node) => node.id)).toEqual(["card:1", "q:new-id", "note:n1"]);
    expect(graph.edges.map((edge) => edge.id)).not.toContain("link:l1");
    expect(graph.edges.map((edge) => edge.id)).not.toContain("link:l2");
    expect(graph.edges.some((edge) => edge.kind === "note")).toBe(false);
    expect(graph.edges.find((edge) => edge.id === "ask:q:new-id")?.color).toBeNull();
  });
});

describe("canvasGraph open", () => {
  it("open 里的段落即使没有问答也生成空 ask 节点和 ask 连线", () => {
    const graph = canvasGraph({
      cards: [card(1)],
      asksOf: () => [],
      questions: [],
      state: emptyCanvasState(),
      root: null,
      open: [
        { n: 1, paragraph: 2 },
        { n: 2, paragraph: 0 },
      ],
    });
    expect(graph.nodes.map((node) => node.id)).toEqual(["card:1", "ask:1:2"]);
    expect(graph.nodes[1]).toMatchObject({
      id: "ask:1:2",
      kind: "ask",
      cardId: "card:1",
      paragraph: 2,
      asks: [],
    });
    expect(graph.edges).toEqual([
      {
        id: "ask:ask:1:2",
        from: "card:1",
        to: "ask:1:2",
        kind: "ask",
        paragraph: 2,
        color: null,
        label: "",
        ai: false,
      },
    ]);
  });

  it("open 和已有问答同一段只生成一个节点，按段落排序", () => {
    const askOne = ask(0, "问", "2026-12-01T00:00:00Z");
    const graph = canvasGraph({
      cards: [card(1)],
      asksOf: () => [askOne],
      questions: [],
      state: emptyCanvasState(),
      root: null,
      open: [
        { n: 1, paragraph: 0 },
        { n: 1, paragraph: 1 },
      ],
    });
    expect(graph.nodes.map((node) => node.id)).toEqual(["card:1", "ask:1:0", "ask:1:1"]);
    expect(graph.nodes[1]).toMatchObject({ id: "ask:1:0", asks: [askOne] });
    expect(graph.nodes[2]).toMatchObject({ id: "ask:1:1", asks: [] });
    expect(graph.edges.map((edge) => edge.to)).toEqual(["ask:1:0", "ask:1:1"]);
  });
});
