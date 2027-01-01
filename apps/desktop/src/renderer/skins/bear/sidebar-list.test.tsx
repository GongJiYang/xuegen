import "./test-element-animate.js";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import type { SidebarLayout } from "@shared/sidebar-layout.js";
import { CANVAS_TYPES } from "@shared/canvas-types.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { Folder, FolderRow } from "../../core/nav/folders.js";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import type { PanelTile } from "../../core/board/panel.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { navStrings } from "../../core/nav/strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { strings } from "../../core/strings.js";
import { BearSidebar } from "./sidebar.js";
import { readBearBaseCss, readBearCss } from "./read-bear-css.js";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.useRealTimers();
});

function view(overrides: Partial<SidebarView> = {}): SidebarView {
  return { todayActive: false, onToday: vi.fn(), courses: [], controlWaiting: false, ...overrides };
}

function folder(overrides: Partial<Folder> = {}): Folder {
  return {
    key: "subject:discrete",
    name: "离散数学",
    custom: false,
    rows: [],
    today: null,
    dot: "none",
    waiting: false,
    ...overrides,
  };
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

function createSubjectApi(overrides: Partial<CreateSubjectApi> = {}): CreateSubjectApi {
  return {
    create: vi.fn().mockResolvedValue(true),
    busy: false,
    error: null,
    clearError: vi.fn(),
    ...overrides,
  };
}

function renderSidebar({
  page = "session" as NavPage,
  collapsed = false,
  folders = [] as Folder[],
  canvases = [] as CanvasListItem[],
  canvasId = null as string | null,
  subjectId = null as string | null,
  onPage = vi.fn(),
  onPickSession = vi.fn(),
  onOpenCanvas = vi.fn(),
  onOpenSubject = vi.fn(),
  onOpenSubjectPage = vi.fn(),
  onCreateCanvas = vi.fn(),
  onRenameCanvas = vi.fn(),
  onTrashCanvas = vi.fn(),
  onChangeCanvasType = vi.fn(),
  createSubject = createSubjectApi(),
  sidebarView = view(),
  tiles = [] as PanelTile[],
  subjectsReady = true,
  layout = null as SidebarLayout | null,
}: {
  page?: NavPage;
  collapsed?: boolean;
  folders?: Folder[];
  canvases?: CanvasListItem[];
  canvasId?: string | null;
  subjectId?: string | null;
  onPage?: (page: NavPage) => void;
  onPickSession?: (file: string) => void;
  onOpenCanvas?: (id: string) => void;
  onOpenSubject?: (id: string) => void;
  onOpenSubjectPage?: (id: string) => void;
  onCreateCanvas?: (type?: string) => void;
  onRenameCanvas?: (id: string, title: string) => void;
  onTrashCanvas?: (id: string) => void;
  onChangeCanvasType?: (id: string, type: string) => void;
  createSubject?: CreateSubjectApi;
  sidebarView?: SidebarView;
  tiles?: PanelTile[];
  subjectsReady?: boolean;
  layout?: SidebarLayout | null;
} = {}) {
  return render(
    <BearSidebar
      view={sidebarView}
      page={page}
      onPage={onPage}
      collapsed={collapsed}
      onToggle={vi.fn()}
      onOpenTool={vi.fn() as never}
      tiles={tiles}
      folders={folders}
      createSubject={createSubject}
      onPickSession={onPickSession}
      onOpenSubject={onOpenSubject}
      onOpenSubjectPage={onOpenSubjectPage}
      subjectId={subjectId}
      canvases={canvases}
      subjectsReady={subjectsReady}
      layout={layout}
      canvasId={canvasId}
      onOpenCanvas={onOpenCanvas}
      onCreateCanvas={onCreateCanvas}
      onRenameCanvas={onRenameCanvas}
      onTrashCanvas={onTrashCanvas}
      onChangeCanvasType={onChangeCanvasType}
    />,
  );
}

describe("侧栏一个列表", () => {
  it("只有一个「画布」标题和一个「＋」，两种新建各走各的路，另有领域", async () => {
    const onCreateCanvas = vi.fn();
    const createSubject = createSubjectApi();
    renderSidebar({ onCreateCanvas, createSubject });
    expect(screen.getAllByText(canvasStrings.groupTitle)).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: navStrings.create })).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: navStrings.create }));
    for (const info of CANVAS_TYPES) {
      const item = screen.getByRole("menuitem", { name: new RegExp(info.name) });
      expect(item.textContent).toContain(info.description);
    }
    expect(screen.getByRole("menuitem", { name: new RegExp(navStrings.newArea) }).textContent).toContain(navStrings.newAreaDesc);
    await userEvent.click(screen.getByRole("menuitem", { name: new RegExp(CANVAS_TYPES[0]!.name) }));
    expect(onCreateCanvas).toHaveBeenCalledWith("note");
    expect(screen.queryByPlaceholderText(navStrings.subjectPlaceholder)).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: navStrings.create }));
    await userEvent.click(screen.getByRole("menuitem", { name: new RegExp(CANVAS_TYPES[1]!.name) }));
    const input = screen.getByPlaceholderText(navStrings.subjectPlaceholder);
    await userEvent.type(input, "操作系统{Enter}");
    expect(createSubject.create).toHaveBeenCalledWith("操作系统");
    expect(screen.queryByPlaceholderText(navStrings.subjectPlaceholder)).toBeNull();
  });

  it("书籍学习输入框按 Esc 取消", async () => {
    renderSidebar();
    await userEvent.click(screen.getByRole("button", { name: navStrings.create }));
    await userEvent.click(screen.getByRole("menuitem", { name: new RegExp(CANVAS_TYPES[1]!.name) }));
    const input = screen.getByPlaceholderText(navStrings.subjectPlaceholder);
    await userEvent.type(input, "操作系统");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByPlaceholderText(navStrings.subjectPlaceholder)).toBeNull();
  });

  it("标题写名字、类型名，今天或下一节有课时接上课次", () => {
    renderSidebar({
      folders: [
        folder({
          key: "subject:discrete",
          name: "离散数学",
          today: { label: "D5", full: "离散 D5", topic: "集合", busy: false, active: false, started: false, when: "today", open: vi.fn() },
        }),
      ],
    });
    expect(screen.getByTitle("离散数学 · 书籍学习 · D5")).toBeTruthy();
  });

  it("一科 13 条上课对话加 2 条书的对话只占一行，菜单里 15 条都在，点哪条开哪条", async () => {
    const chats = [
      ...Array.from({ length: 13 }, (_, index) =>
        row(`c${index + 1}`, {
          title: `D${13 - index} 第${13 - index}节`,
          lesson: `D${13 - index}`,
          topic: `主题 ${13 - index}`,
        }),
      ),
      row("b1", { title: "书对话一", book: true, date: "12-09" }),
      row("b2", { title: "书对话二", book: true, date: "12-08" }),
    ];
    const onPickSession = vi.fn();
    const { container } = renderSidebar({
      folders: [folder({ key: "subject:discrete", rows: chats })],
      onPickSession,
    });
    expect(container.querySelectorAll(".bear-side-row")).toHaveLength(1);
    const more = screen.getByRole("button", { name: `${canvasStrings.moreActions("离散数学")}` });
    await userEvent.click(more);
    const sub = screen.getByRole("menuitem", { name: navStrings.previousChats(15) });
    await userEvent.click(sub);
    const items = await screen.findAllByRole("menuitem", { name: /D\d+|书对话/ });
    expect(items).toHaveLength(15);
    expect(screen.getByText("书对话一")).toBeTruthy();
    await userEvent.click(screen.getByRole("menuitem", { name: /书对话二/ }));
    expect(onPickSession).toHaveBeenCalledWith("b2");
  });

  it("没有画布的科目、没连上科目的课程、往日总控、其他都能点开", async () => {
    const onOpenSubject = vi.fn();
    const onPage = vi.fn();
    const onPickSession = vi.fn();
    const openToday = vi.fn();
    const { container } = renderSidebar({
      folders: [
        folder({ key: "subject:no-canvas", name: "没画布科目", rows: [row("s1")] }),
        folder({
          key: "course:ctm",
          name: "CTM",
          today: {
            label: "D5",
            full: "CTM D5",
            topic: "集合",
            busy: false,
            active: false,
            started: false,
            when: "today",
            open: openToday,
          },
          dot: "today",
          rows: [row("ctm1", { lesson: "D5", title: "D5 集合" })],
        }),
        folder({ key: "past-control", name: navStrings.pastControl, rows: [row("p1", { title: "往日一条" })] }),
        folder({ key: "other", name: navStrings.other, rows: [row("o1", { title: "其他一条" })] }),
      ],
      onOpenSubject,
      onPage,
      onPickSession,
    });
    await userEvent.click(screen.getByTitle("没画布科目 · 书籍学习"));
    expect(onOpenSubject).toHaveBeenCalledWith("no-canvas");
    await userEvent.click(screen.getByTitle("CTM · 书籍学习 · D5"));
    expect(openToday).toHaveBeenCalledTimes(1);
    expect(onPage).toHaveBeenCalledWith("session");

    await userEvent.click(container.querySelector(".bear-side-folder[data-key='past-control'] .bear-side-folder-head")!);
    await userEvent.click(screen.getByTitle("往日一条"));
    expect(onPickSession).toHaveBeenCalledWith("p1");
    await userEvent.click(container.querySelector(".bear-side-folder[data-key='other'] .bear-side-folder-head")!);
    await userEvent.click(screen.getByTitle("其他一条"));
    expect(onPickSession).toHaveBeenCalledWith("o1");
  });

  it("没连上科目的课程只有对话时点行开最新一条，没对话也有置顶和移到领域的 ⋯", async () => {
    const onPage = vi.fn();
    const onPickSession = vi.fn();
    renderSidebar({
      folders: [
        folder({ key: "course:chat", name: "只有对话", rows: [row("latest", { title: "最新" }), row("old", { title: "旧" })] }),
        folder({ key: "course:none", name: "什么都没有" }),
      ],
      onPage,
      onPickSession,
    });
    await userEvent.click(screen.getByTitle("只有对话 · 书籍学习"));
    expect(onPage).toHaveBeenCalledWith("session");
    expect(onPickSession).toHaveBeenCalledWith("latest");
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions("什么都没有") }));
    expect(await screen.findByRole("menuitem", { name: navStrings.pin })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: navStrings.moveToArea })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: navStrings.previousChats(0) })).toBeNull();
  });

  it("选中的行在画布、科目资料页、旧对话、总控之间来回切，aria-current 每次最多一个", async () => {
    const chats = [row("old", { title: "旧对话", current: true })];
    const baseFolders = [folder({ key: "subject:discrete", name: "离散数学", rows: chats })];
    const canvases = [canvas("own", { title: "自己" })];
    const first = renderSidebar({
      page: "canvas",
      canvasId: "own",
      folders: baseFolders,
      canvases,
    });
    expect(first.container.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(screen.getByTitle("自己 · 画布笔记").getAttribute("aria-current")).toBe("page");
    first.unmount();

    const second = renderSidebar({ page: "subject", subjectId: "discrete", folders: baseFolders });
    expect(second.container.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(screen.getByTitle("离散数学 · 书籍学习").getAttribute("aria-current")).toBe("page");
    second.unmount();

    const third = renderSidebar({ page: "session", folders: baseFolders });
    expect(third.container.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(screen.getByTitle("离散数学 · 书籍学习").getAttribute("aria-current")).toBe("page");
    third.unmount();

    const noCurrent = [folder({ key: "subject:discrete", name: "离散数学", rows: [row("old", { title: "旧对话" })] })];
    const fourth = renderSidebar({ page: "session", folders: noCurrent, sidebarView: view({ todayActive: true }) });
    expect(fourth.container.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(screen.getByRole("button", { name: navStrings.today }).getAttribute("aria-current")).toBe("page");
  });

  it("选中的行同时有今天有课和待答时两个都显示", () => {
    const { container } = renderSidebar({
      page: "subject",
      subjectId: "discrete",
      folders: [
        folder({
          key: "subject:discrete",
          name: "离散数学",
          dot: "today",
          waiting: true,
          rows: [row("w1", { waiting: true })],
        }),
      ],
    });
    const selected = container.querySelector(".bear-side-row.is-on");
    expect(selected?.querySelector(".bear-side-ask")?.textContent).toBe(askStrings.waitingTag);
    expect(selected?.querySelector(".bear-side-dot")?.getAttribute("aria-label")).toBe("今天有课");
  });

  it("点「待答」打开那条对话，不打开画布", async () => {
    const onOpenCanvas = vi.fn();
    const onPage = vi.fn();
    const onPickSession = vi.fn();
    renderSidebar({
      canvases: [canvas("own", { title: "自己" })],
      folders: [
        folder({
          key: "subject:discrete",
          name: "离散数学",
          waiting: true,
          rows: [row("w1", { title: "等答的", waiting: true })],
        }),
      ],
      onOpenCanvas,
      onPage,
      onPickSession,
    });
    await userEvent.click(screen.getByRole("button", { name: askStrings.waitingDot }));
    expect(onPickSession).toHaveBeenCalledWith("w1");
    expect(onPage).toHaveBeenCalledWith("session");
    expect(onOpenCanvas).not.toHaveBeenCalled();
  });

  it("菜单浮在列表外，打开时下面的行没变；键盘能开、选、关，焦点回来", async () => {
    const onTrashCanvas = vi.fn();
    const canvases = [canvas("a", { title: "甲" }), canvas("b", { title: "乙" })];
    const { container } = renderSidebar({ canvases, onTrashCanvas });
    const before = [...container.querySelectorAll(".bear-side-row")].map((el) => el.getAttribute("data-key"));
    const trigger = screen.getByRole("button", { name: canvasStrings.moreActions("甲") });
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    const menu = await screen.findByRole("menu");
    expect(container.querySelector(".bear-side-main")?.contains(menu)).toBe(false);
    expect([...container.querySelectorAll(".bear-side-row")].map((el) => el.getAttribute("data-key"))).toEqual(before);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(document.activeElement).toBe(trigger);

    await userEvent.keyboard("{Enter}");
    await screen.findByRole("menu");
    const items = screen.getAllByRole("menuitem");
    items[0]!.focus();
    await userEvent.keyboard("{ArrowDown}");
    await waitFor(() => expect(document.activeElement).toBe(items[1]));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(document.activeElement).toBe(trigger);

    await userEvent.keyboard("{Enter}");
    const trash = await screen.findByRole("menuitem", { name: canvasStrings.moveToTrash });
    trash.focus();
    await userEvent.keyboard("{Enter}");
    expect(onTrashCanvas).toHaveBeenCalledWith("a");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it("搜索按名字、按对话标题，搜到的对话能点开，清空后回到原样", async () => {
    const onPickSession = vi.fn();
    renderSidebar({
      folders: [
        folder({
          key: "subject:discrete",
          name: "离散数学",
          rows: [row("e1", { title: "D5 量词", lesson: "D5", topic: "量词" }), row("e2", { title: "D4 逻辑", lesson: "D4", topic: "逻辑" })],
        }),
        folder({ key: "subject:ctm", name: "编程范式", rows: [row("c1", { title: "CTM D1" })] }),
      ],
      canvases: [canvas("own", { title: "代数笔记" })],
      onPickSession,
    });
    await userEvent.click(screen.getByRole("button", { name: navStrings.search }));
    const input = screen.getByPlaceholderText(navStrings.searchPlaceholder);
    await userEvent.type(input, "代数");
    expect(screen.getByTitle("代数笔记 · 画布笔记")).toBeTruthy();
    expect(screen.queryByTitle("离散数学 · 书籍学习")).toBeNull();
    await userEvent.clear(input);
    await userEvent.type(input, "量词");
    expect(screen.getByTitle("离散数学 · 书籍学习")).toBeTruthy();
    expect(screen.queryByTitle("编程范式 · 书籍学习")).toBeNull();
    await userEvent.click(screen.getByTitle("D5 量词"));
    expect(onPickSession).toHaveBeenCalledWith("e1");
    await userEvent.clear(input);
    expect(screen.getByTitle("离散数学 · 书籍学习")).toBeTruthy();
    expect(screen.getByTitle("编程范式 · 书籍学习")).toBeTruthy();
    await userEvent.type(input, "不存在");
    expect(screen.getByText(navStrings.noMatch)).toBeTruthy();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByPlaceholderText(navStrings.searchPlaceholder)).toBeNull();
    expect(screen.getByTitle("代数笔记 · 画布笔记")).toBeTruthy();
  });

  it("收起时置顶块写前两个字，空名字写「…」和 emoji 取对，点了直接打开", async () => {
    const onOpenCanvas = vi.fn();
    const canvases = [
      canvas("a", { title: "" }),
      canvas("b", { title: "😀数学" }),
      ...Array.from({ length: 5 }, (_, index) => canvas(`c${index}`, { title: `画布${index}` })),
    ];
    const layout: SidebarLayout = {
      version: 1,
      pins: canvases.map((item) => `canvas:${item.id}`),
      areas: [],
      loose: [],
    };
    const { container } = renderSidebar({ collapsed: true, canvases, layout, onOpenCanvas });
    const tiles = [...container.querySelectorAll<HTMLButtonElement>(".bear-side-tile")];
    expect(tiles).toHaveLength(7);
    expect(tiles[0]?.textContent).toBe("没有");
    expect(tiles[0]?.getAttribute("aria-label")).toBe(canvasStrings.untitled);
    expect(tiles[1]?.textContent).toBe("😀数");
    expect(tiles[1]?.getAttribute("aria-label")).toBe("😀数学");
    await userEvent.click(tiles[1]!);
    expect(onOpenCanvas).toHaveBeenCalledWith("b");
  });

  it("顺序按文件固定：点开、改画布时间、今天有课变了都不改顺序，窄栏未归类块里也按这个顺序", async () => {
    const keys = ["c", "a", "b", "e", "d", "g", "f"];
    const layout: SidebarLayout = {
      version: 1,
      pins: [],
      areas: [],
      loose: ["canvas:c", "subject:math", ...keys.filter((key) => key !== "c").map((key) => `canvas:${key}`)],
    };
    const canvases = (stamp: string): CanvasListItem[] =>
      keys.map((key) => canvas(key, { title: key.toUpperCase(), created: `2026-12-0${keys.indexOf(key) + 1}T00:00:00.000Z`, updated: stamp, worked: stamp }));
    const folders = (dot: "none" | "today"): Folder[] => [
      folder({ key: "subject:math", name: "数学", dot }),
    ];
    const onOpenCanvas = vi.fn();
    const onPickSession = vi.fn();
    const element = (cans: CanvasListItem[], folds: Folder[], collapsed = false): ReactElement => (
      <BearSidebar
        view={view()}
        page="session"
        onPage={vi.fn()}
        collapsed={collapsed}
        onToggle={vi.fn()}
        onOpenTool={vi.fn() as never}
        tiles={[]}
        folders={folds}
        createSubject={createSubjectApi()}
        onPickSession={onPickSession}
        canvases={cans}
        layout={layout}
        canvasId={null}
        onOpenCanvas={onOpenCanvas}
      />
    );
    const { container, rerender } = render(element(canvases("2026-12-20T09:00:00.000Z"), folders("none")));
    const rowKeys = (): (string | null)[] =>
      [...container.querySelectorAll(".bear-side-row")].map((el) => el.getAttribute("data-key"));
    const expected = ["canvas:c", "subject:math", ...keys.filter((key) => key !== "c").map((key) => `canvas:${key}`)];
    expect(rowKeys()).toEqual(expected);
    await userEvent.click(screen.getByTitle("A · 画布笔记"));
    expect(onOpenCanvas).toHaveBeenCalledWith("a");
    expect(rowKeys()).toEqual(expected);
    rerender(element(canvases("2027-01-01T12:00:00.000Z"), folders("today")));
    expect(rowKeys()).toEqual(expected);

    const narrow = render(element(canvases("2026-12-20T09:00:00.000Z"), folders("none"), true));
    const tiles = [...narrow.container.querySelectorAll<HTMLButtonElement>(".bear-side-tile")];
    expect(tiles).toHaveLength(1);
    expect(tiles[0]?.textContent).toBe("…");
    expect(tiles[0]?.getAttribute("aria-label")).toBe("未归类，8 项");
    await userEvent.click(tiles[0]!);
    const dialog = await screen.findByRole("dialog", { name: "未归类" });
    expect([...dialog.querySelectorAll(".bear-side-row")].map((node) => node.getAttribute("data-key"))).toEqual(expected);
  });

  it("收起时领域块显示今天有课的蓝点和待答点，选中带描边不带 aria-current", () => {
    const layout: SidebarLayout = {
      version: 1,
      pins: [],
      areas: [{ id: "math", name: "离散数学", items: ["subject:discrete"] }],
      loose: [],
    };
    const { container } = renderSidebar({
      collapsed: true,
      page: "subject",
      subjectId: "discrete",
      layout,
      folders: [
        folder({
          key: "subject:discrete",
          name: "离散数学",
          dot: "today",
          waiting: true,
          rows: [row("w1", { waiting: true })],
        }),
      ],
    });
    const tile = container.querySelector<HTMLButtonElement>(".bear-side-tile")!;
    expect(tile.classList.contains("is-on")).toBe(true);
    expect(tile.getAttribute("aria-current")).toBeNull();
    expect(tile.getAttribute("aria-label")).toBe("离散数学，1 项 · 今天有课 · 待答");
    expect(tile.querySelector(".bear-side-tile-dot")).not.toBeNull();
    expect(tile.querySelector(".bear-side-tile-ask")?.getAttribute("aria-label")).toBe(askStrings.waitingDot);
  });

  it("十几项时行高 34，全部列出，不出现更多 N 张", () => {
    const canvases = Array.from({ length: 15 }, (_, index) => canvas(`c${index}`, { title: `画布 ${index + 1}` }));
    const { container } = renderSidebar({ canvases });
    expect(container.querySelectorAll(".bear-side-row")).toHaveLength(15);
    expect(container.textContent).not.toContain("更多");
    const css = readBearCss();
    const head = '[data-skin="bear"] .bear-side-row {';
    const start = css.indexOf(head);
    expect(start).toBeGreaterThan(-1);
    const body = css.slice(start + head.length, css.indexOf("}", start));
    expect(body).toMatch(/height:\s*34px/);
  });
});

describe("侧栏一个列表样式", () => {
  const CSS = readBearCss();
  const BASE = readBearBaseCss();
  const body = (selector: string): string => {
    const head = `${selector} {`;
    const start = CSS.indexOf(head);
    expect(start, selector).toBeGreaterThan(-1);
    return CSS.slice(start + head.length, CSS.indexOf("}", start));
  };

  function luminance(hex: string): number {
    const raw = hex.replace("#", "");
    const parts = [0, 2, 4].map((index) => parseInt(raw.slice(index, index + 2), 16) / 255);
    const [r, g, b] = parts.map((value) =>
      value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4),
    );
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  }
  function contrast(left: string, right: string): number {
    const a = luminance(left);
    const b = luminance(right);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }

  it("两种底块、选中、悬停都用变量，深浅各有一份", () => {
    expect(body('[data-skin="bear"] .bear-side-row')).toContain("height:34px");
    expect(body('[data-skin="bear"] .bear-side-row-icon')).toContain("width:26px");
    expect(body('[data-skin="bear"] .bear-side-row-icon')).toContain("height:26px");
    expect(body('[data-skin="bear"] .bear-side-row-icon')).toContain("border-radius:7px");
    expect(body('[data-skin="bear"] .bear-side-row-icon')).toContain("background:var(--gray-4)");
    expect(body('[data-skin="bear"] .bear-side-row-icon')).toContain("border:1px solid var(--rule)");
    expect(body('[data-skin="bear"] .bear-side-row-icon')).toContain("color:var(--ink)");
    const bookIcon = body('[data-skin="bear"] .bear-side-row[data-type="book"] .bear-side-row-icon');
    expect(bookIcon).toContain("background:var(--accent-3)");
    expect(bookIcon).toContain("color:var(--accent-11)");
    expect(body('[data-skin="bear"] .bear-side-row:hover')).toContain("background:var(--side-row-hover)");
    expect(body('[data-skin="bear"] .bear-side-row.is-on, [data-skin="bear"] .bear-side-row.is-on:hover')).toContain(
      "background:var(--side-row-on)",
    );
    expect(body('[data-skin="bear"] .bear-side-row.is-on, [data-skin="bear"] .bear-side-row.is-on:hover')).toContain(
      "box-shadow:var(--shadow-1)",
    );
    expect(body('[data-skin="bear"] .bear-side-row-ago, [data-skin="bear"] .bear-side-row-broken')).toContain(
      "pointer-events:none",
    );
    expect(body('[data-skin="bear"] .bear-side-tile.is-on')).toContain("outline:2px solid var(--ink)");
    expect(body('[data-skin="bear"] .bear-side-chat-menu')).toContain("max-height:360px");
    expect(body('[data-skin="bear"] .bear-side-chat-menu')).toContain("overflow-y:auto");
    const light = BASE.slice(BASE.indexOf('[data-skin="bear"] {'), BASE.indexOf("/* Dark"));
    const dark = BASE.slice(BASE.indexOf("@media (prefers-color-scheme: dark)"));
    for (const token of ["--side-row-hover:", "--side-row-on:", "--gray-4:", "--accent-3:", "--card:", "--shadow-1:"]) {
      expect(light).toContain(token);
      expect(dark).toContain(token);
    }
  });

  it("深浅两种外观下选中底色和侧栏底、悬停底都不同，深色对比不低于 1.35", () => {
    const token = (block: string, name: string): string => {
      const match = new RegExp(`${name}:\\s*([^;]+);`).exec(block);
      if (match === null) throw new Error(`missing ${name}`);
      return match[1]!.trim();
    };
    const light = BASE.slice(BASE.indexOf('[data-skin="bear"] {'), BASE.indexOf("/* Dark"));
    const dark = BASE.slice(BASE.indexOf("@media (prefers-color-scheme: dark)"));
    for (const block of [light, dark]) {
      const selected = token(block, "--side-row-on");
      const shell = token(block, "--shell-bg");
      const hover = token(block, "--side-row-hover");
      expect(selected).not.toBe(shell);
      expect(selected).not.toBe(hover);
      expect(hover).not.toBe(shell);
    }
    const darkSelected = token(dark, "--side-row-on");
    const darkShell = token(dark, "--shell-bg");
    expect(contrast(darkSelected, darkShell)).toBeGreaterThanOrEqual(1.35);
  });

  it("文字对底色对比度够 4.5", () => {
    const pairs: [string, string][] = [
      ["#1f2124", "#e0e0dd"],
      ["#63635f", "#e0e0dd"],
      ["#1f2124", "#ffffff"],
      ["#63635f", "#ffffff"],
      ["#1f2124", "#e8e8e7"],
      ["#0a65a0", "#e9f4fe"],
      ["#ededeb", "#262625"],
      ["#a9a9a3", "#262625"],
      ["#ededeb", "#1c1c1b"],
      ["#a9a9a3", "#1c1c1b"],
      ["#6cc3ff", "#0f2a3d"],
    ];
    for (const [fg, bg] of pairs) {
      expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(strings.panel.tileNoCycle).toBeTruthy();
  });
});
