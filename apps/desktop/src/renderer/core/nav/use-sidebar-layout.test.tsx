import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import { layoutItemKeys, type SidebarLayout } from "@shared/sidebar-layout.js";
import type { Folder } from "./folders.js";
import { buildCanvasList } from "./canvas-list.js";
import { navStrings } from "./strings.js";
import { useSidebarLayout, type SidebarLayoutState } from "./use-sidebar-layout.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));

vi.mock("../client.js", () => ({
  data: clientMock.data,
}));

function canvas(id: string, over: Partial<CanvasListItem> = {}): CanvasListItem {
  return {
    id,
    title: id,
    subject: null,
    type: "note",
    created: "2026-12-01T00:00:00.000Z",
    updated: "2026-12-20T09:00:00.000Z",
    worked: "2026-12-20T09:00:00.000Z",
    nodes: 0,
    ...over,
  };
}

function folder(key: string, name: string, over: Partial<Folder> = {}): Folder {
  return {
    key,
    name,
    custom: false,
    rows: [],
    today: null,
    dot: "none",
    waiting: false,
    ...over,
  };
}

let stored: SidebarLayout | null;
let badFile: boolean;
let readFails: boolean;
let writeFails: boolean;
let updates: { op: string; layout: SidebarLayout }[];
let notices: string[];

function installClient(): void {
  clientMock.data.mockImplementation(async (request: Record<string, unknown>) => {
    if (request.kind === "sidebar.read") {
      if (readFails) return { ok: false, code: "invalid-request", error: "读不出来" };
      return { ok: true, data: { layout: stored, bad: badFile } };
    }
    if (request.kind === "sidebar.update") {
      const op = request.op as "seed" | "insert";
      const next = request.layout as SidebarLayout;
      updates.push({ op, layout: next });
      if (writeFails) return { ok: false, code: "invalid-request", error: "画布文件写不进去，看看这个文件夹是不是只读" };
      const wasBad = badFile;
      if (op === "seed") {
        if (stored === null) stored = next;
      } else if (stored === null) {
        stored = next;
      } else {
        const existing = new Set(layoutItemKeys(stored));
        const added = next.loose.filter((key) => !existing.has(key));
        stored = { ...stored, loose: [...added, ...stored.loose] };
      }
      badFile = false;
      return { ok: true, data: { layout: stored, bad: wasBad } };
    }
    return { ok: false, code: "unknown", error: "no" };
  });
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

function renderLayout(initial: {
  canvases: CanvasListItem[];
  folders: Folder[];
  canvasesReady?: boolean;
  subjectsReady?: boolean;
}) {
  const hook = renderHook(
    (props: {
      canvases: CanvasListItem[];
      folders: Folder[];
      canvasesReady: boolean;
      subjectsReady: boolean;
    }): SidebarLayoutState => useSidebarLayout({ ...props, onNotice: (message) => notices.push(message) }),
    {
      initialProps: {
        canvases: initial.canvases,
        folders: initial.folders,
        canvasesReady: initial.canvasesReady ?? true,
        subjectsReady: initial.subjectsReady ?? true,
      },
    },
  );
  return hook;
}

beforeEach(() => {
  stored = null;
  badFile = false;
  readFails = false;
  writeFails = false;
  updates = [];
  notices = [];
  clientMock.data.mockReset();
  installClient();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useSidebarLayout 第一次写顺序", () => {
  it("画布和科目都读到以后写当时看到的顺序，只写一次", async () => {
    const canvases = [
      canvas("new", { created: "2026-12-20T00:00:00.000Z" }),
      canvas("old", { created: "2026-12-01T00:00:00.000Z" }),
    ];
    const folders = [folder("subject:math", "数学"), folder("course:eng", "英语")];
    const expected = buildCanvasList({ canvases, folders, subjectsReady: true }).map((entry) => entry.key);
    const hook = renderLayout({ canvases, folders });
    await settle();
    expect(updates.map((item) => item.op)).toEqual(["seed"]);
    expect(updates[0]?.layout.loose).toEqual(expected);
    expect(stored?.loose).toEqual(expected);
    hook.rerender({ canvases, folders, canvasesReady: true, subjectsReady: true });
    await settle();
    expect(updates).toHaveLength(1);
  });

  it("画布晚到、科目晚到都不写半份顺序；到齐才写一次", async () => {
    const canvases = [canvas("a")];
    const folders = [folder("subject:math", "数学")];
    const lateCanvas = renderLayout({ canvases: [], folders, canvasesReady: false, subjectsReady: true });
    await settle();
    expect(updates).toHaveLength(0);
    lateCanvas.rerender({ canvases, folders, canvasesReady: true, subjectsReady: true });
    await settle();
    expect(updates).toHaveLength(1);
    expect(updates[0]?.layout.loose).toEqual(buildCanvasList({ canvases, folders, subjectsReady: true }).map((entry) => entry.key));
    lateCanvas.unmount();

    updates = [];
    stored = null;
    const lateSubjects = renderLayout({ canvases, folders, canvasesReady: true, subjectsReady: false });
    await settle();
    expect(updates).toHaveLength(0);
    lateSubjects.rerender({ canvases, folders, canvasesReady: true, subjectsReady: true });
    await settle();
    expect(updates).toHaveLength(1);
  });

  it("读失败不写半份顺序", async () => {
    readFails = true;
    const hook = renderLayout({
      canvases: [canvas("a")],
      folders: [folder("subject:math", "数学")],
    });
    await settle();
    expect(updates).toHaveLength(0);
    expect(hook.result.current.error).toBe("读不出来");
  });

  it("文件坏了：先写新的并提示一句，坏的另存由主进程做", async () => {
    badFile = true;
    const hook = renderLayout({
      canvases: [canvas("a", { created: "2026-12-20T00:00:00.000Z" }), canvas("b", { created: "2026-12-01T00:00:00.000Z" })],
      folders: [],
    });
    await settle();
    expect(updates).toHaveLength(1);
    expect(notices).toEqual([navStrings.sidebarLayoutBad]);
    expect(hook.result.current.layout?.loose).toEqual(["canvas:a", "canvas:b"]);
  });
});

describe("useSidebarLayout 之后出现的新项", () => {
  it("新建的放最前面；时间变了、今天有课变了都不写", async () => {
    const canvases = [canvas("a", { created: "2026-12-20T00:00:00.000Z" })];
    const folders = [folder("subject:math", "数学", { dot: "none" })];
    const hook = renderLayout({ canvases, folders });
    await settle();
    expect(updates).toHaveLength(1);

    const withNew = [canvas("new", { created: "2027-01-01T00:00:00.000Z" }), ...canvases];
    hook.rerender({ canvases: withNew, folders, canvasesReady: true, subjectsReady: true });
    await settle();
    expect(updates.map((item) => item.op)).toEqual(["seed", "insert"]);
    expect(stored?.loose[0]).toBe("canvas:new");

    const later = [
      { ...withNew[0]!, updated: "2027-01-02T00:00:00.000Z", worked: "2027-01-02T00:00:00.000Z" },
      { ...withNew[1]!, updated: "2027-01-02T00:00:00.000Z", worked: "2027-01-02T00:00:00.000Z" },
    ];
    hook.rerender({
      canvases: later,
      folders: [folder("subject:math", "数学", { dot: "today" })],
      canvasesReady: true,
      subjectsReady: true,
    });
    await settle();
    expect(updates).toHaveLength(2);
  });

  it("写不进去时本次按内存里的顺序走，不反复重试，不反复提示", async () => {
    writeFails = true;
    const hook = renderLayout({ canvases: [canvas("a")], folders: [] });
    await settle();
    expect(updates).toHaveLength(1);
    expect(notices).toEqual([]);
    expect(hook.result.current.error).toContain("写不进去");
    hook.rerender({
      canvases: [canvas("b", { created: "2027-01-01T00:00:00.000Z" }), canvas("a")],
      folders: [],
      canvasesReady: true,
      subjectsReady: true,
    });
    await settle();
    expect(updates).toHaveLength(1);
    expect(notices).toEqual([]);
    expect(hook.result.current.layout).toBeNull();
  });

  it("画布没被写过：只读写 sidebar.json", async () => {
    renderLayout({ canvases: [canvas("a")], folders: [folder("subject:math", "数学")] });
    await settle();
    const kinds = clientMock.data.mock.calls.map((call: { kind: string }[]) => (call[0] as { kind: string }).kind);
    expect(kinds.every((kind) => kind === "sidebar.read" || kind === "sidebar.update")).toBe(true);
  });
});
