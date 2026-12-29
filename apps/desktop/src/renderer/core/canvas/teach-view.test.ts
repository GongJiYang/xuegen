// @vitest-environment node
import { describe, expect, it } from "vitest";
import { emptyCanvasDoc, type CanvasDocNode } from "@shared/canvas-doc.js";
import { materialSectionProgress, sectionProgress } from "./teach-view.js";

function materialNode(teach: unknown): CanvasDocNode {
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
      format: "md",
      title: "Book",
      file: "raw/articles/a.md",
      status: "ready",
      sections: [{ id: "s1", level: 1, title: "第一节", from: 1, to: 4 }],
      teach,
    },
  };
}

describe("sectionProgress with ready and no cards yet", () => {
  it("treats a stopped first card as not taught", () => {
    const node = materialNode({
      s1: {
        status: "teaching",
        plan: [{ title: "定义", from: 1, to: 2 }],
        cards: [],
        ready: {
          card: { n: 1, total: 1, title: "定义卡", covers: [], paragraphs: ["正文"], terms: [] },
          summary: "讲清定义。",
        },
      },
    });
    const doc = emptyCanvasDoc({ title: "C", subject: null, now: "2026-12-22T10:00:00.000Z" });
    doc.nodes.push(node);
    expect(sectionProgress(doc, node, "s1")).toEqual({
      status: "none",
      lastCardId: null,
      done: false,
      total: 1,
    });
    expect(materialSectionProgress(doc, node)).toEqual({
      s1: { status: "none", lastCardId: null, done: false, total: 1 },
    });
  });
});
