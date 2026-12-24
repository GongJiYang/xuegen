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

function movedNode(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  xuegen: CanvasDocNode["xuegen"],
): CanvasDocNode {
  return node(id, x, y, width, height, xuegen);
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function overlapKey(left: CanvasDocNode, right: CanvasDocNode): string {
  const [first, second] = left.id < right.id ? [left.id, right.id] : [right.id, left.id];
  return `${first}|${second}`;
}

function overlapsRect(
  left: { x: number; y: number; width: number; height: number },
  right: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    left.x < right.x + right.width &&
    left.x + left.width > right.x &&
    left.y < right.y + right.height &&
    left.y + left.height > right.y
  );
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

  it("pushes the whole same-column tail below a follow-up without covering a note", () => {
    const a = node("A", 256, -100, 480, 732, { kind: "card" });
    const b = node("B", 256, 730, 480, 753, { kind: "card" });
    const a1 = answer("a1", 784, -100, "A", 430);
    const r1 = answer("r1", 784, 362, "a1", 422);
    const a2 = answer("a2", 784, 1020, "B", 463);
    const a3 = answer("a3", 784, 1584, "B", 436);
    const note = node("n", 784, 2082, 340, 80, { kind: "note" });
    const nodes = [a, b, a1, r1, a2, a3, note];
    const placed = placeAnswerCard({ nodes, askedId: "A", height: 584 });
    expect(placed).toMatchObject({
      x: 784,
      y: 816,
      moves: [
        { id: "a2", y: 1636 },
        { id: "a3", y: 2200 },
        { id: "n", y: 2698 },
      ],
    });
  });

  it("follows the whole answer chain to its bottom-most card when asking again", () => {
    const a = node("A", 256, -100, 480, 732, { kind: "card" });
    const a1 = answer("a1", 784, -100, "A", 430);
    const r1 = answer("r1", 784, 362, "a1", 422);
    const r2 = answer("r2", 784, 816, "r1", 200);
    const placed = placeAnswerCard({ nodes: [a, a1, r1, r2], askedId: "A", height: 100 });
    expect(placed).toMatchObject({ x: 784, y: 816 + 200 + 32, moves: [] });
    const askedAnswer = placeAnswerCard({ nodes: [a, a1, r1, r2], askedId: "a1", height: 100 });
    expect(askedAnswer).toMatchObject({ x: 784, y: 816 + 200 + 32, moves: [] });
  });

  it("ignores moved and other-column answers when choosing the chain bottom", () => {
    const a = node("A", 256, 0, 480, 200, { kind: "card" });
    const a1 = answer("a1", 784, 0, "A", 100);
    const moved = movedNode("am", 784, 500, 340, 300, {
      ...answer("am", 784, 500, "A", 300).xuegen,
      moved: true,
    });
    const other = answer("ao", 1200, 1000, "a1", 200);
    const placed = placeAnswerCard({ nodes: [a, a1, moved, other], askedId: "A", height: 100 });
    expect(placed).toMatchObject({ x: 784, y: 132, moves: [] });
  });

  it("falls back to first ask when no chain answer remains, and below itself on an answer card", () => {
    const a = node("A", 256, 0, 480, 200, { kind: "card" });
    const moved = movedNode("am", 784, 0, 340, 100, {
      ...answer("am", 784, 0, "A", 100).xuegen,
      moved: true,
    });
    const placed = placeAnswerCard({ nodes: [a, moved], askedId: "A", height: 100 });
    expect(placed).toMatchObject({
      x: 256 + 480 + 48,
      y: 0,
      moves: [{ id: "am", x: 1172 }],
    });
    const followUp = placeAnswerCard({ nodes: [a, moved], askedId: "am", height: 100 });
    expect(followUp).toMatchObject({ x: 784, y: 132, moves: [] });
  });

  it("stops following answer source cycles", () => {
    const a = node("A", 256, 0, 480, 200, { kind: "card" });
    const a1 = answer("a1", 784, 0, "r1", 100);
    const r1 = answer("r1", 784, 132, "a1", 100);
    const placed = placeAnswerCard({ nodes: [a, a1, r1], askedId: "a1", height: 100 });
    expect(placed).toMatchObject({ x: 784, y: 264, moves: [] });
  });

  it("keeps order and adds no overlaps across 300 seeded random columns", () => {
    const random = seededRandom(0x571);
    let movedCount = 0;
    let materialCount = 0;
    let neighborCount = 0;
    for (let group = 0; group < 300; group += 1) {
      const baseX = 784;
      const asked = node("A", 256, Math.floor(random() * 300) - 150, 480, 300 + Math.floor(random() * 500), { kind: "card" });
      const count = 2 + Math.floor(random() * 7);
      const column: CanvasDocNode[] = [];
      let nextY = -150 + Math.floor(random() * 250);
      let previousAnswerId: string | null = null;
      for (let index = 0; index < count; index += 1) {
        const id = `c${index}`;
        const height = 60 + Math.floor(random() * 440);
        const roll = random();
        const moved = index > 0 && random() < 0.12;
        let entry: CanvasDocNode;
        if (index === 0) {
          entry = answer(id, baseX, nextY, asked.id, height);
        } else if (roll < 0.16) {
          entry = node(id, baseX, nextY, 320, height, { kind: "material" });
          materialCount += 1;
        } else if (roll < 0.52) {
          entry = node(id, baseX, nextY, 480, height, { kind: "card", ...(moved ? { moved: true } : {}) });
        } else if (roll < 0.78) {
          const source = previousAnswerId !== null && random() < 0.6 ? previousAnswerId : asked.id;
          entry = answer(id, baseX, nextY, source, height);
          if (moved) entry = movedNode(id, baseX, nextY, 340, height, { ...entry.xuegen, moved: true });
        } else {
          entry = node(id, baseX, nextY, 340, height, { kind: "note", ...(moved ? { moved: true } : {}) });
        }
        if (moved) movedCount += 1;
        if (entry.xuegen.kind === "answer") previousAnswerId = entry.id;
        column.push(entry);
        nextY += height + Math.floor(random() * 140);
      }
      const nodes: CanvasDocNode[] = [asked, ...column];
      if (random() < 0.6) {
        const last = column[column.length - 1];
        const lastBottom = last === undefined ? 0 : last.y + last.height;
        const neighborHeight = 80 + Math.floor(random() * 280);
        const neighbor = node(
          "neighbor",
          baseX + 24,
          lastBottom + Math.floor(random() * 120),
          340,
          neighborHeight,
          { kind: "card", ...(random() < 0.2 ? { moved: true } : {}) },
        );
        nodes.push(neighbor);
        neighborCount += 1;
      }
      const newHeight = 80 + Math.floor(random() * 520);
      const placed = placeAnswerCard({ nodes, askedId: asked.id, height: newHeight });
      const movedIds = new Set(placed.moves.map((move) => move.id));
      const afterNodes = nodes.map((entry) => {
        const move = placed.moves.find((item) => item.id === entry.id);
        return {
          ...entry,
          x: move?.x ?? entry.x,
          y: move?.y ?? entry.y,
        };
      });
      const newNode = {
        id: "new",
        type: "text" as const,
        x: placed.x,
        y: placed.y,
        width: placed.width,
        height: placed.height,
        xuegen: { kind: "answer" as const },
      };
      const afterAll = [...afterNodes, newNode];
      const initialOverlaps = new Set<string>();
      for (let left = 0; left < nodes.length; left += 1) {
        for (let right = left + 1; right < nodes.length; right += 1) {
          const a = nodes[left];
          const b = nodes[right];
          if (a !== undefined && b !== undefined && overlapsRect(a, b)) {
            initialOverlaps.add(overlapKey(a, b));
          }
        }
      }
      for (let left = 0; left < afterAll.length; left += 1) {
        for (let right = left + 1; right < afterAll.length; right += 1) {
          const a = afterAll[left];
          const b = afterAll[right];
          if (a === undefined || b === undefined || !overlapsRect(a, b)) continue;
          if (a.id === "new" || b.id === "new") {
            throw new Error(`group ${group}: new card overlaps ${a.id}/${b.id} ${JSON.stringify(placed)}`);
          }
          if (movedIds.has(a.id) || movedIds.has(b.id)) {
            if (!initialOverlaps.has(overlapKey(a, b))) {
              throw new Error(`group ${group}: moved card creates overlap ${a.id}/${b.id} ${JSON.stringify(placed)}`);
            }
          } else if (!initialOverlaps.has(overlapKey(a, b))) {
            throw new Error(`group ${group}: overlap appears ${a.id}/${b.id} ${JSON.stringify(placed)}`);
          }
        }
      }
      const pushableColumn = column
        .filter((entry) => entry.xuegen.kind !== "material" && entry.xuegen.moved !== true)
        .sort((left, right) => left.y - right.y);
      const afterById = new Map(afterNodes.map((entry) => [entry.id, entry]));
      for (let index = 1; index < pushableColumn.length; index += 1) {
        const previous = pushableColumn[index - 1];
        const current = pushableColumn[index];
        if (previous === undefined || current === undefined) continue;
        const previousAfter = afterById.get(previous.id);
        const currentAfter = afterById.get(current.id);
        if (previousAfter === undefined || currentAfter === undefined) continue;
        if (previousAfter.y >= currentAfter.y) {
          throw new Error(`group ${group}: order changed ${previous.id}->${current.id} ${JSON.stringify(placed)}`);
        }
      }
    }
    expect(movedCount).toBeGreaterThan(0);
    expect(materialCount).toBeGreaterThan(0);
    expect(neighborCount).toBeGreaterThan(0);
  });

});
