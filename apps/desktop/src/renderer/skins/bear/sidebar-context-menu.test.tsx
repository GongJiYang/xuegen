import "./test-element-animate.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import type { SidebarLayout } from "@shared/sidebar-layout.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { Folder, FolderRow } from "../../core/nav/folders.js";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import { navStrings } from "../../core/nav/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { BearSidebar } from "./sidebar.js";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function view(): SidebarView {
  return { todayActive: false, onToday: vi.fn(), courses: [], controlWaiting: false };
}

function folder(over: Partial<Folder> = {}): Folder {
  return { key: "subject:math", name: "数学", custom: false, rows: [], today: null, dot: "none", waiting: false, ...over };
}

function row(file: string, over: Partial<FolderRow> = {}): FolderRow {
  return {
    file,
    title: file,
    time: "09:00",
    current: false,
    lesson: null,
    date: "12-10",
    day: "2026-12-10",
    topic: "",
    busy: false,
    ...over,
  };
}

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

function createSubjectApi(): CreateSubjectApi {
  return { create: vi.fn().mockResolvedValue(true), busy: false, error: null, clearError: vi.fn() };
}

function renderSidebar({
  folders = [] as Folder[],
  canvases = [] as CanvasListItem[],
  layout = null as SidebarLayout | null,
  collapsed = false,
  page = "session" as "session" | "canvas" | "subject",
  canvasId = null as string | null,
  subjectId = null as string | null,
  onOpenCanvas = vi.fn(),
  onOpenSubject = vi.fn(),
  onOpenSubjectPage = vi.fn(),
  onRenameCanvas = vi.fn(),
  onTrashCanvas = vi.fn(),
  onChangeCanvasType = vi.fn(),
} = {}) {
  return render(
    <BearSidebar
      view={view()}
      page={page}
      onPage={vi.fn()}
      collapsed={collapsed}
      onToggle={vi.fn()}
      onOpenTool={vi.fn() as never}
      tiles={[]}
      folders={folders}
      createSubject={createSubjectApi()}
      onPickSession={vi.fn()}
      subjectId={subjectId}
      canvases={canvases}
      layout={layout}
      canvasId={canvasId}
      onOpenCanvas={onOpenCanvas}
      onOpenSubject={onOpenSubject}
      onOpenSubjectPage={onOpenSubjectPage}
      onRenameCanvas={onRenameCanvas}
      onTrashCanvas={onTrashCanvas}
      onChangeCanvasType={onChangeCanvasType}
    />,
  );
}

function menuText(): string[] {
  const menu = screen.getByRole("menu");
  return [...menu.querySelectorAll('[role="menuitem"]')].map((item) => (item.textContent ?? "").trim());
}

async function openMore(name: string): Promise<void> {
  await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions(name) }));
  await screen.findByRole("menu");
}

describe("侧栏右键菜单", () => {
  const cases = [
    {
      name: "科目",
      folders: [folder({ key: "subject:math", name: "数学", rows: [row("c1", { lesson: "D1", topic: "集合" })] })],
      canvases: [canvas("m1", { subject: "math", home: true, title: "数学" })],
      target: "数学",
      key: "subject:math",
      layout: undefined,
    },
    {
      name: "没画布的科目",
      folders: [folder({ key: "subject:math", name: "数学" })],
      canvases: [] as CanvasListItem[],
      target: "数学",
      key: "subject:math",
      layout: undefined,
    },
    {
      name: "画布笔记",
      folders: [] as Folder[],
      canvases: [canvas("a", { title: "笔记" })],
      target: "笔记",
      key: "canvas:a",
      layout: undefined,
    },
    {
      name: "坏画布",
      folders: [] as Folder[],
      canvases: [canvas("bad", { title: "坏了", broken: true })],
      target: "坏了",
      key: "canvas:bad",
      layout: undefined,
    },
    {
      name: "课程",
      folders: [folder({ key: "course:ctm", name: "CTM", rows: [row("x1", { title: "D1 主题", lesson: "D1", topic: "主题" })] })],
      canvases: [] as CanvasListItem[],
      target: "CTM",
      key: "course:ctm",
      layout: undefined,
    },
    {
      name: "对话",
      folders: [],
      canvases: [] as CanvasListItem[],
      layout: { version: 1, pins: [], areas: [], loose: ["chat:2026-01-01_a.jsonl"] },
      extraFolder: folder({ key: "subject:math", name: "数学", rows: [row("2026-01-01_a.jsonl", { title: "一条对话" })] }),
      target: "一条对话",
      key: "chat:2026-01-01_a.jsonl",
    },
    {
      name: "置顶的",
      folders: [] as Folder[],
      canvases: [canvas("p", { title: "置顶项" })],
      layout: { version: 1, pins: ["canvas:p"], areas: [], loose: ["canvas:p"] },
      target: "置顶项",
      key: "canvas:p",
    },
  ] as const;

  for (const item of cases) {
    it(`${item.name}：右键和「⋯」逐项文字、顺序一样`, async () => {
      const folders = item.name === "对话" ? [item.extraFolder!] : [...item.folders];
      const { container } = renderSidebar({
        folders,
        canvases: [...item.canvases],
        ...(item.layout === undefined ? {} : { layout: item.layout as unknown as SidebarLayout }),
      });
      const rowElement = container.querySelector<HTMLElement>(`.bear-side-row[data-key="${item.key}"]`);
      expect(rowElement).not.toBeNull();
      await openMore(item.target);
      const moreItems = menuText();
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
      fireEvent.contextMenu(rowElement!);
      await screen.findByRole("menu");
      expect(menuText()).toEqual(moreItems);
    });
  }

  it("菜单顺序按分组，空组和空分隔线不出现", async () => {
    const layout: SidebarLayout = { version: 1, pins: [], areas: [{ id: "math", name: "数学", items: ["subject:math"] }], loose: [] };
    renderSidebar({
      layout,
      folders: [folder({ key: "subject:math", name: "数学", rows: [row("c1", { lesson: "D1", topic: "集合" })] })],
      canvases: [canvas("m1", { subject: "math", home: true, title: "数学" })],
    });
    await openMore("数学");
    expect(menuText()).toEqual([
      "科目资料",
      "以前的对话 1",
      navStrings.pin,
      navStrings.moveToArea,
      navStrings.rename,
      canvasStrings.switchType("book"),
      canvasStrings.moveToTrash,
    ]);
  });

  it("画布笔记顺序也是先置顶/移到领域/改名/换用法，再移到回收站", async () => {
    renderSidebar({ canvases: [canvas("a", { title: "笔记" })] });
    await openMore("笔记");
    expect(menuText()).toEqual([
      navStrings.pin,
      navStrings.moveToArea,
      navStrings.rename,
      canvasStrings.switchType("book"),
      canvasStrings.moveToTrash,
    ]);
  });

  it("右键不打开、不改选中；菜单键和 Shift+F10 能开，Esc 焦点回那一行", async () => {
    const onOpenCanvas = vi.fn();
    const layout: SidebarLayout = { version: 1, pins: [], areas: [], loose: ["canvas:a", "canvas:b"] };
    const { container } = renderSidebar({
      canvases: [canvas("a", { title: "甲" }), canvas("b", { title: "乙" })],
      layout,
      canvasId: "a",
      page: "canvas",
      onOpenCanvas,
    });
    const rowB = container.querySelector<HTMLElement>('.bear-side-row[data-key="canvas:b"]')!;
    const mainB = rowB.querySelector<HTMLButtonElement>(".bear-side-row-main")!;
    fireEvent.contextMenu(rowB);
    await screen.findByRole("menu");
    expect(onOpenCanvas).not.toHaveBeenCalled();
    expect(container.querySelectorAll(".bear-side-row.is-on")).toHaveLength(1);
    expect(container.querySelector(".bear-side-row.is-on")?.getAttribute("data-key")).toBe("canvas:a");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    mainB.focus();
    fireEvent.keyDown(mainB, { key: "ContextMenu" });
    await screen.findByRole("menu");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(document.activeElement).toBe(mainB);

    mainB.focus();
    fireEvent.keyDown(mainB, { key: "F10", shiftKey: true });
    await screen.findByRole("menu");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(document.activeElement).toBe(mainB);
  });

  it("同时只开一个菜单", async () => {
    const { container } = renderSidebar({ canvases: [canvas("a", { title: "甲" }), canvas("b", { title: "乙" })] });
    await openMore("甲");
    const rowB = container.querySelector<HTMLElement>('.bear-side-row[data-key="canvas:b"]')!;
    fireEvent.contextMenu(rowB);
    await waitFor(() => expect(screen.getAllByRole("menu")).toHaveLength(1));
  });

  it("窄栏弹出列表里右键，外面的列表不关", async () => {
    const canvases = [canvas("a", { title: "甲" }), canvas("b", { title: "乙" })];
    const layout: SidebarLayout = { version: 1, pins: [], areas: [{ id: "math", name: "数学", items: ["canvas:a", "canvas:b"] }], loose: [] };
    const { container } = renderSidebar({ collapsed: true, canvases, layout });
    await userEvent.click(container.querySelector<HTMLButtonElement>(".bear-side-tile")!);
    const dialog = await screen.findByRole("dialog", { name: "数学" });
    const rowA = within(dialog).getByTitle("甲 · 画布笔记").closest(".bear-side-row")!;
    fireEvent.contextMenu(rowA);
    await screen.findByRole("menu");
    expect(screen.getByRole("dialog", { name: "数学" })).toBeTruthy();
  });

  it("输入框里右键还是系统的菜单，不开菜单", async () => {
    const { container } = renderSidebar({ canvases: [canvas("a", { title: "旧名字" })] });
    await openMore("旧名字");
    await userEvent.click(screen.getByRole("menuitem", { name: canvasStrings.rename }));
    const input = screen.getByRole("textbox", { name: navStrings.nameLabel });
    fireEvent.contextMenu(input);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(container.querySelector(".bear-side-row input")).toBe(input);
  });

  it("领域名的右键菜单和领域「⋯」一样", async () => {
    const layout: SidebarLayout = { version: 1, pins: [], areas: [{ id: "math", name: "数学", items: [] }], loose: [] };
    const { container } = renderSidebar({ layout });
    const head = container.querySelector<HTMLElement>('.bear-side-area-head[data-area-id="math"]')!;
    await userEvent.click(within(head).getByRole("button", { name: navStrings.areaMore }));
    const moreItems = menuText();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    fireEvent.contextMenu(head);
    await screen.findByRole("menu");
    expect(menuText()).toEqual(moreItems);
  });
});
