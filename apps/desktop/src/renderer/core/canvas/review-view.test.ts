import { describe, expect, it } from "vitest";
import { emptyCanvasDoc, emptyRest, type CanvasDoc, type CanvasDocNode } from "@shared/canvas-doc.js";
import { reviewableLessonCard } from "./review-view.js";

const NOW = "2026-12-28T09:00:00.000Z";

function doc(free?: CanvasDoc["xuegen"]["free"]): CanvasDoc {
  const base = emptyCanvasDoc({ title: "画布", subject: "subject-a", now: NOW });
  const material: CanvasDocNode = {
    id: "m1",
    type: "text",
    x: 0,
    y: 0,
    width: 320,
    height: 80,
    text: "# Stars",
    xuegen: {
      kind: "material",
      format: "pdf",
      title: "Stars",
      file: "raw/books/stars.md",
      shelf: "stars",
      pages: 100,
      status: "ready",
      sections: [
        { id: "s2", level: 2, title: "5.5 算法正确性", from: 50, to: 59 },
        { id: "s3", level: 2, title: "5.6 终止性", from: 60, to: 69 },
      ],
    },
  };
  return {
    ...base,
    nodes: [material],
    edges: [],
    rest: emptyRest(),
    xuegen: { ...base.xuegen, ...(free === undefined ? {} : { free }) },
  };
}

function card(id: string, section: string, lesson?: string): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 480,
    y: 0,
    width: 480,
    height: 80,
    text: `## 卡 ${id}`,
    xuegen: {
      kind: "card",
      card: { n: 1, total: 1, title: `卡 ${id}`, covers: [], paragraphs: ["正文"], terms: [] },
      summary: "小结",
      source: { material: "m1", section, title: section },
      at: NOW,
      ...(lesson === undefined ? {} : { lesson }),
    },
  };
}

describe("reviewableLessonCard", () => {
  it("accepts cards with a lesson key, and cards in the free section, but not old cards outside it", () => {
    const free = { material: "m1", section: "s2", label: "§5.5", at: NOW };
    expect(reviewableLessonCard(doc(free), card("c1", "s2", "math/D10"))).toBe(true);
    expect(reviewableLessonCard(doc(free), card("c2", "s2"))).toBe(true);
    expect(reviewableLessonCard(doc(free), card("c3", "s3"))).toBe(false);
    expect(reviewableLessonCard(doc(undefined), card("c4", "s2"))).toBe(false);
  });
});
