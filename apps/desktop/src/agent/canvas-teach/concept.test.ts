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
