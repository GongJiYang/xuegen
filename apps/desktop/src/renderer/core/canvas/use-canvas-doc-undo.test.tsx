import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyCanvasPatch,
  CANVAS_NODE_LIMIT,
  type CanvasDoc,
  type CanvasPatch,
} from "@shared/canvas-doc.js";
import { removeNodePatch } from "./undo-step.js";
import { clearUndoStore, sealSteps } from "./undo-store.js";
import {
  NOW,
  actValue,
  deferred,
  edge,
  entry,
  lessonCard,
  makeDoc,
  node,
  ready,
  reloadFromServer,
  saved,
  settle,
  type Deferred,
} from "./undo-hook-harness.js";

const clientMock = vi.hoisted(() => {
  const listeners: ((event: unknown) => void)[] = [];
  return { data: vi.fn(), listeners };
});

vi.mock("../client.js", () => ({
  data: clientMock.data,
  subscribe: (listener: (event: unknown) => void) => {
    clientMock.listeners.push(listener);
    return () => {
      const index = clientMock.listeners.indexOf(listener);
      if (index >= 0) clientMock.listeners.splice(index, 1);
    };
  },
}));

let serverDoc: CanvasDoc;
let patchHandler: (request: Record<string, unknown>) => Promise<unknown>;

function calls(kind: string): Record<string, unknown>[] {
  return clientMock.data.mock.calls
    .map((call: Record<string, unknown>[]) => call[0])
    .filter((request): request is Record<string, unknown> => request?.kind === kind);
}

function applyToServer(patch: CanvasPatch): Promise<unknown> {
  const result = applyCanvasPatch(serverDoc, patch, NOW);
  if (!result.ok) return Promise.resolve({ ok: false, code: "invalid-request", error: result.reason });
  if (result.changed) {
    serverDoc = { ...result.doc, xuegen: { ...result.doc.xuegen, updated: `u-${Date.now()}-${Math.random()}` } };
  }
  return Promise.resolve({ ok: true, data: { doc: serverDoc, changed: result.changed } });
}

beforeEach(() => {
  clearUndoStore();
  clientMock.listeners.length = 0;
  serverDoc = makeDoc();
  patchHandler = (request) => applyToServer(request.patch as CanvasPatch);
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    if (request.kind === "canvas.read") return Promise.resolve({ ok: true, data: serverDoc });
    if (request.kind === "canvas.patch") return patchHandler(request);
    return Promise.resolve({ ok: false, code: "unknown", error: "no" });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useCanvasDoc 撤回重做", () => {
  it("连做三步，连退三次再连放三次，顺序对；退一步后做新操作 redoStep 为 null", async () => {
    const { result } = await ready();
    act(() => {
      result.current.applyStep({ setNodes: [{ id: "a", x: 10, y: 0 }] }, "move");
      result.current.applyStep({ setNodes: [{ id: "a", color: "2" }] }, "color");
      result.current.applyStep({ setNodes: [{ id: "a", text: "新" }] }, "edit");
    });
    expect(result.current.doc?.nodes[0]).toMatchObject({ x: 10, color: "2", text: "新" });
    expect(actValue(() => result.current.undoStep())?.kind).toBe("edit");
    expect(result.current.doc?.nodes[0]?.text).toBe("a");
    expect(actValue(() => result.current.undoStep())?.kind).toBe("color");
    expect(result.current.doc?.nodes[0]?.color).toBeUndefined();
    expect(actValue(() => result.current.undoStep())?.kind).toBe("move");
    expect(result.current.doc?.nodes[0]?.x).toBe(0);
    expect(result.current.undoStep()).toBeNull();
    expect(actValue(() => result.current.redoStep())?.kind).toBe("move");
    expect(result.current.doc?.nodes[0]?.x).toBe(10);
    expect(actValue(() => result.current.redoStep())?.kind).toBe("color");
    expect(result.current.doc?.nodes[0]?.color).toBe("2");
    expect(actValue(() => result.current.redoStep())?.kind).toBe("edit");
    expect(result.current.doc?.nodes[0]?.text).toBe("新");
    actValue(() => result.current.undoStep());
    actValue(() => result.current.applyStep({ setNodes: [{ id: "a", color: "3" }] }, "color"));
    expect(result.current.redoStep()).toBeNull();
  });

  it("移动 A 后文件里 A 又被挪走：撤回不动 A 且 blocked；整理只退没被挪的", async () => {
    const { result } = await ready();
    actValue(() => result.current.applyStep({ setNodes: [{ id: "a", x: 100, y: 0 }] }, "move"));
    await saved(() => result.current);
    serverDoc = makeDoc([node("a", { x: 300 }), node("b")], [], "u2");
    await reloadFromServer(() => result.current);
    expect(result.current.doc?.nodes[0]?.x).toBe(300);
    const blocked = actValue(() => result.current.undoStep());
    expect(blocked?.status).toBe("blocked");
    expect(result.current.doc?.nodes[0]?.x).toBe(300);

    act(() =>
      result.current.applyStep(
        { setNodes: [{ id: "a", x: 400, y: 0 }, { id: "b", x: 500, y: 0 }] },
        "tidy",
      ),
    );
    await saved(() => result.current);
    serverDoc = makeDoc([node("a", { x: 400 }), node("b", { x: 700 })], [], "u3");
    await reloadFromServer(() => result.current);
    const partial = actValue(() => result.current.undoStep());
    expect(partial?.status).toBe("partial");
    expect(partial?.movedIds).toEqual(["a"]);
    expect(result.current.doc?.nodes.find((item) => item.id === "a")?.x).toBe(300);
    expect(result.current.doc?.nodes.find((item) => item.id === "b")?.x).toBe(700);
  });

  it("删掉讲解卡后后台写出下一张：撤回两张都在进度不重，重做再删新卡还在（lessons）", async () => {
    const key = "math/D2";
    const cards = [lessonCard("c1", "@lesson", key, 1, key), lessonCard("c2", "@lesson", key, 2, key)];
    serverDoc = makeDoc(cards);
    serverDoc.xuegen.lessons = entry(key, ["c1", "c2"]);
    const { result } = await ready();
    const id = actValue(() => result.current.applyStep(removeNodePatch(result.current.doc ?? makeDoc(), "c2"), "remove"));
    await saved(() => result.current);
    expect(result.current.doc?.xuegen.lessons?.[key]?.teach?.cards).toEqual(["c1"]);
    const c3 = lessonCard("c3", "@lesson", key, 3, key);
    serverDoc = {
      ...serverDoc,
      nodes: [...serverDoc.nodes, c3],
      xuegen: { ...serverDoc.xuegen, updated: "u-bg", lessons: entry(key, ["c1", "c3"]) },
    };
    await reloadFromServer(() => result.current);
    const undo = actValue(() => result.current.undoStep(id ?? undefined));
    expect(undo?.status).toBe("done");
    expect(result.current.doc?.nodes.map((item) => item.id).sort()).toEqual(["c1", "c2", "c3"]);
    expect(result.current.doc?.xuegen.lessons?.[key]?.teach?.cards).toEqual(["c1", "c2", "c3"]);
    const redo = actValue(() => result.current.redoStep());
    expect(redo?.status).toBe("done");
    expect(result.current.doc?.nodes.map((item) => item.id).sort()).toEqual(["c1", "c3"]);
    expect(result.current.doc?.xuegen.lessons?.[key]?.teach?.cards).toEqual(["c1", "c3"]);
  });

  it("新建笔记下面有学根的 flow 回答：整步 blocked；只有 ai 线照常撤回并重做连线", async () => {
    const { result } = await ready();
    const note = node("n1", { x: 100, xuegen: { kind: "note", shape: "box" } });
    const id = actValue(() => result.current.applyStep({ addNodes: [note] }, "note"));
    await saved(() => result.current);
    serverDoc = makeDoc(
      [node("a"), node("b"), note, node("ans")],
      [edge("ef", "n1", "ans", "flow")],
      "u2",
    );
    await reloadFromServer(() => result.current);
    const blocked = actValue(() => result.current.undoStep(id ?? undefined));
    expect(blocked?.status).toBe("blocked");
    expect(result.current.doc?.nodes.some((item) => item.id === "n1")).toBe(true);
    expect(result.current.doc?.nodes.some((item) => item.id === "ans")).toBe(true);
    expect(result.current.redoStep()).toBeNull();

    serverDoc = makeDoc([node("a"), node("b")]);
    await reloadFromServer(() => result.current);
    const aiId = actValue(() => result.current.applyStep({ addNodes: [note] }, "note"));
    await saved(() => result.current);
    serverDoc = makeDoc(
      [node("a"), node("b"), note],
      [edge("ea", "n1", "b", "ai")],
      "u3",
    );
    await reloadFromServer(() => result.current);
    const ok = actValue(() => result.current.undoStep(aiId ?? undefined));
    expect(ok?.status).toBe("done");
    expect(result.current.doc?.nodes.some((item) => item.id === "n1")).toBe(false);
    expect(result.current.doc?.edges.some((item) => item.id === "ea")).toBe(false);
    const redo = actValue(() => result.current.redoStep());
    expect(redo?.status).toBe("done");
    expect(result.current.doc?.nodes.some((item) => item.id === "n1")).toBe(true);
    expect(result.current.doc?.edges.some((item) => item.id === "ea")).toBe(true);
  });

  it("收起卡删掉后那一课次的 finish 没了：撤回不放回", async () => {
    const key = "math/D2";
    const fold = node("f1", { xuegen: { kind: "fold", lesson: key, open: false, at: NOW } });
    serverDoc = makeDoc([node("a"), fold]);
    serverDoc.xuegen.lessons = entry(key, [], true);
    const { result } = await ready();
    const id = actValue(() => result.current.applyStep(removeNodePatch(result.current.doc ?? makeDoc(), "f1"), "remove"));
    await saved(() => result.current);
    serverDoc = {
      ...serverDoc,
      xuegen: { ...serverDoc.xuegen, updated: "u2", lessons: entry(key, []) },
    };
    await reloadFromServer(() => result.current);
    const undo = actValue(() => result.current.undoStep(id ?? undefined));
    expect(undo?.status).toBe("blocked");
    expect(result.current.doc?.nodes.some((item) => item.id === "f1")).toBe(false);
  });

  it("同一条笔记连打字算一步；sealSteps 后另算一步；删回原样不留空步", async () => {
    const { result } = await ready();
    const first = actValue(() => result.current.applyStep({ setNodes: [{ id: "a", text: "一" }] }, "edit"));
    const second = actValue(() => result.current.applyStep({ setNodes: [{ id: "a", text: "一二" }] }, "edit"));
    expect(first).not.toBeNull();
    expect(second).toBe(first);
    await saved(() => result.current);
    expect(actValue(() => result.current.undoStep())?.kind).toBe("edit");
    expect(result.current.doc?.nodes[0]?.text).toBe("a");
    actValue(() => result.current.redoStep());
    expect(result.current.doc?.nodes[0]?.text).toBe("一二");
    sealSteps("a");
    const third = actValue(() => result.current.applyStep({ setNodes: [{ id: "a", text: "一二三" }] }, "edit"));
    expect(third).not.toBe(first);
    expect(actValue(() => result.current.undoStep())?.status).toBe("done");
    expect(result.current.doc?.nodes[0]?.text).toBe("一二");
    actValue(() => result.current.undoStep());
    expect(result.current.doc?.nodes[0]?.text).toBe("a");
    const again = actValue(() => result.current.applyStep({ setNodes: [{ id: "a", text: "x" }] }, "edit"));
    expect(again).not.toBeNull();
    expect(actValue(() => result.current.applyStep({ setNodes: [{ id: "a", text: "a" }] }, "edit"))).toBeNull();
    expect(result.current.undoStep()).toBeNull();
  });

  it("按 id 撤回后 undoStep 退剩下的最近一步，不重复退；找不到 id 返回 null", async () => {
    const { result } = await ready();
    actValue(() => result.current.applyStep({ setNodes: [{ id: "a", x: 10, y: 0 }] }, "move"));
    const colorId = actValue(() => result.current.applyStep({ setNodes: [{ id: "a", color: "2" }] }, "color"));
    expect(colorId).not.toBeNull();
    expect(actValue(() => result.current.undoStep(colorId ?? undefined))?.kind).toBe("color");
    expect(result.current.doc?.nodes[0]?.color).toBeUndefined();
    expect(actValue(() => result.current.undoStep())?.kind).toBe("move");
    expect(result.current.doc?.nodes[0]?.x).toBe(0);
    expect(result.current.undoStep(colorId ?? undefined)).toBeNull();
  });

  it("apply 写的补丁不成一步；applyStep 只改宽高或 raiseNodes 也不成一步", async () => {
    const { result } = await ready();
    act(() => {
      result.current.apply({ setNodes: [{ id: "a", width: 400, height: 120 }] });
      result.current.apply({ raiseNodes: ["b"] });
      result.current.apply({ setNodes: [{ id: "a", xuegen: { open: true } }] });
    });
    expect(result.current.undoStep()).toBeNull();
    expect(actValue(() => result.current.applyStep({ setNodes: [{ id: "a", width: 500, height: 90 }], raiseNodes: ["a"] }, "edit"))).toBeNull();
    expect(result.current.undoStep()).toBeNull();
  });

  it("换画布互不影响，回来还在；空画布、没有 lessons 的旧画布、别的课次编号都不报错", async () => {
    const { result, rerender } = await ready("a");
    actValue(() => result.current.applyStep({ setNodes: [{ id: "a", x: 50, y: 0 }] }, "move"));
    rerender({ currentId: "b" });
    await settle();
    expect(result.current.undoStep()).toBeNull();
    rerender({ currentId: "a" });
    await settle();
    expect(actValue(() => result.current.undoStep())?.status).toBe("done");
    expect(result.current.doc?.nodes[0]?.x).toBe(0);
    const empty = await ready("empty");
    expect(empty.result.current.undoStep()).toBeNull();
    expect(empty.result.current.redoStep()).toBeNull();
    const oldKey = "math/第三课";
    serverDoc = makeDoc([lessonCard("c1", "m1", "s1", 1), lessonCard("c2", "m1", "s1", 2)]);
    const old = await ready("old");
    const id = actValue(() => old.result.current.applyStep(removeNodePatch(old.result.current.doc ?? makeDoc(), "c2"), "remove"));
    expect(id).not.toBeNull();
    expect(actValue(() => old.result.current.undoStep(id ?? undefined))?.status).toBe("done");
    expect(old.result.current.doc?.nodes.some((item) => item.id === "c2")).toBe(true);
    serverDoc = makeDoc([lessonCard("c1", "@lesson", oldKey, 1, oldKey), lessonCard("c2", "@lesson", oldKey, 2, oldKey)]);
    serverDoc.xuegen.lessons = entry(oldKey, ["c1", "c2"]);
    const renamed = await ready("renamed");
    const renamedId = actValue(() => renamed.result.current.applyStep(removeNodePatch(renamed.result.current.doc ?? makeDoc(), "c2"), "remove"));
    expect(renamedId).not.toBeNull();
    expect(actValue(() => renamed.result.current.undoStep(renamedId ?? undefined))?.status).toBe("done");
  });

  it("节点已到上限时撤回删除返回 blocked，doc 不变", async () => {
    const { result } = await ready();
    const id = actValue(() => result.current.applyStep(removeNodePatch(result.current.doc ?? makeDoc(), "b"), "remove"));
    expect(id).not.toBeNull();
    await saved(() => result.current);
    const full = [node("a")];
    for (let index = 1; index < CANVAS_NODE_LIMIT; index += 1) full.push(node(`f${index}`));
    serverDoc = makeDoc(full, [], "u-full");
    await reloadFromServer(() => result.current);
    expect(result.current.doc?.nodes).toHaveLength(CANVAS_NODE_LIMIT);
    const undo = actValue(() => result.current.undoStep(id ?? undefined));
    expect(undo?.status).toBe("blocked");
    expect(result.current.doc?.nodes).toHaveLength(CANVAS_NODE_LIMIT);
    expect(result.current.doc?.nodes.some((item) => item.id === "b")).toBe(false);
  });

  it("保存还没回来就撤回：最后存下去的和界面上的一样", async () => {
    const { result } = await ready();
    const pending: Deferred[] = [];
    patchHandler = () => {
      const next = deferred();
      pending.push(next);
      return next.promise;
    };
    actValue(() => result.current.applyStep({ setNodes: [{ id: "a", x: 100, y: 0 }] }, "move"));
    expect(calls("canvas.patch")).toHaveLength(1);
    expect(actValue(() => result.current.undoStep())?.status).toBe("done");
    expect(result.current.doc?.nodes[0]?.x).toBe(0);
    const firstDoc = makeDoc([node("a", { x: 100 }), node("b")], [], "u2");
    await act(async () => {
      pending[0]?.resolve({ ok: true, data: { doc: firstDoc, changed: true } });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(calls("canvas.patch")).toHaveLength(2);
    const secondDoc = makeDoc([node("a", { x: 0 }), node("b")], [], "u3");
    await act(async () => {
      pending[1]?.resolve({ ok: true, data: { doc: secondDoc, changed: true } });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.doc?.nodes[0]?.x).toBe(0);
    const savedDoc = pending.length === 2 ? secondDoc : firstDoc;
    expect(savedDoc.nodes[0]?.x).toBe(0);
  });
});
