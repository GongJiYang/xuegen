import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import { layoutItemKeys, type SidebarLayout } from "@shared/sidebar-layout.js";
import type { Folder } from "./folders.js";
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
let updates: { op: string; layout: SidebarLayout; remove?: string[] }[];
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
      const remove = request.remove as string[] | undefined;
      updates.push({ op, layout: next, ...(remove === undefined ? {} : { remove }) });
      if (writeFails) return { ok: false, code: "invalid-request", error: "画布文件写不进去，看看这个文件夹是不是只读" };
      const wasBad = badFile;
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
    expect(updates[0]?.layout.loose).toEqual(OLD_ORDER);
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
    expect(updates[0]?.layout.loose).toEqual(["canvas:a", "subject:math", "course:eng"]);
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
    expect(updates[0]?.layout.loose).not.toContain("course:calc");
    expect(updates[0]?.layout.loose[0]).toBe("canvas:new");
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
