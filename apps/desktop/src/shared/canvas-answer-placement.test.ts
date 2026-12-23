import { describe, expect, it } from "vitest";
import { applyCanvasPatch, emptyRest, type CanvasDoc, type CanvasDocNode } from "./canvas-doc.js";
import { placeAnswerCard } from "./canvas-answer-placement.js";

const NOW = "2026-12-22T10:00:00.000Z";

function node(id: string, x: number, y: number, width: number, height: number, xuegen: CanvasDocNode["xuegen"] = { kind: "note" }): CanvasDocNode {
  return { id, type: "text", x, y, width, height, text: id, xuegen };
}

function answer(id: string, x: number, y: number, asked: string, height = 200): CanvasDocNode {
  return node(id, x, y, 340, height, {
    kind: "answer",
    answer: { question: "问", title: "答", paragraphs: ["正文"] },
    summary: "小结",
    source: { node: asked },
    at: NOW,
  });
}

function doc(nodes: CanvasDocNode[], edges: CanvasDoc["edges"] = []): CanvasDoc {
  return {
    nodes,
    edges,
    xuegen: { version: 1, title: "画布", subject: null, created: NOW, updated: NOW },
    rest: emptyRest(),
  };
}

describe("placeAnswerCard", () => {
  it("inserts a column between two teaching columns and shifts the right column", () => {
    const c1 = node("c1", 516, 200, 480, 200, { kind: "card" });
    const c2 = node("c2", 1092, 200, 480, 200, { kind: "card" });
    const placed = placeAnswerCard({ nodes: [c1, c2], askedId: "c1", height: 200 });
    expect(placed.x).toBe(516 + 480 + 48);
    expect(placed.y).toBe(200);
    expect(placed.width).toBe(340);
    expect(placed.moves).toEqual([{ id: "c2", x: 1432 }]);
  });

  it("stacks repeated answers on the same card below the last answer with a 32 gap", () => {
    const c1 = node("c1", 516, 200, 480, 200, { kind: "card" });
    const a1 = answer("a1", 1044, 200, "c1");
    const a2 = answer("a2", 1044, 432, "c1");
    const placed = placeAnswerCard({ nodes: [c1, a1, a2], askedId: "c1", height: 200 });
    expect(placed).toMatchObject({ x: 1044, y: 432 + 200 + 32, moves: [] });
  });

  it("keeps edges and moved flags when applying the placement and new node in one patch", () => {
    const c1 = node("c1", 516, 200, 480, 200, { kind: "card" });
    const c2 = node("c2", 1092, 200, 480, 200, { kind: "card", moved: true });
    const original = doc([c1, c2], [{ id: "e1", fromNode: "c1", toNode: "c2", xuegen: { by: "flow" } }]);
    const placed = placeAnswerCard({ nodes: original.nodes, askedId: "c1", height: 200 });
    const result = applyCanvasPatch(
      original,
      {
        addNodes: [answer("new", placed.x, placed.y, "c1")],
        setNodes: placed.moves.map((move) => ({ id: move.id, x: move.x })),
        addEdges: [{ id: "e2", fromNode: "c1", toNode: "new", xuegen: { by: "flow" } }],
      },
      NOW,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.doc.edges).toContainEqual(
      expect.objectContaining({ id: "e1", fromNode: "c1", toNode: "c2", xuegen: { by: "flow" } }),
    );
    expect(result.doc.nodes.find((item) => item.id === "c2")?.xuegen.moved).toBe(true);
    expect(result.doc.nodes.find((item) => item.id === "c2")?.x).toBe(1432);
  });

  it("places a new answer below an asked answer card with a 32 gap", () => {
    const c1 = node("c1", 516, 200, 480, 200, { kind: "card" });
    const a1 = answer("a1", 1044, 200, "c1");
    const placed = placeAnswerCard({ nodes: [c1, a1], askedId: "a1", height: 200 });
    expect(placed).toMatchObject({ x: 1044, y: 200 + 200 + 32, moves: [] });
  });

  it("stacks a follow-up below the last answer under an asked answer card", () => {
    const c1 = node("c1", 516, 200, 480, 200, { kind: "card" });
    const a1 = answer("a1", 1044, 200, "c1");
    const a2 = answer("a2", 1044, 432, "a1");
    const placed = placeAnswerCard({ nodes: [c1, a1, a2], askedId: "a1", height: 200 });
    expect(placed).toMatchObject({ x: 1044, y: 432 + 200 + 32, moves: [] });
  });

  it("puts a canvas-wide answer below all nodes, left aligned", () => {
    const m = node("m1", 100, 50, 320, 200, { kind: "material" });
    const c1 = node("c1", 516, 100, 480, 300, { kind: "card" });
    const placed = placeAnswerCard({ nodes: [m, c1], askedId: null, height: 200 });
    expect(placed).toMatchObject({ x: 100, y: 100 + 300 + 48, moves: [] });
  });

  it("falls back to findEmptyPoint when a wide card cannot be moved", () => {
    const c1 = node("c1", 516, 200, 480, 200, { kind: "card" });
    const wide = node("w1", 200, 200, 900, 200, { kind: "note" });
    const placed = placeAnswerCard({ nodes: [c1, wide], askedId: "c1", height: 200 });
    expect(placed.x).not.toBe(1044);
    expect(placed.x + placed.width).toBeGreaterThanOrEqual(1044 + 340 + 24 - 1);
  });
});
