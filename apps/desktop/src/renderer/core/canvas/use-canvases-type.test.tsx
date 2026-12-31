import { useEffect } from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  emptyRest,
  type CanvasDoc,
  type CanvasDocNode,
  type CanvasPatch,
} from "@shared/canvas-doc.js";
import { PLUGINS, canvasPluginOn } from "@shared/plugins.js";
import type { CanvasType } from "@shared/canvas-types.js";
import { VaultReloadProvider } from "../board/reload-registry.js";
import { useVaultReloadTriggers } from "../board/use-vault-reload.js";
import { CanvasPluginsProvider, useCanvasPlugin } from "./plugins-context.js";
import { useCanvasDoc } from "./use-canvas-doc.js";
import { useCanvases, type CanvasesResource, type ChangeTypeResult } from "./use-canvases.js";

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

let docs: Map<string, CanvasDoc>;
let failPatch: string | null;
let captured: CanvasesResource | null = null;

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

function baseDoc(over: Partial<CanvasDoc["xuegen"]> = {}): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: "discrete-math", now: NOW });
  return {
    ...doc,
    nodes: [node("a")],
    edges: [{ id: "e1", fromNode: "a", toNode: "a", xuegen: { by: "user" } }],
    rest: emptyRest(),
    xuegen: {
      ...doc.xuegen,
      updated: "2026-12-01T00:00:00.000Z",
      home: true,
      lessons: {
        "discrete-math/D9": {
          course: "discrete-math",
          lesson: "D9",
          topic: "归纳法",
          sections: [],
          missing: [],
          at: NOW,
        },
      },
      learning: "discrete-math/D9",
      ...over,
    },
  };
}

function emitVaultChanged(): void {
  for (const listener of [...clientMock.listeners]) {
    listener({ type: "vault-changed", scope: "canvas" });
  }
}

beforeEach(() => {
  docs = new Map();
  failPatch = null;
  captured = null;
  clientMock.listeners.length = 0;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    const kind = request.kind as string;
    if (kind === "canvas.list") return Promise.resolve({ ok: true, data: [] });
    if (kind === "canvas.read") {
      const doc = docs.get(request.id as string);
      if (doc === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      return Promise.resolve({ ok: true, data: doc });
    }
    if (kind === "canvas.patch") {
      if (failPatch !== null) return Promise.resolve({ ok: false, code: "unknown", error: failPatch });
      const id = request.id as string;
      const current = docs.get(id);
      if (current === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      const result = applyCanvasPatch(current, request.patch as CanvasPatch, NOW);
      if (!result.ok) return Promise.resolve({ ok: false, code: "invalid-request", error: result.reason });
      docs.set(id, result.doc);
      emitVaultChanged();
      return Promise.resolve({ ok: true, data: { doc: result.doc, changed: result.changed } });
    }
    return Promise.resolve({ ok: false, code: "unknown", error: `no handler ${kind}` });
  });
});

afterEach(() => {
  cleanup();
  captured = null;
  vi.restoreAllMocks();
});

function CanvasesHarness(): null {
  const current = useCanvases();
  useEffect(() => {
    captured = current;
  });
  return null;
}

function mountCanvases(): void {
  render(
    <VaultReloadProvider>
      <CanvasesHarness />
    </VaultReloadProvider>,
  );
}

async function changeType(id: string, type: CanvasType): Promise<ChangeTypeResult> {
  const box: { result: ChangeTypeResult | null } = { result: null };
  await act(async () => {
    box.result = await captured!.changeType(id, type);
  });
  if (box.result === null) throw new Error("changeType returned nothing");
  return box.result;
}

function PluginProbe(): React.ReactElement {
  return (
    <div>
      <span data-testid="teach">{String(useCanvasPlugin("teach"))}</span>
      <span data-testid="ask">{String(useCanvasPlugin("ask"))}</span>
    </div>
  );
}

function PageHarness({ id }: { id: string }): React.ReactElement | null {
  useVaultReloadTriggers(false);
  const canvases = useCanvases();
  const store = useCanvasDoc(id);
  useEffect(() => {
    captured = canvases;
  });
  if (store.doc === null) return null;
  return (
    <CanvasPluginsProvider
      plugins={store.doc.xuegen.plugins}
      home={store.doc.xuegen.home === true}
      type={store.doc.xuegen.type}
    >
      <PluginProbe />
    </CanvasPluginsProvider>
  );
}

function patchCalls(): Record<string, unknown>[] {
  return clientMock.data.mock.calls
    .map((call: Record<string, unknown>[]) => call[0])
    .filter((request): request is Record<string, unknown> => request?.kind === "canvas.patch");
}

describe("useCanvases.create 的 type", () => {
  it("传 type 时请求带 type，不传时和以前一样不带", async () => {
    mountCanvases();
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await captured!.create("书", null, "book");
    });
    const createCalls = (): Record<string, unknown>[] =>
      clientMock.data.mock.calls
        .map((call: Record<string, unknown>[]) => call[0] as Record<string, unknown>)
        .filter((request) => request?.kind === "canvas.create");
    expect(createCalls().at(-1)).toEqual({
      kind: "canvas.create",
      title: "书",
      subject: null,
      type: "book",
    });
    await act(async () => {
      await captured!.create();
    });
    expect(createCalls().at(-1)).toEqual({ kind: "canvas.create", title: "", subject: null });
  });
});

describe("useCanvases.changeType", () => {
  it("换类型清掉登记过的开关、留着不认识的键；撤回恢复 type 和 plugins，别的都没动", async () => {
    const before = baseDoc({ plugins: { course: false, teach: true, future: false } });
    docs.set("a", before);
    mountCanvases();
    await act(async () => {
      await Promise.resolve();
    });
    const result = await changeType("a", "note");
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("changeType failed");
    const undo = result.undo;
    const readIndex = clientMock.data.mock.calls.findIndex(
      (call: Record<string, unknown>[]) => call[0]?.kind === "canvas.read",
    );
    const patchIndex = clientMock.data.mock.calls.findIndex(
      (call: Record<string, unknown>[]) => call[0]?.kind === "canvas.patch",
    );
    expect(readIndex).toBeGreaterThanOrEqual(0);
    expect(patchIndex).toBeGreaterThan(readIndex);
    expect(patchCalls()[0]).toEqual({
      kind: "canvas.patch",
      id: "a",
      patch: {
        type: "note",
        plugins: { course: null, teach: null, ask: null, link: null, find: null },
      },
    });
    const changed = docs.get("a")!;
    expect(changed.xuegen.type).toBe("note");
    expect(changed.xuegen.plugins).toEqual({ future: false });
    for (const plugin of PLUGINS) {
      expect(canvasPluginOn(changed.xuegen, plugin.id), plugin.id).toBe(false);
    }
    expect(changed.nodes).toEqual(before.nodes);
    expect(changed.edges).toEqual(before.edges);
    expect(changed.xuegen.lessons).toEqual(before.xuegen.lessons);
    expect(changed.xuegen.learning).toBe(before.xuegen.learning);
    expect(changed.xuegen.home).toBe(true);
    expect(changed.xuegen.subject).toBe("discrete-math");
    expect(changed.xuegen.updated).not.toBe(before.xuegen.updated);

    let undone = false;
    await act(async () => {
      undone = await undo!();
    });
    expect(undone).toBe(true);
    expect(patchCalls()[1]).toEqual({
      kind: "canvas.patch",
      id: "a",
      patch: {
        type: null,
        plugins: { course: false, teach: true, ask: null, link: null, find: null },
      },
    });
    const restored = docs.get("a")!;
    expect(restored.xuegen.type).toBeUndefined();
    expect(restored.xuegen.plugins).toEqual({ course: false, teach: true, future: false });
    for (const plugin of PLUGINS) {
      expect(canvasPluginOn(restored.xuegen, plugin.id), plugin.id).toBe(
        canvasPluginOn(before.xuegen, plugin.id),
      );
    }
    expect(restored.nodes).toEqual(before.nodes);
    expect(restored.edges).toEqual(before.edges);
    expect(restored.xuegen.lessons).toEqual(before.xuegen.lessons);
    expect(restored.xuegen.learning).toBe(before.xuegen.learning);
    expect(restored.xuegen.home).toBe(true);
    expect(restored.xuegen.subject).toBe("discrete-math");
  });

  it("存着的 type 已经是目标、又没有自己拨过的开关时不发补丁", async () => {
    docs.set("a", baseDoc({ type: "note", plugins: { future: false } }));
    mountCanvases();
    await act(async () => {
      await Promise.resolve();
    });
    const result = await changeType("a", "note");
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("changeType failed");
    expect(patchCalls()).toHaveLength(0);
    await act(async () => {
      await result.undo();
    });
    expect(patchCalls()).toHaveLength(0);
  });

  it("读或写失败把这一次的原因带回来并记 error", async () => {
    mountCanvases();
    await act(async () => {
      await Promise.resolve();
    });
    const missing = await changeType("nope", "note");
    expect(missing).toEqual({ ok: false, error: "找不到画布。" });
    expect(captured?.error).toBe("找不到画布。");

    docs.set("a", baseDoc());
    failPatch = "写不了";
    const failed = await changeType("a", "note");
    expect(failed).toEqual({ ok: false, error: "写不了" });
    expect(captured?.error).toBe("写不了");
  });

  it("正开着的画布页跟着变：走库变化重读画布那条路", async () => {
    docs.set("a", baseDoc({ plugins: { teach: true, ask: true, future: false } }));
    render(
      <VaultReloadProvider>
        <PageHarness id="a" />
      </VaultReloadProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("teach").textContent).toBe("true"));
    expect(screen.getByTestId("ask").textContent).toBe("true");
    await act(async () => {
      await captured!.changeType("a", "note");
    });
    await waitFor(() => expect(screen.getByTestId("teach").textContent).toBe("false"));
    expect(screen.getByTestId("ask").textContent).toBe("false");
    expect(docs.get("a")?.xuegen.type).toBe("note");
    expect(docs.get("a")?.xuegen.plugins).toEqual({ future: false });
    expect(
      clientMock.data.mock.calls.filter(
        (call: Record<string, unknown>[]) => call[0]?.kind === "canvas.read",
      ).length,
    ).toBeGreaterThanOrEqual(3);
  });
});
