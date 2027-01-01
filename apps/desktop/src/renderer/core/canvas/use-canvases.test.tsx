import { useEffect } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import { VaultReloadProvider } from "../board/reload-registry.js";
import { useVaultReloadTriggers } from "../board/use-vault-reload.js";
import { useCanvases, type CanvasesResource } from "./use-canvases.js";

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

const item = (id: string, over: Partial<CanvasListItem> = {}): CanvasListItem => ({
  id,
  title: id,
  subject: null,
  type: "note",
  created: "2026-12-01T00:00:00.000Z",
  updated: "2026-12-22T09:00:00.000Z",
  worked: "2026-12-22T09:00:00.000Z",
  nodes: 0,
  ...over,
});

let captured: CanvasesResource | null = null;

function Harness(): null {
  useVaultReloadTriggers(false);
  const current = useCanvases();
  useEffect(() => {
    captured = current;
  });
  return null;
}

function mount(): void {
  render(
    <VaultReloadProvider>
      <Harness />
    </VaultReloadProvider>,
  );
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

function calls(kind: string): number {
  return clientMock.data.mock.calls.filter((call: { kind: string }[]) => call[0]?.kind === kind).length;
}

function lastCall(kind: string): Record<string, unknown> | undefined {
  return clientMock.data.mock.calls
    .map((call: Record<string, unknown>[]) => call[0])
    .filter((request) => request?.kind === kind)
    .pop();
}

beforeEach(() => {
  captured = null;
  clientMock.listeners.length = 0;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: { kind: string }) => {
    if (request.kind === "canvas.list") return Promise.resolve({ ok: true, data: [item("a")] });
    if (request.kind === "canvas.create") return Promise.resolve({ ok: true, data: { id: "new-1", doc: {} } });
    if (request.kind === "canvas.trash") return Promise.resolve({ ok: true, data: { id: "a-2", file: "x" } });
    if (request.kind === "canvas.restore") return Promise.resolve({ ok: true, data: { id: "a-2", file: "x" } });
    if (request.kind === "canvas.patch") return Promise.resolve({ ok: true, data: { doc: {}, changed: true } });
    return Promise.resolve({ ok: false, code: "unknown", error: "no" });
  });
});

afterEach(() => {
  cleanup();
  captured = null;
  vi.restoreAllMocks();
});

describe("useCanvases", () => {
  it("挂载拉 canvas.list；拿到列表后 ready", async () => {
    mount();
    expect(captured?.status).toBe("loading");
    await settle();
    expect(captured?.status).toBe("ready");
    expect(captured?.items).toEqual([item("a")]);
    expect(captured?.error).toBeNull();
    expect(lastCall("canvas.list")).toEqual({ kind: "canvas.list" });
  });

  it("加载失败保留旧列表并给 error", async () => {
    mount();
    await settle();
    clientMock.data.mockImplementationOnce(() => Promise.resolve({ ok: false, code: "invalid-request", error: "读不了" }));
    act(() => captured?.reload());
    await settle();
    expect(captured?.items).toEqual([item("a")]);
    expect(captured?.status).toBe("error");
    expect(captured?.error).toBe("读不了");
  });

  it("create 默认标题和科目，返回新 id 并刷新列表；失败返回 null 且保留旧列表", async () => {
    mount();
    await settle();
    let created: string | null = "x";
    await act(async () => {
      created = await captured!.create();
    });
    expect(created).toBe("new-1");
    expect(lastCall("canvas.create")).toEqual({ kind: "canvas.create", title: "", subject: null });
    expect(calls("canvas.list")).toBe(2);
    await act(async () => {
      await captured!.create("第一章", "discrete-math");
    });
    expect(lastCall("canvas.create")).toEqual({ kind: "canvas.create", title: "第一章", subject: "discrete-math" });
    await act(async () => {
      await captured!.create("一本书", null, "book");
    });
    expect(lastCall("canvas.create")).toEqual({
      kind: "canvas.create",
      title: "一本书",
      subject: null,
      type: "book",
    });
    clientMock.data.mockImplementationOnce(() => Promise.resolve({ ok: false, code: "invalid-request", error: "建不了" }));
    let failed: string | null = "x";
    await act(async () => {
      failed = await captured!.create("坏");
    });
    expect(failed).toBeNull();
    expect(captured?.error).toBe("建不了");
    expect(captured?.items).toEqual([item("a")]);
  });

  it("trash 返回回收站条目 id 并刷新；restore 返回布尔并刷新；rename 发 canvas.patch 改标题", async () => {
    mount();
    await settle();
    let trashId: string | null = null;
    await act(async () => {
      trashId = await captured!.trash("a");
    });
    expect(trashId).toBe("a-2");
    expect(lastCall("canvas.trash")).toEqual({ kind: "canvas.trash", id: "a" });
    expect(calls("canvas.list")).toBe(2);
    let restored: string | null = null;
    await act(async () => {
      restored = await captured!.restore("a-2");
    });
    expect(restored).toBe("a-2");
    expect(lastCall("canvas.restore")).toEqual({ kind: "canvas.restore", id: "a-2" });
    expect(calls("canvas.list")).toBe(3);
    await act(async () => {
      await captured!.rename("a", "新标题");
    });
    expect(lastCall("canvas.patch")).toEqual({ kind: "canvas.patch", id: "a", patch: { title: "新标题" } });
    expect(calls("canvas.list")).toBe(4);
  });


  it("scope canvas 的库变化也触发列表重读", async () => {
    mount();
    await settle();
    expect(calls("canvas.list")).toBe(1);
    await act(async () => {
      for (const listener of [...clientMock.listeners]) listener({ type: "vault-changed", scope: "canvas" });
    });
    await settle();
    expect(calls("canvas.list")).toBe(2);
  });

  it("库变化触发列表重读", async () => {
    mount();
    await settle();
    expect(calls("canvas.list")).toBe(1);
    await act(async () => {
      for (const listener of [...clientMock.listeners]) listener({ type: "vault-changed" });
    });
    await settle();
    expect(calls("canvas.list")).toBe(2);
  });
});
