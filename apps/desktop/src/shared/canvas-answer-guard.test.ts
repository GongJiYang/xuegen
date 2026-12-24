import { describe, expect, it } from "vitest";
import { isDataRequest } from "./data-protocol.js";
import { parseCanvasDoc, serializeCanvasDoc, type CanvasDocNode } from "./canvas-doc.js";

function answerNode(overrides: Record<string, unknown> = {}): CanvasDocNode {
  return {
    id: "a1",
    type: "text",
    x: 1044,
    y: 200,
    width: 340,
    height: 300,
    text: "## 答\n\n正文",
    xuegen: {
      kind: "answer",
      answer: { question: "为什么？", title: "因为", paragraphs: ["正文。"] },
      summary: "小结。",
      source: { node: "c1", material: "m1", section: "s1" },
      tone: 2,
      at: "2026-12-22T10:00:00.000Z",
      ...overrides,
    },
  };
}

describe("canvas answer fields", () => {
  it("accepts a valid answer node in a patch and rejects malformed fields", () => {
    const valid = { kind: "canvas.patch", id: "canvas-1", patch: { addNodes: [answerNode()] } };
    expect(isDataRequest(valid)).toBe(true);
    const invalid: unknown[] = [
      answerNode({ answer: null }),
      answerNode({ answer: { question: "", title: "x", paragraphs: ["y"] } }),
      answerNode({ answer: { question: "q", title: "", paragraphs: ["y"] } }),
      answerNode({ answer: { question: "q", title: "t", paragraphs: [] } }),
      answerNode({ answer: { question: "q", title: "t", paragraphs: [1] } }),
      answerNode({ answer: { question: "q", quote: 1, title: "t", paragraphs: ["y"] } }),
      answerNode({ summary: 1 }),
      answerNode({ source: null }),
      answerNode({ source: { node: 1 } }),
      answerNode({ tone: 9 }),
      answerNode({ at: 1 }),
    ];
    for (const bad of invalid) {
      expect(
        isDataRequest({ kind: "canvas.patch", id: "canvas-1", patch: { addNodes: [bad] } }),
        JSON.stringify(bad),
      ).toBe(false);
    }
  });

  it("reads and writes an answer node from an external canvas file", () => {
    const node = answerNode();
    const text = JSON.stringify({ nodes: [node], edges: [] });
    const parsed = parseCanvasDoc(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.doc.nodes[0]?.xuegen).toEqual(node.xuegen);
    const roundTrip = parseCanvasDoc(serializeCanvasDoc(parsed.doc));
    expect(roundTrip).toEqual(parsed);
  });
});
