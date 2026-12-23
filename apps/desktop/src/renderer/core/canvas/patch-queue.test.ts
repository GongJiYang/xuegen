import { describe, expect, it } from "vitest";
import { emptyCanvasDoc, type CanvasDoc, type CanvasDocNode, type CanvasPatch } from "@shared/canvas-doc.js";
import {
  TEXT_PATCH_DELAY_MS,
  classifyPatch,
  enqueuePatch,
  prependPatch,
  replayPatches,
  type QueuedPatch,
} from "./patch-queue.js";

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
    xuegen: { kind: "note" },
    ...over,
  };
}

function baseDoc(nodes: CanvasDocNode[] = []): CanvasDoc {
  return { ...emptyCanvasDoc({ title: "画布", subject: null, now: NOW }), nodes };
}

function move(id: string, x: number, y = 0): CanvasPatch {
  return { setNodes: [{ id, x, y }] };
}

function text(id: string, value: string): CanvasPatch {
  return { setNodes: [{ id, text: value }] };
}

describe("classifyPatch", () => {
  it("只改坐标算 position，只改文字算 text，其余算 other", () => {
    expect(classifyPatch(move("a", 1))).toBe("position");
    expect(classifyPatch({ setNodes: [{ id: "a", width: 10, height: 20 }] })).toBe("position");
    expect(classifyPatch(text("a", "甲"))).toBe("text");
    expect(classifyPatch({ setNodes: [{ id: "a", color: "2" }] })).toBe("other");
    expect(classifyPatch({ setNodes: [{ id: "a", x: 1, text: "甲" }] })).toBe("other");
    expect(classifyPatch({ setNodes: [{ id: "a", text: "甲", width: 340, height: 96 }] })).toBe("text");
    expect(classifyPatch({ removeNodes: ["a"] })).toBe("other");
    expect(classifyPatch({ raiseNodes: ["a"] })).toBe("other");
    expect(classifyPatch({ setNodes: [{ id: "a", x: 1 }], raiseNodes: ["a"] })).toBe("other");
    expect(classifyPatch({ title: "新" })).toBe("other");
  });
});

describe("enqueuePatch", () => {
  it("连续只改位置的补丁，同一节点只留最后一次", () => {
    let queue: QueuedPatch[] = [];
    queue = enqueuePatch(queue, move("a", 1));
    queue = enqueuePatch(queue, move("a", 2));
    queue = enqueuePatch(queue, move("a", 3));
    expect(queue).toHaveLength(1);
    expect(queue[0]?.patch).toEqual(move("a", 3));
  });

  it("位置补丁跨另一节点的连续移动时，同一节点仍只留最后一次", () => {
    let queue: QueuedPatch[] = [];
    queue = enqueuePatch(queue, move("a", 1));
    queue = enqueuePatch(queue, move("b", 2));
    queue = enqueuePatch(queue, move("a", 3));
    expect(queue.map((entry) => entry.patch)).toEqual([move("b", 2), move("a", 3)]);
  });

  it("同一节点连续改文字合并成最后一次；不同节点或中间夹别的补丁不合并", () => {
    let queue: QueuedPatch[] = [];
    queue = enqueuePatch(queue, text("a", "一"));
    queue = enqueuePatch(queue, text("a", "二"));
    expect(queue.map((entry) => entry.patch)).toEqual([text("a", "二")]);
    queue = enqueuePatch(queue, { setNodes: [{ id: "a", color: "2" }] });
    queue = enqueuePatch(queue, text("a", "三"));
    expect(queue).toHaveLength(3);
  });
});

describe("prependPatch / replayPatches", () => {
  it("失败的补丁放回队首，顺序不乱", () => {
    const waiting = enqueuePatch(enqueuePatch([], text("a", "二")), move("a", 5));
    const next = prependPatch(waiting, text("a", "一"));
    expect(next.map((entry) => entry.patch)).toEqual([text("a", "一"), text("a", "二"), move("a", 5)]);
  });

  it("把还没发的补丁依次重放到主进程返回的 doc 上", () => {
    const server = baseDoc([node("a", { x: 10, text: "旧" }), node("b")]);
    const next = replayPatches(server, [move("a", 30, 40), text("a", "新"), { setNodes: [{ id: "a", color: "4" }] }], NOW);
    expect(next.nodes[0]).toMatchObject({ x: 30, y: 40, text: "新", color: "4" });
    expect(next).not.toBe(server);
    expect(replayPatches(server, [], NOW)).toBe(server);
    expect(TEXT_PATCH_DELAY_MS).toBe(500);
  });

  it("重放 raiseNodes 补丁时顺序跟上", () => {
    const server = baseDoc([node("a"), node("b"), node("c")]);
    const next = replayPatches(server, [{ raiseNodes: ["a"] }, move("a", 30, 40)], NOW);
    expect(next.nodes.map((item) => item.id)).toEqual(["b", "c", "a"]);
    expect(next.nodes.find((item) => item.id === "a")).toMatchObject({ x: 30, y: 40 });
  });

  it("raiseNodes 不跟别的补丁合并", () => {
    let queue: QueuedPatch[] = [];
    queue = enqueuePatch(queue, move("a", 1));
    queue = enqueuePatch(queue, { raiseNodes: ["a"] });
    queue = enqueuePatch(queue, move("a", 2));
    expect(queue.map((entry) => entry.patch)).toEqual([move("a", 1), { raiseNodes: ["a"] }, move("a", 2)]);
  });
});
