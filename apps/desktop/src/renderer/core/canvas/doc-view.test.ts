import { describe, expect, it } from "vitest";
import { applyCanvasPatch, emptyRest, CANVAS_TEXT_LIMIT, type CanvasDoc, type CanvasDocEdge, type CanvasDocNode } from "@shared/canvas-doc.js";
import { actionToPatch, docToState, randomEdgeId, randomNoteId, restorePatch } from "./doc-view.js";
import { makeCanvasNote, newLinkId } from "../lesson-canvas/new-note.js";

function node(id: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 340,
    height: 80,
    text: id,
    xuegen: { kind: "note" },
    ...over,
  };
}

function edge(id: string, fromNode: string, toNode: string, by: "flow" | "ai" | "user" = "user"): CanvasDocEdge {
  return { id, fromNode, toNode, xuegen: { by } };
}

function doc(nodes: CanvasDocNode[] = [], edges: CanvasDocEdge[] = []): CanvasDoc {
  return {
    nodes,
    edges,
    xuegen: { version: 1, title: "画布", subject: null, created: "c", updated: "u" },
    rest: emptyRest(),
  };
}

describe("docToState", () => {
  it("节点位置与颜色、note 变 CanvasNote、user/ai 边变连线，flow 边不算", () => {
    const state = docToState(
      doc(
        [
          node("card:1", { x: 1, y: 2, width: 400, height: 200, color: "2", xuegen: { kind: "card" } }),
          node("note:a", {
            x: 10,
            y: 20,
            color: "3",
            text: "笔记",
            xuegen: { kind: "note", shape: "pill", parent: "card:1", paragraph: 2, quote: "原句" },
          }),
          node("note:b", { x: 30, y: 40, text: "默认", xuegen: { kind: "note" } }),
        ],
        [
          { ...edge("edge:1", "card:1", "note:a", "user"), label: "看", color: "4" },
          edge("edge:2", "card:1", "note:a", "ai"),
          edge("edge:3", "card:1", "note:a", "flow"),
        ],
      ),
    );
    expect(state.positions).toEqual({ "card:1": { x: 1, y: 2 }, "note:a": { x: 10, y: 20 }, "note:b": { x: 30, y: 40 } });
    expect(state.colors).toEqual({ "card:1": "2", "note:a": "3" });
    expect(state.notes).toEqual([
      { id: "note:a", parent: "card:1", paragraph: 2, quote: "原句", text: "笔记", shape: "pill" },
      { id: "note:b", parent: null, paragraph: null, quote: null, text: "默认", shape: "box" },
    ]);
    expect(state.links).toEqual([
      { id: "edge:1", from: "card:1", to: "note:a", color: "4", label: "看" },
      { id: "edge:2", from: "card:1", to: "note:a", color: null, label: "" },
    ]);
  });
});


describe("长笔记不截断", () => {
  it("3000 字的笔记改颜色、改一个字后都还是全的", () => {
    const long = "甲".repeat(3000);
    const d = doc([node("note:a", { text: long })]);
    const state = docToState(d);
    expect(state.notes[0]?.text).toBe(long);
    const colored = actionToPatch(d, { type: "color", id: "note:a", color: "3" }, {});
    const afterColor = applyCanvasPatch(d, colored ?? {}, "now");
    expect(afterColor.ok).toBe(true);
    if (afterColor.ok) expect(docToState(afterColor.doc).notes[0]?.text).toBe(long);
    const editedText = `乙${long.slice(1)}`;
    const edit = actionToPatch(d, { type: "edit-note", id: "note:a", text: editedText }, {});
    const afterEdit = applyCanvasPatch(d, edit ?? {}, "now");
    expect(afterEdit.ok).toBe(true);
    if (afterEdit.ok) expect(docToState(afterEdit.doc).notes[0]?.text).toBe(editedText);
    const added = actionToPatch(
      d,
      { type: "add-note", note: { id: "note:b", parent: null, paragraph: null, quote: null, text: long, shape: "box" }, at: null },
      {},
    );
    expect(added?.addNodes?.[0]?.text).toBe(long);
  });

  it("超过 CANVAS_TEXT_LIMIT 由 applyCanvasPatch 报错", () => {
    const long = "甲".repeat(CANVAS_TEXT_LIMIT + 1);
    const d = doc([node("note:a", { text: "短" })]);
    const patch = actionToPatch(d, { type: "edit-note", id: "note:a", text: long }, {});
    const result = applyCanvasPatch(d, patch ?? {}, "now");
    expect(result.ok).toBe(false);
  });
});

describe("actionToPatch", () => {
  it("add-note 加 text 节点；pill 宽 220，box 宽 340，高 80；有 parent 时加 flow 边", () => {
    const withParent = actionToPatch(
      doc(),
      {
        type: "add-note",
        note: { id: "note:abcd1234", parent: "card:1", paragraph: null, quote: null, text: "新", shape: "pill" },
        at: { x: 10.4, y: 20.6 },
      },
      {},
    );
    expect(withParent?.addNodes).toEqual([
      {
        id: "note:abcd1234",
        type: "text",
        x: 10,
        y: 21,
        width: 220,
        height: 80,
        text: "新",
        xuegen: { kind: "note", shape: "pill", parent: "card:1" },
      },
    ]);
    expect(withParent?.addEdges).toHaveLength(1);
    expect(withParent?.addEdges?.[0]).toMatchObject({ fromNode: "card:1", toNode: "note:abcd1234", xuegen: { by: "flow" } });
    expect(withParent?.addEdges?.[0]?.id).toMatch(/^edge:[0-9a-f]{8}$/);

    const noParent = actionToPatch(
      doc(),
      {
        type: "add-note",
        note: { id: "note:x", parent: null, paragraph: null, quote: null, text: "", shape: "box" },
        at: null,
      },
      {},
    );
    expect(noParent?.addNodes?.[0]).toMatchObject({ x: 0, y: 0, width: 340, height: 80 });
    expect(noParent?.addEdges).toBeUndefined();
  });

  it("edit-note / shape / color / move 翻译成 setNodes；move 四舍五入", () => {
    const d = doc([node("note:a", { width: 340, height: 80, text: "旧", x: 1, y: 2 })]);
    expect(actionToPatch(d, { type: "edit-note", id: "note:a", text: "新" }, {})).toEqual({
      setNodes: [{ id: "note:a", text: "新" }],
    });
    expect(actionToPatch(d, { type: "shape", id: "note:a", shape: "sticky" }, {})).toEqual({
      setNodes: [{ id: "note:a", xuegen: { shape: "sticky" } }],
    });
    expect(actionToPatch(d, { type: "color", id: "note:a", color: "5" }, {})).toEqual({
      setNodes: [{ id: "note:a", color: "5" }],
    });
    expect(actionToPatch(d, { type: "color", id: "note:a", color: null }, {})).toEqual({
      setNodes: [{ id: "note:a", color: null }],
    });
    expect(actionToPatch(d, { type: "move", id: "note:a", to: { x: 10.6, y: -2.4 } }, {})).toEqual({
      setNodes: [{ id: "note:a", x: 11, y: -2 }],
    });
  });

  it("extra.size 与文档差 4px 以上时把宽高写进同一个 setNodes；差得少不写", () => {
    const d = doc([node("note:a", { width: 340, height: 80 })]);
    const changed = actionToPatch(d, { type: "edit-note", id: "note:a", text: "长" }, { size: { w: 340, h: 96 } });
    expect(changed).toEqual({ setNodes: [{ id: "note:a", text: "长", width: 340, height: 96 }] });
    const close = actionToPatch(d, { type: "move", id: "note:a", to: { x: 1, y: 2 } }, { size: { w: 342, h: 83 } });
    expect(close).toEqual({ setNodes: [{ id: "note:a", x: 1, y: 2 }] });
    const widthChanged = actionToPatch(d, { type: "shape", id: "note:a", shape: "box" }, { size: { w: 344, h: 80 } });
    expect(widthChanged).toEqual({ setNodes: [{ id: "note:a", xuegen: { shape: "box" }, width: 344, height: 80 }] });
  });

  it("remove / link / 边动作 / unpin", () => {
    const d = doc([node("note:a"), node("note:b")]);
    expect(actionToPatch(d, { type: "remove", id: "note:a" }, {})).toEqual({ removeNodes: ["note:a"] });
    expect(
      actionToPatch(
        d,
        { type: "link", link: { id: "edge:1", from: "note:a", to: "note:b", color: "2", label: "注" } },
        {},
      ),
    ).toEqual({
      addEdges: [{ id: "edge:1", fromNode: "note:a", toNode: "note:b", label: "注", color: "2", xuegen: { by: "user" } }],
    });
    expect(
      actionToPatch(d, { type: "link", link: { id: "edge:1", from: "note:a", to: "note:b", color: null, label: "" } }, {}),
    ).toEqual({
      addEdges: [{ id: "edge:1", fromNode: "note:a", toNode: "note:b", xuegen: { by: "user" } }],
    });
    expect(actionToPatch(d, { type: "link-color", id: "edge:1", color: null }, {})).toEqual({
      setEdges: [{ id: "edge:1", color: null }],
    });
    expect(actionToPatch(d, { type: "link-label", id: "edge:1", label: "字" }, {})).toEqual({
      setEdges: [{ id: "edge:1", label: "字" }],
    });
    expect(actionToPatch(d, { type: "unlink", id: "edge:1" }, {})).toEqual({ removeEdges: ["edge:1"] });
    expect(actionToPatch(d, { type: "unpin", id: "note:a" }, {})).toBeNull();
  });
});

describe("restorePatch", () => {
  it("给出节点本身与连到它的边，不含无关边；节点不在时为空补丁", () => {
    const a = node("note:a", { text: "甲" });
    const b = node("note:b");
    const c = node("note:c");
    const e1 = edge("edge:1", "note:a", "note:b");
    const e2 = edge("edge:2", "note:c", "note:a", "ai");
    const e3 = edge("edge:3", "note:b", "note:c");
    const patch = restorePatch(doc([a, b, c], [e1, e2, e3]), "note:a");
    expect(patch.addNodes).toEqual([a]);
    expect(patch.addEdges).toEqual([e1, e2]);
    expect(restorePatch(doc([a]), "missing")).toEqual({});
  });
});

describe("随机 id 与可选取号", () => {
  it("note: / edge: 加 8 位，互不相同", () => {
    const notes = new Set(Array.from({ length: 20 }, () => randomNoteId()));
    const edges = new Set(Array.from({ length: 20 }, () => randomEdgeId()));
    for (const id of notes) expect(id).toMatch(/^note:[0-9a-f]{8}$/);
    for (const id of edges) expect(id).toMatch(/^edge:[0-9a-f]{8}$/);
    expect(notes.size).toBe(20);
    expect(edges.size).toBe(20);
  });

  it("makeCanvasNote / newLinkId 可传取号函数，不传时照旧", () => {
    const note = makeCanvasNote({
      notes: [],
      parent: null,
      paragraph: null,
      quote: null,
      nextId: () => "note:deadbeef",
    });
    expect(note.id).toBe("note:deadbeef");
    expect(
      makeCanvasNote({ notes: [], parent: null, paragraph: null, quote: null }).id,
    ).toBe("note:n1");
    expect(newLinkId([], () => "edge:deadbeef")).toBe("edge:deadbeef");
    expect(newLinkId([])).toBe("link:n1");
  });
});
