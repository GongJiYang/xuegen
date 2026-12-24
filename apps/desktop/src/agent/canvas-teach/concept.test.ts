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
});
