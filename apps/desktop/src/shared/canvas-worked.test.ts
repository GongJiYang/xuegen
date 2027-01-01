import { describe, expect, it } from "vitest";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  parseCanvasDoc,
  serializeCanvasDoc,
  type CanvasDoc,
  type CanvasDocEdge,
  type CanvasDocNode,
  type CanvasPatch,
} from "./canvas-doc.js";

const OLD_UPDATED = "2026-12-20T08:00:00.000Z";
const OLD_WORKED = "2026-12-18T07:00:00.000Z";
const NOW = "2026-12-22T09:00:00.000Z";

function node(id: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    text: id,
    xuegen: { kind: "note" },
    ...over,
  };
}

function edge(id: string, fromNode: string, toNode: string): CanvasDocEdge {
  return { id, fromNode, toNode, xuegen: { by: "user" } };
}

function baseDoc(worked: string | null = OLD_WORKED): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: "math", now: OLD_UPDATED });
  const next: CanvasDoc = {
    ...doc,
    nodes: [node("a"), node("b")],
    edges: [edge("e1", "a", "b")],
  };
  next.xuegen.updated = OLD_UPDATED;
  if (worked !== null) next.xuegen.worked = worked;
  next.xuegen.lessons = {
    "math/D1": {
      course: "math",
      lesson: "D1",
      topic: "一",
      sections: [],
      missing: [],
      at: OLD_UPDATED,
    },
    "math/D2": {
      course: "math",
      lesson: "D2",
      topic: "二",
      sections: [],
      missing: [],
      at: OLD_UPDATED,
    },
  };
  next.xuegen.learning = "math/D1";
  return next;
}

function apply(patch: CanvasPatch, doc: CanvasDoc = baseDoc()) {
  const result = applyCanvasPatch(doc, patch, NOW);
  if (!result.ok) throw new Error(result.reason);
  expect(result.changed).toBe(true);
  return result.doc;
}

describe("applyCanvasPatch 的 worked 与 quiet", () => {
  const realCases: Array<[string, CanvasPatch]> = [
    ["加节点", { addNodes: [node("c")] }],
    ["删节点", { removeNodes: ["b"] }],
    ["改节点文字", { setNodes: [{ id: "a", text: "新" }] }],
    ["改节点颜色", { setNodes: [{ id: "a", color: "2" }] }],
    ["改节点形状", { setNodes: [{ id: "a", xuegen: { shape: "pill" } }] }],
    ["改节点作答", { setNodes: [{ id: "a", xuegen: { tries: [{ answer: "答", verdict: "right", text: "对", at: NOW }] } }] }],
    ["挪位置", { setNodes: [{ id: "a", x: 30, y: 40 }] }],
    ["加连线", { addEdges: [{ ...edge("e2", "b", "a"), xuegen: { by: "ai" } }] }],
    ["改连线", { setEdges: [{ id: "e1", label: "新线" }] }],
    ["删连线", { removeEdges: ["e1"] }],
    ["placed 变了", { placed: ["wiki/knowledge/concepts/math/a.md"] }],
    ["lessons 变了", { lessons: { "math/D1": { course: "math", lesson: "D1", topic: "改", sections: [], missing: [], at: NOW } } }],
    ["learning 变了", { learning: "math/D2" }],
    ["free 变了", { free: { material: "m1", section: "s1", label: "§1", at: NOW } }],
  ];

  for (const [name, patch] of realCases) {
    it(`算真的改动：${name} → worked 和 updated 都变现在`, () => {
      const doc = apply(patch);
      expect(doc.xuegen.updated).toBe(NOW);
      expect(doc.xuegen.worked).toBe(NOW);
    });
  }

  const quietCases: Array<[string, CanvasPatch]> = [
    ["只 raiseNodes", { raiseNodes: ["a"] }],
    ["只改 title", { title: "新标题" }],
    ["只改 type", { type: "book" }],
    ["只改 plugins", { plugins: { teach: false } }],
    ["只改 subject", { subject: "physics" }],
    ["只改 home", { home: true }],
    ["quiet 补高度", { setNodes: [{ id: "a", height: 120 }], quiet: true }],
    ["quiet 补高度并推开", { setNodes: [{ id: "a", height: 120 }, { id: "b", y: 140 }], quiet: true }],
  ];

  for (const [name, patch] of quietCases) {
    it(`不算真的改动：${name} → worked 不动，updated 照旧变`, () => {
      const doc = apply(patch);
      expect(doc.xuegen.updated).toBe(NOW);
      expect(doc.xuegen.worked).toBe(OLD_WORKED);
    });
  }

  it("旧文件没有 worked：只读不写；第一次不算的改动把改之前的 updated 记成 worked", () => {
    const old = baseDoc(null);
    const text = serializeCanvasDoc(old);
    const parsed = parseCanvasDoc(text);
    expect(parsed.ok && parsed.doc.xuegen.worked === undefined).toBe(true);
    expect(parsed.ok && "worked" in parsed.doc.xuegen).toBe(false);
    const same = applyCanvasPatch(old, { title: "画布" }, NOW);
    expect(same.ok && same.changed).toBe(false);
    expect(same.ok && "worked" in same.doc.xuegen).toBe(false);

    const titled = apply({ title: "新标题" }, old);
    expect(titled.xuegen.updated).toBe(NOW);
    expect(titled.xuegen.worked).toBe(OLD_UPDATED);

    const quiet = apply({ setNodes: [{ id: "a", height: 120 }], quiet: true }, old);
    expect(quiet.xuegen.updated).toBe(NOW);
    expect(quiet.xuegen.worked).toBe(OLD_UPDATED);
  });

  it("旧文件没有 worked：第一次是真的改动 → worked 是现在", () => {
    const moved = apply({ setNodes: [{ id: "a", x: 10 }] }, baseDoc(null));
    expect(moved.xuegen.updated).toBe(NOW);
    expect(moved.xuegen.worked).toBe(NOW);
  });

  it("worked 写进文件，读回来还在；没有 worked 的老文件不补", () => {
    const doc = apply({ setNodes: [{ id: "a", text: "新" }] });
    const text = serializeCanvasDoc(doc);
    expect(text).toContain(`"worked": "${NOW}"`);
    const parsed = parseCanvasDoc(text);
    expect(parsed.ok && parsed.doc.xuegen.worked).toBe(NOW);

    const oldText = JSON.stringify({
      nodes: [],
      edges: [],
      xuegen: { version: 1, title: "旧", subject: null, created: "c", updated: "u" },
    });
    const oldParsed = parseCanvasDoc(oldText);
    expect(oldParsed.ok).toBe(true);
    if (!oldParsed.ok) return;
    expect(oldParsed.doc.xuegen.worked).toBeUndefined();
    expect(serializeCanvasDoc(oldParsed.doc)).not.toContain("worked");
  });

  it("形状不对的 worked 当没有并原样留在 rest", () => {
    const text = JSON.stringify({
      nodes: [],
      edges: [],
      xuegen: { version: 1, title: "T", subject: null, created: "c", updated: "u", worked: 7 },
    });
    const parsed = parseCanvasDoc(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.doc.xuegen.worked).toBeUndefined();
    expect(parsed.doc.rest.xuegen.worked).toBe(7);
    expect(serializeCanvasDoc(parsed.doc)).toContain('"worked": 7');
  });

  it("quiet 不写进文件，读回来没有", () => {
    const doc = apply({ setNodes: [{ id: "a", height: 120 }], quiet: true });
    const text = serializeCanvasDoc(doc);
    expect(text).not.toContain("quiet");
    const parsed = parseCanvasDoc(text);
    expect(parsed.ok && JSON.stringify(parsed.doc.xuegen)).not.toContain("quiet");
  });
});
