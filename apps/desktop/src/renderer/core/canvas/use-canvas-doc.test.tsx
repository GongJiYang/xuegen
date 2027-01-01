import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyCanvasDoc, type CanvasDoc, type CanvasDocNode } from "@shared/canvas-doc.js";
import { VaultReloadProvider } from "../board/reload-registry.js";
import { useVaultReloadTriggers } from "../board/use-vault-reload.js";
import { useCanvasDoc, type CanvasDocStore } from "./use-canvas-doc.js";
import { resetTeachStore, startTeachNext } from "./teach-store.js";

const clientMock = vi.hoisted(() => {
  const listeners: ((event: unknown) => void)[] = [];
  return { data: vi.fn(), send: vi.fn(), listeners };
});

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

let readDoc: CanvasDoc;
let patchHandler: (request: Record<string, unknown>) => Promise<unknown>;

beforeEach(() => {
  resetTeachStore();
  clientMock.listeners.length = 0;
  clientMock.send.mockReset();
  readDoc = makeDoc();
  patchHandler = () => Promise.resolve({ ok: true, data: { doc: readDoc, changed: true } });
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    if (request.kind === "canvas.read") return Promise.resolve({ ok: true, data: readDoc });
    if (request.kind === "canvas.patch") return patchHandler(request);
    return Promise.resolve({ ok: false, code: "unknown", error: "no" });
  });
});

afterEach(() => {
  cleanup();
  resetTeachStore();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useCanvasDoc 加载", () => {
  it("id 为 null 是 idle，不发请求", () => {
    const { result } = renderDoc(null);
    expect(result.current.status).toBe("idle");
    expect(result.current.doc).toBeNull();
    expect(result.current.error).toBeNull();
    expect(clientMock.data).not.toHaveBeenCalled();
  });

  it("读成功 ready；找不到是 missing；其他失败是 error；retry 再读", async () => {
    const { result } = renderDoc("a");
    expect(result.current.status).toBe("loading");
    await settle();
    expect(result.current.status).toBe("ready");
    expect(result.current.doc).toEqual(readDoc);

    clientMock.data.mockImplementationOnce(() =>
      Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" }),
    );
    const missing = renderDoc("gone");
    await settle();
    expect(missing.result.current.status).toBe("missing");
    expect(missing.result.current.doc).toBeNull();

    clientMock.data.mockImplementationOnce(() =>
      Promise.resolve({ ok: false, code: "invalid-request", error: "画布文件损坏" }),
    );
    const broken = renderDoc("bad");
    await settle();
    expect(broken.result.current.status).toBe("error");
    expect(broken.result.current.error).toBe("画布文件损坏");

    clientMock.data.mockImplementationOnce(() => Promise.resolve({ ok: true, data: readDoc }));
    act(() => broken.result.current.retry());
    expect(broken.result.current.status).toBe("loading");
    await settle();
    expect(broken.result.current.status).toBe("ready");
    expect(broken.result.current.doc).toEqual(readDoc);
  });
});

describe("useCanvasDoc 补丁队列", () => {
  it("apply 先本地改马上显示，再发 canvas.patch；回来以主进程 doc 为底", async () => {
    const { result } = renderDoc("a");
    await settle();
    const pending = deferred();
    patchHandler = () => pending.promise;
    act(() => result.current.apply({ setNodes: [{ id: "a", x: 50, y: 60 }] }));
    expect(result.current.doc?.nodes[0]).toMatchObject({ x: 50, y: 60 });
    expect(calls("canvas.patch")).toHaveLength(1);
    expect(calls("canvas.patch")[0]).toEqual({ kind: "canvas.patch", id: "a", patch: { setNodes: [{ id: "a", x: 50, y: 60 }] } });
    const server = makeDoc([node("a", { x: 50, y: 60, text: "主进程" })]);
    await act(async () => {
      pending.resolve({ ok: true, data: { doc: server, changed: true } });
      await Promise.resolve();
    });
    expect(result.current.doc).toEqual(server);
  });

  it("一次只发一个，按顺序；连续移动同一节点只留最后一次", async () => {
    const { result } = renderDoc("a");
    await settle();
    const pending: Deferred[] = [];
    patchHandler = () => {
      const next = deferred();
      pending.push(next);
      return next.promise;
    };
    act(() => result.current.apply({ setNodes: [{ id: "a", x: 1, y: 0 }] }));
    act(() => result.current.apply({ setNodes: [{ id: "a", x: 2, y: 0 }] }));
    act(() => result.current.apply({ setNodes: [{ id: "a", x: 3, y: 0 }] }));
    expect(calls("canvas.patch")).toHaveLength(1);
    expect(result.current.doc?.nodes[0]?.x).toBe(3);
    await act(async () => {
      pending[0]?.resolve({ ok: true, data: { doc: makeDoc([node("a", { x: 1 })]), changed: true } });
      await Promise.resolve();
    });
    expect(calls("canvas.patch")).toHaveLength(2);
    expect(calls("canvas.patch")[1]).toEqual({ kind: "canvas.patch", id: "a", patch: { setNodes: [{ id: "a", x: 3, y: 0 }] } });
    await act(async () => {
      pending[1]?.resolve({ ok: true, data: { doc: makeDoc([node("a", { x: 3 })]), changed: true } });
      await Promise.resolve();
    });
    expect(result.current.doc?.nodes[0]?.x).toBe(3);
  });

  it("只改文字等 500ms 没新改动再发，新改动重置计时", async () => {
    vi.useFakeTimers();
    const { result } = renderDoc("a");
    await settle();
    act(() => result.current.apply({ setNodes: [{ id: "a", text: "一" }] }));
    expect(calls("canvas.patch")).toHaveLength(0);
    act(() => vi.advanceTimersByTime(300));
    act(() => result.current.apply({ setNodes: [{ id: "a", text: "二" }] }));
    act(() => vi.advanceTimersByTime(499));
    expect(calls("canvas.patch")).toHaveLength(0);
    await act(async () => {
      vi.advanceTimersByTime(1);
      await Promise.resolve();
    });
    expect(calls("canvas.patch")).toHaveLength(1);
    expect(calls("canvas.patch")[0]?.patch).toEqual({ setNodes: [{ id: "a", text: "二" }] });
  });

  it("回来时把还没发的补丁重放到主进程返回的 doc 上", async () => {
    const { result } = renderDoc("a");
    await settle();
    const pending = deferred();
    patchHandler = () => pending.promise;
    act(() => result.current.apply({ setNodes: [{ id: "a", x: 10 }] }));
    act(() => result.current.apply({ setNodes: [{ id: "a", text: "新" }] }));
    expect(calls("canvas.patch")).toHaveLength(1);
    const server = makeDoc([node("a", { x: 10, text: "旧" })]);
    await act(async () => {
      pending.resolve({ ok: true, data: { doc: server, changed: true } });
      await Promise.resolve();
    });
    expect(result.current.doc?.nodes[0]).toMatchObject({ x: 10, text: "新" });
    act(() => result.current.flush());
    expect(calls("canvas.patch")).toHaveLength(2);
  });

  it("失败不丢补丁停在队首并显示中文原因；retry 再试，成功清 error", async () => {
    const { result } = renderDoc("a");
    await settle();
    const pending: Deferred[] = [];
    patchHandler = () => {
      const next = deferred();
      pending.push(next);
      return next.promise;
    };
    act(() => result.current.apply({ setNodes: [{ id: "a", x: 5 }] }));
    await act(async () => {
      pending[0]?.resolve({ ok: false, code: "invalid-request", error: "画布节点超过上限 2000 个。" });
      await Promise.resolve();
    });
    expect(result.current.error).toBe("画布节点超过上限 2000 个。");
    expect(result.current.doc?.nodes[0]?.x).toBe(5);
    act(() => result.current.retry());
    expect(calls("canvas.patch")).toHaveLength(2);
    expect(calls("canvas.patch")[1]?.patch).toEqual({ setNodes: [{ id: "a", x: 5 }] });
    await act(async () => {
      pending[1]?.resolve({ ok: true, data: { doc: makeDoc([node("a", { x: 5 })]), changed: true } });
      await Promise.resolve();
    });
    expect(result.current.error).toBeNull();
  });

  it("下一次 apply 也会重试失败的队首补丁", async () => {
    const { result } = renderDoc("a");
    await settle();
    const pending: Deferred[] = [];
    patchHandler = () => {
      const next = deferred();
      pending.push(next);
      return next.promise;
    };
    act(() => result.current.apply({ setNodes: [{ id: "a", x: 5 }] }));
    await act(async () => {
      pending[0]?.resolve({ ok: false, code: "invalid-request", error: "写不进去" });
      await Promise.resolve();
    });
    act(() => result.current.apply({ setNodes: [{ id: "a", text: "新" }] }));
    expect(calls("canvas.patch")).toHaveLength(2);
    expect(calls("canvas.patch")[1]?.patch).toEqual({ setNodes: [{ id: "a", x: 5 }] });
    await act(async () => {
      pending[1]?.resolve({ ok: true, data: { doc: makeDoc([node("a", { x: 5 })]), changed: true } });
      await Promise.resolve();
    });
    act(() => result.current.flush());
    expect(calls("canvas.patch")).toHaveLength(3);
    expect(calls("canvas.patch")[2]?.patch).toEqual({ setNodes: [{ id: "a", text: "新" }] });
  });

  it("本地 applyCanvasPatch 就不 ok 时不入队，error 显示原因", async () => {
    const { result } = renderDoc("a");
    await settle();
    act(() => result.current.apply({ title: "题".repeat(81) }));
    expect(result.current.error).toContain("80");
    expect(calls("canvas.patch")).toHaveLength(0);
    expect(result.current.doc?.xuegen.title).toBe("画布");
  });
});


describe("useCanvasDoc 发请求前等排队的写完", () => {
  it("拖完立刻讲：先等位置写进文件，再发 canvas-teach", async () => {
    const { result } = renderDoc("a");
    await settle();
    const pending = deferred();
    patchHandler = () => pending.promise;
    act(() => result.current.apply({ setNodes: [{ id: "a", x: 42, y: 8 }] }));
    startTeachNext({ canvasId: "a", materialId: "m1", sectionId: "s1", skeleton: false, ahead: false });
    expect(calls("canvas.patch")).toHaveLength(1);
    expect(clientMock.send).not.toHaveBeenCalled();
    await act(async () => {
      pending.resolve({ ok: true, data: { doc: makeDoc([node("a", { x: 42, y: 8 })]), changed: true } });
      await Promise.resolve();
    });
    await settle();
    expect(clientMock.send).toHaveBeenCalledTimes(1);
    expect(clientMock.send.mock.calls[0]?.[0]).toMatchObject({ type: "canvas-teach", canvasId: "a" });
  });

  it("保存失败时讲这节的请求仍发得出去", async () => {
    const { result } = renderDoc("a");
    await settle();
    patchHandler = () => Promise.resolve({ ok: false, code: "invalid-request", error: "写不进去" });
    act(() => result.current.apply({ setNodes: [{ id: "a", x: 5 }] }));
    startTeachNext({ canvasId: "a", materialId: "m1", sectionId: "s1", skeleton: false, ahead: false });
    await settle();
    await settle();
    expect(clientMock.send).toHaveBeenCalledTimes(1);
    expect(clientMock.send.mock.calls[0]?.[0]).toMatchObject({ type: "canvas-teach", canvasId: "a" });
  });
});

describe("useCanvasDoc 画布范围变化", () => {
  it("scope canvas 的外部变化仍会重读并刷新", async () => {
    const { result } = renderDoc("a");
    await settle();
    const next = makeDoc([node("a", { text: "外部改的" })], "u2");
    readDoc = next;
    emitVaultChanged("canvas");
    await settle();
    expect(calls("canvas.read")).toHaveLength(2);
    expect(result.current.doc).toEqual(next);
  });

  it("自己刚写完返回最新 doc，不再为自己这次写重读", async () => {
    const { result } = renderDoc("a");
    await settle();
    const pending = deferred();
    patchHandler = () => pending.promise;
    act(() => result.current.apply({ setNodes: [{ id: "a", x: 50 }] }));
    emitVaultChanged("canvas");
    const server = makeDoc([node("a", { x: 50 })], "u2");
    await act(async () => {
      pending.resolve({ ok: true, data: { doc: server, changed: true } });
      await Promise.resolve();
    });
    await settle();
    expect(calls("canvas.read")).toHaveLength(1);
    emitVaultChanged("canvas");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1050));
    });
    await settle();
    expect(calls("canvas.read")).toHaveLength(1);
  });

  it("重读主进程 doc 时内容一样的节点沿用旧对象", async () => {
    const initial = makeDoc([node("a"), node("b")], "u1");
    readDoc = initial;
    const { result } = renderDoc("a");
    await settle();
    const oldA = result.current.doc?.nodes[0];
    const next = makeDoc([node("a"), node("b", { x: 30 })], "u2");
    readDoc = next;
    emitVaultChanged("canvas");
    await settle();
    expect(result.current.doc?.nodes[0]).toBe(oldA);
    expect(result.current.doc?.nodes[1]?.x).toBe(30);
  });
});

describe("useCanvasDoc 库变化与 flush", () => {
  it("库变化队列空时重读；updated 一样不换对象，变了才换", async () => {
    const { result } = renderDoc("a");
    await settle();
    const first = result.current.doc;
    const same = makeDoc([node("a", { text: "外部同 updated" })], "u1");
    readDoc = same;
    emitVaultChanged();
    await settle();
    expect(result.current.doc).toBe(first);
    expect(calls("canvas.read")).toHaveLength(2);
    const next = makeDoc([node("a", { text: "外部新" })], "u2");
    readDoc = next;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1050));
    });
    emitVaultChanged();
    await settle();
    expect(result.current.doc).toEqual(next);
  });

  it("队列不空时库变化等发完再重读", async () => {
    const { result } = renderDoc("a");
    await settle();
    const pending = deferred();
    patchHandler = () => pending.promise;
    act(() => result.current.apply({ setNodes: [{ id: "a", x: 9 }] }));
    emitVaultChanged();
    await settle();
    expect(calls("canvas.read")).toHaveLength(1);
    await act(async () => {
      pending.resolve({ ok: true, data: { doc: makeDoc([node("a", { x: 9 })], "u2"), changed: true } });
      await Promise.resolve();
    });
    await settle();
    expect(calls("canvas.read")).toHaveLength(2);
  });

  it("pagehide、卸载、换 id 都立刻发出等 500ms 的文字补丁", async () => {
    vi.useFakeTimers();
    const { result, unmount } = renderDoc("a");
    await settle();
    act(() => result.current.apply({ setNodes: [{ id: "a", text: "甲" }] }));
    expect(calls("canvas.patch")).toHaveLength(0);
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(calls("canvas.patch")).toHaveLength(1);
    expect(calls("canvas.patch")[0]?.patch).toEqual({ setNodes: [{ id: "a", text: "甲" }] });
    await act(async () => {
      await Promise.resolve();
    });

    const second = renderDoc("b");
    await settle();
    act(() => second.result.current.apply({ setNodes: [{ id: "a", text: "乙" }] }));
    expect(calls("canvas.patch")).toHaveLength(1);
    second.unmount();
    expect(calls("canvas.patch")).toHaveLength(2);
    expect(calls("canvas.patch")[1]).toMatchObject({ id: "b", patch: { setNodes: [{ id: "a", text: "乙" }] } });
    unmount();
  });

  it("换 id 时旧 id 的回应不写到新画布上", async () => {
    const oldRead = deferred();
    const newRead = deferred();
    const oldPatch = deferred();
    clientMock.data.mockImplementation((request: Record<string, unknown>) => {
      if (request.kind === "canvas.read" && request.id === "old") return oldRead.promise;
      if (request.kind === "canvas.read" && request.id === "new") return newRead.promise;
      if (request.kind === "canvas.patch") return oldPatch.promise;
      return Promise.resolve({ ok: true, data: readDoc });
    });
    const { result, rerender } = renderDoc("old");
    await act(async () => {
      oldRead.resolve({ ok: true, data: makeDoc([node("a", { text: "旧" })], "old-u") });
      await Promise.resolve();
    });
    act(() => result.current.apply({ setNodes: [{ id: "a", text: "旧改" }] }));
    rerender({ currentId: "new" });
    expect(calls("canvas.patch")).toHaveLength(1);
    expect(calls("canvas.patch")[0]?.id).toBe("old");
    await act(async () => {
      newRead.resolve({ ok: true, data: makeDoc([node("a", { text: "新" })], "new-u") });
      await Promise.resolve();
    });
    expect(result.current.doc?.nodes[0]?.text).toBe("新");
    await act(async () => {
      oldPatch.resolve({ ok: true, data: { doc: makeDoc([node("a", { text: "旧改" })], "old-u2"), changed: true } });
      await Promise.resolve();
    });
    expect(result.current.doc?.nodes[0]?.text).toBe("新");
  });
});
