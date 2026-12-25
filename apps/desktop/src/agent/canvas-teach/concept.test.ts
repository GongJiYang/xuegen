import { describe, expect, it } from "vitest";
import { buildConceptNode } from "../../shared/canvas-concept.js";
import { emptyCanvasDoc, type CanvasDoc } from "../../shared/canvas-doc.js";
import { linkedCardsFrom, otherCardsFrom } from "./cards.js";

const NOW = "2026-12-22T10:00:00.000Z";

describe("teach context with concept cards", () => {
  it("lists other concept cards by title and summary and linked concept full text", () => {
    const concept = buildConceptNode({
      id: "k1",
      x: 0,
      y: 0,
      path: "wiki/knowledge/concepts/demo/010-alpha.md",
      title: "甲概念",
      summary: "甲的定义。",
      course: "demo",
      chapter: "Ch1",
      section: "§1.1",
      pages: null,
      lesson: null,
      lessonDate: null,
    });
    const conceptWithText = { ...concept, text: "CONCEPT_FULL_TEXT" };
    const doc: CanvasDoc = {
      ...emptyCanvasDoc({ title: "C", subject: null, now: NOW }),
      nodes: [
        conceptWithText,
        {
          id: "c1",
          type: "text",
          x: 0,
          y: 0,
          width: 480,
          height: 200,
          text: "卡",
          xuegen: {
            kind: "card",
            card: { n: 1, total: 1, title: "讲解卡", paragraphs: ["卡"], terms: [] },
            summary: "讲解小结",
            source: { material: "m1", section: "s1", title: "节" },
            at: NOW,
          },
        },
      ],
      edges: [{ id: "e1", fromNode: "c1", toNode: "k1", xuegen: { by: "user" } }],
    };
    const state = { status: "teaching" as const, plan: [{ title: "一" }], cards: ["c1"] };
    expect(otherCardsFrom(doc, state)).toContainEqual({ title: "甲概念", summary: "甲的定义。" });
    expect(linkedCardsFrom(doc, state)).toEqual([{ title: "甲概念", text: "CONCEPT_FULL_TEXT" }]);
  });
});

describe("teach linked notes", () => {
  function note(id: string, text: string): CanvasDoc["nodes"][number] {
    return { id, type: "text", x: 0, y: 0, width: 200, height: 80, text, xuegen: { kind: "note" } };
  }

  const card: CanvasDoc["nodes"][number] = {
    id: "c1",
    type: "text",
    x: 0,
    y: 0,
    width: 480,
    height: 200,
    text: "卡",
    xuegen: {
      kind: "card",
      card: { n: 1, total: 1, title: "讲解卡", paragraphs: ["卡"], terms: [] },
      summary: "讲解小结",
      source: { material: "m1", section: "s1", title: "节" },
      at: NOW,
    },
  };
  const state = { status: "teaching" as const, plan: [{ title: "一" }], cards: ["c1"] };

  function cardNode(id: string, title: string, section = "s1"): CanvasDoc["nodes"][number] {
    return {
      id,
      type: "text",
      x: 0,
      y: 0,
      width: 480,
      height: 200,
      text: title,
      xuegen: {
        kind: "card",
        card: { n: 1, total: 4, title, paragraphs: [title], terms: [] },
        summary: "",
        source: { material: "m1", section, title: "节" },
        at: NOW,
      },
    };
  }

  it("收 user / ai 线连着且有文字的笔记，不收 flow、没连线、空文字的", () => {
    const doc: CanvasDoc = {
      ...emptyCanvasDoc({ title: "C", subject: null, now: NOW }),
      nodes: [
        card,
        note("n-user", "用户笔记"),
        note("n-ai", "学根连的笔记"),
        note("n-flow", "流程连的笔记"),
        note("n-none", "没连线的笔记"),
        note("n-empty", ""),
        note("n-blank", "   "),
      ],
      edges: [
        { id: "e1", fromNode: "c1", toNode: "n-user", xuegen: { by: "user" } },
        { id: "e2", fromNode: "n-ai", toNode: "c1", xuegen: { by: "ai" } },
        { id: "e3", fromNode: "c1", toNode: "n-flow", xuegen: { by: "flow" } },
        { id: "e4", fromNode: "c1", toNode: "n-empty", xuegen: { by: "user" } },
        { id: "e5", fromNode: "c1", toNode: "n-blank", xuegen: { by: "ai" } },
      ],
    };
    expect(linkedCardsFrom(doc, state)).toEqual([
      { title: "用户笔记", text: "用户笔记" },
      { title: "学根连的笔记", text: "学根连的笔记" },
    ]);
  });

  it("数量上限仍是 3 张", () => {
    const doc: CanvasDoc = {
      ...emptyCanvasDoc({ title: "C", subject: null, now: NOW }),
      nodes: [card, note("n1", "一"), note("n2", "二"), note("n3", "三"), note("n4", "四")],
      edges: [
        { id: "e1", fromNode: "c1", toNode: "n1", xuegen: { by: "user" } },
        { id: "e2", fromNode: "c1", toNode: "n2", xuegen: { by: "user" } },
        { id: "e3", fromNode: "c1", toNode: "n3", xuegen: { by: "user" } },
        { id: "e4", fromNode: "c1", toNode: "n4", xuegen: { by: "user" } },
      ],
    };
    expect(linkedCardsFrom(doc, state)).toHaveLength(3);
  });

  it("讲第 4 张时收连在第 1 张上的笔记，别的小节、flow 和没连线的不收", () => {
    const doc: CanvasDoc = {
      ...emptyCanvasDoc({ title: "C", subject: null, now: NOW }),
      nodes: [
        card,
        cardNode("c2", "第二张"),
        cardNode("c3", "第三张"),
        cardNode("other", "别节卡", "s2"),
        note("n-first", "第一张的笔记"),
        note("n-other", "别节的笔记"),
        note("n-flow", "流程笔记"),
        note("n-none", "没连线的笔记"),
      ],
      edges: [
        { id: "e1", fromNode: "c1", toNode: "n-first", xuegen: { by: "user" } },
        { id: "e2", fromNode: "other", toNode: "n-other", xuegen: { by: "user" } },
        { id: "e3", fromNode: "c1", toNode: "n-flow", xuegen: { by: "flow" } },
      ],
    };
    const fourth = {
      status: "teaching" as const,
      plan: [{ title: "一" }, { title: "二" }, { title: "三" }, { title: "四" }],
      cards: ["c1", "c2", "c3"],
    };
    expect(linkedCardsFrom(doc, fourth)).toEqual([{ title: "第一张的笔记", text: "第一张的笔记" }]);
  });

  it("笔记去重、离现在最近的卡优先，最多 3 条且不和卡片类互挤", () => {
    const doc: CanvasDoc = {
      ...emptyCanvasDoc({ title: "C", subject: null, now: NOW }),
      nodes: [
        card,
        cardNode("c2", "第二张"),
        cardNode("c3", "第三张"),
        cardNode("k1", "卡1"),
        cardNode("k2", "卡2"),
        cardNode("k3", "卡3"),
        cardNode("k4", "卡4"),
        note("n-old", "旧笔记"),
        note("n-mid", "中间笔记"),
        note("n-new", "新笔记"),
        note("n-dup", "重复笔记"),
      ],
      edges: [
        { id: "e1", fromNode: "c3", toNode: "k1", xuegen: { by: "user" } },
        { id: "e2", fromNode: "c3", toNode: "k2", xuegen: { by: "user" } },
        { id: "e3", fromNode: "c3", toNode: "k3", xuegen: { by: "user" } },
        { id: "e4", fromNode: "c3", toNode: "k4", xuegen: { by: "user" } },
        { id: "e5", fromNode: "c1", toNode: "n-old", xuegen: { by: "user" } },
        { id: "e6", fromNode: "c2", toNode: "n-mid", xuegen: { by: "ai" } },
        { id: "e7", fromNode: "c3", toNode: "n-new", xuegen: { by: "user" } },
        { id: "e8", fromNode: "n-dup", toNode: "c1", xuegen: { by: "ai" } },
        { id: "e9", fromNode: "c3", toNode: "n-dup", xuegen: { by: "user" } },
      ],
    };
    const state = {
      status: "teaching" as const,
      plan: [{ title: "一" }, { title: "二" }, { title: "三" }, { title: "四" }],
      cards: ["c1", "c2", "c3"],
    };
    expect(linkedCardsFrom(doc, state)).toEqual([
      { title: "卡1", text: "卡1" },
      { title: "卡2", text: "卡2" },
      { title: "卡3", text: "卡3" },
      { title: "新笔记", text: "新笔记" },
      { title: "重复笔记", text: "重复笔记" },
      { title: "中间笔记", text: "中间笔记" },
    ]);
  });
});
