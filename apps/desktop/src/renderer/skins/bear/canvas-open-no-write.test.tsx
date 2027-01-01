import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  parseCanvasDoc,
  serializeCanvasDoc,
  type CanvasDoc,
  type CanvasDocNode,
  type CanvasPatch,
} from "@shared/canvas-doc.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import { VaultReloadProvider } from "../../core/board/reload-registry.js";
import { useVaultReloadTriggers } from "../../core/board/use-vault-reload.js";
import { useCanvasDoc, type CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { clearUndoStore } from "../../core/canvas/undo-store.js";
import { createFinishDeps } from "../../core/canvas/finish-deps.js";
import { checkFinish, resetFinishStore } from "../../core/canvas/finish-store.js";
import { useCanvasPageCardHeight } from "./canvas-page-height.js";

const clientMock = vi.hoisted(() => {
  const listeners: ((event: unknown) => void)[] = [];
  return { data: vi.fn(), listeners };
});

vi.mock("../../core/client.js", () => ({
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
const OLD_UPDATED = "2026-12-20T08:00:00.000Z";
const OLD_WORKED = "2026-12-18T07:00:00.000Z";

function note(id: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 400,
    y: 0,
    width: 340,
    height: 80,
    text: id,
    xuegen: { kind: "note" },
    ...over,
  };
}

function material(id: string, height = 80): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 320,
    height,
    text: "# M",
    xuegen: {
      kind: "material",
      format: "md",
      title: "M",
      file: "raw/a.md",
      status: "ready",
      sections: [],
    },
  };
}

function card(id: string, y: number, height = 80): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 480,
    y,
    width: 480,
    height,
    text: `## ${id}`,
    xuegen: {
      kind: "card",
      card: { n: 1, total: 1, title: id, paragraphs: ["正文"], terms: [] },
      summary: "小结",
      source: { material: "m1", section: "s1", title: "Ch1" },
      at: NOW,
    },
  };
}

function makeDoc(nodes: CanvasDocNode[], over: Partial<CanvasDoc["xuegen"]> = {}): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: null, now: OLD_UPDATED });
  return {
    ...doc,
    nodes,
    xuegen: {
      ...doc.xuegen,
      updated: OLD_UPDATED,
      worked: OLD_WORKED,
      ...over,
    },
  };
}

let dir: string | null = null;
let file: string;
let clock: number;
let patchCalls: CanvasPatch[];

function readDoc(): CanvasDoc {
  const parsed = parseCanvasDoc(readFileSync(file, "utf8"));
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.doc;
}

function writeDoc(doc: CanvasDoc): void {
  writeFileSync(file, serializeCanvasDoc(doc), "utf8");
}

function nextNow(): string {
  clock += 1000;
  return new Date(clock).toISOString();
}

function emitVaultChanged(): void {
  act(() => {
    for (const listener of [...clientMock.listeners]) {
      listener({ type: "vault-changed", scope: "canvas" });
    }
  });
}

function sizesWith(entries: Record<string, number>): Map<string, CanvasSize> {
  const map = new Map<string, CanvasSize>();
  for (const [id, height] of Object.entries(entries)) map.set(id, { w: 340, h: height });
  return map;
}

function useOpen(id: string, sizes: ReadonlyMap<string, CanvasSize>) {
  useVaultReloadTriggers(false);
  const store = useCanvasDoc(id);
  const empty = makeDoc([]);
  useCanvasPageCardHeight({ doc: store.doc ?? empty, sizes, apply: store.apply, far: false });
  return store;
}

function renderOpen(id: string, sizes: ReadonlyMap<string, CanvasSize>) {
  return renderHook(
    ({ currentId, currentSizes }: { currentId: string; currentSizes: ReadonlyMap<string, CanvasSize> }) =>
      useOpen(currentId, currentSizes),
    { initialProps: { currentId: id, currentSizes: sizes }, wrapper: ({ children }: { children: React.ReactNode }) => (
      <VaultReloadProvider>{children}</VaultReloadProvider>
    ) },
  );
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "xuegen-canvas-open-"));
  file = join(dir, "a.canvas");
  clock = Date.parse(NOW);
  patchCalls = [];
  clearUndoStore();
  resetFinishStore();
  clientMock.listeners.length = 0;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    if (request.kind === "canvas.read") {
      try {
        return Promise.resolve({ ok: true, data: readDoc() });
      } catch {
        return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      }
    }
    if (request.kind === "course.recordStatus") {
      return Promise.resolve({
        ok: true,
        data: { exists: true, pending: false, done: true, verified: false, left: null, summary: null },
      });
    }
    if (request.kind === "canvas.patch") {
      const patch = request.patch as CanvasPatch;
      patchCalls.push(patch);
      const current = readDoc();
      const result = applyCanvasPatch(current, patch, nextNow());
      if (!result.ok) return Promise.resolve({ ok: false, code: "invalid-request", error: result.reason });
      if (result.changed) writeDoc(result.doc);
      return Promise.resolve({ ok: true, data: { doc: result.doc, changed: result.changed } });
    }
    return Promise.resolve({ ok: false, code: "unknown", error: "no" });
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (dir !== null) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe("打开画布不写文件，留着的高度和浮上等真的改动一起写", () => {
  it("打开高度不准的画布、点几张卡、关掉：文件字节和修改时间都不变；再打开拖一张卡：高度、层次、位置一次写进去，worked 更新", async () => {
    writeDoc(makeDoc([material("m1"), note("n1"), note("n2")]));
    const oldTime = new Date("2026-12-01T00:00:00.000Z");
    utimesSync(file, oldTime, oldTime);
    const beforeBytes = readFileSync(file);
    const beforeMtime = statSync(file).mtimeMs;
    const sizes = sizesWith({ m1: 140, n1: 80, n2: 80 });
    const first = renderOpen("a", sizes);
    await waitFor(() => expect(first.result.current.status).toBe("ready"));
    await settle();
    expect(first.result.current.doc?.nodes.find((item) => item.id === "m1")?.height).toBe(140);
    act(() => first.result.current.apply({ raiseNodes: ["n1"] }));
    act(() => first.result.current.apply({ raiseNodes: ["n2"] }));
    expect(first.result.current.doc?.nodes.at(-1)?.id).toBe("n2");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    });
    expect(patchCalls).toHaveLength(0);
    first.unmount();
    expect(readFileSync(file).equals(beforeBytes)).toBe(true);
    expect(statSync(file).mtimeMs).toBe(beforeMtime);

    const second = renderOpen("a", sizes);
    await waitFor(() => expect(second.result.current.status).toBe("ready"));
    await settle();
    act(() => {
      second.result.current.applyStep(
        { setNodes: [{ id: "n1", x: 30, y: 40 }], raiseNodes: ["n1"] },
        "move",
      );
    });
    await waitFor(() => expect(patchCalls.length).toBeGreaterThanOrEqual(2));
    await waitFor(() => {
      const doc = readDoc();
      const moved = doc.nodes.find((item) => item.id === "n1");
      return moved?.x === 30 && moved?.y === 40 && doc.nodes.find((item) => item.id === "m1")?.height === 140;
    });
    expect(patchCalls[0]).toMatchObject({
      quiet: true,
      setNodes: [{ id: "m1", height: 140 }],
    });
    expect(patchCalls[1]).toMatchObject({
      setNodes: [{ id: "n1", x: 30, y: 40 }],
      raiseNodes: ["n1"],
    });
    const final = readDoc();
    expect(final.nodes.at(-1)?.id).toBe("n1");
    expect(final.xuegen.worked).toBe(final.xuegen.updated);
    expect(final.xuegen.worked).not.toBe(OLD_WORKED);
  });

  it("有学完的课、高度不准的画布，打开等 2 秒，文件字节不变", async () => {
    const key = "epp/D8";
    writeDoc(makeDoc([material("m1"), note("n1")], {
      learning: key,
      lessons: {
        [key]: {
          course: "epp",
          lesson: "D8",
          topic: "课",
          sections: [],
          missing: [],
          at: OLD_UPDATED,
          finish: { record: "2026-12-14-01", at: OLD_UPDATED, undoable: true },
        },
      },
    }));
    const oldTime = new Date("2026-12-01T00:00:00.000Z");
    utimesSync(file, oldTime, oldTime);
    const beforeBytes = readFileSync(file);
    const beforeMtime = statSync(file).mtimeMs;
    const sizes = sizesWith({ m1: 140, n1: 80 });
    const hook = renderOpen("a", sizes);
    await waitFor(() => expect(hook.result.current.status).toBe("ready"));
    await settle();
    await act(async () => {
      await checkFinish("a", key, createFinishDeps(() => undefined, "a"));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    });
    expect(patchCalls).toHaveLength(0);
    hook.unmount();
    expect(readFileSync(file).equals(beforeBytes)).toBe(true);
    expect(statSync(file).mtimeMs).toBe(beforeMtime);
  });

  it("文件在外面变了重读时，留着的高度叠在新内容上，不丢也不触发写", async () => {
    writeDoc(makeDoc([material("m1"), note("n1")]));
    const sizes = sizesWith({ m1: 140, n1: 80 });
    const hook = renderOpen("a", sizes);
    await waitFor(() => expect(hook.result.current.status).toBe("ready"));
    await settle();
    expect(hook.result.current.doc?.nodes.find((item) => item.id === "m1")?.height).toBe(140);
    const external = makeDoc([material("m1"), note("n1")], { title: "外部改的", updated: "2026-12-21T00:00:00.000Z" });
    writeDoc(external);
    const externalBytes = readFileSync(file);
    emitVaultChanged();
    await waitFor(() => expect(hook.result.current.doc?.xuegen.title).toBe("外部改的"));
    expect(hook.result.current.doc?.nodes.find((item) => item.id === "m1")?.height).toBe(140);
    expect(patchCalls).toHaveLength(0);
    expect(readFileSync(file).equals(externalBytes)).toBe(true);
  });

  it("这次打开以后新出现的卡变高照旧马上写，下面的卡被推开", async () => {
    writeDoc(makeDoc([material("m1"), card("c1", 0, 80), note("n1", { x: 480, y: 100 })]));
    const sizes = sizesWith({ m1: 140, c1: 80, n1: 80, c2: 140 });
    const hook = renderOpen("a", sizes);
    await waitFor(() => expect(hook.result.current.status).toBe("ready"));
    await settle();
    expect(patchCalls).toHaveLength(0);
    const external = makeDoc([
      material("m1"),
      card("c1", 0, 80),
      card("c2", 0, 80),
      note("n1", { x: 480, y: 100 }),
    ], { updated: "2026-12-21T00:00:00.000Z" });
    external.nodes = external.nodes.filter((item) => item.id !== "c1");
    writeDoc(external);
    emitVaultChanged();
    await waitFor(() => expect(hook.result.current.doc?.nodes.some((item) => item.id === "c2")).toBe(true));
    await waitFor(() => expect(patchCalls.length).toBeGreaterThanOrEqual(1));
    expect(patchCalls.some((patch) =>
      patch.quiet === true &&
      patch.setNodes?.some((entry) => entry.id === "c2" && entry.height === 140) &&
      patch.setNodes?.some((entry) => entry.id === "n1" && Number(entry.y ?? 0) > 100),
    )).toBe(true);
    await waitFor(() => {
      const doc = readDoc();
      return doc.nodes.find((item) => item.id === "c2")?.height === 140 &&
        (doc.nodes.find((item) => item.id === "n1")?.y ?? 0) > 100;
    });
    expect(readDoc().nodes.find((item) => item.id === "m1")?.height).toBe(80);
  });

  it("两个窗口开同一张：一边改标题，另一边照样重读到新标题", async () => {
    writeDoc(makeDoc([material("m1"), note("n1")]));
    const sizes = sizesWith({ m1: 140, n1: 80 });
    const first = renderOpen("a", sizes);
    const second = renderOpen("a", sizes);
    await waitFor(() => {
      expect(first.result.current.status).toBe("ready");
      expect(second.result.current.status).toBe("ready");
    });
    await settle();
    act(() => first.result.current.apply({ title: "改过的标题" }));
    await waitFor(() => expect(patchCalls.length).toBeGreaterThanOrEqual(1));
    await waitFor(() => expect(readDoc().xuegen.title).toBe("改过的标题"));
    emitVaultChanged();
    await waitFor(() => expect(second.result.current.doc?.xuegen.title).toBe("改过的标题"));
  });

  it("撤回和重做：留着的高度和浮上都不算一步", async () => {
    writeDoc(makeDoc([material("m1"), note("n1"), note("n2")]));
    const sizes = sizesWith({ m1: 140, n1: 80, n2: 80 });
    const hook = renderOpen("a", sizes);
    await waitFor(() => expect(hook.result.current.status).toBe("ready"));
    await settle();
    act(() => hook.result.current.apply({ raiseNodes: ["n1"] }));
    expect(hook.result.current.undoStep()).toBeNull();
    act(() => {
      hook.result.current.applyStep({ setNodes: [{ id: "n1", x: 30, y: 0 }] }, "move");
    });
    const undo = (): ReturnType<CanvasDocStore["undoStep"]> => {
      let out: ReturnType<CanvasDocStore["undoStep"]> = null;
      act(() => {
        out = hook.result.current.undoStep();
      });
      return out;
    };
    const undone = undo();
    expect(undone?.kind).toBe("move");
    expect(undone?.status).toBe("done");
    expect(hook.result.current.undoStep()).toBeNull();
  });
});
