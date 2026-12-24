import { describe, expect, it } from "vitest";
import { emptyRest, type CanvasDoc, type CanvasDocNode } from "@shared/canvas-doc.js";
import {
  askTargetTitle,
  backTopForOverlap,
  cardTitleForAsk,
  learningCardIdForAsk,
  rectInsideArea,
  rectIntersectsArea,
  rectOutsideViewport,
  rectsOverlap,
  truncateBackTitle,
} from "./ask-view.js";
import { learningCardKey, readLearningCardId, writeLearningCardId } from "./learning-store.js";

function node(id: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 340,
    height: 80,
    text: id,
    xuegen: { kind: "note", shape: "box" },
    ...over,
  };
}

function doc(nodes: CanvasDocNode[]): CanvasDoc {
  return {
    nodes,
    edges: [],
    xuegen: { version: 1, title: "画布", subject: null, created: "c", updated: "u" },
    rest: emptyRest(),
  };
}

describe("ask view", () => {
  it("takes card titles by kind and clips note text to 12 characters", () => {
    const note = node("n1", { text: "一二三四五六七八九十十一十二十三" });
    expect(cardTitleForAsk(note)).toBe("一二三四五六七八九十十一");
    const material = node("m1", {
      xuegen: {
        kind: "material",
        format: "pdf",
        title: "资料标题",
        file: "raw/books/a.pdf",
        status: "ready",
        sections: [],
      },
    });
    expect(cardTitleForAsk(material)).toBe("资料标题");
    const answer = node("a1", {
      xuegen: {
        kind: "answer",
        answer: { question: "问", title: "回答标题", paragraphs: ["正文"] },
        summary: "小结",
        source: { node: "c1" },
        at: "t",
      },
    });
    expect(cardTitleForAsk(answer)).toBe("回答标题");
  });

  it("falls back from selected to learning card and then whole canvas", () => {
    const lesson = node("c1", {
      xuegen: {
        kind: "card",
        card: { n: 1, title: "讲解卡", covers: [], paragraphs: ["正文"], terms: [] },
        summary: "小结",
        source: { material: "m1", section: "s1", title: "节" },
        at: "t",
      },
    });
    const d = doc([lesson, node("n1", { text: "笔记内容" })]);
    expect(askTargetTitle(d, "n1", "c1")).toEqual({ nodeId: "n1", title: "笔记内容" });
    expect(askTargetTitle(d, null, "c1")).toEqual({ nodeId: "c1", title: "讲解卡" });
    expect(askTargetTitle(d, "gone", "gone")).toEqual({ nodeId: null, title: null });
  });

  it("follows an answer source chain back to its lesson card", () => {
    const lesson = node("c1", {
      xuegen: {
        kind: "card",
        card: { n: 1, title: "讲解卡", covers: [], paragraphs: ["正文"], terms: [] },
        summary: "小结",
        source: { material: "m1", section: "s1", title: "节" },
        at: "t",
      },
    });
    const answer = node("a1", {
      xuegen: {
        kind: "answer",
        answer: { question: "问", title: "回答", paragraphs: ["正文"] },
        summary: "小结",
        source: { node: "c1" },
        at: "t",
      },
    });
    const d = doc([lesson, answer]);
    expect(learningCardIdForAsk(d, "a1")).toBe("c1");
    expect(learningCardIdForAsk(d, "c1")).toBe("c1");
    expect(learningCardIdForAsk(d, "missing")).toBeNull();
  });

  it("moves the back button below an overlapping toolbar, else leaves it alone", () => {
    const back = { left: 300, top: 12, right: 500, bottom: 44 };
    expect(backTopForOverlap(back, { left: 0, top: 500, right: 200, bottom: 540 }, 8)).toBeNull();
    expect(backTopForOverlap(back, { left: 320, top: 10, right: 520, bottom: 50 }, 8)).toBe(58);
    expect(backTopForOverlap(back, { left: 320, top: 30, right: 520, bottom: 120 }, 8)).toBe(128);
  });

  it("checks whether two screen rectangles overlap", () => {
    const left = { left: 0, top: 0, right: 100, bottom: 40 };
    expect(rectsOverlap(left, { left: 80, top: 20, right: 200, bottom: 60 })).toBe(true);
    expect(rectsOverlap(left, { left: 100, top: 0, right: 200, bottom: 40 })).toBe(false);
    expect(rectsOverlap(left, { left: 0, top: 40, right: 100, bottom: 80 })).toBe(false);
    expect(rectsOverlap(left, { left: 20, top: 10, right: 80, bottom: 30 })).toBe(true);
  });

  it("truncates back title to 16 characters and detects rectangles outside the viewport", () => {
    expect(truncateBackTitle("短标题")).toBe("短标题");
    const longTitle = "一二三四五六七八九十十一十二十三十四十五";
    expect(truncateBackTitle(longTitle)).toBe(`${[...longTitle].slice(0, 15).join("")}…`);
    const view = { x: 0, y: 0, scale: 1 };
    expect(rectOutsideViewport({ x: 900, y: 0, w: 100, h: 100 }, view, { w: 800, h: 600 })).toBe(true);
    expect(rectOutsideViewport({ x: 700, y: 0, w: 100, h: 100 }, view, { w: 800, h: 600 })).toBe(false);
    expect(rectOutsideViewport({ x: 0, y: 0, w: 100, h: 100 }, { x: 0, y: 0, scale: 0 }, { w: 0, h: 0 })).toBe(false);
  });

  it("checks rectangles against the visible area with insets", () => {
    const view = { x: 0, y: 0, scale: 1 };
    const viewport = { w: 800, h: 600 };
    const insets = { top: 56, right: 24, bottom: 96, left: 24 };
    expect(rectInsideArea({ x: 100, y: 100, w: 200, h: 100 }, view, viewport, insets)).toBe(true);
    expect(rectInsideArea({ x: 100, y: 450, w: 200, h: 100 }, view, viewport, insets)).toBe(false);
    expect(rectIntersectsArea({ x: 100, y: 450, w: 200, h: 100 }, view, viewport, insets)).toBe(true);
    expect(rectIntersectsArea({ x: 100, y: 600, w: 200, h: 100 }, view, viewport, insets)).toBe(false);
  });

  it("stores the learning card per canvas with try/catch fallback", () => {
    window.localStorage.clear();
    expect(readLearningCardId("a")).toBeNull();
    writeLearningCardId("a", "c1");
    expect(window.localStorage.getItem(learningCardKey("a"))).toBe("c1");
    expect(readLearningCardId("a")).toBe("c1");
    writeLearningCardId("a", null);
    expect(readLearningCardId("a")).toBeNull();
    const getItem = window.localStorage.getItem;
    window.localStorage.getItem = () => {
      throw new Error("blocked");
    };
    expect(readLearningCardId("a")).toBeNull();
    window.localStorage.getItem = getItem;
  });
});
