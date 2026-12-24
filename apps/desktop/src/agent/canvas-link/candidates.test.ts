import { describe, expect, it } from "vitest";
import type { CanvasDoc, CanvasDocEdge, CanvasDocNode } from "../../shared/canvas-doc.js";
import { emptyCanvasDoc } from "../../shared/canvas-doc.js";
import { linkCandidates } from "./candidates.js";

const NOW = "2026-12-22T10:00:00.000Z";

function docOf(nodes: CanvasDocNode[], edges: CanvasDocEdge[] = []): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "C", subject: null, now: NOW });
  return { ...doc, nodes, edges };
}

function card(id: string, material = "m1", section = "s1", at = NOW): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 480,
    height: 200,
    text: `卡 ${id}`,
    xuegen: {
      kind: "card",
      card: { n: 1, total: 1, title: `卡${id}`, paragraphs: [`正文${id}`], terms: [] },
      summary: `小结${id}`,
      source: { material, section, title: `小节${section}` },
      at,
    },
  };
}

function answer(id: string, sourceNode: string | null, at = NOW): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 340,
    height: 160,
    text: `答 ${id}`,
    xuegen: {
      kind: "answer",
      answer: { question: "问", title: `答${id}`, paragraphs: [`答正文${id}`] },
      summary: `答小结${id}`,
      source: { node: sourceNode },
      at,
    },
  };
}

function note(id: string): CanvasDocNode {
  return { id, type: "text", x: 0, y: 0, width: 100, height: 60, text: id, xuegen: { kind: "note" } };
}

function material(id: string): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 320,
    height: 200,
    text: id,
    xuegen: { kind: "material", format: "md", title: "书", file: "raw/a.md", status: "ready", sections: [] },
  };
}

function edge(id: string, fromNode: string, toNode: string, by: "flow" | "ai" | "user"): CanvasDocEdge {
  return { id, fromNode, toNode, xuegen: { by } };
}

describe("linkCandidates", () => {
  it("only considers cards and answers, excluding itself and anything already connected", () => {
    const nodes = [
      material("m1"),
      note("n1"),
      card("new", "m1", "s1"),
      card("old", "m2", "s2"),
      answer("aOld", "old"),
      card("linked", "m3", "s3"),
    ];
    const doc = docOf(nodes, [edge("e1", "new", "linked", "flow")]);
    expect(linkCandidates(doc, nodes[2] as CanvasDocNode).map((node) => node.id)).toEqual(["old", "aOld"]);
  });

  it("excludes cards from the same material and section for a new card", () => {
    const nodes = [
      card("new", "m1", "s1"),
      card("same1", "m1", "s1"),
      card("same2", "m1", "s1"),
      card("otherSection", "m1", "s2"),
      card("otherMaterial", "m2", "s1"),
      answer("a1", "otherSection"),
    ];
    const doc = docOf(nodes);
    expect(linkCandidates(doc, nodes[0] as CanvasDocNode).map((node) => node.id)).toEqual([
      "otherSection",
      "otherMaterial",
      "a1",
    ]);
  });

  it("excludes the answer chain top, intermediate answers and sibling answers", () => {
    const nodes = [
      card("top", "m1", "s1"),
      card("other", "m2", "s2"),
      answer("a1", "top"),
      answer("a2", "a1"),
      answer("a3", "top"),
      answer("aNew", "a2"),
      answer("aOther", "other"),
    ];
    const doc = docOf(nodes);
    expect(linkCandidates(doc, nodes[5] as CanvasDocNode).map((node) => node.id)).toEqual(["other", "aOther"]);
  });

  it("uses a visited set for answer cycles and does not hang", () => {
    const nodes = [
      card("other", "m2", "s2"),
      answer("loop", "loop"),
      answer("child", "loop"),
      answer("aNew", "child"),
    ];
    const doc = docOf(nodes);
    expect(linkCandidates(doc, nodes[3] as CanvasDocNode).map((node) => node.id)).toEqual(["other"]);
  });

  it("excludes candidates already connected by an ai edge to the new card group", () => {
    const nodes = [
      card("new", "m1", "s1"),
      card("same", "m1", "s1"),
      card("oldX", "m2", "s2"),
      card("oldY", "m3", "s3"),
      card("oldZ", "m4", "s4"),
    ];
    const doc = docOf(nodes, [edge("e1", "same", "oldX", "ai")]);
    expect(linkCandidates(doc, nodes[0] as CanvasDocNode).map((node) => node.id)).toEqual(["oldY", "oldZ"]);
  });

  it("returns empty when two ai edges point into the new card group", () => {
    const nodes = [
      card("new", "m1", "s1"),
      card("same", "m1", "s1"),
      card("oldX", "m2", "s2"),
      card("oldY", "m3", "s3"),
      card("oldZ", "m4", "s4"),
    ];
    const doc = docOf(nodes, [
      edge("e1", "oldX", "same", "ai"),
      edge("e2", "oldY", "new", "ai"),
    ]);
    expect(linkCandidates(doc, nodes[0] as CanvasDocNode)).toEqual([]);
  });

  it("does not count ai edges going out of the new card group to other sections", () => {
    const nodes = [
      card("new", "m1", "s1"),
      card("same", "m1", "s1"),
      card("oldX", "m2", "s2"),
      card("oldY", "m3", "s3"),
      card("oldZ", "m4", "s4"),
    ];
    const doc = docOf(nodes, [
      edge("e1", "same", "oldX", "ai"),
      edge("e2", "new", "oldY", "ai"),
    ]);
    expect(linkCandidates(doc, nodes[0] as CanvasDocNode).map((node) => node.id)).toEqual(["oldZ"]);
  });

  it("counts ai edges pointing into the answer group under the same answer top", () => {
    const nodes = [
      card("top", "m1", "s1"),
      answer("aNew", "top"),
      answer("aSibling", "top"),
      card("oldX", "m2", "s2"),
      card("oldY", "m3", "s3"),
      card("oldZ", "m4", "s4"),
    ];
    const doc = docOf(nodes, [
      edge("e1", "oldX", "aSibling", "ai"),
      edge("e2", "oldY", "aNew", "ai"),
    ]);
    expect(linkCandidates(doc, nodes[1] as CanvasDocNode)).toEqual([]);
  });

  it("does not count ai edges going out of the answer group", () => {
    const nodes = [
      card("top", "m1", "s1"),
      answer("aNew", "top"),
      answer("aSibling", "top"),
      card("oldX", "m2", "s2"),
      card("oldY", "m3", "s3"),
      card("oldZ", "m4", "s4"),
    ];
    const doc = docOf(nodes, [
      edge("e1", "aSibling", "oldX", "ai"),
      edge("e2", "aNew", "oldY", "ai"),
    ]);
    expect(linkCandidates(doc, nodes[1] as CanvasDocNode).map((node) => node.id)).toEqual(["oldZ"]);
  });
});
