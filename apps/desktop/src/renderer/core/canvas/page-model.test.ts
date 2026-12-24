import { describe, expect, it } from "vitest";
import { emptyRest, type CanvasDoc, type CanvasDocEdge, type CanvasDocNode } from "@shared/canvas-doc.js";
import { fileNameOf, pageEdges, pageLinks, pageNodes } from "./page-model.js";

function node(id: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 10,
    y: 20,
    width: 340,
    height: 80,
    text: id,
    xuegen: { kind: "note" },
    ...over,
  };
}

function edge(id: string, fromNode: string, toNode: string, by: "flow" | "ai" | "user"): CanvasDocEdge {
  return { id, fromNode, toNode, label: by, color: "2", xuegen: { by } };
}

function doc(nodes: CanvasDocNode[], edges: CanvasDocEdge[]): CanvasDoc {
  return {
    nodes,
    edges,
    xuegen: { version: 1, title: "画布", subject: null, created: "c", updated: "u" },
    rest: emptyRest(),
  };
}

describe("canvas page model", () => {
  it("pageNodes includes note and other kinds with positions and colors", () => {
    const d = doc(
      [
        node("note:1", { color: "3", text: "笔记", xuegen: { kind: "note", shape: "pill", parent: "m1" } }),
        node("m1", { type: "file", file: "/tmp/CTM.pdf", xuegen: { kind: "material" } }),
        node("c1", { xuegen: { kind: "card" } }),
        node("a1", { xuegen: { kind: "answer" } }),
      ],
      [],
    );
    const nodes = pageNodes(d);
    expect(nodes.map((entry) => entry.id)).toEqual(["note:1", "m1", "c1", "a1"]);
    expect(nodes[0]?.note).toMatchObject({ id: "note:1", text: "笔记", shape: "pill", parent: "m1" });
    expect(nodes[0]?.color).toBe("3");
    expect(nodes[1]?.note).toBeNull();
    expect(nodes[1]?.doc.type).toBe("file");
    expect(nodes[2]?.doc.xuegen.kind).toBe("card");
    expect(nodes[3]?.doc.xuegen.kind).toBe("answer");
  });

  it("pageEdges maps flow to kind flow and user/ai to link edges with link: prefix", () => {
    const d = doc([node("a"), node("b")], [
      edge("e1", "a", "b", "flow"),
      edge("e2", "a", "b", "user"),
      edge("e3", "b", "a", "ai"),
    ]);
    const edges = pageEdges(d);
    expect(edges.map((entry) => [entry.id, entry.kind, entry.color, entry.label, entry.ai])).toEqual([
      ["e1", "flow", "2", "flow", false],
      ["link:e2", "link", "2", "user", false],
      ["link:e3", "link", "2", "ai", true],
    ]);
    expect(pageLinks(d).map((link) => [link.id, link.from, link.to])).toEqual([
      ["e2", "a", "b"],
      ["e3", "b", "a"],
    ]);
  });

  it("fileNameOf returns the last path segment", () => {
    expect(fileNameOf("/tmp/books/CTM.pdf")).toBe("CTM.pdf");
    expect(fileNameOf("C:\\books\\CTM.pdf")).toBe("CTM.pdf");
    expect(fileNameOf("CTM.pdf")).toBe("CTM.pdf");
  });
});
