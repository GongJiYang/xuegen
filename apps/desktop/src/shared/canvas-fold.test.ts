import { describe, expect, it } from "vitest";
import {
  buildFoldNode,
  expandFoldForNodePatch,
  foldNodeOf,
  foldPatchForFinish,
  foldedDoc,
  isFoldNode,
  isFoldXuegen,
  removeFoldPatch,
} from "./canvas-fold.js";
import {
  emptyCanvasDoc,
  parseCanvasDoc,
  serializeCanvasDoc,
  type CanvasDoc,
  type CanvasDocEdge,
  type CanvasDocNode,
} from "./canvas-doc.js";

const NOW = "2026-12-28T09:00:00.000Z";

function card(id: string, lesson: string, n: number, source = { material: "m1", section: "s1" }): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 100 * n,
    y: 100 * n,
    width: 640,
    height: 200,
    xuegen: {
      kind: "card",
      lesson,
      card: { n, title: `卡 ${n}`, paragraphs: ["正文"] },
      source: { ...source, title: "节" },
      summary: "小结",
      at: "2026-12-28T08:00:00.000Z",
    },
  };
}

function ask(id: string, cardId: string, question: string): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 340,
    height: 120,
    xuegen: {
      kind: "answer",
      answer: { question, title: question, paragraphs: ["答"] },
      summary: "答",
      source: { node: cardId },
      at: "2026-12-28T08:30:00.000Z",
    },
  };
}

function note(id: string, text: string): CanvasDocNode {
  return { id, type: "text", x: 10, y: 20, width: 340, height: 80, text, xuegen: { kind: "note" } };
}

function edge(id: string, fromNode: string, toNode: string, by: "flow" | "ai" | "user" = "user"): CanvasDocEdge {
  return { id, fromNode, toNode, xuegen: { by } };
}

function docOf(nodes: CanvasDocNode[], edges: CanvasDocEdge[] = []): CanvasDoc {
  const base = emptyCanvasDoc({ title: "画布", subject: "math", now: NOW });
  const key = "math/D10";
  return {
    ...base,
    nodes,
    edges,
    xuegen: {
      ...base.xuegen,
      lessons: {
        [key]: {
          course: "math",
          lesson: "D10",
          topic: "强归纳",
          sections: [{ material: "m1", section: "s1", label: "§5.4" }],
          missing: [],
          at: NOW,
          finish: { record: "2026-12-28-01", at: "2026-12-28T09:00:00.000Z", undoable: true },
        },
        "math/D11": {
          course: "math",
          lesson: "D11",
          topic: "递推",
          sections: [],
          missing: [],
          at: NOW,
          finish: { record: "2026-12-28-02", at: "2026-12-28T10:00:00.000Z", undoable: true },
        },
      },
    },
  };
}

describe("fold 节点读写", () => {
  it("fold 节点存一次再读一样", () => {
    const node = buildFoldNode({
      id: "fold-1",
      lesson: "math/D10",
      topic: "强归纳",
      open: false,
      at: "2026-12-28T09:00:00.000Z",
      x: 12,
      y: 34,
    });
    const doc = docOf([node]);
    const text = serializeCanvasDoc(doc);
    const parsed = parseCanvasDoc(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const read = parsed.doc.nodes[0];
    expect(read).toEqual(node);
    expect(isFoldNode(read)).toBe(true);
    expect(foldNodeOf(parsed.doc, "math/D10")?.id).toBe("fold-1");
    expect(foldNodeOf(parsed.doc, "math/D12")).toBeNull();
    expect(serializeCanvasDoc(parsed.doc)).toBe(text);
  });

  it("坏掉的 fold 当普通文字卡，内容不丢", () => {
    const raw = {
      nodes: [
        {
          id: "f1",
          type: "text",
          x: 0,
          y: 0,
          width: 480,
          height: 100,
          text: "D10 学的 · 强归纳",
          xuegen: { kind: "fold", lesson: 123, open: "yes", at: "" },
        },
        {
          id: "f2",
          type: "text",
          x: 0,
          y: 0,
          width: 480,
          height: 100,
          text: "D11 学的 · 递推",
          xuegen: { kind: "fold", lesson: "no-slash", open: false, at: NOW },
        },
      ],
      edges: [],
      xuegen: { version: 1, title: "画布", subject: null, created: NOW, updated: NOW },
    };
    const parsed = parseCanvasDoc(JSON.stringify(raw));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.doc.nodes.map((node) => node.xuegen.kind)).toEqual(["note", "note"]);
    expect(parsed.doc.nodes.map((node) => node.text)).toEqual(["D10 学的 · 强归纳", "D11 学的 · 递推"]);
    expect(isFoldXuegen(raw.nodes[0]?.xuegen)).toBe(false);
    expect(serializeCanvasDoc(parsed.doc)).toContain('"D10 学的 · 强归纳"');
  });
});

describe("foldedDoc", () => {
  it("没 fold、或没有可藏的，返回同一个对象", () => {
    const cards = [card("c1", "math/D10", 1), card("c2", "math/D10", 2)];
    const plain = docOf(cards);
    expect(foldedDoc(plain)).toBe(plain);

    const emptyFold = buildFoldNode({
      id: "fold-0",
      lesson: "math/D99",
      topic: "没有卡",
      open: false,
      at: NOW,
      x: 0,
      y: 0,
    });
    const withEmpty = docOf([...cards, emptyFold]);
    expect(foldedDoc(withEmpty)).toBe(withEmpty);

    const openFold = buildFoldNode({
      id: "fold-1",
      lesson: "math/D10",
      topic: "强归纳",
      open: true,
      at: NOW,
      x: 0,
      y: 0,
    });
    const withOpen = docOf([...cards, openFold]);
    expect(foldedDoc(withOpen)).toBe(withOpen);
  });

  it("藏讲解卡和整串提问；用户笔记、资料、知识点、别的课次保留；三种连线按规则改接", () => {
    const fold = buildFoldNode({
      id: "fold-1",
      lesson: "math/D10",
      topic: "强归纳",
      open: false,
      at: NOW,
      x: 0,
      y: -200,
    });
    const material: CanvasDocNode = {
      id: "m1",
      type: "file",
      file: "raw/books/x.md",
      x: 0,
      y: 0,
      width: 320,
      height: 200,
      xuegen: {
        kind: "material",
        title: "书",
        file: "raw/books/x.md",
        format: "md",
        shelf: "s",
        pages: 10,
        status: "ready",
        sections: [{ id: "s1", level: 2, title: "§5.4", from: 1, to: 2 }],
      },
    };
    const concept: CanvasDocNode = {
      id: "k1",
      type: "file",
      file: "wiki/k1.md",
      x: 500,
      y: 0,
      width: 400,
      height: 200,
      xuegen: { kind: "concept", path: "wiki/k1.md", title: "强归纳", summary: "定义" },
    };
    const other = card("c9", "math/D11", 1, { material: "m1", section: "s2" });
    const a1 = ask("a1", "c1", "为什么");
    const a2 = ask("a2", "a1", "再问");
    const nodes = [
      material,
      concept,
      fold,
      card("c1", "math/D10", 1),
      card("c2", "math/D10", 2),
      a1,
      a2,
      note("n1", "我的笔记"),
      other,
    ];
    const edges = [
      edge("e-flow", "c1", "a1", "flow"),
      edge("e-ask", "a1", "a2", "flow"),
      edge("e-note", "c1", "n1", "flow"),
      edge("e-user-keep", "c1", "k1", "ai"),
      edge("e-user-win", "c1", "k1", "user"),
      edge("e-both-hidden", "c1", "c2", "user"),
      edge("e-outside", "n1", "k1", "user"),
      edge("e-other", "other", "k1", "user"),
    ];
    const doc = docOf(nodes, edges);
    const folded = foldedDoc(doc);
    expect(folded).not.toBe(doc);
    expect(folded.nodes.map((node) => node.id)).toEqual(["m1", "k1", "fold-1", "n1", "c9"]);
    expect(folded.nodes.find((node) => node.id === "c1")).toBeUndefined();
    expect(folded.nodes.find((node) => node.id === "a2")).toBeUndefined();
    expect(folded.edges.map((item) => item.id)).toEqual([
      "e-note",
      "e-user-win",
      "e-outside",
      "e-other",
    ]);
    expect(folded.edges.find((item) => item.id === "e-note")).toMatchObject({
      fromNode: "fold-1",
      toNode: "n1",
    });
    expect(folded.edges.find((item) => item.id === "e-user-win")).toMatchObject({
      fromNode: "fold-1",
      toNode: "k1",
    });
    expect(doc.edges).toHaveLength(edges.length);
  });

  it("两节都收着各藏各的；open: true 的那节什么都不藏", () => {
    const fold10 = buildFoldNode({
      id: "fold-10",
      lesson: "math/D10",
      topic: "强归纳",
      open: false,
      at: NOW,
      x: 0,
      y: -200,
    });
    const fold11 = buildFoldNode({
      id: "fold-11",
      lesson: "math/D11",
      topic: "递推",
      open: false,
      at: NOW,
      x: 800,
      y: -200,
    });
    const nodes = [fold10, fold11, card("c1", "math/D10", 1), card("c2", "math/D11", 1)];
    const doc = docOf(nodes);
    const both = foldedDoc(doc);
    expect(both.nodes.map((node) => node.id)).toEqual(["fold-10", "fold-11"]);

    const opened = docOf([{ ...fold10, xuegen: { ...fold10.xuegen, open: true } }, fold11, nodes[2]!, nodes[3]!]);
    const one = foldedDoc(opened);
    expect(one.nodes.map((node) => node.id)).toEqual([
      "fold-10",
      "fold-11",
      "c1",
    ]);
    expect(one.nodes.find((node) => node.id === "c2")).toBeUndefined();
  });
});

describe("finish 用的 fold patch", () => {
  it("放在第一张卡正上方留 48；已有 fold 就把它合上；没有卡不建；撤销去掉 fold", () => {
    const first = card("c1", "math/D10", 1);
    first.x = 300;
    first.y = 400;
    const second = card("c2", "math/D10", 2);
    second.x = 1000;
    second.y = 800;
    const doc = docOf([first, second]);
    const patch = foldPatchForFinish(doc, "math/D10", NOW);
    expect(patch?.addNodes).toHaveLength(1);
    const fold = patch?.addNodes?.[0];
    expect(fold).toBeDefined();
    if (fold === undefined) return;
    expect(fold.x).toBe(300);
    expect(fold.y).toBe(400 - 148 - 48);
    expect(fold.width).toBe(480);
    expect(fold.text).toBe("D10 学的 · 强归纳");
    expect(fold.xuegen).toEqual({ kind: "fold", lesson: "math/D10", open: false, at: NOW });

    const withFold = docOf([...doc.nodes, fold]);
    expect(foldPatchForFinish(withFold, "math/D10", NOW)).toBeNull();
    const openDoc = docOf([...[fold, ...doc.nodes.slice(1)]].map((node) =>
      node.id === fold.id ? { ...node, xuegen: { ...node.xuegen, open: true } } : node,
    ));
    expect(foldPatchForFinish(openDoc, "math/D10", NOW)).toEqual({
      setNodes: [{ id: fold.id, xuegen: { open: false } }],
    });
    expect(foldPatchForFinish(docOf([]), "math/D10", NOW)).toBeNull();

    const removed = removeFoldPatch(withFold, "math/D10");
    expect(removed).toEqual({ removeNodes: [fold.id] });
    expect(removeFoldPatch(doc, "math/D10")).toBeNull();
  });

  it("正上方有东西时挪到最近的空位，不推开别的卡", () => {
    const first = card("c1", "math/D10", 1);
    first.x = 300;
    first.y = 400;
    const blocker = note("n1", "挡着");
    blocker.x = 300;
    blocker.y = 400 - 148 - 48;
    blocker.width = 480;
    blocker.height = 148;
    const doc = docOf([first, blocker]);
    const patch = foldPatchForFinish(doc, "math/D10", NOW);
    const fold = patch?.addNodes?.[0];
    expect(fold).toBeDefined();
    if (fold === undefined) return;
    expect(fold.x === 300 && fold.y === 204).toBe(false);
    expect(blocker.x).toBe(300);
    expect(blocker.y).toBe(204);
  });

  it("被藏的卡能给出先展开的 patch", () => {
    const fold = buildFoldNode({
      id: "fold-1",
      lesson: "math/D10",
      topic: "强归纳",
      open: false,
      at: NOW,
      x: 0,
      y: 0,
    });
    const doc = docOf([fold, card("c1", "math/D10", 1), note("n1", "我的")]);
    expect(expandFoldForNodePatch(doc, "c1")).toEqual({
      setNodes: [{ id: fold.id, xuegen: { open: true } }],
    });
    expect(expandFoldForNodePatch(doc, "n1")).toBeNull();
    expect(expandFoldForNodePatch(doc, "missing")).toBeNull();
  });
});
