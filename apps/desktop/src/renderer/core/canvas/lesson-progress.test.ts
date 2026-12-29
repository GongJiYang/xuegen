// @vitest-environment node
import { describe, expect, it } from "vitest";
import { emptyCanvasDoc, emptyRest, type CanvasDoc, type CanvasDocNode } from "@shared/canvas-doc.js";
import { lessonProgressOf } from "./lesson-progress.js";

const NOW = "2026-12-22T10:00:00.000Z";
const KEY = "math/D9";

function materialNode(teach: Record<string, unknown>): CanvasDocNode {
  return {
    id: "m1",
    type: "text",
    x: 0,
    y: 0,
    width: 320,
    height: 200,
    text: "# Book",
    xuegen: {
      kind: "material",
      format: "pdf",
      title: "书",
      file: "raw/books/b.pdf",
      status: "ready",
      sections: [
        { id: "s1", level: 1, title: "§5.1", from: 1, to: 4 },
        { id: "s2", level: 1, title: "§5.2", from: 5, to: 8 },
      ],
      teach,
    },
  };
}

function cardNode(id: string, section: string, at: string, lesson?: string): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 480,
    y: 0,
    width: 480,
    height: 80,
    text: `## ${id}`,
    xuegen: {
      kind: "card",
      card: { n: 1, total: 1, title: id, covers: [], paragraphs: ["正文"], terms: [] },
      summary: "小结",
      source: { material: "m1", section, title: section },
      at,
      ...(lesson === undefined ? {} : { lesson }),
    },
  };
}

function docWith(nodes: CanvasDocNode[], sections: Array<{ material: string; section: string; label: string }>): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: "subject-a", now: NOW });
  return {
    ...doc,
    nodes,
    edges: [],
    rest: emptyRest(),
    xuegen: {
      ...doc.xuegen,
      learning: KEY,
      lessons: {
        [KEY]: {
          course: "math",
          lesson: "D9",
          topic: "D9 主题",
          sections,
          missing: [],
          at: NOW,
        },
      },
    },
  };
}

describe("lessonProgressOf", () => {
  it("counts only cards stamped with the lesson key and skips sections already taught directly", () => {
    const doc = docWith(
      [
        materialNode({
          s1: { status: "done", plan: [{ title: "A" }], cards: ["c1"] },
        }),
        cardNode("c1", "s1", "2026-12-22T10:00:00.000Z"),
        cardNode("c2", "s1", "2026-12-22T10:01:00.000Z", KEY),
      ],
      [
        { material: "m1", section: "s1", label: "§5.1" },
        { material: "m1", section: "s2", label: "§5.2" },
      ],
    );
    const progress = lessonProgressOf(doc, KEY);
    expect(progress.cards).toBe(1);
    expect(progress.next).toEqual({ material: "m1", section: "s2", label: "§5.2" });
    expect(progress.last).toBe("c2");
    expect(progress.finished).toBe(false);
  });

  it("picks the most recently released lesson card and marks the lesson finished when every section is done", () => {
    const doc = docWith(
      [
        materialNode({
          s1: { status: "done", plan: [{ title: "A" }], cards: ["c1"] },
          s2: { status: "done", plan: [{ title: "B" }], cards: ["c2", "c3"] },
        }),
        cardNode("c1", "s1", "2026-12-22T10:00:00.000Z", KEY),
        cardNode("c3", "s2", "2026-12-22T10:03:00.000Z", KEY),
        cardNode("c2", "s2", "2026-12-22T10:02:00.000Z", KEY),
      ],
      [
        { material: "m1", section: "s1", label: "§5.1" },
        { material: "m1", section: "s2", label: "§5.2" },
      ],
    );
    const progress = lessonProgressOf(doc, KEY);
    expect(progress).toMatchObject({ cards: 3, next: null, last: "c3", finished: true });
  });

  it("falls back to the last existing card among the sections when no lesson card exists", () => {
    const doc = docWith(
      [
        materialNode({
          s1: { status: "done", plan: [{ title: "A" }], cards: ["c1"] },
        }),
        cardNode("c1", "s1", "2026-12-22T10:00:00.000Z"),
      ],
      [{ material: "m1", section: "s1", label: "§5.1" }],
    );
    expect(lessonProgressOf(doc, KEY)).toEqual({
      cards: 0,
      next: null,
      last: "c1",
      finished: true,
    });
  });

  it("teaches the lesson topic when sections are empty, counting only cards stamped for the lesson", () => {
    const doc = docWith(
      [
        materialNode({
          s1: { status: "done", plan: [{ title: "A" }], cards: ["c1"] },
        }),
        cardNode("c1", "s1", "2026-12-22T10:00:00.000Z"),
      ],
      [],
    );
    expect(lessonProgressOf(doc, KEY)).toEqual({
      cards: 0,
      next: { material: "@lesson", section: KEY, label: "D9 主题" },
      last: null,
      finished: false,
    });
  });
});
