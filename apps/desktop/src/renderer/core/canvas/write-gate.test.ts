import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyCanvasDoc, type CanvasDoc } from "@shared/canvas-doc.js";
import { createFinishDeps } from "./finish-deps.js";
import { resetAskStore, startAsk } from "./ask-store.js";
import { resetFindStore, startFind } from "./find-store.js";
import { resetLinkStore, startLink } from "./link-store.js";
import { requestMaterialSplit } from "./material-split-request.js";
import { resetTeachStore, startTeachNext } from "./teach-store.js";
import { registerCanvasWriteGate } from "./write-gate.js";

const clientMock = vi.hoisted(() => ({
  data: vi.fn(),
  send: vi.fn(),
  listeners: [] as ((event: unknown) => void)[],
}));

vi.mock("../client.js", () => ({
  data: clientMock.data,
  send: clientMock.send,
  subscribe: (listener: (event: unknown) => void) => {
    clientMock.listeners.push(listener);
    return () => {
      const index = clientMock.listeners.indexOf(listener);
      if (index >= 0) clientMock.listeners.splice(index, 1);
    };
  },
}));

const NOW = "2026-12-22T09:00:00.000Z";

function docOf(): CanvasDoc {
  return emptyCanvasDoc({ title: "画布", subject: null, now: NOW });
}

function gate(): { release: () => void; unregister: () => void } {
  let release = (): void => undefined;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  const unregister = registerCanvasWriteGate("a", () => wait);
  return { release, unregister };
}

function sent(type: string): Record<string, unknown>[] {
  return clientMock.send.mock.calls
    .map((call) => call[0] as Record<string, unknown>)
    .filter((message) => message?.type === type);
}

async function microtasks(): Promise<void> {
  for (let index = 0; index < 4; index += 1) await Promise.resolve();
}

beforeEach(() => {
  resetTeachStore();
  resetAskStore();
  resetLinkStore();
  resetFindStore();
  clientMock.listeners.length = 0;
  clientMock.send.mockReset();
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    if (request.kind === "course.finish") {
      return Promise.resolve({
        ok: true,
        data: {
          slug: "epp",
          record: "2026-12-14-01",
          heading: "第 8 课",
          lesson: { id: "D8", content: "轨道" },
          done: true,
          next: null,
          existing: false,
          undoable: true,
        },
      });
    }
    return Promise.resolve({ ok: false, code: "unknown", error: "no" });
  });
});

afterEach(() => {
  resetTeachStore();
  resetAskStore();
  resetLinkStore();
  resetFindStore();
  vi.restoreAllMocks();
});

describe("发请求前先写完留着的画布改动", () => {
  it("讲课：先等写完再发 canvas-teach", async () => {
    const held = gate();
    startTeachNext({ canvasId: "a", materialId: "m1", sectionId: "s1", skeleton: false, ahead: false });
    expect(sent("canvas-teach")).toHaveLength(0);
    held.release();
    await microtasks();
    expect(sent("canvas-teach")).toHaveLength(1);
    held.unregister();
  });

  it("提问：先等写完再发 canvas-ask", async () => {
    const held = gate();
    startAsk({ canvasId: "a", doc: docOf(), nodeId: null, question: "问一句" });
    expect(sent("canvas-ask")).toHaveLength(0);
    held.release();
    await microtasks();
    expect(sent("canvas-ask")).toHaveLength(1);
    held.unregister();
  });

  it("连线：先等写完再发 canvas-link", async () => {
    const held = gate();
    startLink({ canvasId: "a", nodeId: "c1" });
    expect(sent("canvas-link")).toHaveLength(0);
    held.release();
    await microtasks();
    expect(sent("canvas-link")).toHaveLength(1);
    held.unregister();
  });

  it("找资料：先等写完再发 canvas-find", async () => {
    const held = gate();
    startFind({ canvasId: "a", doc: docOf(), nodeId: null, text: "找一句" });
    expect(sent("canvas-find")).toHaveLength(0);
    held.release();
    await microtasks();
    expect(sent("canvas-find")).toHaveLength(1);
    held.unregister();
  });

  it("拆目录：先等写完再发 material-split", async () => {
    const held = gate();
    const promise = requestMaterialSplit("a", "m1", 5000);
    expect(sent("material-split")).toHaveLength(0);
    held.release();
    await microtasks();
    const request = sent("material-split")[0]!;
    expect(request).toMatchObject({ type: "material-split", canvasId: "a", nodeId: "m1" });
    for (const listener of [...clientMock.listeners]) {
      listener({ type: "material-split-reply", requestId: request.requestId, ok: true });
    }
    await expect(promise).resolves.toMatchObject({ ok: true });
    held.unregister();
  });

  it("学完了：先等写完再发 course.finish", async () => {
    const held = gate();
    const deps = createFinishDeps(() => undefined, "a");
    const promise = deps.finish({ slug: "epp", lesson: "D8", unanswered: true });
    await microtasks();
    expect(clientMock.data).not.toHaveBeenCalled();
    held.release();
    await expect(promise).resolves.toMatchObject({ ok: true });
    expect(clientMock.data).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "course.finish", slug: "epp", lesson: "D8" }),
    );
    held.unregister();
  });
});
