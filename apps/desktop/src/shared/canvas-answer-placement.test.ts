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

  it("puts the answer below an immovable card in another column instead of jumping sideways", () => {
    const c1 = node("c1", 516, 200, 480, 200, { kind: "card" });
    const wide = node("w1", 200, 200, 900, 200, { kind: "note" });
    const placed = placeAnswerCard({ nodes: [c1, wide], askedId: "c1", height: 200 });
    expect(placed).toMatchObject({ x: 1044, y: 432, moves: [] });
  });

  it("places follow-ups right below the last answer and pushes same-column cards keeping original gaps", () => {
    const a = node("A", 256, -100, 480, 811, { kind: "card" });
    const b = node("B", 256, 850, 480, 400, { kind: "card" });
    const a1 = answer("a1", 784, -100, "A", 430);
    const a2 = answer("a2", 784, 566, "B", 463);
    const a3 = answer("a3", 784, 1130, "B", 436);
    const note = node("n", 784, 1628, 340, 80, { kind: "note" });
    const nodes = [a, b, a1, a2, a3, note];
    for (const askedId of ["A", "a1"]) {
      const placed = placeAnswerCard({ nodes, askedId, height: 420 });
      expect(placed).toMatchObject({
        x: 784,
        y: 362,
        moves: [
          { id: "a2", y: 1018 },
          { id: "a3", y: 1582 },
          { id: "n", y: 2080 },
        ],
      });
    }
  });

  it("only pushes cards that would be covered and ignores cards far below", () => {
    const c1 = node("c1", 0, 0, 480, 200, { kind: "card" });
    const b = node("B", 0, 400, 480, 200, { kind: "card" });
    const a1 = answer("a1", 528, 0, "c1", 100);
    const a2 = answer("a2", 528, 400, "B", 100);
    const placed = placeAnswerCard({ nodes: [c1, b, a1, a2], askedId: "c1", height: 100 });
    expect(placed).toMatchObject({ x: 528, y: 132, moves: [] });
  });

  it("moves a new answer below a moved card and pushes later cards past it", () => {
    const c1 = node("c1", 0, 0, 480, 200, { kind: "card" });
    const b = node("B", 0, 400, 480, 200, { kind: "card" });
    const a1 = answer("a1", 528, 0, "c1", 100);
    const a2 = node("a2", 528, 150, 340, 100, {
      kind: "answer",
      moved: true,
      answer: { question: "问", title: "答", paragraphs: ["正文"] },
      summary: "小结",
      source: { node: "B" },
      at: NOW,
    });
    const a3 = answer("a3", 528, 300, "B", 100);
    const placed = placeAnswerCard({ nodes: [c1, b, a1, a2, a3], askedId: "c1", height: 100 });
    expect(placed).toMatchObject({ x: 528, y: 282, moves: [{ id: "a3", y: 432 }] });
  });

  it("moves a new answer below a material card that it would cover", () => {
    const c1 = node("c1", 0, 0, 480, 200, { kind: "card" });
    const a1 = answer("a1", 528, 0, "c1", 100);
    const material = node("m1", 600, 100, 320, 200, { kind: "material" });
    const placed = placeAnswerCard({ nodes: [c1, a1, material], askedId: "c1", height: 200 });
    expect(placed).toMatchObject({ x: 528, y: 332, moves: [] });
  });

  it("pushes a covered card past a different-column blocker", () => {
    const c1 = node("c1", 0, 0, 480, 200, { kind: "card" });
    const b = node("B", 0, 400, 480, 200, { kind: "card" });
    const a1 = answer("a1", 528, 0, "c1", 100);
    const a2 = answer("a2", 528, 150, "B", 100);
    const material = node("m1", 700, 400, 320, 100, { kind: "material" });
    const placed = placeAnswerCard({ nodes: [c1, b, a1, a2, material], askedId: "c1", height: 200 });
    expect(placed).toMatchObject({ x: 528, y: 132, moves: [{ id: "a2", y: 532 }] });
  });
});
