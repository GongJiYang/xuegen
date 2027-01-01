import "./test-element-animate.js";
import { useRef, useState, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import { applySidebarLayoutOp, type SidebarLayout, type SidebarLayoutOp } from "@shared/sidebar-layout.js";
import { BearSidebar } from "./sidebar.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { Folder, FolderRow } from "../../core/nav/folders.js";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import type { PanelTile } from "../../core/board/panel.js";
import type { SidebarUpdateOutcome } from "../../core/nav/use-sidebar-layout.js";
import { navStrings } from "../../core/nav/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { useSidebarCollapsed } from "../../core/nav/use-sidebar-collapsed.js";
import { readBearBaseCss, readBearCss } from "./read-bear-css.js";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function view(overrides: Partial<SidebarView> = {}): SidebarView {
  return { todayActive: false, onToday: vi.fn(), courses: [], controlWaiting: false, ...overrides };
}

function folder(overrides: Partial<Folder> = {}): Folder {
  return { key: "subject:discrete", name: "离散数学", custom: false, rows: [], today: null, dot: "none", waiting: false, ...overrides };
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

function layoutOf(over: Partial<SidebarLayout> = {}): SidebarLayout {
  return { version: 1, pins: [], areas: [], loose: [], ...over };
}

function createSubjectApi(): CreateSubjectApi {
  return { create: vi.fn().mockResolvedValue(true), busy: false, error: null, clearError: vi.fn() };
}

function renderSidebar({
  page = "session" as NavPage,
  onPage = vi.fn(),
  onOpenTool = vi.fn(),
  onToggle = vi.fn(),
  collapsed = false,
  sidebarView = view(),
  tiles = [] as PanelTile[],
  folders = [] as Folder[],
  canvases = [] as CanvasListItem[],
  layout = null as SidebarLayout | null,
  canvasId = null as string | null,
  subjectId = null as string | null,
  onPickSession = vi.fn(),
  onOpenCanvas = vi.fn(),
  onOpenSubject = vi.fn(),
  onOpenSubjectPage = vi.fn(),
  onRenameCanvas = vi.fn(),
  onTrashCanvas = vi.fn(),
  onChangeCanvasType = vi.fn(),
}: {
  page?: NavPage;
  onPage?: (page: NavPage) => void;
  onOpenTool?: (tool: string) => void;
  onToggle?: () => void;
  collapsed?: boolean;
  sidebarView?: SidebarView;
  tiles?: PanelTile[];
  folders?: Folder[];
  canvases?: CanvasListItem[];
  layout?: SidebarLayout | null;
  canvasId?: string | null;
  subjectId?: string | null;
  onPickSession?: (file: string) => void;
  onOpenCanvas?: (id: string) => void;
  onOpenSubject?: (id: string) => void;
  onOpenSubjectPage?: (id: string) => void;
  onRenameCanvas?: (id: string, title: string) => void;
  onTrashCanvas?: (id: string) => void;
  onChangeCanvasType?: (id: string, type: string) => void;
} = {}) {
  return render(
    <BearSidebar
      view={sidebarView}
      page={page}
      onPage={onPage}
      collapsed={collapsed}
      onToggle={onToggle}
      onOpenTool={onOpenTool as never}
      tiles={tiles}
      folders={folders}
      createSubject={createSubjectApi()}
      onPickSession={onPickSession}
      onOpenCanvas={onOpenCanvas}
      onOpenSubject={onOpenSubject}
      onOpenSubjectPage={onOpenSubjectPage}
      subjectId={subjectId}
      canvases={canvases}
      layout={layout}
      canvasId={canvasId}
      onRenameCanvas={onRenameCanvas}
      onTrashCanvas={onTrashCanvas}
      onChangeCanvasType={onChangeCanvasType}
    />,
  );
}

function RailHarness({
  initialLayout,
  initialCanvases = [],
  initialFolders = [],
  page = "session",
  canvasId = null,
  onPickSession = vi.fn(),
  onPage = vi.fn(),
  onOpenCanvas = vi.fn(),
  onRenameCanvas = vi.fn(),
  onTrashCanvas = vi.fn(),
  onOpenSubject = vi.fn(),
  onOpenSubjectPage = vi.fn(),
}: {
  initialLayout: SidebarLayout;
  initialCanvases?: CanvasListItem[];
  initialFolders?: Folder[];
  page?: NavPage;
  canvasId?: string | null;
  onPickSession?: (file: string) => void;
  onPage?: (page: NavPage) => void;
  onOpenCanvas?: (id: string) => void;
  onRenameCanvas?: (id: string, title: string) => void;
  onTrashCanvas?: (id: string) => void;
  onOpenSubject?: (id: string) => void;
  onOpenSubjectPage?: (id: string) => void;
}): ReactElement {
  const [layout, setLayout] = useState(initialLayout);
  const layoutRef = useRef(layout);
  const [canvases, setCanvases] = useState(initialCanvases);
  const onLayoutOp = async (op: SidebarLayoutOp): Promise<SidebarUpdateOutcome> => {
    const before = layoutRef.current;
    const next = applySidebarLayoutOp(before, op);
    layoutRef.current = next;
    setLayout(next);
    return { ok: true, undo: async () => ({ ok: true }) };
  };
  return (
    <BearSidebar
      view={view()}
      page={page}
      onPage={onPage}
      collapsed
      onToggle={vi.fn()}
      onOpenTool={vi.fn() as never}
      tiles={[]}
      folders={initialFolders}
      createSubject={createSubjectApi()}
      onPickSession={onPickSession}
      onOpenCanvas={onOpenCanvas}
      onOpenSubject={onOpenSubject}
      onOpenSubjectPage={onOpenSubjectPage}
      subjectId={null}
      canvases={canvases}
      canvasId={canvasId}
      layout={layout}
      onLayoutOp={onLayoutOp}
      onRenameCanvas={onRenameCanvas}
      onTrashCanvas={(id) => {
        onTrashCanvas(id);
        setCanvases((current) => current.filter((item) => item.id !== id));
      }}
      onChangeCanvasType={vi.fn()}
      onToast={vi.fn()}
      onClearToast={vi.fn()}
    />
  );
}

function railLabels(container: HTMLElement): string[] {
  return [...container.querySelectorAll(".bear-side-rail .bear-side-rail-item")].map(
    (item) => item.getAttribute("aria-label") ?? "",
  );
}

function tileLabels(container: HTMLElement): string[] {
  return [...container.querySelectorAll(".bear-side-tile")].map((tile) => tile.getAttribute("aria-label") ?? "");
}

function Harness({ onOpenTool = vi.fn() }: { onOpenTool?: (tool: string) => void }): ReactElement {
  const [collapsed, toggle] = useSidebarCollapsed();
  const [page, setPage] = useState<NavPage>("session");
  return (
    <BearSidebar
      view={view({ onToday: vi.fn() })}
      page={page}
      onPage={setPage}
      collapsed={collapsed}
      onToggle={toggle}
      onOpenTool={onOpenTool as never}
      tiles={[]}
      folders={[]}
      createSubject={createSubjectApi()}
      onPickSession={vi.fn()}
    />
  );
}

function ToggleHarness({ layout, canvases }: { layout: SidebarLayout; canvases: CanvasListItem[] }): ReactElement {
  const [collapsed, toggle] = useSidebarCollapsed();
  return (
    <BearSidebar
      view={view()}
      page="session"
      onPage={vi.fn()}
      collapsed={collapsed}
      onToggle={toggle}
      onOpenTool={vi.fn() as never}
      tiles={[]}
      folders={[]}
      createSubject={createSubjectApi()}
      onPickSession={vi.fn()}
      canvases={canvases}
      layout={layout}
    />
  );
}

describe("SidebarRail", () => {
  it("展开和收起时五个入口加设置都在同一条栏里，顺序不变，点了去对的页，当前页只有一个 aria-current", async () => {
    const onPage = vi.fn();
    const onOpenTool = vi.fn();
    const expanded = renderSidebar({ page: "shelf", onPage, onOpenTool });
    expect(railLabels(expanded.container)).toEqual([
      navStrings.today,
      navStrings.planbook,
      navStrings.map,
      navStrings.shelf,
      navStrings.routine,
      navStrings.skills,
    ]);
    expect(expanded.container.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(screen.getByRole("button", { name: navStrings.shelf }).getAttribute("aria-current")).toBe("page");
    await userEvent.click(screen.getByRole("button", { name: navStrings.map }));
    expect(onPage).toHaveBeenCalledWith("map");
    await userEvent.click(screen.getByRole("button", { name: navStrings.planbook }));
    expect(onPage).toHaveBeenCalledWith("planbook");
    await userEvent.click(screen.getByRole("button", { name: navStrings.routine }));
    expect(onPage).toHaveBeenCalledWith("routine");
    await userEvent.click(screen.getByRole("button", { name: navStrings.skills }));
    expect(onOpenTool).toHaveBeenCalledWith("skills");
    cleanup();

    const collapsed = renderSidebar({ page: "map", onPage, onOpenTool, collapsed: true });
    expect(railLabels(collapsed.container)).toEqual([
      navStrings.today,
      navStrings.planbook,
      navStrings.map,
      navStrings.shelf,
      navStrings.routine,
      canvasStrings.groupTitle,
      navStrings.skills,
    ]);
    expect(collapsed.container.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(screen.getByRole("button", { name: navStrings.map }).getAttribute("aria-current")).toBe("page");
    await userEvent.click(screen.getByRole("button", { name: navStrings.shelf }));
    expect(onPage).toHaveBeenCalledWith("shelf");
  });

  it("键盘 Tab 到书房出提示，鼠标停上去也出，Esc 收掉，没有角标只写名字，按钮没有 title", async () => {
    const { container } = renderSidebar({
      tiles: [{ key: "shelf", value: "3 本在读", sub: "", warn: false }],
    });
    const shelf = screen.getByRole("button", { name: "书房 · 3 本在读" });
    expect(shelf.getAttribute("title")).toBeNull();
    for (const button of container.querySelectorAll(".bear-side-rail button")) {
      expect(button.getAttribute("title")).toBeNull();
    }
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    expect(document.activeElement).toBe(shelf);
    expect((await screen.findByRole("tooltip")).textContent).toBe("书房 · 3 本在读");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    await userEvent.hover(shelf);
    expect((await screen.findByRole("tooltip")).textContent).toBe("书房 · 3 本在读");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    cleanup();

    renderSidebar();
    const plainShelf = screen.getByRole("button", { name: navStrings.shelf });
    await userEvent.hover(plainShelf);
    expect((await screen.findByRole("tooltip")).textContent).toBe(navStrings.shelf);
  });

  it("总控等你答：读屏名字里有等你答，图标上有点；warn 角标有点；都没有就没点", () => {
    const waiting = renderSidebar({
      sidebarView: view({ controlWaiting: true }),
      tiles: [
        { key: "today", value: "0 / 4 项", sub: "", warn: true },
        { key: "shelf", value: "3 本在读", sub: "", warn: true },
      ],
    });
    const today = screen.getByRole("button", { name: /总控/ });
    expect(today.getAttribute("aria-label")).toContain(askStrings.waitingTag);
    expect(today.querySelector(".bear-side-rail-dot")).not.toBeNull();
    expect(today.querySelector('.bear-side-rail-dot[data-warn="true"]')).toBeNull();
    const shelf = screen.getByRole("button", { name: "书房 · 3 本在读" });
    expect(shelf.querySelector('.bear-side-rail-dot[data-warn="true"]')).not.toBeNull();
    expect(waiting.container.querySelectorAll(".bear-side-rail-dot")).toHaveLength(2);
    cleanup();

    const warnOnly = renderSidebar({
      tiles: [{ key: "routine", value: "1 / 3", sub: "", warn: true }],
    });
    const routine = screen.getByRole("button", { name: "每日必做 · 1 / 3" });
    expect(routine.querySelector('.bear-side-rail-dot[data-warn="true"]')).not.toBeNull();
    expect(warnOnly.container.querySelectorAll(".bear-side-rail-dot")).toHaveLength(1);
    cleanup();

    const plain = renderSidebar();
    expect(plain.container.querySelector(".bear-side-rail-dot")).toBeNull();
  });

  it("总控不能点时仍能聚焦看到名字，点了不动作", async () => {
    const onToday = vi.fn();
    const onPage = vi.fn();
    renderSidebar({ sidebarView: view({ onToday: null }), onPage });
    const today = screen.getByRole("button", { name: /总控/ });
    expect(today.hasAttribute("disabled")).toBe(false);
    expect(today.getAttribute("aria-disabled")).toBe("true");
    today.focus();
    expect(document.activeElement).toBe(today);
    expect((await screen.findByRole("tooltip")).textContent).toBe(navStrings.today);
    await userEvent.click(today);
    expect(onToday).not.toHaveBeenCalled();
    expect(onPage).not.toHaveBeenCalled();
  });

  it("收起时右边那块不在 DOM 里；⌘B、⌘K、点画布图标都照旧", async () => {
    window.localStorage.setItem("xuegen.sidebar.collapsed", "1");
    const first = render(<Harness />);
    expect(first.container.querySelector(".bear-side-panel")).toBeNull();
    fireEvent.keyDown(window, { key: "b", metaKey: true });
    expect(first.container.querySelector(".bear-side-panel")).not.toBeNull();
    cleanup();

    window.localStorage.setItem("xuegen.sidebar.collapsed", "1");
    const second = render(<Harness />);
    expect(second.container.querySelector(".bear-side-panel")).toBeNull();
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(second.container.querySelector(".bear-side-panel")).not.toBeNull();
    expect(second.container.querySelector("input.bear-side-search")).not.toBeNull();
    cleanup();

    window.localStorage.setItem("xuegen.sidebar.collapsed", "1");
    const third = render(<Harness />);
    expect(third.container.querySelector(".bear-side-panel")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.groupTitle }));
    expect(third.container.querySelector(".bear-side-panel")).not.toBeNull();
  });

  it("收起时置顶方块和画布图标留在窄栏里，方块有提示、没有 title，点了直接打开", async () => {
    const onOpenSubject = vi.fn();
    const layout = layoutOf({ pins: ["subject:discrete"] });
    const { container } = renderSidebar({
      collapsed: true,
      page: "subject",
      onOpenSubject,
      subjectId: "discrete",
      layout,
      folders: [
        folder({
          key: "subject:discrete",
          today: { label: "D9", full: "离散 D9", topic: "强归纳", busy: false, active: false, started: true, when: "learning", date: null, open: vi.fn() },
        }),
      ],
    });
    const tile = container.querySelector<HTMLButtonElement>(".bear-side-tile");
    expect(tile).not.toBeNull();
    expect(tile?.getAttribute("title")).toBeNull();
    expect(tile?.getAttribute("aria-label")).toBe("离散数学");
    expect(tile?.getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("button", { name: canvasStrings.groupTitle }).getAttribute("title")).toBeNull();
    await userEvent.hover(tile as HTMLButtonElement);
    expect((await screen.findByRole("tooltip")).textContent).toBe("离散数学");
    await userEvent.click(tile as HTMLButtonElement);
    expect(onOpenSubject).toHaveBeenCalledWith("discrete");
  });
});

describe("窄栏按领域显示", () => {
  it("两个领域加未归类加两项置顶：置顶、分隔线、领域、…，顺序对，置顶不在领域列表里重复", async () => {
    const onOpenCanvas = vi.fn();
    const canvases = [
      canvas("p1", { title: "离散数学" }),
      canvas("p2", { title: "线性代数" }),
      canvas("a", { title: "甲" }),
      canvas("b", { title: "乙" }),
      canvas("c", { title: "丙" }),
      canvas("d", { title: "丁" }),
    ];
    const layout = layoutOf({
      pins: ["canvas:p1", "canvas:p2"],
      areas: [
        { id: "math", name: "编程语言与编程范式", items: ["canvas:a", "canvas:b", "canvas:p1"] },
        { id: "cs", name: "C 与系统编程", items: ["canvas:c"] },
      ],
      loose: ["canvas:d"],
    });
    const { container } = renderSidebar({ collapsed: true, canvases, layout, onOpenCanvas });
    const tiles = [...container.querySelectorAll<HTMLButtonElement>(".bear-side-tile")];
    expect(tiles.map((tile) => tile.textContent)).toEqual(["离散", "线性", "编程", "C与", "…"]);
    expect(tileLabels(container)).toEqual([
      "离散数学",
      "线性代数",
      "编程语言与编程范式，2 项",
      "C 与系统编程，1 项",
      "未归类，1 项",
    ]);
    const separator = container.querySelector(".bear-side-rail-sep");
    expect(separator).not.toBeNull();
    expect((tiles[1] as Node).compareDocumentPosition(separator as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect((separator as Node).compareDocumentPosition(tiles[2] as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(tiles[2] as HTMLButtonElement);
    const dialog = await screen.findByRole("dialog", { name: "编程语言与编程范式" });
    expect([...dialog.querySelectorAll(".bear-side-row")].map((element) => element.getAttribute("data-key"))).toEqual([
      "canvas:a",
      "canvas:b",
    ]);
    expect(dialog.querySelector('.bear-side-row[data-key="canvas:p1"]')).toBeNull();
    await userEvent.click(within(dialog).getByTitle("甲 · 画布笔记"));
    expect(onOpenCanvas).toHaveBeenCalledWith("a");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(container.querySelector(".bear-side[data-collapsed]")).not.toBeNull();
  });

  it("块上写前两个字：只有一个字、空名字、表情和全是空白各写对", () => {
    const canvases = ["a", "b", "c", "d", "e", "f", "g"].map((id) => canvas(id));
    const layout = layoutOf({
      areas: [
        { id: "prog", name: "编程语言与编程范式", items: ["canvas:a"] },
        { id: "cs", name: "C 与系统编程", items: ["canvas:b"] },
        { id: "ob", name: "Observability", items: ["canvas:c"] },
        { id: "one", name: "数", items: ["canvas:d"] },
        { id: "empty", name: "", items: ["canvas:e"] },
        { id: "emoji", name: "😀数学", items: ["canvas:f"] },
        { id: "space", name: "   ", items: ["canvas:g"] },
      ],
    });
    const { container } = renderSidebar({ collapsed: true, canvases, layout });
    const tiles = [...container.querySelectorAll<HTMLButtonElement>(".bear-side-tile")];
    expect(tiles.map((tile) => tile.textContent)).toEqual(["编程", "C与", "Ob", "数", "…", "😀数", "…"]);
  });

  it("两个前两字相同的领域：提示和 aria-label 是全名，各自弹出各自的列表", async () => {
    const canvases = [canvas("a", { title: "甲" }), canvas("b", { title: "乙" })];
    const layout = layoutOf({
      areas: [
        { id: "prog", name: "编程语言与编程范式", items: ["canvas:a"] },
        { id: "plain", name: "编程范式入门", items: ["canvas:b"] },
      ],
    });
    const { container } = renderSidebar({ collapsed: true, canvases, layout });
    const tiles = [...container.querySelectorAll<HTMLButtonElement>(".bear-side-tile")];
    expect(tiles.map((tile) => tile.textContent)).toEqual(["编程", "编程"]);
    expect(tiles.map((tile) => tile.getAttribute("aria-label"))).toEqual([
      "编程语言与编程范式，1 项",
      "编程范式入门，1 项",
    ]);
    await userEvent.hover(tiles[0] as HTMLButtonElement);
    expect((await screen.findByRole("tooltip")).textContent).toBe("编程语言与编程范式");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    await userEvent.click(tiles[0] as HTMLButtonElement);
    const first = await screen.findByRole("dialog", { name: "编程语言与编程范式" });
    expect(first.querySelector('.bear-side-row[data-key="canvas:a"]')).not.toBeNull();
    expect(first.querySelector('.bear-side-row[data-key="canvas:b"]')).toBeNull();
    await userEvent.click(tiles[1] as HTMLButtonElement);
    await waitFor(() =>
      expect([...document.querySelectorAll(".bear-side-rail-area")].map((item) => item.getAttribute("data-area-id"))).toEqual([
        "plain",
      ]),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    const second = screen.getByRole("dialog", { name: "编程范式入门" });
    expect(second.contains(document.activeElement)).toBe(true);
    expect(second.querySelector('.bear-side-row[data-key="canvas:b"]')).not.toBeNull();
    expect(second.querySelector('.bear-side-row[data-key="canvas:a"]')).toBeNull();
  });

  it("空领域、只剩置顶的领域不出现；没有布局文件时只有一块「…」", async () => {
    const canvases = [canvas("p", { title: "置顶画布" }), canvas("a", { title: "未归类甲" }), canvas("b", { title: "未归类乙" })];
    const layout = layoutOf({
      pins: ["canvas:p"],
      areas: [
        { id: "empty", name: "空领域", items: [] },
        { id: "onlypin", name: "只剩置顶", items: ["canvas:p"] },
      ],
    });
    const first = renderSidebar({ collapsed: true, canvases: [canvases[0]!], layout });
    expect(tileLabels(first.container)).toEqual(["置顶画布"]);
    expect(first.container.querySelector(".bear-side-rail-sep")).toBeNull();
    expect(first.container.querySelector('.bear-side-tile[data-area-id="empty"]')).toBeNull();
    expect(first.container.querySelector('.bear-side-tile[data-area-id="onlypin"]')).toBeNull();
    first.unmount();

    const second = renderSidebar({ collapsed: true, canvases: canvases.slice(1), layout: null });
    const tiles = [...second.container.querySelectorAll<HTMLButtonElement>(".bear-side-tile")];
    expect(tiles).toHaveLength(1);
    expect(tiles[0]?.textContent).toBe("…");
    expect(tiles[0]?.getAttribute("aria-label")).toBe("未归类，2 项");
    await userEvent.click(tiles[0] as HTMLButtonElement);
    const dialog = await screen.findByRole("dialog", { name: navStrings.unclassified });
    expect([...dialog.querySelectorAll(".bear-side-row")].map((element) => element.getAttribute("data-key"))).toEqual([
      "canvas:a",
      "canvas:b",
    ]);
  });

  it("20 个领域全都在，不截断", () => {
    const canvases = Array.from({ length: 20 }, (_, index) => canvas(`c${index + 1}`));
    const layout = layoutOf({
      areas: canvases.map((item, index) => ({
        id: `area-${index + 1}`,
        name: `领域${index + 1}`,
        items: [`canvas:${item.id}`],
      })),
    });
    const { container } = renderSidebar({ collapsed: true, canvases, layout });
    expect(container.querySelectorAll(".bear-side-tile")).toHaveLength(20);
    expect(tileLabels(container)).toEqual(canvases.map((_, index) => `领域${index + 1}，1 项`));
  });

  it("正在看的在领域里在领域块选中，在置顶里只有置顶块选中，窄栏加列表 aria-current 最多一处", async () => {
    const canvases = [canvas("p", { title: "置顶画布" }), canvas("a", { title: "领域里的画布" })];
    const layout = layoutOf({
      pins: ["canvas:p"],
      areas: [{ id: "math", name: "数学", items: ["canvas:a"] }],
    });
    const first = renderSidebar({ collapsed: true, page: "canvas", canvasId: "a", canvases, layout });
    let tiles = [...first.container.querySelectorAll<HTMLButtonElement>(".bear-side-tile")];
    expect(tiles[1]?.classList.contains("is-on")).toBe(true);
    expect(tiles[1]?.getAttribute("aria-current")).toBeNull();
    expect(tiles[0]?.classList.contains("is-on")).toBe(false);
    expect(document.querySelectorAll('[aria-current="page"]')).toHaveLength(0);
    await userEvent.click(tiles[1] as HTMLButtonElement);
    const dialog = await screen.findByRole("dialog", { name: "数学" });
    expect(dialog.querySelector('.bear-side-row[data-key="canvas:a"] .bear-side-row-main')?.getAttribute("aria-current")).toBe("page");
    expect(document.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    first.unmount();

    const second = renderSidebar({ collapsed: true, page: "canvas", canvasId: "p", canvases, layout });
    tiles = [...second.container.querySelectorAll<HTMLButtonElement>(".bear-side-tile")];
    expect(tiles[0]?.classList.contains("is-on")).toBe(true);
    expect(tiles[0]?.getAttribute("aria-current")).toBe("page");
    expect(tiles[1]?.classList.contains("is-on")).toBe(false);
    expect(document.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    await userEvent.click(tiles[1] as HTMLButtonElement);
    await screen.findByRole("dialog", { name: "数学" });
    expect(document.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  });

  it("领域里有待答：块上有标记，弹出行里有待答，点了打开那条对话；置顶项的待答不算到领域块上", async () => {
    const onPage = vi.fn();
    const onPickSession = vi.fn();
    const onOpenSubject = vi.fn();
    const folders = [
      folder({ key: "subject:plain", name: "普通" }),
      folder({ key: "subject:pinw", name: "置顶等待", waiting: true, rows: [row("w2", { waiting: true, title: "等答置顶" })] }),
      folder({ key: "subject:waiting", name: "等待的领域", waiting: true, rows: [row("w1", { waiting: true, title: "等答的" })] }),
    ];
    const layout = layoutOf({
      pins: ["subject:pinw"],
      areas: [
        { id: "math", name: "数学", items: ["subject:plain", "subject:pinw"] },
        { id: "wait", name: "待答领域", items: ["subject:waiting"] },
      ],
    });
    const { container } = renderSidebar({
      collapsed: true,
      folders,
      layout,
      onPage,
      onPickSession,
      onOpenSubject,
    });
    const mathTile = screen.getByRole("button", { name: "数学，1 项" });
    expect(mathTile.querySelector(".bear-side-tile-ask")).toBeNull();
    expect(mathTile.getAttribute("aria-label")).not.toContain(askStrings.waitingTag);
    const waitTile = screen.getByRole("button", { name: /待答领域，1 项/ });
    expect(waitTile.getAttribute("aria-label")).toContain(askStrings.waitingTag);
    expect(waitTile.querySelector(".bear-side-tile-ask")?.getAttribute("aria-label")).toBe(askStrings.waitingDot);
    const pinnedTile = container.querySelector<HTMLButtonElement>('.bear-side-tile[aria-label="置顶等待"]');
    expect(pinnedTile?.querySelector(".bear-side-tile-ask")).not.toBeNull();
    await userEvent.click(waitTile);
    const dialog = await screen.findByRole("dialog", { name: "待答领域" });
    const ask = within(dialog).getByRole("button", { name: askStrings.waitingDot });
    expect(ask.textContent).toBe(askStrings.waitingTag);
    await userEvent.click(ask);
    expect(onPickSession).toHaveBeenCalledWith("w1");
    expect(onPage).toHaveBeenCalledWith("session");
    expect(onOpenSubject).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("键盘：回车、空格打开，焦点进正在看的或第一项，上下走，Esc 关掉焦点回块上", async () => {
    const canvases = [canvas("a", { title: "甲" }), canvas("b", { title: "乙" }), canvas("c", { title: "丙" })];
    const layout = layoutOf({ areas: [{ id: "math", name: "数学", items: ["canvas:a", "canvas:b"] }] });
    const first = renderSidebar({ collapsed: true, page: "canvas", canvasId: "b", canvases, layout });
    const tile = screen.getByRole("button", { name: "数学，2 项" });
    tile.focus();
    await userEvent.keyboard("{Enter}");
    let dialog = await screen.findByRole("dialog", { name: "数学" });
    const mainB = dialog.querySelector<HTMLButtonElement>('.bear-side-row[data-key="canvas:b"] .bear-side-row-main');
    const mainA = dialog.querySelector<HTMLButtonElement>('.bear-side-row[data-key="canvas:a"] .bear-side-row-main');
    await waitFor(() => expect(document.activeElement).toBe(mainB));
    await userEvent.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(mainA);
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(mainB);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(tile));
    first.unmount();

    renderSidebar({ collapsed: true, canvases, layout });
    const untargeted = screen.getByRole("button", { name: "数学，2 项" });
    untargeted.focus();
    await userEvent.keyboard(" ");
    dialog = await screen.findByRole("dialog", { name: "数学" });
    const firstMain = dialog.querySelector<HTMLButtonElement>('.bear-side-row[data-key="canvas:a"] .bear-side-row-main');
    await waitFor(() => expect(document.activeElement).toBe(firstMain));
  });

  it("点外面关掉，同一时间只开一个，开着列表不出悬停提示，⌘B 展开也关掉", async () => {
    const canvases = [canvas("a", { title: "甲" }), canvas("b", { title: "乙" })];
    const layout = layoutOf({
      areas: [
        { id: "one", name: "甲领域", items: ["canvas:a"] },
        { id: "two", name: "乙领域", items: ["canvas:b"] },
      ],
    });
    const { container } = renderSidebar({ collapsed: true, canvases, layout });
    const one = screen.getByRole("button", { name: "甲领域，1 项" });
    const two = screen.getByRole("button", { name: "乙领域，1 项" });
    await userEvent.click(one);
    await screen.findByRole("dialog", { name: "甲领域" });
    await userEvent.hover(one);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(screen.queryByRole("tooltip")).toBeNull();
    await userEvent.click(two);
    await waitFor(() =>
      expect([...document.querySelectorAll(".bear-side-rail-area")].map((item) => item.getAttribute("data-area-id"))).toEqual([
        "two",
      ]),
    );
    await userEvent.click(container.querySelector(".bear-side-brand") as Element);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    cleanup();

    window.localStorage.setItem("xuegen.sidebar.collapsed", "1");
    render(<ToggleHarness layout={layout} canvases={canvases} />);
    await userEvent.click(screen.getByRole("button", { name: "甲领域，1 项" }));
    await screen.findByRole("dialog", { name: "甲领域" });
    fireEvent.keyDown(window, { key: "b", metaKey: true });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.querySelector(".bear-side-panel")).not.toBeNull();
  });

  it("改名时 Esc 只取消改名不关列表；开着子菜单外面的列表不关", async () => {
    const onRenameCanvas = vi.fn();
    const canvases = [canvas("a", { title: "旧名字" }), canvas("b", { title: "乙" })];
    const layout = layoutOf({
      areas: [
        { id: "math", name: "数学", items: ["canvas:a", "canvas:b"] },
        { id: "life", name: "生活", items: [] },
      ],
    });
    render(
      <RailHarness initialLayout={layout} initialCanvases={canvases} onRenameCanvas={onRenameCanvas} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "数学，2 项" }));
    await screen.findByRole("dialog", { name: "数学" });
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions("旧名字") }));
    await screen.findByRole("menu");
    expect(screen.queryByRole("dialog", { name: "数学" })).not.toBeNull();
    await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.rename }));
    const input = (await screen.findByRole("textbox", { name: navStrings.nameLabel })) as HTMLInputElement;
    await waitFor(() => expect(document.activeElement).toBe(input));
    await userEvent.clear(input);
    await userEvent.type(input, "新名字");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("textbox", { name: navStrings.nameLabel })).toBeNull());
    expect(onRenameCanvas).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "数学" })).not.toBeNull();
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions("旧名字") }));
    await userEvent.click(await screen.findByRole("menuitem", { name: navStrings.moveToArea }));
    await waitFor(() =>
      expect(document.querySelectorAll('.bear-menu[data-state="open"]').length).toBeGreaterThan(1),
    );
    expect(screen.queryByRole("dialog", { name: "数学" })).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "数学" })).not.toBeNull());
  });

  it("移走或删掉最后一项后列表自己关掉", async () => {
    const onTrashCanvas = vi.fn();
    const canvases = [canvas("a", { title: "甲" }), canvas("b", { title: "乙" })];
    const layout = layoutOf({
      areas: [
        { id: "math", name: "数学", items: ["canvas:a"] },
        { id: "life", name: "生活", items: ["canvas:b"] },
      ],
    });
    const first = render(
      <RailHarness initialLayout={layout} initialCanvases={canvases} onTrashCanvas={onTrashCanvas} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "数学，1 项" }));
    await screen.findByRole("dialog", { name: "数学" });
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions("甲") }));
    await userEvent.click(await screen.findByRole("menuitem", { name: navStrings.moveToArea }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "生活" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("button", { name: "数学，1 项" })).toBeNull();
    first.unmount();

    render(<RailHarness initialLayout={layoutOf({ areas: [{ id: "math", name: "数学", items: ["canvas:a"] }] })} initialCanvases={canvases} onTrashCanvas={onTrashCanvas} />);
    await userEvent.click(screen.getByRole("button", { name: "数学，1 项" }));
    await screen.findByRole("dialog", { name: "数学" });
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions("甲") }));
    await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.moveToTrash }));
    expect(onTrashCanvas).toHaveBeenCalledWith("a");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("样式：新样式都用变量，浅色深色都有底色，块里两个字不换行", () => {
    const CSS = readBearCss();
    const BASE = readBearBaseCss();
    const rule = (selector: string): string => {
      const head = `${selector} {`;
      const start = CSS.indexOf(head);
      expect(start, selector).toBeGreaterThan(-1);
      return CSS.slice(start + head.length, CSS.indexOf("}", start));
    };
    const tile = rule('[data-skin="bear"] .bear-side-tile');
    expect(tile).toContain("font-size:var(--fs-1)");
    expect(tile).toContain("line-height:var(--lh-1)");
    expect(tile).toContain("white-space:nowrap");
    expect(tile).toContain("background:var(--gray-4)");
    expect(rule('[data-skin="bear"] .bear-side-tile[data-type="book"]')).toContain("background:var(--accent-3)");
    const separator = rule('[data-skin="bear"] .bear-side-rail-sep');
    expect(separator).toContain("width:24px");
    expect(separator).toContain("border-top:1px solid var(--rule)");
    const area = rule('[data-skin="bear"] .bear-pop.bear-side-rail-area');
    expect(area).toContain("width:248px");
    expect(area).toContain("max-height:calc(100vh - var(--sp-4))");
    expect(area).toContain("background:var(--shell-bg)");
    expect(area).toContain("border:1px solid var(--rule)");
    expect(area).toContain("border-radius:var(--r-3)");
    expect(area).toContain("box-shadow:var(--shadow-3)");
    expect(area).not.toMatch(/#[0-9a-f]{3,6}|rgba?\(/i);
    expect(rule('[data-skin="bear"] .bear-side-rail-area-list')).toContain("overflow-y:auto");
    const light = BASE.slice(BASE.indexOf('[data-skin="bear"] {'), BASE.indexOf("/* Dark"));
    const dark = BASE.slice(BASE.indexOf("@media (prefers-color-scheme: dark)"));
    for (const token of ["--shell-bg:", "--gray-4:", "--gray-7:", "--shadow-3:"]) {
      expect(light).toContain(token);
      expect(dark).toContain(token);
    }
  });
});
