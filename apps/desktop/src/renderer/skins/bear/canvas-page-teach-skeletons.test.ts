import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyCanvasDoc, type CanvasDoc, type CanvasDocNode } from "@shared/canvas-doc.js";

const clientMock = vi.hoisted(() => ({
  send: vi.fn(),
  listeners: [] as ((event: unknown) => void)[],
}));

vi.mock("../../core/client.js", () => ({
  send: clientMock.send,
  subscribe: (listener: (event: unknown) => void) => {
    clientMock.listeners.push(listener);
    return () => {
      const index = clientMock.listeners.indexOf(listener);
      if (index >= 0) clientMock.listeners.splice(index, 1);
    };
  },
}));

import { resetTeachStore, startTeachNext } from "../../core/canvas/teach-store.js";
import { buildTeachSkeletons } from "./canvas-page-teach-skeletons.js";

const NOW = "2026-12-22T10:00:00.000Z";

function materialNode(): CanvasDocNode {
  return {
    id: "m1",
    type: "text",
    x: 0,
    y: 0,
    width: 320,
    height: 200,
    text: "# Book",
    xuegen: {
      kind: "material",
      format: "md",
      title: "Book",
      file: "raw/articles/a.md",
      status: "ready",
      sections: [{ id: "s1", level: 1, title: "第一节", from: 1, to: 4 }],
    },
  };
}

function cardNode(): CanvasDocNode {
  return {
    id: "c1",
    type: "text",
    x: 480,
    y: 0,
    width: 480,
    height: 200,
    text: "## 第 1 张 · 定义",
    xuegen: {
      kind: "card",
      card: { n: 1, total: 2, title: "定义", covers: [], paragraphs: ["正文"], terms: [] },
      summary: "小结",
      source: { material: "m1", section: "s1", title: "第一节" },
      at: NOW,
    },
  };
}

function docWith(nodes: CanvasDocNode[]): CanvasDoc {
  return { ...emptyCanvasDoc({ title: "画布", subject: null, now: NOW }), nodes };
}

beforeEach(() => {
  resetTeachStore();
  clientMock.send.mockReset();
  clientMock.listeners.length = 0;
});

describe("buildTeachSkeletons", () => {
  it("写好的卡已经出现时，占位卡立刻收掉，不和卡同时显示", () => {
    startTeachNext({
      canvasId: "a",
      materialId: "m1",
      sectionId: "s1",
      skeleton: true,
      ahead: false,
      n: 1,
    });
    expect(buildTeachSkeletons(docWith([materialNode()]), "a")).toHaveLength(1);
    expect(buildTeachSkeletons(docWith([materialNode(), cardNode()]), "a")).toEqual([]);
  });

  it("收到回复后占位卡也收掉", () => {
    startTeachNext({
      canvasId: "a",
      materialId: "m1",
      sectionId: "s1",
      skeleton: true,
      ahead: false,
      n: 1,
    });
    const request = clientMock.send.mock.calls[0]?.[0] as { requestId: string };
    for (const listener of [...clientMock.listeners]) {
      listener({ type: "canvas-teach-reply", requestId: request.requestId, ok: true, done: true });
    }
    expect(buildTeachSkeletons(docWith([materialNode()]), "a")).toEqual([]);
  });
});
