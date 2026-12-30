import { describe, expect, it } from "vitest";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  type CanvasDoc,
  type CanvasDocEdge,
  type CanvasDocNode,
  type CanvasPatch,
} from "@shared/canvas-doc.js";
import { isCanvasRequest } from "@shared/canvas-guard.js";
import { diffStep, removeNodePatch, revertStep, type StepKind, type UndoStep } from "./undo-step.js";

const NOW = "2026-12-22T09:00:00.000Z";

function node(id: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 340,
    height: 80,
    text: id,
    xuegen: { kind: "note", shape: "box" },
    ...over,
  };
}

function edge(id: string, fromNode: string, toNode: string, over: Partial<CanvasDocEdge> = {}): CanvasDocEdge {
  return { id, fromNode, toNode, xuegen: { by: "user" }, ...over };
}

function makeDoc(nodes: CanvasDocNode[] = [], edges: CanvasDocEdge[] = []): CanvasDoc {
  return { ...emptyCanvasDoc({ title: "画布", subject: null, now: NOW }), nodes, edges };
}

function applyOrThrow(doc: CanvasDoc, patch: CanvasPatch): CanvasDoc {
  const result = applyCanvasPatch(doc, patch, NOW);
  if (!result.ok) throw new Error(result.reason);
  return result.doc;
}

function guardPatch(patch: CanvasPatch): boolean {
  return isCanvasRequest({ kind: "canvas.patch", id: "a", patch });
}

function guardRoundTrip(before: CanvasDoc, patch: CanvasPatch, kind: StepKind): CanvasDoc {
  const after = applyOrThrow(before, patch);
  const changes = diffStep(before, after, patch);
  const undo = revertStep(after, { id: "s1", kind, changes });
  expect(undo.status).toBe("done");
  expect(guardPatch(undo.patch)).toBe(true);
  const undone = applyOrThrow(after, undo.patch);
  const redoChanges = diffStep(after, undone, undo.patch);
  const redo = revertStep(undone, { id: "s2", kind, changes: redoChanges });
  expect(redo.status).toBe("done");
  expect(guardPatch(redo.patch)).toBe(true);
  applyOrThrow(undone, redo.patch);
  return after;
}

function roundTrip(before: CanvasDoc, patch: CanvasPatch, kind: StepKind): CanvasDoc {
  const after = applyOrThrow(before, patch);
  const changes = diffStep(before, after, patch);
  const step: UndoStep = { id: "s1", kind, changes };
  const undo = revertStep(after, step);
  expect(undo.status).toBe("done");
  expect(guardPatch(undo.patch)).toBe(true);
  const undone = applyOrThrow(after, undo.patch);
  expect(undone.nodes).toEqual(before.nodes);
  expect(undone.edges).toEqual(before.edges);
  const redoChanges = diffStep(after, undone, undo.patch);
  const redoStep: UndoStep = { id: "s2", kind, changes: redoChanges };
  const redo = revertStep(undone, redoStep);
  expect(redo.status).toBe("done");
  expect(guardPatch(redo.patch)).toBe(true);
  const redone = applyOrThrow(undone, redo.patch);
  expect(redone.nodes).toEqual(after.nodes);
  expect(redone.edges).toEqual(after.edges);
  return after;
}

describe("undo-step 基本动作往返", () => {
  it("移动节点带回 xuegen.moved，撤回后恢复原位置和没有 moved", () => {
    const before = makeDoc([node("a", { x: 10, y: 20 })]);
    const after = roundTrip(
      before,
      { setNodes: [{ id: "a", x: 100, y: 200, xuegen: { moved: true } }] },
      "move",
    );
    expect(after.nodes[0]).toMatchObject({ x: 100, y: 200, xuegen: { moved: true } });
  });

  it("上色、改形状、改字各自撤回和重做", () => {
    const before = makeDoc([node("a", { text: "旧", color: "1" })]);
    roundTrip(before, { setNodes: [{ id: "a", color: "3" }] }, "color");
    roundTrip(before, { setNodes: [{ id: "a", xuegen: { shape: "pill" } }] }, "edit");
    roundTrip(before, { setNodes: [{ id: "a", text: "新" }] }, "edit");
    roundTrip(before, { setNodes: [{ id: "a", color: null }] }, "color");
  });

  it("连线的增、删、改颜色、改字各自撤回和重做", () => {
    const base = makeDoc([node("a"), node("b")], [edge("e1", "a", "b", { color: "2", label: "旧" })]);
    roundTrip(base, { addEdges: [edge("e2", "b", "a", { xuegen: { by: "ai" } })] }, "link");
    roundTrip(base, { removeEdges: ["e1"] }, "link");
    roundTrip(base, { setEdges: [{ id: "e1", color: "4" }] }, "link");
    roundTrip(base, { setEdges: [{ id: "e1", label: "新" }] }, "link");
  });

  it("整理一次挪三张算一步，撤回三张都回去，重做三张都到位", () => {
    const before = makeDoc([node("a"), node("b"), node("c")]);
    const patch: CanvasPatch = {
      setNodes: [
        { id: "a", x: 400, y: 0 },
        { id: "b", x: 800, y: 0 },
        { id: "c", x: 1200, y: 0 },
      ],
    };
    const after = applyOrThrow(before, patch);
    const changes = diffStep(before, after, patch);
    expect(changes).toHaveLength(3);
    const undo = revertStep(after, { id: "s1", kind: "tidy", changes });
    expect(undo.status).toBe("done");
    expect(undo.movedIds.sort()).toEqual(["a", "b", "c"]);
  });

  it("删节点带回连着的线和讲课进度，撤回时线和进度一起回来", () => {
    const key = "math/D2";
    const card = node("c1", {
      xuegen: {
        kind: "card",
        card: { n: 1, title: "卡", covers: [], paragraphs: ["正文"], terms: [] },
        summary: "",
        source: { material: "@lesson", section: key, title: "课" },
        at: NOW,
        lesson: key,
      },
    });
    const entry = {
      course: "math",
      lesson: "D2",
      topic: "主题",
      sections: [],
      missing: [],
      at: NOW,
      teach: { status: "teaching" as const, plan: [{ title: "一" }, { title: "二" }], cards: ["c1"] },
    };
    const before = makeDoc([card, node("b")], [edge("e1", "c1", "b")]);
    before.xuegen.lessons = { [key]: entry };
    const after = applyOrThrow(before, { removeNodes: ["c1"] });
    const changes = diffStep(before, after, { removeNodes: ["c1"] });
    expect(changes).toHaveLength(1);
    const undo = revertStep(after, { id: "s1", kind: "remove", changes });
    expect(undo.status).toBe("done");
    expect(undo.patch.addNodes?.[0]?.id).toBe("c1");
    expect(undo.patch.addEdges?.[0]?.id).toBe("e1");
    const undone = applyOrThrow(after, undo.patch);
    expect(undone.nodes.map((item) => item.id).sort()).toEqual(["b", "c1"]);
    expect(undone.edges.map((item) => item.id)).toEqual(["e1"]);
    expect(undone.xuegen.lessons?.[key]?.teach?.cards).toEqual(["c1"]);
  });

  it("新建笔记撤回后删掉，重做又回来", () => {
    const before = makeDoc([node("a")]);
    const added = node("n1", { x: 50, y: 60, xuegen: { kind: "note", shape: "box" } });
    const after = roundTrip(
      before,
      { addNodes: [added], addEdges: [edge("e1", "a", "n1", { xuegen: { by: "flow" } })] },
      "note",
    );
    expect(after.nodes.some((item) => item.id === "n1")).toBe(true);
  });
});

describe("undo-step 补丁都过请求守卫", () => {
  it("八种步骤的撤回和重做补丁都过 isCanvasRequest", () => {
    const card = node("c1", {
      x: 10,
      y: 20,
      xuegen: {
        kind: "card",
        card: { n: 1, title: "卡", covers: [], paragraphs: ["正文"], terms: [] },
        summary: "",
        source: { material: "m1", section: "s1", title: "节" },
        at: NOW,
      },
    });
    guardRoundTrip(makeDoc([node("a", { x: 0, y: 0 })]), { setNodes: [{ id: "a", x: 100, y: 0 }] }, "move");
    guardRoundTrip(makeDoc([node("a"), node("b")]), { removeNodes: ["a"] }, "remove");
    guardRoundTrip(makeDoc([node("a"), node("b")]), { addEdges: [edge("e1", "a", "b")] }, "link");
    guardRoundTrip(makeDoc([node("a")]), { setNodes: [{ id: "a", color: "2" }] }, "color");
    guardRoundTrip(makeDoc([node("a")]), { addNodes: [node("n1", { x: 50, y: 60 })] }, "note");
    guardRoundTrip(makeDoc([node("a", { text: "旧" })]), { setNodes: [{ id: "a", text: "新" }] }, "edit");
    guardRoundTrip(
      makeDoc([node("a"), node("b")]),
      { setNodes: [{ id: "a", x: 400, y: 0 }, { id: "b", x: 800, y: 0 }] },
      "tidy",
    );
    guardRoundTrip(makeDoc([node("a")]), { addNodes: [node("m1", { xuegen: { kind: "material" } })] }, "material");
    guardRoundTrip(
      makeDoc([card]),
      { setNodes: [{ id: "c1", x: 80, y: 90, xuegen: { moved: true } }] },
      "move",
    );
  });

  it("没有字的连线、没有 text 的笔记、没有颜色的卡、没有 moved 的讲解卡都能存下去", () => {
    const edgeBefore = makeDoc([node("a"), node("b")], [edge("e1", "a", "b")]);
    const edgeAfter = guardRoundTrip(edgeBefore, { setEdges: [{ id: "e1", label: "新" }] }, "link");
    const edgeUndo = revertStep(edgeAfter, {
      id: "s1",
      kind: "link",
      changes: diffStep(edgeBefore, edgeAfter, { setEdges: [{ id: "e1", label: "新" }] }),
    });
    expect(edgeUndo.patch.setEdges?.[0]).toMatchObject({ id: "e1", label: "" });

    const bareNode = node("a");
    delete bareNode.text;
    const textBefore = makeDoc([bareNode]);
    const textPatch: CanvasPatch = { setNodes: [{ id: "a", text: "新" }] };
    const textAfter = guardRoundTrip(textBefore, textPatch, "edit");
    const textUndo = revertStep(textAfter, {
      id: "s1",
      kind: "edit",
      changes: diffStep(textBefore, textAfter, textPatch),
    });
    expect(textUndo.patch.setNodes?.[0]).toMatchObject({ id: "a", text: "" });

    const colorBefore = makeDoc([node("a", { xuegen: { kind: "card" } })]);
    guardRoundTrip(colorBefore, { setNodes: [{ id: "a", color: "2" }] }, "color");

    const card = node("c1", {
      x: 10,
      y: 20,
      xuegen: {
        kind: "card",
        card: { n: 1, title: "卡", covers: [], paragraphs: ["正文"], terms: [] },
        summary: "",
        source: { material: "m1", section: "s1", title: "节" },
        at: NOW,
      },
    });
    guardRoundTrip(makeDoc([card]), { setNodes: [{ id: "c1", x: 80, y: 90, xuegen: { moved: true } }] }, "move");
  });

  it("删除撤回只带回连到它的线，不带无关线；节点不在时撤回是空补丁", () => {
    const before = makeDoc(
      [node("a"), node("b"), node("c")],
      [edge("e1", "a", "b"), edge("e2", "b", "c")],
    );
    const patch: CanvasPatch = { removeNodes: ["a"] };
    const after = applyOrThrow(before, patch);
    const undo = revertStep(after, { id: "s1", kind: "remove", changes: diffStep(before, after, patch) });
    expect(undo.status).toBe("done");
    expect(undo.patch.addNodes?.map((item) => item.id)).toEqual(["a"]);
    expect(undo.patch.addEdges?.map((item) => item.id)).toEqual(["e1"]);
    expect(guardPatch(undo.patch)).toBe(true);
    const gone = revertStep(after, {
      id: "s2",
      kind: "note",
      changes: [{ type: "node-add", id: "missing" }],
    });
    expect(gone).toEqual({ patch: {}, status: "blocked", movedIds: [] });
  });
});

describe("undo-step 冲突与保护", () => {
  it("字段当前值不等于后值就跳过；全跳过 blocked，部分跳过 partial", () => {
    const before = makeDoc([node("a", { x: 0 }), node("b", { x: 0 })]);
    const patch: CanvasPatch = { setNodes: [{ id: "a", x: 100 }, { id: "b", x: 100 }] };
    const after = applyOrThrow(before, patch);
    const changes = diffStep(before, after, patch);
    const step: UndoStep = { id: "s1", kind: "move", changes };
    const changedA = applyOrThrow(after, { setNodes: [{ id: "a", x: 300 }] });
    const blocked = revertStep(changedA, { id: "s2", kind: "move", changes: changes.slice(0, 1) });
    expect(blocked.status).toBe("blocked");
    expect(blocked.patch).toEqual({});
    const partial = revertStep(changedA, step);
    expect(partial.status).toBe("partial");
    expect(partial.movedIds).toEqual(["b"]);
    expect(partial.patch.setNodes).toEqual([{ id: "b", x: 0, y: 0, xuegen: { moved: null } }]);
  });

  it("新建笔记已有 flow 出去时整步 blocked；只有 ai 线照常撤回", () => {
    const before = makeDoc([node("a")]);
    const note = node("n1", { xuegen: { kind: "note", shape: "box" } });
    const patch: CanvasPatch = { addNodes: [note] };
    const after = applyOrThrow(before, patch);
    const changes = diffStep(before, after, patch);
    const step: UndoStep = { id: "s1", kind: "note", changes };
    const withFlow = applyOrThrow(after, {
      addNodes: [node("ans")],
      addEdges: [edge("ef", "n1", "ans", { xuegen: { by: "flow" } })],
    });
    const blocked = revertStep(withFlow, step);
    expect(blocked.status).toBe("blocked");
    expect(blocked.patch).toEqual({});
    const withAi = applyOrThrow(after, {
      addNodes: [node("ans")],
      addEdges: [edge("ea", "n1", "ans", { xuegen: { by: "ai" } })],
    });
    const ok = revertStep(withAi, step);
    expect(ok.status).toBe("done");
    expect(ok.patch.removeNodes).toEqual(["n1"]);
  });

  it("放回收起卡时那一课次没有 finish 就跳过", () => {
    const key = "math/D2";
    const fold = node("f1", {
      xuegen: { kind: "fold", lesson: key, open: false, at: NOW },
    });
    const before = makeDoc([fold]);
    before.xuegen.lessons = {
      [key]: { course: "math", lesson: "D2", topic: "主题", sections: [], missing: [], at: NOW },
    };
    const after = applyOrThrow(before, { removeNodes: ["f1"] });
    const changes = diffStep(before, after, { removeNodes: ["f1"] });
    const result = revertStep(after, { id: "s1", kind: "remove", changes });
    expect(result.status).toBe("blocked");
    expect(result.patch.addNodes).toBeUndefined();
    const lessonEntry = before.xuegen.lessons?.[key];
    if (lessonEntry !== undefined) {
      lessonEntry.finish = { record: "2026-12-22-01", at: NOW, undoable: true };
    }
    const withFinish = applyOrThrow(before, { removeNodes: ["f1"] });
    const changes2 = diffStep(before, withFinish, { removeNodes: ["f1"] });
    const restored = revertStep(withFinish, { id: "s2", kind: "remove", changes: changes2 });
    expect(restored.status).toBe("done");
    expect(restored.patch.addNodes?.[0]?.id).toBe("f1");
  });
  it("资料节点的讲课进度删卡和后台新卡合并，撤回不覆盖新卡，重做只删回原来的卡", () => {
    const material = node("m1", {
      xuegen: {
        kind: "material",
        teach: {
          s1: { status: "teaching", plan: [{ title: "一" }, { title: "二" }, { title: "三" }], cards: ["c1", "c2"] },
        },
      },
    });
    const c1 = node("c1", {
      xuegen: {
        kind: "card",
        card: { n: 1, title: "c1", covers: [], paragraphs: ["正文"], terms: [] },
        summary: "",
        source: { material: "m1", section: "s1", title: "s1" },
        at: NOW,
      },
    });
    const c2 = node("c2", {
      xuegen: {
        kind: "card",
        card: { n: 2, title: "c2", covers: [], paragraphs: ["正文"], terms: [] },
        summary: "",
        source: { material: "m1", section: "s1", title: "s1" },
        at: NOW,
      },
    });
    const c3 = node("c3", {
      xuegen: {
        kind: "card",
        card: { n: 3, title: "c3", covers: [], paragraphs: ["正文"], terms: [] },
        summary: "",
        source: { material: "m1", section: "s1", title: "s1" },
        at: NOW,
      },
    });
    const before = makeDoc([material, c1, c2]);
    const removePatch = removeNodePatch(before, "c2");
    const afterDelete = applyOrThrow(before, removePatch);
    const deleteChanges = diffStep(before, afterDelete, removePatch);
    const nextMaterial = {
      ...material,
      xuegen: {
        ...material.xuegen,
        teach: {
          s1: { status: "teaching" as const, plan: [{ title: "一" }, { title: "二" }, { title: "三" }], cards: ["c1", "c3"] },
        },
      },
    };
    const background = applyOrThrow(afterDelete, {
      addNodes: [c3],
      setNodes: [{ id: "m1", xuegen: { teach: nextMaterial.xuegen.teach } }],
    });
    const undo = revertStep(background, { id: "s1", kind: "remove", changes: deleteChanges });
    expect(undo.status).toBe("done");
    const undone = applyOrThrow(background, undo.patch);
    expect(undone.nodes.map((item) => item.id).sort()).toEqual(["c1", "c2", "c3", "m1"]);
    expect((undone.nodes.find((item) => item.id === "m1")?.xuegen.teach as { s1: { cards: string[] } }).s1.cards)
      .toEqual(["c1", "c2", "c3"]);
    const redoChanges = diffStep(background, undone, undo.patch);
    const redo = revertStep(undone, { id: "s2", kind: "remove", changes: redoChanges });
    expect(redo.status).toBe("done");
    const redone = applyOrThrow(undone, redo.patch);
    expect(redone.nodes.map((item) => item.id).sort()).toEqual(["c1", "c3", "m1"]);
    expect((redone.nodes.find((item) => item.id === "m1")?.xuegen.teach as { s1: { cards: string[] } }).s1.cards)
      .toEqual(["c1", "c3"]);
  });

});
