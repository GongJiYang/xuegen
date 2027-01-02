import { describe, expect, it } from "vitest";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  type CanvasDoc,
  type CanvasDocEdge,
  type CanvasDocNode,
  type CanvasPatch,
} from "@shared/canvas-doc.js";
import { cloneValue } from "@shared/canvas-doc-types.js";
import { colorNodesPatch } from "./multi-select-patch.js";
import { removeNodePatch, removeNodesPatch } from "./undo-step.js";
import { runApplyStep, runRedoStep, runUndoStep } from "./use-canvas-undo.js";
import { clearUndoStore } from "./undo-store.js";

const NOW = "2026-12-22T09:00:00.000Z";
const LESSON_KEY = "math/D2";

function baseNode(id: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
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

function cardNode(
  id: string,
  material: string,
  section: string,
  n: number,
  lesson?: string,
): CanvasDocNode {
  return baseNode(id, {
    x: n * 10,
    y: 20,
    width: 480,
    height: 160,
    xuegen: {
      kind: "card",
      card: { n, title: id, covers: [], paragraphs: ["正文"], terms: [] },
      summary: "",
      source: { material, section, title: section },
      at: NOW,
      ...(lesson === undefined ? {} : { lesson }),
    },
  });
}

function edge(id: string, fromNode: string, toNode: string, by: "flow" | "ai" | "user" = "user"): CanvasDocEdge {
  return { id, fromNode, toNode, xuegen: { by } };
}

function plan(): Array<{ title: string }> {
  return [{ title: "一" }, { title: "二" }, { title: "三" }, { title: "四" }];
}

function makeFixture(): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: null, now: NOW });
  const material = baseNode("m1", {
    type: "file",
    file: "books/m1.pdf",
    x: 900,
    y: 0,
    width: 480,
    height: 260,
    xuegen: {
      kind: "material",
      file: "books/m1.pdf",
      teach: {
        s1: { status: "teaching", plan: plan(), cards: ["mc1", "mc2", "mc3"], tone: 2 },
        s2: { status: "teaching", plan: plan(), cards: ["md1", "md2", "md3"] },
      },
    },
  });
  const answer = baseNode("ans", {
    x: 700,
    y: 300,
    text: "答案",
    xuegen: {
      kind: "answer",
      answer: { question: "问?", title: "答", paragraphs: ["内容"] },
      summary: "答",
      source: { node: "lc1" },
      at: NOW,
    },
  });
  const concept = baseNode("cp", {
    type: "file",
    file: "wiki/knowledge/concepts/cp.md",
    x: 900,
    y: 400,
    width: 480,
    height: 260,
    text: "概念",
    xuegen: {
      kind: "concept",
      path: "wiki/knowledge/concepts/cp.md",
      title: "概念",
      summary: "摘要",
      course: "math",
      chapter: null,
      section: null,
      pages: null,
      lesson: null,
      lessonDate: null,
    },
  });
  const fold = baseNode("f1", {
    x: 1100,
    y: 600,
    width: 480,
    height: 148,
    text: "D2 学的",
    xuegen: { kind: "fold", lesson: LESSON_KEY, open: false, at: NOW },
  });
  doc.nodes = [
    baseNode("n1", { x: 0, y: 0 }),
    baseNode("n2", { x: 0, y: 120 }),
    cardNode("lc1", "@lesson", LESSON_KEY, 1, LESSON_KEY),
    cardNode("lc2", "@lesson", LESSON_KEY, 2, LESSON_KEY),
    cardNode("lc3", "@lesson", LESSON_KEY, 3, LESSON_KEY),
    material,
    cardNode("mc1", "m1", "s1", 1),
    cardNode("mc2", "m1", "s1", 2),
    cardNode("mc3", "m1", "s1", 3),
    cardNode("md1", "m1", "s2", 1),
    cardNode("md2", "m1", "s2", 2),
    cardNode("md3", "m1", "s2", 3),
    answer,
    concept,
    fold,
  ];
  doc.edges = [
    edge("e-notes", "n1", "n2"),
    edge("e-n-lc", "n2", "lc1", "ai"),
    edge("e-lc-mc", "lc1", "mc1", "ai"),
    edge("e-mat", "m1", "mc1"),
    edge("e-mc", "mc1", "mc2"),
    edge("e-sections", "mc2", "md2"),
    edge("e-answer", "ans", "lc1", "flow"),
    edge("e-concept", "cp", "lc2"),
    edge("e-fold", "f1", "lc3"),
  ];
  doc.xuegen = {
    ...doc.xuegen,
    lessons: {
      [LESSON_KEY]: {
        course: "math",
        lesson: "D2",
        topic: "主题",
        sections: [],
        missing: [],
        at: NOW,
        teach: { status: "teaching", plan: plan(), cards: ["lc1", "lc2", "lc3"] },
        finish: { record: "2026-12-22-01", at: NOW, undoable: true },
      },
    },
  };
  return doc;
}

function makeDeps(state: { doc: CanvasDoc }) {
  return {
    canvasId: "canvas-test",
    getDoc: () => state.doc,
    applyPatch: (patch: CanvasPatch) => {
      const result = applyCanvasPatch(state.doc, patch, NOW);
      if (!result.ok) throw new Error(result.reason);
      state.doc = result.doc;
      return { changed: result.changed, doc: result.doc };
    },
  };
}

function applyOrThrow(doc: CanvasDoc, patch: CanvasPatch): CanvasDoc {
  const result = applyCanvasPatch(doc, patch, NOW);
  if (!result.ok) throw new Error(result.reason);
  return result.doc;
}

function byId(left: { id: string }, right: { id: string }): number {
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

function snapshot(doc: CanvasDoc): unknown {
  const nodes = [...doc.nodes].sort(byId);
  const edges = [...doc.edges].sort(byId);
  return {
    nodes,
    edges,
    lessons: doc.xuegen.lessons,
  };
}

function requireStepId(id: string | null): string {
  if (id === null) throw new Error("没有记下这一步");
  return id;
}

function teachCardsOf(doc: CanvasDoc, nodeId: string, section: string): string[] | undefined {
  const node = doc.nodes.find((item) => item.id === nodeId);
  const teach = node?.xuegen.teach;
  if (typeof teach !== "object" || teach === null) return undefined;
  const state = (teach as Record<string, unknown>)[section];
  if (typeof state !== "object" || state === null) return undefined;
  const cards = (state as Record<string, unknown>).cards;
  return Array.isArray(cards) ? (cards as string[]) : undefined;
}

function runDeleteUndoRedo(groupIds: readonly string[]): void {
  clearUndoStore();
  const before = makeFixture();
  const beforeSnapshot = snapshot(before);
  const state = { doc: before };
  const deps = makeDeps(state);
  const stepId = requireStepId(runApplyStep(deps, removeNodesPatch(state.doc, groupIds), "remove"));
  const afterDeleteSnapshot = snapshot(state.doc);
  const undo = runUndoStep(deps, stepId);
  expect(undo?.status).toBe("done");
  expect(new Set(state.doc.nodes.map((node) => node.id)).size).toBe(state.doc.nodes.length);
  expect(new Set(state.doc.edges.map((item) => item.id)).size).toBe(state.doc.edges.length);
  expect(snapshot(state.doc)).toEqual(beforeSnapshot);
  const redo = runRedoStep(deps);
  expect(redo?.status).toBe("done");
  expect(snapshot(state.doc)).toEqual(afterDeleteSnapshot);
  const undoAgain = runUndoStep(deps);
  expect(undoAgain?.status).toBe("done");
  expect(snapshot(state.doc)).toEqual(beforeSnapshot);
}

describe("多选删除撤回重做", () => {
  const groups: Array<[string, string[]]> = [
    ["两张连着线的笔记", ["n1", "n2"]],
    ["同一节的全部讲解卡（课次）", ["lc1", "lc2", "lc3"]],
    ["同一节的全部讲解卡（资料）", ["mc1", "mc2", "mc3"]],
    ["同一节的第一张和第三张（课次）", ["lc1", "lc3"]],
    ["同一节的第一张和第三张（资料）", ["mc1", "mc3"]],
    ["不同节的", ["lc1", "mc2", "md1"]],
    ["资料和它的卡一起", ["m1", "mc1", "mc2", "mc3", "md1", "md2", "md3"]],
    ["全部节点", makeFixture().nodes.map((node) => node.id)],
    ["乱序删同一节", ["mc3", "mc1", "md3", "md1"]],
  ];

  for (const [name, ids] of groups) {
    it(`${name}：删、撤回、重做、再撤回`, () => {
      runDeleteUndoRedo(ids);
    });
  }

  it("同一节全部讲解卡倒序删除也能回到原来的位置", () => {
    runDeleteUndoRedo(["md3", "md2", "md1"]);
  });

  it("删一组以后别处新写了同一节的卡，撤回时新卡还在", () => {
    clearUndoStore();
    const before = makeFixture();
    const state = { doc: before };
    const deps = makeDeps(state);
    const stepId = requireStepId(runApplyStep(deps, removeNodesPatch(state.doc, ["lc1", "lc2"]), "remove"));
    const entry = state.doc.xuegen.lessons?.[LESSON_KEY];
    if (entry === undefined || entry.teach === undefined) throw new Error("课次进度不见了");
    const backgroundCard = cardNode("lc4", "@lesson", LESSON_KEY, 4, LESSON_KEY);
    const applied = deps.applyPatch({
      addNodes: [backgroundCard],
      lessons: {
        [LESSON_KEY]: {
          ...entry,
          teach: { ...entry.teach, cards: [...entry.teach.cards, "lc4"] },
        },
      },
    });
    expect(applied.changed).toBe(true);
    const undo = runUndoStep(deps, stepId);
    expect(undo?.status).toBe("done");
    expect(state.doc.nodes.map((node) => node.id).filter((id) => id.startsWith("lc")).sort()).toEqual([
      "lc1",
      "lc2",
      "lc3",
      "lc4",
    ]);
    expect(state.doc.xuegen.lessons?.[LESSON_KEY]?.teach?.cards).toEqual(["lc1", "lc2", "lc3", "lc4"]);

    clearUndoStore();
    const materialBefore = makeFixture();
    const materialState = { doc: materialBefore };
    const materialDeps = makeDeps(materialState);
    const materialStepId = requireStepId(
      runApplyStep(materialDeps, removeNodesPatch(materialState.doc, ["mc1", "mc2"]), "remove"),
    );
    const materialNode = materialState.doc.nodes.find((node) => node.id === "m1");
    const rawTeach = materialNode?.xuegen.teach;
    if (typeof rawTeach !== "object" || rawTeach === null) throw new Error("资料进度不见了");
    const teach = rawTeach as Record<string, unknown>;
    const s1 = teach.s1;
    if (typeof s1 !== "object" || s1 === null) throw new Error("小节进度不见了");
    const section = s1 as Record<string, unknown>;
    const cards = Array.isArray(section.cards) ? (section.cards as string[]) : [];
    const backgroundMaterialCard = cardNode("mc4", "m1", "s1", 4);
    const materialApplied = materialDeps.applyPatch({
      addNodes: [backgroundMaterialCard],
      setNodes: [
        {
          id: "m1",
          xuegen: { teach: { ...teach, s1: { ...section, cards: [...cards, "mc4"] } } },
        },
      ],
    });
    expect(materialApplied.changed).toBe(true);
    const materialUndo = runUndoStep(materialDeps, materialStepId);
    expect(materialUndo?.status).toBe("done");
    expect(materialState.doc.nodes.map((node) => node.id).filter((id) => id.startsWith("mc")).sort()).toEqual([
      "mc1",
      "mc2",
      "mc3",
      "mc4",
    ]);
    expect(teachCardsOf(materialState.doc, "m1", "s1")).toEqual(["mc1", "mc2", "mc3", "mc4"]);
  });

  it("撤回时其中一张已经被别处放回来了：其余照样回来，状态是 partial", () => {
    clearUndoStore();
    const before = makeFixture();
    const state = { doc: before };
    const deps = makeDeps(state);
    const stepId = requireStepId(runApplyStep(deps, removeNodesPatch(state.doc, ["lc1", "lc2"]), "remove"));
    const entry = state.doc.xuegen.lessons?.[LESSON_KEY];
    if (entry === undefined || entry.teach === undefined) throw new Error("课次进度不见了");
    const lc1 = before.nodes.find((node) => node.id === "lc1");
    if (lc1 === undefined) throw new Error("lc1 不见了");
    const applied = deps.applyPatch({
      addNodes: [cloneValue(lc1)],
      lessons: {
        [LESSON_KEY]: {
          ...entry,
          teach: { ...entry.teach, cards: ["lc1", ...entry.teach.cards] },
        },
      },
    });
    expect(applied.changed).toBe(true);
    const undo = runUndoStep(deps, stepId);
    expect(undo?.status).toBe("partial");
    expect(state.doc.nodes.map((node) => node.id).filter((id) => id.startsWith("lc")).sort()).toEqual([
      "lc1",
      "lc2",
      "lc3",
    ]);
    expect(state.doc.xuegen.lessons?.[LESSON_KEY]?.teach?.cards).toEqual(["lc1", "lc2", "lc3"]);
  });

  it("线的另一头不在了：那条线不放回，不报错", () => {
    clearUndoStore();
    const before = makeFixture();
    const state = { doc: before };
    const deps = makeDeps(state);
    const stepId = requireStepId(runApplyStep(deps, removeNodesPatch(state.doc, ["n1"]), "remove"));
    const applied = deps.applyPatch({ removeNodes: ["n2"] });
    expect(applied.changed).toBe(true);
    const undo = runUndoStep(deps, stepId);
    expect(undo?.status).toBe("done");
    expect(state.doc.nodes.some((node) => node.id === "n1")).toBe(true);
    expect(state.doc.nodes.some((node) => node.id === "n2")).toBe(false);
    expect(state.doc.edges.some((item) => item.id === "e-notes")).toBe(false);
  });
});

describe("removeNodesPatch", () => {
  it("空数组、重复 id、不存在的 id", () => {
    const doc = makeFixture();
    expect(removeNodesPatch(doc, [])).toEqual({});
    expect(removeNodesPatch(doc, ["missing"])).toEqual({});
    const one = removeNodesPatch(doc, ["lc1", "lc1"]);
    expect(one.removeNodes).toEqual(["lc1"]);
    expect(one.lessons?.[LESSON_KEY]?.teach?.cards).toEqual(["lc2", "lc3"]);
    const mixed = removeNodesPatch(doc, ["missing", "mc1", "mc1", "mc2"]);
    expect(mixed.removeNodes).toEqual(["mc1", "mc2"]);
    const mixedSet = mixed.setNodes?.[0] as { xuegen?: { teach?: Record<string, { cards: string[] }> } } | undefined;
    expect(mixedSet?.xuegen?.teach?.s1?.cards).toEqual(["mc3"]);
  });

  it("同一节多张卡连着算，后一张不覆盖前一张", () => {
    const doc = makeFixture();
    const patch = removeNodesPatch(doc, ["lc1", "lc3"]);
    expect(patch.removeNodes).toEqual(["lc1", "lc3"]);
    expect(patch.lessons?.[LESSON_KEY]?.teach?.cards).toEqual(["lc2"]);
    const materialPatch = removeNodesPatch(doc, ["md1", "mc1", "md3"]);
    expect(materialPatch.removeNodes).toEqual(["md1", "mc1", "md3"]);
    expect(materialPatch.setNodes).toHaveLength(1);
    const materialSet = materialPatch.setNodes?.[0] as { xuegen?: { teach?: Record<string, { cards: string[] }> } } | undefined;
    expect(materialSet?.xuegen?.teach?.s1?.cards).toEqual(["mc2", "mc3"]);
    expect(materialSet?.xuegen?.teach?.s2?.cards).toEqual(["md2"]);
  });

  it("资料本身也在 ids 里时不给它发 setNodes", () => {
    const doc = makeFixture();
    const patch = removeNodesPatch(doc, ["m1", "mc1", "md1"]);
    expect(patch.removeNodes).toEqual(["m1", "mc1", "md1"]);
    expect(patch.setNodes).toBeUndefined();
  });

  it("只有一张时和 removeNodePatch 深比较相等，且不改原文档", () => {
    const doc = makeFixture();
    const original = cloneValue(doc);
    for (const node of doc.nodes) {
      expect(removeNodesPatch(doc, [node.id])).toEqual(removeNodePatch(doc, node.id));
    }
    expect(doc).toEqual(original);
  });
});

describe("colorNodesPatch", () => {
  it("混合颜色只发要改的，全都一样就是空补丁", () => {
    const doc = makeFixture();
    const n1 = doc.nodes.find((node) => node.id === "n1");
    const n2 = doc.nodes.find((node) => node.id === "n2");
    const lc1 = doc.nodes.find((node) => node.id === "lc1");
    if (n1 === undefined || n2 === undefined || lc1 === undefined) throw new Error("节点不见了");
    n2.color = "1";
    lc1.color = "3";
    const patch = colorNodesPatch(doc, ["n1", "n2", "lc1", "missing", "n1"], "3");
    expect(patch).toEqual({
      setNodes: [
        { id: "n1", color: "3" },
        { id: "n2", color: "3" },
      ],
    });
    expect(colorNodesPatch(doc, ["lc1"], "3")).toEqual({});
    expect(colorNodesPatch(doc, [], "3")).toEqual({});
    expect(colorNodesPatch(doc, ["missing"], "3")).toEqual({});
    const after = applyOrThrow(doc, patch);
    expect(after.nodes.find((node) => node.id === "n1")?.color).toBe("3");
    expect(after.nodes.find((node) => node.id === "n2")?.color).toBe("3");
    expect(after.nodes.find((node) => node.id === "lc1")?.color).toBe("3");
  });

  it("换色撤回后每张回到自己原来的颜色", () => {
    clearUndoStore();
    const before = makeFixture();
    const n2 = before.nodes.find((node) => node.id === "n2");
    const lc1 = before.nodes.find((node) => node.id === "lc1");
    const mc1 = before.nodes.find((node) => node.id === "mc1");
    if (n2 === undefined || lc1 === undefined || mc1 === undefined) throw new Error("节点不见了");
    n2.color = "1";
    lc1.color = "2";
    mc1.color = "4";
    const state = { doc: before };
    const deps = makeDeps(state);
    const patch = colorNodesPatch(state.doc, ["n1", "n2", "lc1", "mc1"], "4");
    expect(patch.setNodes?.map((item) => item.id)).toEqual(["n1", "n2", "lc1"]);
    const stepId = requireStepId(runApplyStep(deps, patch, "color"));
    const colors = () =>
      Object.fromEntries(state.doc.nodes.map((node) => [node.id, node.color ?? null]));
    expect(colors().n1).toBe("4");
    expect(colors().n2).toBe("4");
    expect(colors().lc1).toBe("4");
    expect(colors().mc1).toBe("4");
    const undo = runUndoStep(deps, stepId);
    expect(undo?.status).toBe("done");
    expect(colors().n1).toBeNull();
    expect(colors().n2).toBe("1");
    expect(colors().lc1).toBe("2");
    expect(colors().mc1).toBe("4");
    const redo = runRedoStep(deps);
    expect(redo?.status).toBe("done");
    expect(colors().n1).toBe("4");
    expect(colors().n2).toBe("4");
    expect(colors().lc1).toBe("4");
    const cleared = colorNodesPatch(state.doc, ["n1", "n2", "lc1"], null);
    expect(cleared.setNodes?.map((item) => item.id)).toEqual(["n1", "n2", "lc1"]);
  });
});

describe("多选规模", () => {
  it("400 个节点、380 条线全删再撤回不超过 1500 毫秒", () => {
    clearUndoStore();
    const doc = emptyCanvasDoc({ title: "大画布", subject: null, now: NOW });
    const nodes = Array.from({ length: 400 }, (_, index) =>
      baseNode(`p${index}`, { x: index * 10, y: 0, text: `p${index}` }),
    );
    const edges = Array.from({ length: 380 }, (_, index) =>
      edge(`ep${index}`, `p${index}`, `p${index + 1}`),
    );
    doc.nodes = nodes;
    doc.edges = edges;
    const state = { doc };
    const deps = makeDeps(state);
    const ids = nodes.map((node) => node.id);
    const started = performance.now();
    const stepId = requireStepId(runApplyStep(deps, removeNodesPatch(state.doc, ids), "remove"));
    const undo = runUndoStep(deps, stepId);
    const elapsed = performance.now() - started;
    expect(undo?.status).toBe("done");
    expect(state.doc.nodes).toHaveLength(400);
    expect(state.doc.edges).toHaveLength(380);
    expect(new Set(state.doc.edges.map((item) => item.id)).size).toBe(380);
    expect(elapsed).toBeLessThan(1500);
  });
});
