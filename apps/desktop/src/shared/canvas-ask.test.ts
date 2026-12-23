import { describe, expect, it } from "vitest";
import { isHostToAgentMessage } from "./protocol.js";
import {
  ANSWER_CARD_WIDTH,
  buildAnswerNode,
  estimateAnswerHeight,
  isCanvasAskRequest,
  isCanvasGradeRequest,
  type CanvasAskRequest,
  type CanvasGradeRequest,
} from "./canvas-ask.js";

const ask: CanvasAskRequest = {
  type: "canvas-ask",
  requestId: "r1",
  canvasId: "2026-12-22-01",
  nodeId: "c1",
  question: "为什么？",
  quote: "原文一句",
};

const grade: CanvasGradeRequest = {
  type: "canvas-grade",
  requestId: "r2",
  canvasId: "2026-12-22-01",
  nodeId: "c1",
  answer: "我的答案",
};

describe("canvas ask/grade requests", () => {
  it("accepts valid ask and grade requests", () => {
    expect(isCanvasAskRequest(ask)).toBe(true);
    expect(isCanvasAskRequest({ ...ask, nodeId: null, quote: undefined })).toBe(true);
    expect(isCanvasGradeRequest(grade)).toBe(true);
    expect(isHostToAgentMessage(ask)).toBe(true);
    expect(isHostToAgentMessage(grade)).toBe(true);
  });

  it("rejects bad ask fields and extra keys", () => {
    const invalid: unknown[] = [
      null,
      {},
      { ...ask, requestId: "" },
      { ...ask, canvasId: "bad/id" },
      { ...ask, nodeId: "" },
      { ...ask, nodeId: 1 },
      { ...ask, question: "" },
      { ...ask, question: "字".repeat(1001) },
      { ...ask, quote: "字".repeat(601) },
      { ...ask, quote: "" },
      { ...ask, extra: true },
      { ...ask, type: "other" },
    ];
    for (const item of invalid) {
      expect(isCanvasAskRequest(item as Record<string, unknown>), JSON.stringify(item)).toBe(false);
      expect(isHostToAgentMessage(item), JSON.stringify(item)).toBe(false);
    }
  });

  it("rejects bad grade fields", () => {
    const invalid: unknown[] = [
      null,
      {},
      { ...grade, nodeId: null },
      { ...grade, nodeId: "" },
      { ...grade, answer: "" },
      { ...grade, answer: "字".repeat(1001) },
      { ...grade, extra: true },
    ];
    for (const item of invalid) {
      expect(isCanvasGradeRequest(item as Record<string, unknown>), JSON.stringify(item)).toBe(false);
      expect(isHostToAgentMessage(item), JSON.stringify(item)).toBe(false);
    }
  });
});

describe("answer node", () => {
  it("builds an answer node with width 340 and markdown for Obsidian", () => {
    const node = buildAnswerNode({
      id: "a1",
      x: 1044,
      y: 200,
      height: 320,
      question: "为什么？",
      quote: "原文一句",
      title: "因为定义",
      paragraphs: ["第一段。", "第二段。"],
      summary: "结论。",
      source: { node: "c1", material: "m1", section: "s1" },
      tone: 2,
      at: "2026-12-22T10:00:00.000Z",
    });
    expect(node).toMatchObject({
      id: "a1",
      type: "text",
      x: 1044,
      y: 200,
      width: ANSWER_CARD_WIDTH,
      height: 320,
      xuegen: {
        kind: "answer",
        answer: {
          question: "为什么？",
          quote: "原文一句",
          title: "因为定义",
          paragraphs: ["第一段。", "第二段。"],
        },
        summary: "结论。",
        source: { node: "c1", material: "m1", section: "s1" },
        tone: 2,
        at: "2026-12-22T10:00:00.000Z",
      },
    });
    expect(node.text).toContain("因为定义");
    expect(node.text).toContain("为什么？");
    expect(node.text).toContain("原文一句");
    expect(node.text).toContain("第一段。");
    expect(node.text).toContain("第二段。");
  });

  it("estimates height from paragraphs", () => {
    const short = estimateAnswerHeight({ question: "问", paragraphs: ["短"] });
    const long = estimateAnswerHeight({ question: "问", paragraphs: ["字".repeat(100)] });
    expect(short).toBeGreaterThan(0);
    expect(long).toBeGreaterThan(short);
  });
});
