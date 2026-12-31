import { describe, expect, it } from "vitest";
import {
  CANVAS_EDGE_LIMIT,
  CANVAS_NODE_LIMIT,
  CANVAS_TEXT_LIMIT,
  CANVAS_TITLE_LIMIT,
  applyCanvasPatch,
  canvasIdFor,
  emptyCanvasDoc,
  isCanvasId,
  parseCanvasDoc,
  reuseNodes,
  serializeCanvasDoc,
  type CanvasDoc,
  type CanvasDocEdge,
  type CanvasDocNode,
} from "./canvas-doc.js";
import { PLUGINS, canvasPluginOn } from "./plugins.js";

const NOW = "2026-12-22T09:00:00.000Z";

function node(id: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 120,
    height: 60,
    text: id,
    xuegen: { kind: "note" },
    ...over,
  };
}

function edge(id: string, fromNode: string, toNode: string, by: "flow" | "ai" | "user" = "flow"): CanvasDocEdge {
  return { id, fromNode, toNode, xuegen: { by } };
}

function docWith(nodes: CanvasDocNode[] = [], edges: CanvasDocEdge[] = []): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: "discrete-math", now: NOW });
  return { ...doc, nodes, edges };
}

describe("emptyCanvasDoc / serializeCanvasDoc", () => {
  it("建出最小画布，序列化两空格缩进、末尾换行、键顺序固定", () => {
    const doc = emptyCanvasDoc({ title: "第一章", subject: null, now: NOW });
    expect(doc.nodes).toEqual([]);
    expect(doc.edges).toEqual([]);
    expect(doc.xuegen).toEqual({
      version: 1,
      title: "第一章",
      subject: null,
      created: NOW,
      updated: NOW,
    });
    const text = serializeCanvasDoc(doc);
    expect(text.endsWith("\n")).toBe(true);
    expect(text).toContain('\n  "nodes": [');
    expect(text.indexOf('"nodes"')).toBeLessThan(text.indexOf('"edges"'));
    expect(text.indexOf('"edges"')).toBeLessThan(text.indexOf('"xuegen"'));
    expect(parseCanvasDoc(text)).toEqual({ ok: true, doc });
  });

  it("节点和边的键顺序固定", () => {
    const doc = docWith([node("a", { color: "1", text: "文字" })], [edge("e1", "a", "b")]);
    const text = serializeCanvasDoc(doc);
    const nodeText = text.slice(text.indexOf('"id": "a"'));
    expect(nodeText.indexOf('"id"')).toBeLessThan(nodeText.indexOf('"type"'));
    expect(nodeText.indexOf('"type"')).toBeLessThan(nodeText.indexOf('"x"'));
    expect(nodeText.indexOf('"height":')).toBeLessThan(nodeText.indexOf('"color":'));
    expect(nodeText.indexOf('"color":')).toBeLessThan(nodeText.indexOf('"text":'));
    expect(nodeText.indexOf('"text":')).toBeLessThan(nodeText.indexOf('"xuegen":'));
  });
});

describe("parseCanvasDoc", () => {
  it("坏 JSON、缺 nodes 或 edges 数组都不 ok", () => {
    for (const text of ["{", "", "[]", "null", '{"nodes":[]}', '{"edges":[]}', '{"nodes":{},"edges":[]}', '{"nodes":[],"edges":{}}']) {
      const result = parseCanvasDoc(text);
      expect(result.ok, text).toBe(false);
      if (!result.ok) expect(result.reason.length).toBeGreaterThan(0);
    }
  });

  it("外来 .canvas 没有 xuegen 也能读：补默认 kind / by、空标题与时间，跳过坏节点坏边", () => {
    const text = JSON.stringify({
      nodes: [
        { id: "g1", type: "group", x: 0, y: 0, width: 300, height: 200, label: "组", color: "2", custom: "keep" },
        { id: "n1", type: "text", x: 10, y: 20, width: 100, height: 50, text: "笔记", customNode: 1 },
        { id: "f1", type: "file", x: 1, y: 2, width: 3, height: 4, file: "raw/a.pdf", subpath: "#page=1" },
        { id: "l1", type: "link", x: 5, y: 6, width: 70, height: 80, url: "https://example.com" },
        { id: "bad-coord", type: "text", x: "no", y: 0, width: 10, height: 10 },
        { type: "text", x: 0, y: 0, width: 10, height: 10 },
        "not a node",
      ],
      edges: [
        { id: "e1", fromNode: "n1", toNode: "f1", label: "看", customEdge: true },
        { id: "bad-edge", fromNode: "n1" },
        "not an edge",
      ],
      unknownTop: { a: 1 },
    });
    const result = parseCanvasDoc(text);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const doc = result.doc;
    expect(doc.nodes.map((item) => item.id)).toEqual(["n1", "f1", "l1"]);
    expect(doc.nodes[0]?.xuegen).toEqual({ kind: "note" });
    expect(doc.nodes[1]?.xuegen).toEqual({ kind: "material" });
    expect(doc.nodes[2]?.xuegen).toEqual({ kind: "note" });
    expect(doc.edges).toHaveLength(1);
    expect(doc.edges[0]?.xuegen).toEqual({ by: "user" });
    expect(doc.xuegen.title).toBe("");
    expect(doc.xuegen.created).toBe("");
    expect(doc.xuegen.updated).toBe("");
    expect(doc.xuegen.subject).toBeNull();

    const out = serializeCanvasDoc(doc);
    expect(out).toContain('"type": "group"');
    expect(out).toContain('"customNode": 1');
    expect(out).toContain('"subpath": "#page=1"');
    expect(out).toContain('"customEdge": true');
    expect(out).toContain('"unknownTop"');
    expect(out.indexOf('"g1"')).toBeLessThan(out.indexOf('"n1"'));
    expect(parseCanvasDoc(out)).toEqual({ ok: true, doc });
  });

  it("xuegen 里不认识的字段原样保留", () => {
    const text = JSON.stringify({
      nodes: [
        {
          id: "a",
          type: "text",
          x: 0,
          y: 0,
          width: 10,
          height: 10,
          text: "x",
          xuegen: { kind: "card", cardId: "c1", extra: { deep: true } },
        },
      ],
      edges: [
        {
          id: "e",
          fromNode: "a",
          toNode: "a",
          xuegen: { by: "ai", why: "因为", score: 0.8 },
        },
      ],
      xuegen: { version: 1, title: "T", subject: "math", created: "c", updated: "u", extraDoc: 7 },
    });
    const result = parseCanvasDoc(text);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.doc.nodes[0]?.xuegen).toEqual({ kind: "card", cardId: "c1", extra: { deep: true } });
    expect(result.doc.edges[0]?.xuegen).toEqual({ by: "ai", why: "因为", score: 0.8 });
    const out = serializeCanvasDoc(result.doc);
    expect(out).toContain('"extraDoc": 7');
    expect(parseCanvasDoc(out)).toEqual({ ok: true, doc: result.doc });
  });

  it("ai 连线的 why 和 at 原样往返", () => {
    const doc = docWith(
      [node("a"), node("b")],
      [
        {
          id: "e-ai",
          fromNode: "a",
          toNode: "b",
          label: "反过来的流",
          color: "6",
          xuegen: { by: "ai", why: "前面讲 A，现在讲 B。", at: "2026-12-22T10:00:00.000Z" },
        },
      ],
    );
    const text = serializeCanvasDoc(doc);
    expect(text).toContain('"why": "前面讲 A，现在讲 B。"');
    expect(text).toContain('"at": "2026-12-22T10:00:00.000Z"');
    const parsed = parseCanvasDoc(text);
    expect(parsed).toEqual({ ok: true, doc });
  });

  it("不认识的十六进制颜色原样保留；补丁设 1–6 以补丁为准，设 null 两处都清掉", () => {
    const text = JSON.stringify({
      nodes: [
        { id: "a", type: "text", x: 0, y: 0, width: 10, height: 10, color: "#ff8800", text: "甲", xuegen: { kind: "note" } },
      ],
      edges: [
        { id: "e", fromNode: "a", toNode: "b", color: "#00ff00", xuegen: { by: "user" } },
      ],
    });
    const parsed = parseCanvasDoc(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.doc.nodes[0]?.color).toBeUndefined();
    expect(parsed.doc.edges[0]?.color).toBeUndefined();
    expect(parsed.doc.rest.nodeFields.a).toEqual({ color: "#ff8800" });
    expect(parsed.doc.rest.edgeFields.e).toEqual({ color: "#00ff00" });
    const out = serializeCanvasDoc(parsed.doc);
    expect(out).toContain('"color": "#ff8800"');
    expect(out).toContain('"color": "#00ff00"');
    expect(parseCanvasDoc(out)).toEqual({ ok: true, doc: parsed.doc });

    const other = applyCanvasPatch(parsed.doc, { setNodes: [{ id: "a", text: "乙" }] }, "2026-12-22T10:00:00.000Z");
    expect(other.ok).toBe(true);
    if (!other.ok) return;
    const otherOut = serializeCanvasDoc(other.doc);
    expect(otherOut).toContain('"color": "#ff8800"');
    expect(otherOut).toContain('"color": "#00ff00"');
    const otherBack = parseCanvasDoc(otherOut);
    expect(otherBack.ok).toBe(true);
    if (!otherBack.ok) return;
    expect(otherBack.doc.nodes[0]?.text).toBe("乙");
    expect(otherBack.doc.rest.nodeFields.a).toEqual({ color: "#ff8800" });
    expect(otherBack.doc.rest.edgeFields.e).toEqual({ color: "#00ff00" });

    const colored = applyCanvasPatch(
      parsed.doc,
      { setNodes: [{ id: "a", color: "2" }], setEdges: [{ id: "e", color: "3" }] },
      "2026-12-22T10:00:00.000Z",
    );
    expect(colored.ok).toBe(true);
    if (!colored.ok) return;
    expect(colored.doc.nodes[0]?.color).toBe("2");
    expect(colored.doc.edges[0]?.color).toBe("3");
    expect(colored.doc.rest.nodeFields.a?.color).toBeUndefined();
    expect(colored.doc.rest.edgeFields.e?.color).toBeUndefined();
    const coloredOut = serializeCanvasDoc(colored.doc);
    expect(coloredOut).not.toContain("#ff8800");
    expect(coloredOut).not.toContain("#00ff00");
    expect(coloredOut).toContain('"color": "2"');
    expect(coloredOut).toContain('"color": "3"');

    const cleared = applyCanvasPatch(
      colored.doc,
      { setNodes: [{ id: "a", color: null }], setEdges: [{ id: "e", color: null }] },
      "2026-12-22T10:00:00.000Z",
    );
    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    expect(cleared.doc.nodes[0]?.color).toBeUndefined();
    expect(cleared.doc.edges[0]?.color).toBeUndefined();
    const clearedOut = serializeCanvasDoc(cleared.doc);
    expect(clearedOut).not.toContain('"color"');
  });

  it("坏节点当 raw 留在原位，坏边放进 rawEdges 接在最后；改别的节点后仍在", () => {
    const badNode = { id: "bad", type: "text", x: "no", y: 0, width: 10, height: 10 };
    const noIdNode = { type: "text", x: 0, y: 0, width: 10, height: 10 };
    const badEdge = { id: "bad-edge", fromNode: "a" };
    const text = JSON.stringify({
      nodes: [
        { id: "a", type: "text", x: 0, y: 0, width: 100, height: 50, text: "甲", xuegen: { kind: "note" } },
        badNode,
        { id: "b", type: "text", x: 10, y: 0, width: 100, height: 50, text: "乙", xuegen: { kind: "note" } },
        noIdNode,
      ],
      edges: [
        { id: "e1", fromNode: "a", toNode: "b", xuegen: { by: "user" } },
        badEdge,
      ],
    });
    const parsed = parseCanvasDoc(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.doc.nodes.map((item) => item.id)).toEqual(["a", "b"]);
    expect(parsed.doc.rest.order).toEqual([
      { kind: "node", id: "a" },
      { kind: "raw", raw: badNode },
      { kind: "node", id: "b" },
      { kind: "raw", raw: noIdNode },
    ]);
    expect(parsed.doc.rest.rawEdges).toEqual([badEdge]);

    const patched = applyCanvasPatch(parsed.doc, { setNodes: [{ id: "a", text: "改" }] }, "2026-12-22T10:00:00.000Z");
    expect(patched.ok).toBe(true);
    if (!patched.ok) return;
    const out = serializeCanvasDoc(patched.doc);
    expect(out.indexOf('"a"')).toBeLessThan(out.indexOf('"bad"'));
    expect(out.indexOf('"bad"')).toBeLessThan(out.indexOf('"b"'));
    expect(out.indexOf('"b"')).toBeLessThan(out.indexOf('"bad-edge"'));
    const reparsed = parseCanvasDoc(out);
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    expect(reparsed.doc.nodes.map((item) => item.id)).toEqual(["a", "b"]);
    expect(reparsed.doc.nodes[0]?.text).toBe("改");
    expect(reparsed.doc.rest.order).toEqual(parsed.doc.rest.order);
    expect(reparsed.doc.rest.rawEdges).toEqual([badEdge]);
    expect(parseCanvasDoc(serializeCanvasDoc(reparsed.doc))).toEqual({ ok: true, doc: reparsed.doc });
  });

  it("xuegen.home 只认 true，别的值当没有并留在 rest；老文件不多写字段", () => {
    const withTrue = parseCanvasDoc(
      JSON.stringify({
        nodes: [],
        edges: [],
        xuegen: { version: 1, title: "T", subject: "math", created: "c", updated: "u", home: true },
      }),
    );
    expect(withTrue.ok).toBe(true);
    if (!withTrue.ok) return;
    expect(withTrue.doc.xuegen.home).toBe(true);
    expect(withTrue.doc.rest.xuegen).toEqual({});
    const trueText = serializeCanvasDoc(withTrue.doc);
    expect(JSON.parse(trueText).xuegen.home).toBe(true);
    expect(parseCanvasDoc(trueText)).toEqual({ ok: true, doc: withTrue.doc });

    for (const bad of [false, "true", 1, null]) {
      const parsed = parseCanvasDoc(
        JSON.stringify({
          nodes: [],
          edges: [],
          xuegen: { version: 1, title: "T", subject: "math", created: "c", updated: "u", home: bad },
        }),
      );
      expect(parsed.ok, String(bad)).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.doc.xuegen.home).toBeUndefined();
      expect(parsed.doc.rest.xuegen).toEqual({ home: bad });
      const out = serializeCanvasDoc(parsed.doc);
      expect(JSON.parse(out).xuegen.home).toBe(bad);
      expect(parseCanvasDoc(out)).toEqual({ ok: true, doc: parsed.doc });
    }

    const old = docWith();
    const oldText = serializeCanvasDoc(old);
    expect(oldText).not.toContain('"home"');
    expect(parseCanvasDoc(oldText)).toEqual({ ok: true, doc: old });
  });

  it("parse → serialize → parse 相等", () => {
    const doc = docWith(
      [node("a", { x: 12.5, y: -3, width: 200, height: 80, color: "3", xuegen: { kind: "material", file: "raw/x.pdf" } })],
      [edge("e1", "a", "b", "user")],
    );
    const once = parseCanvasDoc(serializeCanvasDoc(doc));
    expect(once.ok).toBe(true);
    if (!once.ok) return;
    expect(once.doc).toEqual(doc);
    expect(parseCanvasDoc(serializeCanvasDoc(once.doc))).toEqual(once);
  });
});

describe("applyCanvasPatch", () => {
  it("addNodes 加新节点；已有 id 跳过且不覆盖位置；没有实际变化返回原对象", () => {
    const original = docWith([node("a", { x: 50, y: 60 })]);
    const result = applyCanvasPatch(
      original,
      { addNodes: [node("a", { x: 1, y: 2 }), node("b")] },
      "2026-12-22T10:00:00.000Z",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changed).toBe(true);
    expect(result.doc).not.toBe(original);
    expect(result.doc.nodes.map((item) => item.id)).toEqual(["a", "b"]);
    expect(result.doc.nodes[0]?.x).toBe(50);
    expect(result.doc.nodes[0]?.y).toBe(60);
    expect(result.doc.xuegen.updated).toBe("2026-12-22T10:00:00.000Z");
    expect(original.nodes).toHaveLength(1);

    const unchanged = applyCanvasPatch(original, { addNodes: [node("a")] }, "2026-12-22T11:00:00.000Z");
    expect(unchanged.ok).toBe(true);
    if (!unchanged.ok) return;
    expect(unchanged.changed).toBe(false);
    expect(unchanged.doc).toBe(original);
    expect(unchanged.doc.xuegen.updated).toBe(NOW);
  });

  it("setNodes 只改给出的字段，xuegen 浅合并，id 不存在跳过", () => {
    const original = docWith([
      node("a", { text: "旧", xuegen: { kind: "card", cardId: "c1", keep: true } }),
    ]);
    const result = applyCanvasPatch(
      original,
      {
        setNodes: [
          { id: "a", text: "新", x: 9, xuegen: { cardId: "c2", extra: 1 } },
          { id: "missing", text: "无" },
        ],
      },
      "2026-12-22T10:00:00.000Z",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changed).toBe(true);
    const updated = result.doc.nodes[0];
    expect(updated?.text).toBe("新");
    expect(updated?.x).toBe(9);
    expect(updated?.y).toBe(0);
    expect(updated?.xuegen).toEqual({ kind: "card", cardId: "c2", keep: true, extra: 1 });
    expect(original.nodes[0]?.xuegen).toEqual({ kind: "card", cardId: "c1", keep: true });

    const same = applyCanvasPatch(
      result.doc,
      { setNodes: [{ id: "a", text: "新", x: 9 }] },
      "2026-12-22T11:00:00.000Z",
    );
    expect(same.ok).toBe(true);
    if (!same.ok) return;
    expect(same.changed).toBe(false);
    expect(same.doc).toBe(result.doc);
  });

  it("removeNodes 连到它的边一起删", () => {
    const original = docWith(
      [node("a"), node("b"), node("c")],
      [edge("e1", "a", "b"), edge("e2", "b", "c"), edge("e3", "a", "c")],
    );
    const result = applyCanvasPatch(original, { removeNodes: ["b", "nope"] }, "2026-12-22T10:00:00.000Z");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.changed).toBe(true);
    expect(result.doc.nodes.map((item) => item.id)).toEqual(["a", "c"]);
    expect(result.doc.edges.map((item) => item.id)).toEqual(["e3"]);
  });

  it("addEdges 跳过缺端点、自连、同 id 与同一对同 by 的重复边；不同 by 可共存", () => {
    const original = docWith([node("a"), node("b"), node("c")], [edge("e1", "a", "b", "flow")]);
    const result = applyCanvasPatch(
      original,
      {
        addEdges: [
          edge("e1", "b", "c", "flow"),
          edge("e2", "a", "b", "flow"),
          edge("e3", "b", "a", "flow"),
          edge("e4", "a", "a", "flow"),
          edge("e5", "a", "missing", "flow"),
          edge("e6", "a", "b", "ai"),
          edge("e7", "b", "c", "user"),
        ],
      },
      "2026-12-22T10:00:00.000Z",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.doc.edges.map((item) => item.id)).toEqual(["e1", "e6", "e7"]);
    expect(result.doc.edges[1]?.xuegen.by).toBe("ai");
    expect(result.doc.edges[2]?.xuegen.by).toBe("user");

    const none = applyCanvasPatch(original, { addEdges: [edge("e9", "a", "b", "flow")] }, NOW);
    expect(none.ok).toBe(true);
    if (!none.ok) return;
    expect(none.changed).toBe(false);
    expect(none.doc).toBe(original);
  });

  it("setEdges 只改给出的字段并浅合并 xuegen；removeEdges 删边；不存在跳过", () => {
    const original = docWith([node("a"), node("b")], [edge("e1", "a", "b", "flow"), edge("e2", "b", "a", "ai")]);
    const set = applyCanvasPatch(
      original,
      { setEdges: [{ id: "e1", label: "推导", xuegen: { why: "来源" } }, { id: "nope", label: "x" }] },
      "2026-12-22T10:00:00.000Z",
    );
    expect(set.ok).toBe(true);
    if (!set.ok) return;
    expect(set.changed).toBe(true);
    expect(set.doc.edges[0]).toEqual({
      id: "e1",
      fromNode: "a",
      toNode: "b",
      label: "推导",
      xuegen: { by: "flow", why: "来源" },
    });
    expect(set.doc.edges[1]).toEqual(original.edges[1]);

    const removed = applyCanvasPatch(set.doc, { removeEdges: ["e2", "nope"] }, "2026-12-22T10:00:00.000Z");
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(removed.doc.edges.map((item) => item.id)).toEqual(["e1"]);
  });

  it("title / subject 可改，相同值不算变化", () => {
    const original = docWith();
    const titled = applyCanvasPatch(original, { title: "新标题", subject: "math" }, "2026-12-22T10:00:00.000Z");
    expect(titled.ok).toBe(true);
    if (!titled.ok) return;
    expect(titled.changed).toBe(true);
    expect(titled.doc.xuegen.title).toBe("新标题");
    expect(titled.doc.xuegen.subject).toBe("math");
    const same = applyCanvasPatch(titled.doc, { title: "新标题", subject: "math" }, "2026-12-22T11:00:00.000Z");
    expect(same.ok).toBe(true);
    if (!same.ok) return;
    expect(same.changed).toBe(false);
    expect(same.doc).toBe(titled.doc);
    const cleared = applyCanvasPatch(titled.doc, { subject: null }, "2026-12-22T11:00:00.000Z");
    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    expect(cleared.doc.xuegen.subject).toBeNull();
  });

  it("home 补丁设为 true；已经是 true 不再算变化", () => {
    const original = docWith();
    const set = applyCanvasPatch(original, { home: true }, "2026-12-22T10:00:00.000Z");
    expect(set.ok).toBe(true);
    if (!set.ok) return;
    expect(set.changed).toBe(true);
    expect(set.doc.xuegen.home).toBe(true);
    expect(set.doc.rest.xuegen).toEqual({});
    const out = serializeCanvasDoc(set.doc);
    expect(JSON.parse(out).xuegen.home).toBe(true);
    expect(parseCanvasDoc(out)).toEqual({ ok: true, doc: set.doc });
    const same = applyCanvasPatch(set.doc, { home: true }, "2026-12-22T11:00:00.000Z");
    expect(same.ok).toBe(true);
    if (!same.ok) return;
    expect(same.changed).toBe(false);
    expect(same.doc).toBe(set.doc);
  });

  it("上限：节点 2000、边 4000、文字 20000、标题 80，超了返回中文原因不截断", () => {
    const original = docWith();
    const tooManyNodes = Array.from({ length: CANVAS_NODE_LIMIT + 1 }, (_, i) => node(`n${i}`));
    const nodesResult = applyCanvasPatch(original, { addNodes: tooManyNodes }, NOW);
    expect(nodesResult.ok).toBe(false);
    if (!nodesResult.ok) expect(nodesResult.reason).toContain("2000");

    const fullNodes = Array.from({ length: CANVAS_NODE_LIMIT }, (_, i) => node(`n${i}`));
    const base = docWith(fullNodes);
    const atLimit = applyCanvasPatch(base, { setNodes: [{ id: "n0", x: 1 }] }, NOW);
    expect(atLimit.ok).toBe(true);

    const manyEdges = Array.from({ length: CANVAS_EDGE_LIMIT }, (_, i) => edge(`e${i}`, `n${i}`, `n${i + 1}`));
    const edgeDoc = docWith(fullNodes, manyEdges);
    const edgesResult = applyCanvasPatch(edgeDoc, { addEdges: [edge("overflow", "n0", "n1", "user")] }, NOW);
    expect(edgesResult.ok).toBe(false);
    if (!edgesResult.ok) expect(edgesResult.reason).toContain("4000");

    const textResult = applyCanvasPatch(
      original,
      { addNodes: [node("long", { text: "字".repeat(CANVAS_TEXT_LIMIT + 1) })] },
      NOW,
    );
    expect(textResult.ok).toBe(false);
    if (!textResult.ok) expect(textResult.reason).toContain("20000");

    const titleResult = applyCanvasPatch(original, { title: "题".repeat(CANVAS_TITLE_LIMIT + 1) }, NOW);
    expect(titleResult.ok).toBe(false);
    if (!titleResult.ok) expect(titleResult.reason).toContain("80");
    expect(original.nodes).toEqual([]);
    expect(original.xuegen.title).toBe("画布");
  });


  it("applyCanvasPatch 只换动过的节点与数组，没动的沿用原对象", () => {
    const original = docWith([node("a"), node("b")], [edge("e1", "a", "b")]);
    const moved = applyCanvasPatch(original, { setNodes: [{ id: "a", x: 9 }] }, "2026-12-22T10:00:00.000Z");
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.doc.nodes[0]).not.toBe(original.nodes[0]);
    expect(moved.doc.nodes[1]).toBe(original.nodes[1]);
    expect(moved.doc.edges[0]).toBe(original.edges[0]);
    expect(moved.doc.edges).toBe(original.edges);
    const titled = applyCanvasPatch(moved.doc, { title: "新题" }, "2026-12-22T10:00:00.000Z");
    expect(titled.ok).toBe(true);
    if (!titled.ok) return;
    expect(titled.doc.nodes).toBe(moved.doc.nodes);
    expect(titled.doc.edges).toBe(moved.doc.edges);
    expect(titled.doc.nodes[1]).toBe(original.nodes[1]);
    const added = applyCanvasPatch(moved.doc, { addNodes: [node("c")] }, "2026-12-22T10:00:00.000Z");
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.doc.nodes[0]).toBe(moved.doc.nodes[0]);
    expect(added.doc.nodes[1]).toBe(original.nodes[1]);
    expect(added.doc.edges[0]).toBe(original.edges[0]);
  });

  it("补丁不改原对象，序列化往返仍相等", () => {
    const original = docWith([node("a")], []);
    const result = applyCanvasPatch(
      original,
      { addNodes: [node("b", { xuegen: { kind: "answer", answerId: "q1" } })], addEdges: [edge("e1", "a", "b")] },
      "2026-12-22T10:00:00.000Z",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(original.nodes).toHaveLength(1);
    expect(original.edges).toHaveLength(0);
    const parsed = parseCanvasDoc(serializeCanvasDoc(result.doc));
    expect(parsed).toEqual({ ok: true, doc: result.doc });
  });
});

describe("raiseNodes", () => {
  it("按给出顺序挪到最后（最上），不存在的跳过，已经在最后且顺序一致不算变化", () => {
    const original = docWith([node("a"), node("b"), node("c")]);
    const raised = applyCanvasPatch(original, { raiseNodes: ["b"] }, "2026-12-22T10:00:00.000Z");
    expect(raised.ok).toBe(true);
    if (!raised.ok) return;
    expect(raised.changed).toBe(true);
    expect(raised.doc.nodes.map((item) => item.id)).toEqual(["a", "c", "b"]);
    expect(raised.doc.xuegen.updated).toBe("2026-12-22T10:00:00.000Z");

    const same = applyCanvasPatch(raised.doc, { raiseNodes: ["b"] }, "2026-12-22T11:00:00.000Z");
    expect(same.ok).toBe(true);
    if (!same.ok) return;
    expect(same.changed).toBe(false);
    expect(same.doc).toBe(raised.doc);

    const missing = applyCanvasPatch(raised.doc, { raiseNodes: ["nope"] }, "2026-12-22T11:00:00.000Z");
    expect(missing.ok).toBe(true);
    if (!missing.ok) return;
    expect(missing.changed).toBe(false);

    const multiple = applyCanvasPatch(raised.doc, { raiseNodes: ["a", "c", "a"] }, "2026-12-22T11:00:00.000Z");
    expect(multiple.ok).toBe(true);
    if (!multiple.ok) return;
    expect(multiple.doc.nodes.map((item) => item.id)).toEqual(["b", "a", "c"]);
    const roundTrip = parseCanvasDoc(serializeCanvasDoc(multiple.doc));
    expect(roundTrip).toEqual({ ok: true, doc: multiple.doc });
  });

  it("和 rest.order 里的外来节点一起写回，再读出来顺序一致", () => {
    const group = { id: "g1", type: "group", x: 0, y: 0, width: 300, height: 200, label: "组" };
    const text = JSON.stringify({
      nodes: [
        { id: "a", type: "text", x: 0, y: 0, width: 100, height: 50, text: "甲", xuegen: { kind: "note" } },
        group,
        { id: "b", type: "text", x: 0, y: 0, width: 100, height: 50, text: "乙", xuegen: { kind: "note" } },
        { id: "c", type: "text", x: 0, y: 0, width: 100, height: 50, text: "丙", xuegen: { kind: "note" } },
      ],
      edges: [],
    });
    const parsed = parseCanvasDoc(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const raised = applyCanvasPatch(parsed.doc, { raiseNodes: ["a"] }, "2026-12-22T10:00:00.000Z");
    expect(raised.ok).toBe(true);
    if (!raised.ok) return;
    const out = serializeCanvasDoc(raised.doc);
    const reparse = parseCanvasDoc(out);
    expect(reparse).toEqual({ ok: true, doc: raised.doc });
    expect(raised.doc.nodes.map((item) => item.id)).toEqual(["b", "c", "a"]);
    expect(reparse.ok && reparse.doc.rest.order).toEqual([
      { kind: "raw", raw: group },
      { kind: "node", id: "b" },
      { kind: "node", id: "c" },
      { kind: "node", id: "a" },
    ]);
    const outOrder = out.indexOf('"g1"');
    expect(outOrder).toBeLessThan(out.indexOf('"b"'));
    expect(out.indexOf('"b"')).toBeLessThan(out.indexOf('"a"'));

    const skipped = applyCanvasPatch(raised.doc, { raiseNodes: ["g1"] }, "2026-12-22T11:00:00.000Z");
    expect(skipped.ok).toBe(true);
    if (!skipped.ok) return;
    expect(skipped.changed).toBe(false);

    const again = applyCanvasPatch(raised.doc, { raiseNodes: ["c"] }, "2026-12-22T11:00:00.000Z");
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    const againOut = serializeCanvasDoc(again.doc);
    expect(parseCanvasDoc(againOut)).toEqual({ ok: true, doc: again.doc });
    expect(again.doc.nodes.map((item) => item.id)).toEqual(["b", "a", "c"]);
  });
});


describe("reuseNodes", () => {
  it("内容一样的节点和边沿用旧对象，变了的用新对象", () => {
    const prev = docWith([node("a"), node("b")], [edge("e1", "a", "b")]);
    const next = JSON.parse(JSON.stringify(prev)) as CanvasDoc;
    next.nodes[1]!.x = 50;
    next.xuegen.updated = "2026-12-22T11:00:00.000Z";
    const merged = reuseNodes(prev, next);
    expect(merged.nodes[0]).toBe(prev.nodes[0]);
    expect(merged.nodes[1]).not.toBe(prev.nodes[1]);
    expect(merged.nodes[1]?.x).toBe(50);
    expect(merged.edges[0]).toBe(prev.edges[0]);
    expect(merged.xuegen.updated).toBe("2026-12-22T11:00:00.000Z");
  });

  it("全部一样时节点和边数组也沿用旧数组；键顺序不同但内容一样仍算一样", () => {
    const prev = docWith([node("a")], [edge("e1", "a", "b")]);
    const same = JSON.parse(JSON.stringify(prev)) as CanvasDoc;
    const merged = reuseNodes(prev, same);
    expect(merged.nodes).toBe(prev.nodes);
    expect(merged.edges).toBe(prev.edges);
    const reordered = {
      ...same,
      nodes: [
        {
          xuegen: { kind: "note" },
          text: "a",
          height: 60,
          width: 120,
          y: 0,
          x: 0,
          type: "text",
          id: "a",
        },
      ],
    } as CanvasDoc;
    const merged2 = reuseNodes(prev, reordered);
    expect(merged2.nodes[0]).toBe(prev.nodes[0]);
  });
});

describe("canvasIdFor / isCanvasId", () => {
  it("按日期顺延编号", () => {
    expect(canvasIdFor("2026-12-22", [])).toBe("2026-12-22-01");
    expect(canvasIdFor("2026-12-22", ["2026-12-22-01"])).toBe("2026-12-22-02");
    expect(canvasIdFor("2026-12-22", ["2026-12-22-01", "2026-12-22-03"])).toBe("2026-12-22-02");
    expect(canvasIdFor("2026-12-22", ["2026-12-21-01"])).toBe("2026-12-22-01");
    const ninetyNine = Array.from({ length: 99 }, (_, i) => `2026-12-22-${String(i + 1).padStart(2, "0")}`);
    expect(canvasIdFor("2026-12-22", ninetyNine)).toBe("2026-12-22-100");
  });

  it("合法 id：日期编号或合规小写文件名；拒绝斜杠、..、空", () => {
    for (const id of ["2026-12-22-01", "2026-12-22-100", "my-notes", "abc123", "a-b-c"]) {
      expect(isCanvasId(id), id).toBe(true);
    }
    for (const id of ["", "a/b", "..", ".", "a..b", "../x", "Bad", "a_b", "-lead", "trail-", "a b"]) {
      expect(isCanvasId(id), id).toBe(false);
    }
  });
});

describe("xuegen.plugins", () => {
  it("往返不丢，不认识的 id 也保留", () => {
    const text = JSON.stringify({
      nodes: [],
      edges: [],
      xuegen: {
        version: 1,
        title: "T",
        subject: null,
        created: "c",
        updated: "u",
        plugins: { teach: false, ask: true, future: false },
      },
    });
    const parsed = parseCanvasDoc(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.doc.xuegen.plugins).toEqual({ teach: false, ask: true, future: false });
    const out = serializeCanvasDoc(parsed.doc);
    expect(out).toContain('"plugins"');
    expect(parseCanvasDoc(out)).toEqual({ ok: true, doc: parsed.doc });
  });

  it("plugins 不是对象或有非布尔值时不收，原样留在 rest.xuegen", () => {
    for (const bad of [{ teach: "no" }, { teach: true, ask: 1 }, ["teach"], "x", null]) {
      const text = JSON.stringify({
        nodes: [],
        edges: [],
        xuegen: { version: 1, title: "T", subject: null, created: "c", updated: "u", plugins: bad },
      });
      const parsed = parseCanvasDoc(text);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.doc.xuegen.plugins).toBeUndefined();
      expect(parsed.doc.rest.xuegen.plugins).toEqual(bad);
      const out = serializeCanvasDoc(parsed.doc);
      expect(parseCanvasDoc(out)).toEqual({ ok: true, doc: parsed.doc });
    }
  });

  it("空 plugins 对象原样写回，旧文件读→写不变", () => {
    const doc = docWith();
    doc.xuegen.plugins = {};
    const out = serializeCanvasDoc(doc);
    expect(out).toContain('"plugins": {}');
    expect(parseCanvasDoc(out)).toEqual({ ok: true, doc });
  });

  it("补丁按 key 合并、null 删除、没变化不算 changed、全删光去掉字段", () => {
    const base = docWith();
    base.xuegen.plugins = { teach: false, ask: true };

    const same = applyCanvasPatch(base, { plugins: { teach: false } }, "2026-12-22T10:00:00.000Z");
    expect(same.ok).toBe(true);
    if (!same.ok) return;
    expect(same.changed).toBe(false);
    expect(same.doc).toBe(base);

    const emptyOnMissing = applyCanvasPatch(docWith(), { plugins: {} }, "2026-12-22T10:00:00.000Z");
    expect(emptyOnMissing.ok && emptyOnMissing.changed).toBe(false);
    const deleteOnMissing = applyCanvasPatch(docWith(), { plugins: { teach: null } }, "2026-12-22T10:00:00.000Z");
    expect(deleteOnMissing.ok && deleteOnMissing.changed).toBe(false);

    const merged = applyCanvasPatch(
      base,
      { plugins: { ask: false, find: true } },
      "2026-12-22T10:00:00.000Z",
    );
    expect(merged.ok).toBe(true);
    if (!merged.ok) return;
    expect(merged.changed).toBe(true);
    expect(merged.doc.xuegen.plugins).toEqual({ teach: false, ask: false, find: true });
    expect(base.xuegen.plugins).toEqual({ teach: false, ask: true });

    const noMissingDelete = applyCanvasPatch(
      merged.doc,
      { plugins: { unknown: null } },
      "2026-12-22T10:00:00.000Z",
    );
    expect(noMissingDelete.ok && noMissingDelete.changed).toBe(false);

    const cleared = applyCanvasPatch(
      merged.doc,
      { plugins: { teach: null, ask: null, find: null } },
      "2026-12-22T10:00:00.000Z",
    );
    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    expect(cleared.changed).toBe(true);
    expect(cleared.doc.xuegen.plugins).toBeUndefined();
    expect(serializeCanvasDoc(cleared.doc)).not.toContain('"plugins"');
  });
});

function lessonEntry(over: Record<string, unknown> = {}) {
  return {
    course: "orbits",
    lesson: "D9",
    topic: "Ch5 §5.2：轨道",
    sections: [{ material: "m1", section: "s2", label: "§5.2" }],
    missing: ["§5.3"],
    at: "2026-12-22T10:00:00.000Z",
    ...over,
  };
}

describe("lessons / learning", () => {
  it("parses, serializes, and keeps an old file without them byte for byte", () => {
    const oldText = `${JSON.stringify(
      {
        nodes: [],
        edges: [],
        xuegen: {
          version: 1,
          title: "旧画布",
          subject: "astronomy",
          created: "2026-12-01T00:00:00.000Z",
          updated: "2026-12-02T00:00:00.000Z",
        },
      },
      null,
      2,
    )}\n`;
    const old = parseCanvasDoc(oldText);
    expect(old.ok).toBe(true);
    if (!old.ok) return;
    expect(old.doc.xuegen.lessons).toBeUndefined();
    expect(old.doc.xuegen.learning).toBeUndefined();
    expect(serializeCanvasDoc(old.doc)).toBe(oldText);

    const doc = docWith();
    doc.xuegen.lessons = { "orbits/D9": lessonEntry() };
    doc.xuegen.learning = "orbits/D9";
    const text = serializeCanvasDoc(doc);
    expect(parseCanvasDoc(text)).toEqual({ ok: true, doc });
  });

  it("round-trips lesson finish and drops only a broken finish", () => {
    const finish = {
      record: "2026-12-22-01",
      at: "2026-12-22T10:00:00.000Z",
      undoable: true,
      error: "学根中途关掉了",
    };
    const doc = docWith();
    doc.xuegen.lessons = { "orbits/D9": lessonEntry({ finish }) };
    const text = serializeCanvasDoc(doc);
    expect(parseCanvasDoc(text)).toEqual({ ok: true, doc });

    const broken: unknown[] = [
      "bad",
      { record: "2026-12-22-01", at: "2026-12-22T10:00:00.000Z", undoable: true, extra: 1 },
      { record: "bad", at: "2026-12-22T10:00:00.000Z", undoable: true },
      { record: "2026-12-22-01", at: "not-a-date", undoable: true },
      { record: "2026-12-22-01", at: "2026-12-22T10:00:00.000Z", undoable: "yes" },
      { record: "2026-12-22-01", at: "2026-12-22T10:00:00.000Z", undoable: true, error: 7 },
    ];
    for (const bad of broken) {
      const raw = JSON.stringify({
        nodes: [],
        edges: [],
        xuegen: {
          version: 1,
          title: "T",
          subject: null,
          created: "c",
          updated: "u",
          lessons: { "orbits/D9": lessonEntry({ finish: bad }) },
        },
      });
      const parsed = parseCanvasDoc(raw);
      expect(parsed.ok, JSON.stringify(bad)).toBe(true);
      if (!parsed.ok) continue;
      const entry = parsed.doc.xuegen.lessons?.["orbits/D9"];
      expect(entry, JSON.stringify(bad)).toBeDefined();
      expect(entry).not.toHaveProperty("finish");
      expect(entry?.topic).toBe("Ch5 §5.2：轨道");
      expect(serializeCanvasDoc(parsed.doc)).not.toContain('"finish"');
    }
  });

  it("round-trips finish.assign and drops only a broken assign", () => {
    const free = {
      material: "m1",
      section: "s2",
      label: "§5.2",
      at: "2026-12-22T10:00:00.000Z",
    };
    const previous = { ...lessonEntry(), sections: [] };
    const finish = {
      record: "2026-12-22-01",
      at: "2026-12-22T10:00:00.000Z",
      undoable: true,
      from: free,
      assign: { learning: "orbits/D8", previous, cards: ["c1"] },
    };
    const doc = docWith();
    doc.xuegen.lessons = { "orbits/D9": lessonEntry({ finish }) };
    const parsed = parseCanvasDoc(serializeCanvasDoc(doc));
    expect(parsed).toEqual({ ok: true, doc });

    const badAssigns: unknown[] = [
      "bad",
      { learning: null, previous: null, cards: ["c1"], extra: 1 },
      { learning: "bad key", previous: null, cards: [] },
      { learning: null, previous: lessonEntry({ lesson: "D8" }), cards: [] },
      { learning: null, previous: null, cards: [1] },
    ];
    for (const assign of badAssigns) {
      const bad = { ...finish, assign };
      const raw = JSON.stringify({
        nodes: [],
        edges: [],
        xuegen: {
          version: 1,
          title: "T",
          subject: null,
          created: "c",
          updated: "u",
          lessons: { "orbits/D9": lessonEntry({ finish: bad }) },
        },
      });
      const result = parseCanvasDoc(raw);
      expect(result.ok, JSON.stringify(assign)).toBe(true);
      if (!result.ok) continue;
      const got = result.doc.xuegen.lessons?.["orbits/D9"]?.finish;
      expect(got, JSON.stringify(assign)).toBeDefined();
      expect(got).not.toHaveProperty("assign");
      expect(got?.record).toBe("2026-12-22-01");
      expect(serializeCanvasDoc(result.doc)).not.toContain('"assign"');
    }
  });

  it("keeps old lesson entries without courseTitle/teach byte for byte and round-trips teach", () => {
    const oldText = JSON.stringify(
      {
        nodes: [],
        edges: [],
        xuegen: {
          version: 1,
          title: "T",
          subject: null,
          created: "c",
          updated: "u",
          lessons: { "orbits/D9": lessonEntry() },
        },
      },
      null,
      2,
    ) + "\n";
    const parsedOld = parseCanvasDoc(oldText);
    expect(parsedOld.ok).toBe(true);
    if (!parsedOld.ok) return;
    expect(parsedOld.doc.xuegen.lessons?.["orbits/D9"]).not.toHaveProperty("courseTitle");
    expect(parsedOld.doc.xuegen.lessons?.["orbits/D9"]).not.toHaveProperty("teach");
    expect(serializeCanvasDoc(parsedOld.doc)).toBe(oldText);

    const doc = docWith();
    doc.xuegen.lessons = {
      "orbits/D9": lessonEntry({
        courseTitle: "轨道力学",
        teach: {
          status: "teaching",
          plan: [{ title: "定义" }],
          cards: ["c1"],
          tone: 2,
          ready: { card: { n: 2, total: 2, title: "例子", covers: [], paragraphs: ["正文"], terms: [] }, summary: "小结" },
        },
      }),
    };
    const text = serializeCanvasDoc(doc);
    expect(parseCanvasDoc(text)).toEqual({ ok: true, doc });
  });

  it("keeps malformed lessons and dangling learning in rest", () => {
    const badLessons: unknown[] = [
      "x",
      [],
      { "orbits/D9": lessonEntry({ extra: 1 }) },
      { "orbits/D9": lessonEntry({ at: "not-a-date" }) },
      { "orbits/D9": lessonEntry({ missing: [1] }) },
      { "orbits/D9": lessonEntry({ sections: [{ material: "m1", section: "s2" }] }) },
      { "orbits/D9": lessonEntry({ lesson: "D10" }) },
      { "Orbits/D9": lessonEntry() },
      { "orbits/": lessonEntry({ lesson: "" }) },
    ];
    for (const bad of badLessons) {
      const text = JSON.stringify({
        nodes: [],
        edges: [],
        xuegen: { version: 1, title: "T", subject: null, created: "c", updated: "u", lessons: bad },
      });
      const parsed = parseCanvasDoc(text);
      expect(parsed.ok, JSON.stringify(bad)).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.doc.xuegen.lessons).toBeUndefined();
      expect(parsed.doc.rest.xuegen.lessons).toEqual(bad);
      expect(serializeCanvasDoc(parsed.doc)).toContain('"lessons"');
    }

    const dangling = parseCanvasDoc(
      JSON.stringify({
        nodes: [],
        edges: [],
        xuegen: {
          version: 1,
          title: "T",
          subject: null,
          created: "c",
          updated: "u",
          lessons: { "orbits/D9": lessonEntry() },
          learning: "orbits/D10",
        },
      }),
    );
    expect(dangling.ok).toBe(true);
    if (dangling.ok) {
      expect(dangling.doc.xuegen.learning).toBeUndefined();
      expect(dangling.doc.rest.xuegen.learning).toBe("orbits/D10");
    }
  });

  it("patches lessons by key, deletes with null, and clears learning with null", () => {
    const base = docWith();
    const now = "2026-12-22T10:00:00.000Z";
    const added = applyCanvasPatch(
      base,
      { lessons: { "orbits/D9": lessonEntry() }, learning: "orbits/D9" },
      now,
    );
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.changed).toBe(true);
    expect(added.doc.xuegen.lessons?.["orbits/D9"]).toEqual(lessonEntry());
    expect(added.doc.xuegen.learning).toBe("orbits/D9");

    const same = applyCanvasPatch(added.doc, { lessons: { "orbits/D9": lessonEntry() } }, now);
    expect(same.ok && same.changed).toBe(false);

    const merged = applyCanvasPatch(
      added.doc,
      { lessons: { "orbits/D10": lessonEntry({ lesson: "D10", at: "2026-12-22T11:00:00.000Z" }) } },
      now,
    );
    expect(merged.ok).toBe(true);
    if (!merged.ok) return;
    expect(Object.keys(merged.doc.xuegen.lessons ?? {}).sort()).toEqual(["orbits/D10", "orbits/D9"]);

    const deleted = applyCanvasPatch(
      merged.doc,
      { lessons: { "orbits/D9": null }, learning: null },
      now,
    );
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    expect(Object.keys(deleted.doc.xuegen.lessons ?? {})).toEqual(["orbits/D10"]);
    expect(deleted.doc.xuegen.learning).toBeUndefined();

    const empty = applyCanvasPatch(
      deleted.doc,
      { lessons: { "orbits/D10": null } },
      now,
    );
    expect(empty.ok).toBe(true);
    if (!empty.ok) return;
    expect(empty.doc.xuegen.lessons).toBeUndefined();
    expect(serializeCanvasDoc(empty.doc)).not.toContain('"lessons"');
  });

  it("treats learning as none when its lesson key disappears", () => {
    const base = docWith();
    base.xuegen.lessons = { "orbits/D9": lessonEntry() };
    base.xuegen.learning = "orbits/D9";
    const now = "2026-12-22T10:00:00.000Z";
    const deleted = applyCanvasPatch(base, { lessons: { "orbits/D9": null } }, now);
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    expect(deleted.doc.xuegen.learning).toBeUndefined();
    const setDangling = applyCanvasPatch(docWith(), { learning: "orbits/D9" }, now);
    expect(setDangling.ok).toBe(true);
    if (!setDangling.ok) return;
    expect(setDangling.doc.xuegen.learning).toBeUndefined();
    expect(setDangling.changed).toBe(false);
  });
  it("free 存一次再读一样；坏掉只丢它；补丁设 null 删掉；finish.from 原样往返", () => {
    const free = {
      material: "m1",
      section: "s5",
      label: "§5.5 算法正确性",
      at: "2026-12-22T09:00:00.000Z",
    };
    const finish = {
      record: "2026-12-22-01",
      at: "2026-12-22T09:30:00.000Z",
      undoable: true,
      from: free,
      partial: true as const,
    };
    const doc = docWith();
    doc.xuegen.free = free;
    doc.xuegen.lessons = {
      "orbits/D9": lessonEntry({ finish }),
    };
    const text = serializeCanvasDoc(doc);
    const parsed = parseCanvasDoc(text);
    expect(parsed).toEqual({ ok: true, doc });
    if (!parsed.ok) return;
    expect(parsed.doc.xuegen.free).toEqual(free);
    expect(parsed.doc.xuegen.lessons?.["orbits/D9"]?.finish).toEqual(finish);

    for (const bad of [
      "x",
      { material: "m1", section: "s5", label: "§5.5" },
      { material: "m1", section: "s5", label: "§5.5", at: "bad" },
      { material: "", section: "s5", label: "§5.5", at: free.at },
      { material: "m1", section: "s5", label: "§5.5", at: free.at, extra: 1 },
    ]) {
      const broken = parseCanvasDoc(
        JSON.stringify({
          nodes: [],
          edges: [],
          xuegen: { version: 1, title: "T", subject: null, created: "c", updated: "u", free: bad },
        }),
      );
      expect(broken.ok).toBe(true);
      if (!broken.ok) continue;
      expect(broken.doc.xuegen.free).toBeUndefined();
      expect(broken.doc.rest.xuegen.free).toBeUndefined();
      expect(serializeCanvasDoc(broken.doc)).not.toContain('"free"');
    }

    const base = docWith();
    const set = applyCanvasPatch(base, { free }, "2026-12-22T10:00:00.000Z");
    expect(set.ok && set.changed).toBe(true);
    if (!set.ok) return;
    expect(set.doc.xuegen.free).toEqual(free);
    const same = applyCanvasPatch(set.doc, { free }, "2026-12-22T10:00:01.000Z");
    expect(same.ok && same.changed).toBe(false);
    const cleared = applyCanvasPatch(set.doc, { free: null }, "2026-12-22T10:00:02.000Z");
    expect(cleared.ok && cleared.changed).toBe(true);
    if (!cleared.ok) return;
    expect(cleared.doc.xuegen.free).toBeUndefined();
    expect(serializeCanvasDoc(cleared.doc)).not.toContain('"free"');
  });
});

describe("applyNodeSet 清掉 xuegen 键", () => {
  it("xuegen 里的 null 和 undefined 都删掉这个键", () => {
    const base = docWith([
      {
        id: "n1",
        type: "text",
        x: 0,
        y: 0,
        width: 120,
        height: 60,
        text: "笔记",
        xuegen: { kind: "note", review: { verdict: "doubt" }, keep: "1" },
      },
    ]);
    const viaNull = applyCanvasPatch(base, { setNodes: [{ id: "n1", xuegen: { review: null } }] }, NOW);
    expect(viaNull.ok && viaNull.changed).toBe(true);
    if (!viaNull.ok) return;
    expect(viaNull.doc.nodes[0]?.xuegen).toEqual({ kind: "note", keep: "1" });

    const viaUndefined = applyCanvasPatch(
      base,
      { setNodes: [{ id: "n1", xuegen: { review: undefined } }] },
      NOW,
    );
    expect(viaUndefined.ok && viaUndefined.changed).toBe(true);
    if (!viaUndefined.ok) return;
    expect(viaUndefined.doc.nodes[0]?.xuegen).toEqual({ kind: "note", keep: "1" });
    expect(Object.hasOwn(viaUndefined.doc.nodes[0]?.xuegen ?? {}, "review")).toBe(false);
  });
});

describe("xuegen.type 与旧文件", () => {
  it("旧文件没有 type，读→写文字完全一样；每个插件开关和改之前一样", () => {
    const cases: Array<{
      home?: true;
      plugins?: Record<string, boolean>;
      expected: Record<string, boolean>;
    }> = [
      {
        expected: { course: false, teach: true, ask: true, link: true, find: true },
      },
      {
        plugins: {},
        expected: { course: false, teach: true, ask: true, link: true, find: true },
      },
      {
        plugins: { teach: false, ask: false, future: false },
        expected: { course: false, teach: false, ask: false, link: true, find: true },
      },
      {
        plugins: { course: false, teach: false, ask: false, link: false, find: false },
        expected: { course: false, teach: false, ask: false, link: false, find: false },
      },
      {
        home: true,
        expected: { course: true, teach: true, ask: true, link: true, find: true },
      },
      {
        home: true,
        plugins: {},
        expected: { course: true, teach: true, ask: true, link: true, find: true },
      },
      {
        home: true,
        plugins: { course: false, link: false, future: true },
        expected: { course: false, teach: true, ask: true, link: false, find: true },
      },
      {
        home: true,
        plugins: { course: false, teach: false, ask: false, link: false, find: false },
        expected: { course: false, teach: false, ask: false, link: false, find: false },
      },
    ];
    for (const item of cases) {
      const raw = {
        nodes: [],
        edges: [],
        xuegen: {
          version: 1,
          title: "旧画布",
          subject: "discrete-math",
          created: "2026-12-01T00:00:00.000Z",
          updated: "2026-12-02T00:00:00.000Z",
          ...(item.plugins === undefined ? {} : { plugins: item.plugins }),
          ...(item.home === true ? { home: true } : {}),
          legacy: "留着",
        },
        extraTop: { keep: true },
      };
      const text = `${JSON.stringify(raw, null, 2)}\n`;
      const parsed = parseCanvasDoc(text);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.doc.xuegen.type).toBeUndefined();
      expect(serializeCanvasDoc(parsed.doc)).toBe(text);
      const actual: Record<string, boolean> = {};
      for (const plugin of PLUGINS) actual[plugin.id] = canvasPluginOn(parsed.doc.xuegen, plugin.id);
      expect(actual).toEqual(item.expected);
    }
  });

  it("type: note 没有 plugins 时全关，home: true 也一样；自己拨开讲课后只有讲课开，type 不变", () => {
    const text = `${JSON.stringify(
      {
        nodes: [],
        edges: [],
        xuegen: {
          version: 1,
          title: "笔记",
          subject: "discrete-math",
          created: "c",
          updated: "u",
          type: "note",
          home: true,
        },
      },
      null,
      2,
    )}\n`;
    const parsed = parseCanvasDoc(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.doc.xuegen.type).toBe("note");
    for (const plugin of PLUGINS) expect(canvasPluginOn(parsed.doc.xuegen, plugin.id), plugin.id).toBe(false);
    const patched = applyCanvasPatch(parsed.doc, { plugins: { teach: true } }, "u2");
    expect(patched.ok && patched.changed).toBe(true);
    if (!patched.ok) return;
    expect(patched.doc.xuegen.type).toBe("note");
    expect(patched.doc.xuegen.plugins).toEqual({ teach: true });
    for (const plugin of PLUGINS) {
      expect(canvasPluginOn(patched.doc.xuegen, plugin.id), plugin.id).toBe(plugin.id === "teach");
    }
    expect(parseCanvasDoc(serializeCanvasDoc(patched.doc))).toMatchObject({
      ok: true,
      doc: { xuegen: { type: "note", plugins: { teach: true } } },
    });
  });

  it("type: book 没有 plugins 时全开，没有科目也一样", () => {
    const doc = docWith();
    doc.xuegen.subject = null;
    doc.xuegen.type = "book";
    const parsed = parseCanvasDoc(serializeCanvasDoc(doc));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.doc.xuegen.type).toBe("book");
    expect(parsed.doc.xuegen.plugins).toBeUndefined();
    for (const plugin of PLUGINS) expect(canvasPluginOn(parsed.doc.xuegen, plugin.id), plugin.id).toBe(true);
  });

  it("type: 别的 → 当没有，原样留在 rest，写回还在；再设成 note，文件里只有一个 type", () => {
    const text = `${JSON.stringify(
      {
        nodes: [],
        edges: [],
        xuegen: {
          version: 1,
          title: "T",
          subject: null,
          created: "c",
          updated: "u",
          type: "别的",
        },
      },
      null,
      2,
    )}\n`;
    const parsed = parseCanvasDoc(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.doc.xuegen.type).toBeUndefined();
    expect(parsed.doc.rest.xuegen.type).toBe("别的");
    expect(JSON.parse(serializeCanvasDoc(parsed.doc)).xuegen.type).toBe("别的");
    const patched = applyCanvasPatch(parsed.doc, { type: "note" }, "u2");
    expect(patched.ok && patched.changed).toBe(true);
    if (!patched.ok) return;
    const out = serializeCanvasDoc(patched.doc);
    expect(JSON.parse(out).xuegen.type).toBe("note");
    expect(out.match(/"type"/g)).toHaveLength(1);
    expect(patched.doc.rest.xuegen.type).toBe("别的");
  });

  it("type 补丁值没变不算改动；null 删掉；老文件没有 type 给 null 不算改动", () => {
    const base = docWith();
    base.xuegen.type = "book";
    const same = applyCanvasPatch(base, { type: "book" }, NOW);
    expect(same.ok).toBe(true);
    if (!same.ok) return;
    expect(same.changed).toBe(false);
    expect(same.doc).toBe(base);
    const removed = applyCanvasPatch(base, { type: null }, NOW);
    expect(removed.ok && removed.changed).toBe(true);
    if (!removed.ok) return;
    expect(removed.doc.xuegen.type).toBeUndefined();
    expect(serializeCanvasDoc(removed.doc)).not.toContain('"type"');
    const none = applyCanvasPatch(docWith(), { type: null }, NOW);
    expect(none.ok).toBe(true);
    if (!none.ok) return;
    expect(none.changed).toBe(false);
  });
});
