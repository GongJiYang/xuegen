import { describe, expect, it } from "vitest";
import { emptyCanvasState } from "@shared/lesson-canvas.js";
import type { CanvasState } from "@shared/lesson-canvas.js";
import type { ArticleCard } from "../lesson-article/cards.js";
import type { ParagraphAsk } from "../lesson-article/use-lesson-asks.js";
import { asksOverlay, foldAsks, paragraphAskKey } from "./asks-fold.js";
import { canvasGraph } from "./graph.js";
import type { CanvasNodeView } from "./graph.js";

function card(n: number, paragraphs = ["第一段", "第二段"]): ArticleCard {
  return {
    toolCallId: `t${n}`,
    messageId: `m${n}`,
    status: "success",
    card: { n, title: `卡 ${n}`, covers: [], paragraphs, terms: [] },
  };
}

function ask(paragraph: number, question: string, at: string): ParagraphAsk {
  return { paragraph, question, answer: "答", error: null, at };
}

function state(overrides: Partial<CanvasState> = {}): CanvasState {
  return { ...emptyCanvasState(), ...overrides };
}

function graphOf({
  cards,
  asksOf = () => [],
  questions = [],
  canvasState = state(),
}: {
  cards: ArticleCard[];
  asksOf?: (card: ArticleCard) => ParagraphAsk[];
  questions?: { key: string; cardN: number; question: string; answer: string; streaming: boolean }[];
  canvasState?: CanvasState;
}): { nodes: CanvasNodeView[]; edges: ReturnType<typeof canvasGraph>["edges"] } {
  return canvasGraph({
    cards,
    asksOf,
    questions,
    state: canvasState,
    root: null,
  });
}

describe("asksOverlay", () => {
  it("宽除以缩放放得下卡、间隔、提问和两边各 24 时不用浮层", () => {
    expect(asksOverlay(1092, 1)).toBe(false);
    expect(asksOverlay(1200, 1)).toBe(false);
    expect(asksOverlay(1092 * 1.5, 1.5)).toBe(false);
    expect(asksOverlay(852, 1)).toBe(true);
    expect(asksOverlay(1091, 1)).toBe(true);
    expect(asksOverlay(0, 1)).toBe(false);
  });
});

describe("foldAsks", () => {
  it("收着时只留卡片，按段和按节分别计数", () => {
    const graph = graphOf({
      cards: [card(1), card(2)],
      asksOf: (entry) => (entry.card.n === 2 ? [ask(1, "为什么", "t1")] : []),
      questions: [
        { key: "u1", cardN: 1, question: "第一节问一", answer: "答", streaming: false },
        { key: "u2", cardN: 1, question: "第一节问二", answer: "答", streaming: false },
      ],
    });
    const result = foldAsks({
      nodes: graph.nodes,
      edges: graph.edges,
      state: state(),
      expanded: null,
      overlay: false,
    });
    expect(result.nodes.map((node) => node.id)).toEqual(["card:1", "card:2"]);
    expect(result.edges.some((edge) => edge.kind === "ask")).toBe(false);
    expect(result.paragraphCounts.get(paragraphAskKey(2, 1))).toBe(1);
    expect(result.paragraphCounts.size).toBe(1);
    expect(result.sectionCounts.get(1)).toBe(2);
    expect(result.sectionCounts.size).toBe(1);
  });

  it("拖过、上过色、连过线、挂着笔记的提问一直画着，也不计数", () => {
    const canvasState = state({
      positions: { "ask:1:0": { x: 10, y: 20 } },
      colors: { "ask:1:1": "2" },
      links: [{ id: "l1", from: "q:u1", to: "card:1", color: null, label: "" }],
      notes: [{ id: "note:a", parent: "ask:1:1", paragraph: null, quote: null, text: "笔记", shape: "box" }],
    });
    const graph = graphOf({
      cards: [card(1)],
      asksOf: () => [
        ask(0, "拖过", "t1"),
        ask(1, "上色", "t2"),
        ask(1, "连线", "t3"),
      ],
      questions: [{ key: "u1", cardN: 1, question: "挂笔记", answer: "答", streaming: false }],
      canvasState,
    });
    const result = foldAsks({
      nodes: graph.nodes,
      edges: graph.edges,
      state: canvasState,
      expanded: null,
      overlay: false,
    });
    expect(result.nodes.map((node) => node.id)).toEqual([
      "card:1",
      "ask:1:0",
      "ask:1:1",
      "q:u1",
      "note:a",
    ]);
    expect(result.paragraphCounts.size).toBe(0);
    expect(result.sectionCounts.size).toBe(0);
  });

  it("展开一段只露出那一段；展开一节只露出那一节未动过的提问", () => {
    const graph = graphOf({
      cards: [card(1), card(2)],
      asksOf: (entry) => (entry.card.n === 1 ? [ask(0, "问一", "t1")] : [ask(1, "问二", "t2")]),
      questions: [
        { key: "u1", cardN: 1, question: "问甲", answer: "答", streaming: false },
        { key: "u2", cardN: 1, question: "问乙", answer: "答", streaming: false },
        { key: "u3", cardN: 2, question: "问丙", answer: "答", streaming: false },
      ],
    });
    const expandedAsk = foldAsks({
      nodes: graph.nodes,
      edges: graph.edges,
      state: state(),
      expanded: { kind: "ask", cardN: 1, paragraph: 0 },
      overlay: false,
    });
    expect(expandedAsk.nodes.map((node) => node.id)).toEqual(["card:1", "ask:1:0", "card:2"]);
    expect(expandedAsk.expandedIds).toEqual(["ask:1:0"]);
    expect(expandedAsk.edges.some((edge) => edge.to === "ask:1:0")).toBe(true);
    const expandedSection = foldAsks({
      nodes: graph.nodes,
      edges: graph.edges,
      state: state(),
      expanded: { kind: "section", cardN: 1 },
      overlay: false,
    });
    expect(expandedSection.nodes.map((node) => node.id)).toEqual([
      "card:1",
      "q:u1",
      "q:u2",
      "card:2",
    ]);
    expect(expandedSection.expandedIds).toEqual(["q:u1", "q:u2"]);
  });

  it("浮层时不画展开那处的连线，并标出浮层节点", () => {
    const graph = graphOf({
      cards: [card(1)],
      questions: [{ key: "u1", cardN: 1, question: "问", answer: "答", streaming: false }],
    });
    const result = foldAsks({
      nodes: graph.nodes,
      edges: graph.edges,
      state: state(),
      expanded: { kind: "section", cardN: 1 },
      overlay: true,
    });
    expect(result.nodes.map((node) => node.id)).toEqual(["card:1", "q:u1"]);
    expect(result.overlayIds).toEqual(["q:u1"]);
    expect(result.edges.some((edge) => edge.kind === "ask")).toBe(false);
  });
});
