import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  type CanvasDoc,
  type CanvasDocNode,
  type CanvasPatch,
} from "@shared/canvas-doc.js";
import { VaultReloadProvider } from "../board/reload-registry.js";
import { useVaultReloadTriggers } from "../board/use-vault-reload.js";
import { useCanvasDoc, type CanvasDocStore } from "./use-canvas-doc.js";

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

function makeDoc(nodes: CanvasDocNode[] = [node("a")], updated = "u1"): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: null, now: NOW });
  return { ...doc, nodes, xuegen: { ...doc.xuegen, updated } };
}

interface Deferred {
  promise: Promise<unknown>;
  resolve(value: unknown): void;
}

function deferred(): Deferred {
  let resolve!: (value: unknown) => void;
  const promise = new Promise<unknown>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function wrapper({ children }: { children: React.ReactNode }): React.ReactElement {
  return <VaultReloadProvider>{children}</VaultReloadProvider>;
}

function renderDoc(id: string | null) {
  return renderHook(
    ({ currentId }: { currentId: string | null }): CanvasDocStore => {
      useVaultReloadTriggers(false);
      return useCanvasDoc(currentId);
    },
    { initialProps: { currentId: id }, wrapper },
  );
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

function calls(kind: string): Record<string, unknown>[] {
  return clientMock.data.mock.calls
    .map((call: Record<string, unknown>[]) => call[0])
    .filter((request): request is Record<string, unknown> => request?.kind === kind);
}

function emitVaultChanged(scope?: "canvas"): void {
  act(() => {
    for (const listener of [...clientMock.listeners]) {
      listener(scope === undefined ? { type: "vault-changed" } : { type: "vault-changed", scope });
    }
  });
}

let serverDoc: CanvasDoc;
let readHandler: (request: Record<string, unknown>) => Promise<unknown>;
let patchHandler: (request: Record<string, unknown>) => Promise<unknown>;

function applyToServer(patch: CanvasPatch): Promise<unknown> {
  const result = applyCanvasPatch(serverDoc, patch, NOW);
  if (!result.ok) return Promise.resolve({ ok: false, code: "invalid-request", error: result.reason });
  if (result.changed) {
    serverDoc = { ...result.doc, xuegen: { ...result.doc.xuegen, updated: `u-${Date.now()}-${Math.random()}` } };
  }
  return Promise.resolve({ ok: true, data: { doc: serverDoc, changed: result.changed } });
}

beforeEach(() => {
  clientMock.listeners.length = 0;
  serverDoc = makeDoc([node("a"), node("b")]);
  readHandler = () => Promise.resolve({ ok: true, data: serverDoc });
  patchHandler = (request) => applyToServer(request.patch as CanvasPatch);
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    if (request.kind === "canvas.read") return readHandler(request);
    if (request.kind === "canvas.patch") return patchHandler(request);
    return Promise.resolve({ ok: false, code: "unknown", error: "no" });
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function drain(store: () => CanvasDocStore, expected: (doc: CanvasDoc) => boolean): Promise<void> {
  for (let index = 0; index < 12; index += 1) {
    if (expected(serverDoc)) return;
    await settle();
    act(() => {
      store().flush();
    });
  }
  await settle();
}

describe("规则 1：晚到的旧数据不盖新内容", () => {
  it("开始读之后、读回来之前拖动、改字、改颜色、作答、删卡，读回来后都在并写进文件", async () => {
    const read = deferred();
    readHandler = () => read.promise;
    const initial = makeDoc([node("a"), node("b")]);
    const { result } = renderDoc("a");
    expect(result.current.status).toBe("loading");
    act(() => result.current.apply({ setNodes: [{ id: "a", x: 50, y: 60 }] }));
    act(() => result.current.apply({ setNodes: [{ id: "a", text: "用户改的字" }] }));
    act(() => result.current.apply({ setNodes: [{ id: "a", color: "3" }] }));
    act(() =>
      result.current.apply({
        setNodes: [{ id: "a", xuegen: { tries: [{ answer: "答", verdict: "right", text: "对", at: NOW }] } }],
      }),
    );
    act(() => result.current.apply({ removeNodes: ["b"] }));
    await act(async () => {
      read.resolve({ ok: true, data: initial });
      await Promise.resolve();
    });
    expect(result.current.status).toBe("ready");
    expect(result.current.doc?.nodes).toHaveLength(1);
    expect(result.current.doc?.nodes[0]).toMatchObject({
      id: "a",
      x: 50,
      y: 60,
      text: "用户改的字",
      color: "3",
    });
    expect(result.current.doc?.nodes[0]?.xuegen).toMatchObject({
      tries: [{ answer: "答", verdict: "right", text: "对", at: NOW }],
    });
    await drain(() => result.current, (doc) => {
      const a = doc.nodes.find((item) => item.id === "a");
      return doc.nodes.length === 1 && a?.text === "用户改的字" && a.x === 50 && a.color === "3";
    });
    expect(serverDoc.nodes).toHaveLength(1);
    expect(serverDoc.nodes[0]).toMatchObject({
      id: "a",
      x: 50,
      y: 60,
      text: "用户改的字",
      color: "3",
    });
  });

  it("读的过程中连着改三次：读回来后按最后一次，并写进文件", async () => {
    const read = deferred();
    readHandler = () => read.promise;
    const { result } = renderDoc("a");
    act(() => result.current.apply({ setNodes: [{ id: "a", x: 11, y: 0 }] }));
    act(() => result.current.apply({ setNodes: [{ id: "a", x: 22, y: 0 }] }));
    act(() => result.current.apply({ setNodes: [{ id: "a", x: 33, y: 0 }] }));
    await act(async () => {
      read.resolve({ ok: true, data: makeDoc([node("a")]) });
      await Promise.resolve();
    });
    expect(result.current.doc?.nodes[0]?.x).toBe(33);
    await drain(() => result.current, (doc) => doc.nodes[0]?.x === 33);
    expect(serverDoc.nodes[0]?.x).toBe(33);
  });

  it("两次读交错回来：先回的旧数据不盖后回的新数据", async () => {
    const { result } = renderDoc("a");
    await settle();
    const first = deferred();
    const second = deferred();
    let reads = 0;
    readHandler = () => {
      reads += 1;
      return reads === 1 ? first.promise : second.promise;
    };
    let p1: Promise<CanvasDoc | null> = Promise.resolve(null);
    let p2: Promise<CanvasDoc | null> = Promise.resolve(null);
    act(() => {
      p1 = result.current.reload();
      p2 = result.current.reload();
    });
    const newer = makeDoc([node("a", { text: "后一次读的" })], "u-new");
    const older = makeDoc([node("a", { text: "前一次读的旧内容" })], "u-old");
    await act(async () => {
      second.resolve({ ok: true, data: newer });
      await p2;
    });
    expect(result.current.doc?.nodes[0]?.text).toBe("后一次读的");
    await act(async () => {
      first.resolve({ ok: true, data: older });
      await p1;
    });
    expect(result.current.doc?.nodes[0]?.text).toBe("后一次读的");
  });

  it("保存失败正在重试时读回来：不盖掉用户刚改的内容，重试后写进文件", async () => {
    const { result } = renderDoc("a");
    await settle();
    const pendingRead = deferred();
    readHandler = () => pendingRead.promise;
    emitVaultChanged("canvas");
    await settle();
    expect(calls("canvas.read")).toHaveLength(2);
    patchHandler = () =>
      Promise.resolve({ ok: false, code: "invalid-request", error: "写不进去，稍后再试" });
    act(() => result.current.apply({ setNodes: [{ id: "a", text: "失败重试时改的" }] }));
    act(() => result.current.flush());
    await settle();
    expect(result.current.error).toBe("写不进去，稍后再试");
    expect(result.current.doc?.nodes[0]?.text).toBe("失败重试时改的");
    await act(async () => {
      pendingRead.resolve({ ok: true, data: makeDoc([node("a", { text: "旧文件内容" })], "u-old") });
      await Promise.resolve();
    });
    expect(result.current.doc?.nodes[0]?.text).toBe("失败重试时改的");
    patchHandler = (request) => applyToServer(request.patch as CanvasPatch);
    readHandler = () => Promise.resolve({ ok: true, data: serverDoc });
    act(() => result.current.retry());
    await drain(() => result.current, (doc) => doc.nodes[0]?.text === "失败重试时改的");
    expect(result.current.error).toBeNull();
    expect(serverDoc.nodes[0]?.text).toBe("失败重试时改的");
  });
});

describe("规则 3：同一张卡真的只有一张", () => {
  it("同一张卡重读不会变成两张，节点对象内容相同沿用旧对象", async () => {
    const card = node("c1", {
      x: 480,
      width: 480,
      xuegen: {
        kind: "card",
        card: { n: 1, total: 1, title: "定义", covers: [], paragraphs: ["正文"], terms: [] },
        summary: "小结",
        source: { material: "m1", section: "s1", title: "第一节" },
        at: NOW,
      },
    });
    serverDoc = makeDoc([card]);
    const { result } = renderDoc("a");
    await settle();
    const first = result.current.doc?.nodes[0];
    expect(result.current.doc?.nodes).toHaveLength(1);
    const next = makeDoc([card, node("n2", { x: 900 })], "u2");
    readHandler = () => Promise.resolve({ ok: true, data: next });
    emitVaultChanged("canvas");
    await settle();
    expect(result.current.doc?.nodes.filter((item) => item.id === "c1")).toHaveLength(1);
    expect(result.current.doc?.nodes.find((item) => item.id === "c1")).toBe(first);
    act(() =>
      result.current.apply({
        setNodes: [{ id: "c1", xuegen: { review: { verdict: "ok", issues: [], model: "m", same: false } } }],
      }),
    );
    expect(result.current.doc?.nodes.filter((item) => item.id === "c1")).toHaveLength(1);
    await drain(() => result.current, (doc) => {
      const found = doc.nodes.find((item) => item.id === "c1");
      return found?.xuegen.review !== undefined;
    });
    expect(serverDoc.nodes.filter((item) => item.id === "c1")).toHaveLength(1);
  });

  it("读的途中改了一处而且已经存完，晚到的旧内容不把界面退回去", async () => {
    const hook = renderDoc("a");
    await settle();
    const stale = serverDoc;
    const slow = deferred();
    readHandler = () => slow.promise;
    emitVaultChanged();
    act(() => hook.result.current.apply({ setNodes: [{ id: "a", x: 500 }] }));
    await settle();
    await settle();
    expect(serverDoc.nodes.find((item) => item.id === "a")?.x).toBe(500);
    readHandler = () => Promise.resolve({ ok: true, data: serverDoc });
    const seen: number[] = [];
    await act(async () => {
      slow.resolve({ ok: true, data: { ...stale, xuegen: { ...stale.xuegen, updated: "u-old" } } });
      await slow.promise;
      seen.push(hook.result.current.doc?.nodes.find((item) => item.id === "a")?.x ?? -1);
    });
    await settle();
    seen.push(hook.result.current.doc?.nodes.find((item) => item.id === "a")?.x ?? -1);
    expect(seen).toEqual([500, 500]);
    expect(calls("canvas.read").length).toBeGreaterThanOrEqual(3);
  });
});
