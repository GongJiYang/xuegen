import { describe, expect, it } from "vitest";
import { emptyCanvasDoc, type CanvasDoc } from "../../shared/canvas-doc.js";
import { linkedCardsFor } from "./linked.js";

const NOW = "2026-12-22T10:00:00.000Z";

describe("linkedCardsFor", () => {
  it("默认不收笔记，讲课传 includeNotes 才收", () => {
    const doc: CanvasDoc = {
      ...emptyCanvasDoc({ title: "C", subject: null, now: NOW }),
      nodes: [
        { id: "a", type: "text", x: 0, y: 0, width: 100, height: 50, text: "甲", xuegen: { kind: "card" } },
        { id: "n", type: "text", x: 0, y: 0, width: 100, height: 50, text: "笔记", xuegen: { kind: "note" } },
      ],
      edges: [{ id: "e", fromNode: "a", toNode: "n", xuegen: { by: "user" } }],
    };
    expect(linkedCardsFor(doc, "a")).toEqual([]);
    expect(linkedCardsFor(doc, "a", { includeNotes: true })).toEqual([{ title: "笔记", text: "笔记" }]);
  });
});
