import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import {
  applySidebarLayoutOp,
  layoutItemKeys,
  sameSidebarLayout,
  type SidebarLayout,
  type SidebarLayoutOp,
} from "@shared/sidebar-layout.js";
import type { Folder } from "./folders.js";
import { navStrings } from "./strings.js";
import { useSidebarLayout, type SidebarLayoutState, type SidebarUpdateOutcome } from "./use-sidebar-layout.js";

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

function row(file: string, day: string, time: string) {
  return {
    file,
    title: file,
    time,
    current: false,
    lesson: null,
    date: day.slice(5),
    day,
    topic: "",
    busy: false,
  };
}

let stored: SidebarLayout | null;
let badFile: boolean;
let readFails: boolean;
let writeFails: boolean;
let updates: { op: string; layout?: SidebarLayout; remove?: string[]; [key: string]: unknown }[];
let notices: string[];

function handleRequest(request: Record<string, unknown>): unknown {
  if (request.kind === "sidebar.read") {
    if (readFails) return { ok: false, code: "invalid-request", error: "读不出来" };
    return { ok: true, data: { layout: stored, bad: badFile } };
  }
  if (request.kind !== "sidebar.update") return { ok: false, code: "unknown", error: "no" };
  const op = request.op as string;
  const remove = request.remove as string[] | undefined;
  updates.push({ ...request, op, ...(remove === undefined ? {} : { remove }) });
  if (writeFails) return { ok: false, code: "invalid-request", error: "画布文件写不进去，看看这个文件夹是不是只读" };
  const wasBad = badFile;
  const previous = stored === null ? null : (JSON.parse(JSON.stringify(stored)) as SidebarLayout);
  if (op === "seed" || op === "insert") {
    const next = request.layout as SidebarLayout;
    if (op === "seed") {
      if (stored === null) stored = next;
    } else if (stored === null) {
      stored = next;
    } else {
      const drop = new Set(remove ?? []);
      const base: SidebarLayout = {
        ...stored,
        pins: stored.pins.filter((key) => !drop.has(key)),
        areas: stored.areas.map((area) => ({ ...area, items: area.items.filter((key) => !drop.has(key)) })),
        loose: stored.loose.filter((key) => !drop.has(key)),
      };
      const existing = new Set(layoutItemKeys(base));
      const added = layoutItemKeys(next).filter((key) => !existing.has(key));
      stored = { ...base, loose: [...added, ...base.loose] };
    }
  } else if (op === "replace") {
    const expect = request.expect as SidebarLayout;
    const next = request.next as SidebarLayout;
    if (stored !== null && !sameSidebarLayout(stored, expect)) {
      return { ok: false, code: "invalid-request", error: navStrings.sidebarLayoutConflict };
    }
    stored = next;
  } else {
    const base = stored ?? { version: 1, pins: [], areas: [], loose: [] };
    stored = applySidebarLayoutOp(base, request as unknown as SidebarLayoutOp);
  }
  badFile = false;
  return { ok: true, data: { layout: stored, previous, bad: wasBad } };
}

function installClient(): void {
  clientMock.data.mockImplementation(async (request: Record<string, unknown>) => handleRequest(request));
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
  subjectsReady?: boolean;
  ready?: boolean;
  assignedCourses?: string[];
}) {
  return renderHook(
    (props: {
      canvases: CanvasListItem[];
      folders: Folder[];
      subjectsReady: boolean;
      ready: boolean;
      assignedCourses?: string[];
    }): SidebarLayoutState =>
      useSidebarLayout({
        canvases: props.canvases,
        folders: props.folders,
        subjectsReady: props.subjectsReady,
        ready: props.ready,
        ...(props.assignedCourses === undefined ? {} : { assignedCourses: props.assignedCourses }),
        onNotice: (message) => notices.push(message),
      }),
    {
      initialProps: {
        canvases: initial.canvases,
        folders: initial.folders,
        subjectsReady: initial.subjectsReady ?? true,
        ready: initial.ready ?? true,
        ...(initial.assignedCourses === undefined ? {} : { assignedCourses: initial.assignedCourses }),
      },
    },
  );
}

const DATA_CANVASES = [
  canvas("a", { worked: "2026-12-20T09:00:00.000Z", updated: "2026-12-20T09:00:00.000Z" }),
  canvas("b", { worked: "2026-12-10T09:00:00.000Z", updated: "2026-12-10T09:00:00.000Z" }),
];
const DATA_FOLDERS = [folder("subject:math", "数学", { rows: [row("calc1", "2026-12-18", "09:00")] })];
const OLD_ORDER = ["canvas:a", "subject:math", "canvas:b"];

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
  it("到齐以后写当时看到的旧排序顺序，只写一次", async () => {
    const hook = renderLayout({ canvases: DATA_CANVASES, folders: DATA_FOLDERS, ready: false });
    await settle();
    expect(updates).toHaveLength(0);
    hook.rerender({ canvases: DATA_CANVASES, folders: DATA_FOLDERS, subjectsReady: true, ready: true });
    await settle();
    expect(updates.map((item) => item.op)).toEqual(["seed"]);
    expect(updates[0]?.layout?.loose).toEqual(OLD_ORDER);
    expect(stored?.loose).toEqual(OLD_ORDER);
    hook.rerender({ canvases: DATA_CANVASES, folders: DATA_FOLDERS, subjectsReady: true, ready: true });
    await settle();
    expect(updates).toHaveLength(1);
  });

  it("读失败不写半份顺序，本次内存里的顺序也按旧排序固定", async () => {
    readFails = true;
    const hook = renderLayout({ canvases: DATA_CANVASES, folders: DATA_FOLDERS });
    await settle();
    expect(updates).toHaveLength(0);
    expect(hook.result.current.error).toBe("读不出来");
    expect(hook.result.current.layout?.loose).toEqual(OLD_ORDER);
    const changed = [
      canvas("a", { worked: "2026-12-01T09:00:00.000Z" }),
      canvas("b", { worked: "2026-12-30T09:00:00.000Z" }),
    ];
    hook.rerender({
      canvases: changed,
      folders: [folder("subject:math", "数学", { dot: "today", rows: [row("calc1", "2026-12-18", "09:00")] })],
      subjectsReady: true,
      ready: true,
    });
    await settle();
    expect(updates).toHaveLength(0);
    expect(hook.result.current.layout?.loose).toEqual(OLD_ORDER);
  });

  it("文件坏了：先写新的并提示一句", async () => {
    badFile = true;
    const hook = renderLayout({ canvases: DATA_CANVASES, folders: DATA_FOLDERS });
    await settle();
    expect(updates).toHaveLength(1);
    expect(notices).toEqual([navStrings.sidebarLayoutBad]);
    expect(hook.result.current.layout?.loose).toEqual(OLD_ORDER);
  });
});

describe("useSidebarLayout 之后出现的新项和写失败", () => {
  it("新建的放最前面；时间变了、今天有课变了都不写", async () => {
    const hook = renderLayout({ canvases: DATA_CANVASES, folders: DATA_FOLDERS });
    await settle();
    expect(updates).toHaveLength(1);

    const withNew = [canvas("new", { worked: "2027-01-01T00:00:00.000Z" }), ...DATA_CANVASES];
    hook.rerender({ canvases: withNew, folders: DATA_FOLDERS, subjectsReady: true, ready: true });
    await settle();
    expect(updates.map((item) => item.op)).toEqual(["seed", "insert"]);
    expect(stored?.loose[0]).toBe("canvas:new");

    const later = [
      { ...withNew[0]!, updated: "2027-01-02T00:00:00.000Z", worked: "2027-01-02T00:00:00.000Z" },
      { ...withNew[1]!, updated: "2027-01-02T00:00:00.000Z", worked: "2027-01-02T00:00:00.000Z" },
    ];
    hook.rerender({
      canvases: later,
      folders: [folder("subject:math", "数学", { dot: "today", rows: [row("calc1", "2026-12-18", "09:00")] })],
      subjectsReady: true,
      ready: true,
    });
    await settle();
    expect(updates).toHaveLength(2);
    expect(stored?.loose).toEqual(["canvas:new", ...OLD_ORDER]);
  });

  it("写不进去时本次顺序固定，只试一次", async () => {
    writeFails = true;
    const hook = renderLayout({ canvases: DATA_CANVASES, folders: DATA_FOLDERS });
    await settle();
    expect(updates).toHaveLength(1);
    expect(notices).toEqual([]);
    expect(hook.result.current.error).toContain("写不进去");
    expect(hook.result.current.layout?.loose).toEqual(OLD_ORDER);
    hook.rerender({
      canvases: [
        canvas("a", { worked: "2026-12-01T09:00:00.000Z" }),
        canvas("b", { worked: "2026-12-30T09:00:00.000Z" }),
      ],
      folders: [folder("subject:math", "数学", { dot: "today", rows: [row("calc1", "2026-12-18", "09:00")] })],
      subjectsReady: true,
      ready: true,
    });
    await settle();
    expect(updates).toHaveLength(1);
    expect(hook.result.current.layout?.loose).toEqual(OLD_ORDER);
  });

  it("已经归了科目的课不写进 seed 和 insert", async () => {
    const folders = [
      folder("subject:math", "数学"),
      folder("course:calc", "微积分"),
      folder("course:eng", "英语"),
    ];
    const seedHook = renderLayout({
      canvases: [canvas("a")],
      folders,
      assignedCourses: ["calc"],
    });
    await settle();
    expect(updates[0]?.layout?.loose).toEqual(["canvas:a", "subject:math", "course:eng"]);
    expect(stored?.loose).not.toContain("course:calc");
    seedHook.unmount();

    updates = [];
    stored = {
      version: 1,
      pins: [],
      areas: [],
      loose: ["course:calc", "canvas:a", "course:eng"],
    };
    const insertHook = renderLayout({
      canvases: [canvas("new", { worked: "2027-01-01T00:00:00.000Z" }), canvas("a")],
      folders: [folder("course:eng", "英语")],
      assignedCourses: ["calc"],
    });
    await settle();
    expect(updates.map((item) => item.op)).toEqual(["insert"]);
    expect(updates[0]?.remove).toEqual(["course:calc"]);
    expect(updates[0]?.layout?.loose).not.toContain("course:calc");
    expect(updates[0]?.layout?.loose[0]).toBe("canvas:new");
    expect(stored?.loose).not.toContain("course:calc");
    expect(stored?.loose).toContain("canvas:new");
    insertHook.unmount();
  });

  it("画布没被写过：只读写 sidebar.json", async () => {
    renderLayout({ canvases: [canvas("a")], folders: [folder("subject:math", "数学")] });
    await settle();
    const kinds = clientMock.data.mock.calls.map((call: { kind: string }[]) => (call[0] as { kind: string }).kind);
    expect(kinds.every((kind) => kind === "sidebar.read" || kind === "sidebar.update")).toBe(true);
  });
});


describe("useSidebarLayout update 操作、排队和撤销", () => {
  const BASE: SidebarLayout = { version: 1, pins: [], areas: [], loose: ["canvas:a", "canvas:b"] };

  it("先改眼前的，再发；成功后返回撤销函数，撤销回到原来的样子", async () => {
    stored = BASE;
    const hook = renderLayout({ canvases: [], folders: [] });
    await settle();
    let pending: Promise<SidebarUpdateOutcome> | null = null;
    act(() => {
      pending = hook.result.current.update({ op: "createArea", id: "math", name: "数学" });
    });
    expect(hook.result.current.layout?.areas).toEqual([{ id: "math", name: "数学", items: [] }]);
    expect(hook.result.current.layout?.hint).toBe("done");
    let outcome: SidebarUpdateOutcome | null = null;
    await act(async () => {
      outcome = await pending;
    });
    const result = outcome as unknown as SidebarUpdateOutcome;
    expect(result).toMatchObject({ ok: true });
    expect(stored?.areas).toEqual([{ id: "math", name: "数学", items: [] }]);
    if (!result.ok) return;
    let undone: unknown = null;
    await act(async () => {
      undone = await result.undo();
    });
    expect(undone).toEqual({ ok: true });
    expect(hook.result.current.layout?.areas).toEqual([]);
    expect(hook.result.current.layout?.hint).toBeUndefined();
    expect(stored?.areas).toEqual([]);
    expect(stored?.hint).toBeUndefined();
  });

  it("写不进去时这次操作在内存里也不生效，并返回原因", async () => {
    stored = BASE;
    writeFails = true;
    const hook = renderLayout({ canvases: [], folders: [] });
    await settle();
    let outcome: SidebarUpdateOutcome | null = null;
    await act(async () => {
      outcome = await hook.result.current.update({ op: "createArea", id: "math", name: "数学" });
    });
    const result = outcome as unknown as SidebarUpdateOutcome;
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.error).toContain("写不进去");
    expect(hook.result.current.layout).toEqual(BASE);
    expect(hook.result.current.error).toContain("写不进去");
  });

  it("操作排队一个一个发，回来的旧结果不盖掉后面的改动", async () => {
    stored = BASE;
    const gates: { request: Record<string, unknown>; resolve(value: unknown): void }[] = [];
    clientMock.data.mockImplementation((request: Record<string, unknown>) => {
      if (request.kind === "sidebar.read") return Promise.resolve({ ok: true, data: { layout: stored, bad: false } });
      if (request.kind === "sidebar.update") {
        return new Promise((resolve) => {
          gates.push({ request, resolve });
        });
      }
      return Promise.resolve({ ok: false, code: "unknown", error: "no" });
    });
    const hook = renderLayout({ canvases: [], folders: [] });
    await settle();
    let first: Promise<SidebarUpdateOutcome> | null = null;
    let second: Promise<SidebarUpdateOutcome> | null = null;
    await act(async () => {
      first = hook.result.current.update({ op: "createArea", id: "a", name: "甲" });
      second = hook.result.current.update({ op: "createArea", id: "b", name: "乙" });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(gates).toHaveLength(1);
    expect(hook.result.current.layout?.areas.map((area) => area.id)).toEqual(["a", "b"]);
    const afterFirst: SidebarLayout = { ...BASE, areas: [{ id: "a", name: "甲", items: [] }] };
    await act(async () => {
      gates[0]!.resolve({ ok: true, data: { layout: afterFirst, bad: false } });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(gates).toHaveLength(2);
    expect(hook.result.current.layout?.areas.map((area) => area.id)).toEqual(["a", "b"]);
    const afterSecond: SidebarLayout = {
      ...BASE,
      areas: [
        { id: "a", name: "甲", items: [] },
        { id: "b", name: "乙", items: [] },
      ],
    };
    let outcomes: SidebarUpdateOutcome[] = [];
    await act(async () => {
      gates[1]!.resolve({ ok: true, data: { layout: afterSecond, bad: false } });
      outcomes = await Promise.all([first as Promise<SidebarUpdateOutcome>, second as Promise<SidebarUpdateOutcome>]);
    });
    expect(outcomes.every((item) => item.ok)).toBe(true);
    expect(hook.result.current.layout).toEqual(afterSecond);
  });

  it("撤销写回的是文件里操作前的样子，另一个窗口刚写的不丢", async () => {
    stored = BASE;
    const hook = renderLayout({ canvases: [], folders: [] });
    await settle();
    stored = { ...BASE, loose: [...BASE.loose, "canvas:other"] };
    let outcome: SidebarUpdateOutcome | null = null;
    await act(async () => {
      outcome = await hook.result.current.update({ op: "createArea", id: "a", name: "甲" });
    });
    const result = outcome as unknown as SidebarUpdateOutcome;
    if (!result.ok) throw new Error("update failed");
    expect(stored?.loose).toContain("canvas:other");
    await act(async () => {
      await result.undo();
    });
    expect(stored?.areas).toEqual([]);
    expect(stored?.loose).toContain("canvas:other");
    expect(hook.result.current.layout?.loose).toContain("canvas:other");
  });

  it("连着几个操作都失败：重读文件，前一次失败的改动不冒出来", async () => {
    stored = BASE;
    writeFails = true;
    const hook = renderLayout({ canvases: [], folders: [] });
    await settle();
    let first: Promise<SidebarUpdateOutcome> | null = null;
    let second: Promise<SidebarUpdateOutcome> | null = null;
    await act(async () => {
      first = hook.result.current.update({ op: "createArea", id: "a", name: "甲" });
      second = hook.result.current.update({ op: "createArea", id: "b", name: "乙" });
      await Promise.all([first, second]);
    });
    expect((await first!) as SidebarUpdateOutcome).toMatchObject({ ok: false });
    expect((await second!) as SidebarUpdateOutcome).toMatchObject({ ok: false });
    expect(hook.result.current.layout).toEqual(BASE);
    expect(hook.result.current.layout?.areas).toEqual([]);
  });

  it("撤销时别人改过：不写，恢复原样并返回冲突原因", async () => {
    stored = BASE;
    const hook = renderLayout({ canvases: [], folders: [] });
    await settle();
    let outcome: SidebarUpdateOutcome | null = null;
    await act(async () => {
      outcome = await hook.result.current.update({ op: "createArea", id: "a", name: "甲" });
    });
    const result = outcome as unknown as SidebarUpdateOutcome;
    if (!result.ok) throw new Error("update failed");
    stored = { ...stored!, areas: [...stored!.areas, { id: "b", name: "乙", items: [] }] };
    let undone: unknown = null;
    await act(async () => {
      undone = await result.undo();
    });
    expect(undone).toEqual({ ok: false, error: navStrings.sidebarLayoutConflict });
    expect(hook.result.current.layout?.areas.map((area) => area.id)).toEqual(["a", "b"]);
    expect(hook.result.current.error).toBe(navStrings.sidebarLayoutConflict);
  });
});


describe("旧的自建文件夹搬进领域", () => {
  const OLD_KEY = "xuegen.sidebar.folders";
  const NEW_KEY = "xuegen.sidebar.folders.imported";

  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("有对话的和空的都搬成领域，成功后本机旧键改名为 imported 留着", async () => {
    stored = { version: 1, pins: [], areas: [], loose: ["canvas:a"] };
    const raw = JSON.stringify([
      { id: "f1", name: "考研", files: ["/sessions/2026-01-01_a.jsonl"] },
      { id: "f2", name: "空", files: [] },
    ]);
    window.localStorage.setItem(OLD_KEY, raw);
    const hook = renderLayout({ canvases: [], folders: [] });
    await waitFor(() =>
      expect(stored?.areas).toEqual([
        { id: "f1", name: "考研", items: ["chat:2026-01-01_a.jsonl"] },
        { id: "f2", name: "空", items: [] },
      ]),
    );
    expect(updates.filter((item) => item.op === "importFolders")).toHaveLength(1);
    expect(window.localStorage.getItem(OLD_KEY)).toBeNull();
    expect(window.localStorage.getItem(NEW_KEY)).toBe(raw);
    expect(hook.result.current.layout?.areas).toHaveLength(2);
    hook.unmount();

    updates = [];
    const second = renderLayout({ canvases: [], folders: [] });
    await settle();
    expect(updates.filter((item) => item.op === "importFolders")).toHaveLength(0);
    expect(stored?.areas).toHaveLength(2);
    second.unmount();
  });

  it("失败时旧设置还在，下次启动再试", async () => {
    stored = { version: 1, pins: [], areas: [], loose: [] };
    writeFails = true;
    const raw = JSON.stringify([{ id: "f1", name: "考研", files: [] }]);
    window.localStorage.setItem(OLD_KEY, raw);
    renderLayout({ canvases: [], folders: [] });
    await waitFor(() => expect(updates.some((item) => item.op === "importFolders")).toBe(true));
    await settle();
    expect(window.localStorage.getItem(OLD_KEY)).toBe(raw);
    expect(window.localStorage.getItem(NEW_KEY)).toBeNull();
    expect(stored?.areas).toEqual([]);
  });
});
