import "./test-element-animate.js";
import { useState, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BearSidebar } from "./sidebar.js";
import { readBearCss } from "./read-bear-css.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { Folder, FolderRow } from "../../core/nav/folders.js";
import type { CustomFoldersApi } from "../../core/nav/use-custom-folders.js";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import type { PanelTile } from "../../core/board/panel.js";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import { CANVAS_TYPES } from "@shared/canvas-types.js";
import { navStrings } from "../../core/nav/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { strings } from "../../core/strings.js";
import { trashStrings } from "../../core/nav/trash-strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CSS = readBearCss();

function cssRule(selector: string): string {
  const head = `${selector} {`;
  const start = CSS.indexOf(head);
  expect(start, `no rule for ${head}`).toBeGreaterThan(-1);
  const bodyStart = start + head.length;
  const end = CSS.indexOf("}", bodyStart);
  expect(end, `rule ${head} has no closing brace`).toBeGreaterThan(-1);
  return CSS.slice(bodyStart, end);
}

function decl(body: string, property: string): string | null {
  const match = body.match(new RegExp(`${property}:\\s*([^;]+);`));
  return match?.[1]?.trim() ?? null;
}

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

function lessonRow(overrides: Partial<FolderRow> & { file: string; title: string }): FolderRow {
  return {
    time: "09:00",
    current: false,
    lesson: null,
    date: "11-16",
    day: "2026-11-16",
    topic: "",
    busy: false,
    ...overrides,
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

function customApi(overrides: Partial<CustomFoldersApi> = {}): CustomFoldersApi {
  return { folders: [], rename: vi.fn(), remove: vi.fn(), move: vi.fn(), ...overrides };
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
  onPage = vi.fn(),
  onOpenTool = vi.fn(),
  collapsed = false,
  sidebarView = view(),
  tiles = [] as PanelTile[],
  folders = [] as Folder[],
  canvases = [] as CanvasListItem[],
  api = customApi(),
  createSubject = createSubjectApi(),
  onPickSession = vi.fn(),
  onOpenSubject = vi.fn(),
  onOpenSubjectPage = vi.fn(),
  subjectId = null as string | null,
  canvasId = null as string | null,
  onOpenCanvas = vi.fn(),
  onCreateCanvas = vi.fn(),
  onRenameCanvas = vi.fn(),
  onTrashCanvas = vi.fn(),
  onChangeCanvasType = vi.fn(),
  trashCount = 0,
}: {
  page?: NavPage;
  onPage?: (page: NavPage) => void;
  onOpenTool?: (tool: string) => void;
  collapsed?: boolean;
  sidebarView?: SidebarView;
  tiles?: PanelTile[];
  folders?: Folder[];
  canvases?: CanvasListItem[];
  api?: CustomFoldersApi;
  createSubject?: CreateSubjectApi;
  onPickSession?: (file: string) => void;
  onOpenSubject?: (id: string) => void;
  onOpenSubjectPage?: (id: string) => void;
  subjectId?: string | null;
  canvasId?: string | null;
  onOpenCanvas?: (id: string) => void;
  onCreateCanvas?: (type?: string) => void;
  onRenameCanvas?: (id: string, title: string) => void;
  onTrashCanvas?: (id: string) => void;
  onChangeCanvasType?: (id: string, type: string) => void;
  trashCount?: number;
} = {}) {
  return render(
    <BearSidebar
      view={sidebarView}
      page={page}
      onPage={onPage}
      collapsed={collapsed}
      onToggle={vi.fn()}
      onOpenTool={onOpenTool as never}
      tiles={tiles}
      folders={folders}
      customApi={api}
      createSubject={createSubject}
      onPickSession={onPickSession}
      onOpenSubject={onOpenSubject}
      onOpenSubjectPage={onOpenSubjectPage}
      subjectId={subjectId}
      canvases={canvases}
      canvasId={canvasId}
      onOpenCanvas={onOpenCanvas}
      onCreateCanvas={onCreateCanvas}
      onRenameCanvas={onRenameCanvas}
      onTrashCanvas={onTrashCanvas}
      onChangeCanvasType={onChangeCanvasType}
      trashCount={trashCount}
    />,
  );
}

async function openBookInput(): Promise<HTMLElement> {
  await userEvent.click(screen.getByRole("button", { name: navStrings.create }));
  await userEvent.click(screen.getByRole("menuitem", { name: new RegExp(CANVAS_TYPES[1]!.name) }));
  return screen.getByPlaceholderText(navStrings.subjectPlaceholder);
}

describe("BearSidebar", () => {
  it("渲染学根头像", () => {
    const { container } = renderSidebar();
    expect(container.querySelector(".bear-side-logo")).not.toBeNull();
  });

  it("没有「领域」页面入口", () => {
    renderSidebar();
    expect(screen.queryByTitle("领域")).toBeNull();
  });

  it("导航项顺序是总控、计划本、地图、书房、每日必做", () => {
    const { container } = renderSidebar();
    const labels = [...container.querySelectorAll(".bear-side-rail .bear-side-rail-item")]
      .map((item) => item.getAttribute("aria-label") ?? "")
      .filter((text) => ([navStrings.today, navStrings.planbook, navStrings.map, navStrings.shelf, navStrings.routine] as readonly string[]).includes(text));
    expect(labels).toEqual([navStrings.today, navStrings.planbook, navStrings.map, navStrings.shelf, navStrings.routine]);
  });

  it("点「地图」切到地图页", async () => {
    const onPage = vi.fn();
    renderSidebar({ onPage });
    await userEvent.click(screen.getByRole("button", { name: navStrings.map }));
    expect(onPage).toHaveBeenCalledWith("map");
  });

  it("书房走页面切换，不再调 onOpenTool；技能与设置仍是弹框", async () => {
    const onPage = vi.fn();
    const onOpenTool = vi.fn();
    renderSidebar({ onPage, onOpenTool });
    await userEvent.click(screen.getByRole("button", { name: navStrings.shelf }));
    expect(onPage).toHaveBeenCalledWith("shelf");
    expect(onOpenTool).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: navStrings.planbook }));
    expect(onPage).toHaveBeenCalledWith("planbook");
    await userEvent.click(screen.getByRole("button", { name: navStrings.routine }));
    expect(onPage).toHaveBeenCalledWith("routine");
    await userEvent.click(screen.getByRole("button", { name: navStrings.skills }));
    expect(onOpenTool).toHaveBeenCalledWith("skills");
  });

  it("page=shelf 时「书房」是当前页，「今天」不是", () => {
    renderSidebar({ page: "shelf", sidebarView: view({ todayActive: true }) });
    expect(screen.getByRole("button", { name: navStrings.shelf }).classList.contains("is-on")).toBe(true);
    expect(screen.getByRole("button", { name: navStrings.today }).classList.contains("is-on")).toBe(false);
  });

  it("收起时只剩图标，没有文字和分组", () => {
    const { container } = renderSidebar({
      collapsed: true,
      sidebarView: view({ courses: [{ key: "course:epp", label: "EPP", active: false, busy: false, open: vi.fn() }] }),
      folders: [folder({ rows: [lessonRow({ file: "e1", title: "D5 集合" })] })],
    });
    expect(container.querySelectorAll(".bear-side-text")).toHaveLength(0);
    expect(container.querySelector(".bear-side-head")).toBeNull();
    expect(container.querySelector(".bear-side-folder")).toBeNull();
    for (const button of container.querySelectorAll<HTMLButtonElement>(".bear-side-rail .bear-side-item")) {
      expect(button.getAttribute("title")).toBeNull();
      expect(button.getAttribute("aria-label")).not.toBeNull();
    }
  });

  it("今天激活时带 is-on 与 aria-current", () => {
    renderSidebar({ sidebarView: view({ todayActive: true }) });
    const today = screen.getByRole("button", { name: navStrings.today });
    expect(today.classList.contains("is-on")).toBe(true);
    expect(today.getAttribute("aria-current")).toBe("page");
  });

  it("五个导航项和设置里各有一个线条 svg，不再用字符图标", () => {
    renderSidebar();
    for (const title of [navStrings.today, navStrings.planbook, navStrings.map, navStrings.shelf, navStrings.routine, navStrings.skills]) {
      const item = screen.getByRole("button", { name: title });
      expect(item.querySelector("svg"), `${title} 缺 svg`).not.toBeNull();
      for (const glyph of "◉▦❒▤⚙") expect(item.textContent, `${title} 仍有 ${glyph}`).not.toContain(glyph);
    }
  });

  it("侧栏没有「卡片」页，也没有 Anki 字样", () => {
    const { container } = renderSidebar();
    expect(container.textContent).not.toContain("卡片");
    expect(container.textContent).not.toContain("Anki");
  });
});

describe("BearSidebar 一个列表标题和新建", () => {
  it("画布标题只有一个，右边一个「＋」打开菜单两项带说明", async () => {
    const { container } = renderSidebar();
    expect(container.querySelectorAll(".bear-side-head-title")).toHaveLength(1);
    expect(container.querySelector(".bear-side-head-title")?.textContent).toBe(canvasStrings.groupTitle);
    expect(screen.getAllByRole("button", { name: navStrings.create })).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: navStrings.create }));
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual(
      CANVAS_TYPES.map((info) => `${info.name}${info.description}`),
    );
  });

  it("「＋」输入名字回车调新建科目，不多出 custom: 文件夹", async () => {
    const api = customApi();
    const createSubject = createSubjectApi();
    const { container } = renderSidebar({ api, createSubject });
    const input = await openBookInput();
    await userEvent.type(input, "操作系统{Enter}");
    expect(createSubject.create).toHaveBeenCalledWith("操作系统");
    expect(screen.queryByPlaceholderText(navStrings.subjectPlaceholder)).toBeNull();
    expect(container.querySelector('.bear-side-folder[data-key^="custom:"]')).toBeNull();
  });

  it("新建科目失败时输入框和名字留着，下面写原因，Esc 取消", async () => {
    const createSubject = createSubjectApi({ create: vi.fn().mockResolvedValue(false), error: "科目名里不能有 [、] 或 |" });
    renderSidebar({ createSubject });
    const input = await openBookInput();
    await userEvent.type(input, "操作系统{Enter}");
    expect(createSubject.create).toHaveBeenCalledWith("操作系统");
    expect(screen.getByPlaceholderText(navStrings.subjectPlaceholder)).toBeTruthy();
    expect((screen.getByPlaceholderText(navStrings.subjectPlaceholder) as HTMLInputElement).value).toBe("操作系统");
    expect(screen.getByRole("alert").textContent).toContain("没建成：科目名里不能有 [、] 或 |");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByPlaceholderText(navStrings.subjectPlaceholder)).toBeNull();
  });

  it("侧栏输入框空着失去焦点就收起，有字时不收；正在建时只读不 disabled", async () => {
    renderSidebar();
    const emptyInput = await openBookInput();
    fireEvent.blur(emptyInput);
    expect(screen.queryByPlaceholderText(navStrings.subjectPlaceholder)).toBeNull();
    const filled = await openBookInput();
    await userEvent.type(filled, "操作系统");
    fireEvent.blur(filled);
    expect(screen.getByPlaceholderText(navStrings.subjectPlaceholder)).toBeTruthy();
    cleanup();
    const busy = renderSidebar({ createSubject: createSubjectApi({ busy: true }) });
    const input = await openBookInput();
    expect(input.getAttribute("readonly")).not.toBeNull();
    expect(input.hasAttribute("disabled")).toBe(false);
    expect(busy.container).toBeTruthy();
  });
});

describe("BearSidebar 科目、课程和文件夹", () => {
  it("科目一行，点名字打开这科，不展开；当前科目带 is-on 与 aria-current", async () => {
    const onOpenSubject = vi.fn();
    const subject = folder({ rows: [lessonRow({ file: "e1", title: "D5 集合" })] });
    renderSidebar({ folders: [subject], onOpenSubject, subjectId: "discrete", page: "subject" });
    const name = screen.getByTitle("离散数学 · 书籍学习");
    expect(name.getAttribute("aria-current")).toBe("page");
    expect(name.closest(".bear-side-row")?.classList.contains("is-on")).toBe(true);
    await userEvent.click(name);
    expect(onOpenSubject).toHaveBeenCalledWith("discrete");
    expect(screen.queryByTitle("D5 集合")).toBeNull();
  });

  it("科目一行不画箭头，也没有开课、接着上课、接着学", () => {
    const folders = [
      folder({ key: "subject:a", name: "甲", rows: [lessonRow({ file: "e1", title: "D5 量词" })] }),
      folder({
        key: "subject:b",
        name: "乙",
        rows: [lessonRow({ file: "e2", title: "D4 逻辑" })],
        today: { label: "D5", full: "乙 D5", topic: "", busy: false, active: false, started: false, when: "today", open: vi.fn() },
      }),
    ];
    const { container } = renderSidebar({ folders });
    expect(container.querySelectorAll(".bear-side-caret-btn")).toHaveLength(0);
    expect(container.textContent).not.toContain(navStrings.startLesson);
    expect(container.textContent).not.toContain(navStrings.continueLesson);
    expect(container.textContent).not.toContain(navStrings.continueLearning);
    expect(container.querySelector(".bear-side-today")).toBeNull();
  });

  it("没连上科目的课程行点了按今天那节课打开；在学行打开画布不切会话", async () => {
    const openToday = vi.fn();
    const openLearning = vi.fn();
    const onPage = vi.fn();
    renderSidebar({
      onPage,
      folders: [
        folder({
          key: "course:ctm",
          name: "CTM",
          dot: "today",
          today: { label: "D5", full: "离散 D5", topic: "集合", busy: false, active: false, started: false, when: "today", open: openToday },
          rows: [lessonRow({ file: "c1", title: "D5 集合", lesson: "D5", topic: "集合" })],
        }),
        folder({
          key: "course:learn",
          name: "在学课",
          today: { label: "D9", full: "离散 D9", topic: "强归纳", busy: false, active: false, started: true, when: "learning", date: null, open: openLearning },
          rows: [lessonRow({ file: "l1", title: "D9 强归纳", lesson: "D9" })],
        }),
      ],
    });
    await userEvent.click(screen.getByTitle("CTM · 书籍学习 · D5"));
    expect(openToday).toHaveBeenCalledTimes(1);
    expect(onPage).toHaveBeenCalledWith("session");
    await userEvent.click(screen.getByTitle("在学课 · 书籍学习 · D9"));
    expect(openLearning).toHaveBeenCalledTimes(1);
    expect(onPage).toHaveBeenCalledTimes(1);
  });

  it("今天在忙的课程行带呼吸点", () => {
    const { container } = renderSidebar({
      folders: [
        folder({
          key: "course:ctm",
          name: "CTM",
          today: { label: "D5", full: "离散 D5", topic: "", busy: true, active: false, started: false, when: "today", open: vi.fn() },
          dot: "today",
        }),
      ],
    });
    const pulse = container.querySelector(".bear-side-row .bear-side-pulse");
    expect(pulse?.getAttribute("aria-label")).toBe(navStrings.busy);
  });

  it("菜单里的课程对话写课次、日期、主题，书的对话前有书本图标，回答中带呼吸点", async () => {
    const subject = folder({
      key: "course:ctm",
      name: "CTM",
      rows: [
        lessonRow({ file: "e1", title: "D3 11-17 声明性与递归", lesson: "D3", date: "11-17", topic: "声明性与递归", busy: true }),
        lessonRow({ file: "e2", title: "D2 11-16 命题", lesson: "D2", date: "11-16", topic: "命题" }),
        lessonRow({ file: "b1", title: "Epp", book: true }),
      ],
    });
    renderSidebar({ folders: [subject] });
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions("CTM") }));
    await userEvent.click(screen.getByRole("menuitem", { name: navStrings.previousChats(3) }));
    await screen.findByRole("menuitem", { name: /Epp/ });
    const menu = document.querySelector(".bear-side-chat-menu");
    if (menu === null) throw new Error("no chat menu");
    expect(menu.querySelector(".bear-side-lesson")?.textContent).toBe("D3");
    expect(menu.querySelector(".bear-side-date")?.textContent).toBe("11-17");
    expect(menu.querySelector(".bear-side-topic")?.textContent).toBe("声明性与递归");
    expect(menu.querySelector(".bear-side-bookicon svg")).not.toBeNull();
    const book = screen.getByRole("menuitem", { name: /Epp/ });
    expect(book.querySelector(".bear-side-date")?.textContent).toBe("11-16");
    const pulses = menu.querySelectorAll(".bear-side-pulse");
    expect(pulses).toHaveLength(1);
    expect(pulses[0]?.getAttribute("aria-label")).toBe(navStrings.busy);
  });

  it("「其他」和「往日总控」点名字仍是展开，点会话行切到会话页并按文件打开", async () => {
    const onPage = vi.fn();
    const onPickSession = vi.fn();
    renderSidebar({
      onPage,
      onPickSession,
      folders: [
        folder({ key: "other", name: navStrings.other, rows: [lessonRow({ file: "o1", title: "随手一问" })] }),
        folder({ key: "past-control", name: navStrings.pastControl, rows: [lessonRow({ file: "p1", title: "往日简报" })] }),
      ],
    });
    expect(screen.queryByTitle("随手一问")).toBeNull();
    await userEvent.click(screen.getByTitle(navStrings.other));
    expect(screen.getByTitle("随手一问")).toBeTruthy();
    await userEvent.click(screen.getByTitle("随手一问"));
    expect(onPage).toHaveBeenCalledWith("session");
    expect(onPickSession).toHaveBeenCalledWith("o1");
    await userEvent.click(screen.getByTitle(navStrings.other));
    expect(screen.queryByTitle("随手一问")).toBeNull();
    await userEvent.click(screen.getByTitle(navStrings.pastControl));
    expect(screen.getByTitle("往日简报")).toBeTruthy();
  });

  it("自建文件夹点名字仍是展开", async () => {
    const onOpenSubject = vi.fn();
    const mine = folder({ key: "custom:f1", name: "考研", custom: true, rows: [lessonRow({ file: "e1", title: "D5 集合" })] });
    renderSidebar({ folders: [mine], onOpenSubject });
    await userEvent.click(screen.getByTitle("考研"));
    expect(screen.getByTitle("D5 集合")).toBeTruthy();
    expect(onOpenSubject).not.toHaveBeenCalled();
  });

  it("自建文件夹默认只列 3 条历史，多了显示「更早 N 个」，点开后可收起", async () => {
    const rows = Array.from({ length: 5 }, (_, index) => lessonRow({ file: `e${index}`, title: `会话 ${index + 1}` }));
    renderSidebar({ folders: [folder({ key: "custom:f1", name: "考研", custom: true, rows })] });
    await userEvent.click(screen.getByTitle("考研"));
    expect(screen.getByTitle("会话 3")).toBeTruthy();
    expect(screen.queryByTitle("会话 4")).toBeNull();
    expect(screen.getByText(navStrings.older(2))).toBeTruthy();
    await userEvent.click(screen.getByText(navStrings.older(2)));
    expect(screen.getByTitle("会话 5")).toBeTruthy();
    expect(screen.getByText(navStrings.less)).toBeTruthy();
    await userEvent.click(screen.getByText(navStrings.less));
    expect(screen.queryByTitle("会话 4")).toBeNull();
  });

  it("不再出现「在 X 里问」", () => {
    const { container } = renderSidebar({ folders: [folder({ rows: [lessonRow({ file: "e1", title: "D5 集合" })] })] });
    expect(container.textContent).not.toContain("里问");
  });

  it("自建文件夹里的今天行显示「今天」、课次主题和动作词；没课时不显示「今天」", async () => {
    const open = vi.fn();
    const { container } = renderSidebar({
      folders: [
        folder({
          key: "custom:f1",
          name: "考研",
          custom: true,
          todayRows: [
            { label: "D5", full: "离散 D5", topic: "集合", busy: false, active: false, started: false, when: "today", open },
          ],
        }),
      ],
    });
    await userEvent.click(screen.getByTitle("考研"));
    const today = container.querySelector(".bear-side-today");
    expect(today?.querySelector(".bear-side-when")?.textContent).toBe(navStrings.todayRow);
    expect(today?.querySelector(".bear-side-topic.is-today")?.textContent).toBe("D5 集合");
    expect(today?.textContent).toContain(navStrings.startLesson);
    cleanup();
    const none = renderSidebar({
      folders: [
        folder({
          key: "custom:f1",
          name: "考研",
          custom: true,
          todayRows: [
            { label: "", full: "离散", topic: "", busy: false, active: false, started: false, when: "today", open: vi.fn() },
          ],
        }),
      ],
    });
    await userEvent.click(none.getByTitle("考研"));
    const solo = none.container.querySelector(".bear-side-today");
    expect(solo?.querySelector(".bear-side-when")).toBeNull();
    expect(solo?.querySelector(".bear-side-go-solo")).not.toBeNull();
  });

  it("今天行回答中时显示忙碌和呼吸点", async () => {
    const { container } = renderSidebar({
      folders: [
        folder({
          key: "custom:f1",
          name: "考研",
          custom: true,
          todayRows: [
            { label: "D5", full: "离散 D5", topic: "", busy: true, active: false, started: false, when: "today", open: vi.fn() },
          ],
        }),
      ],
    });
    await userEvent.click(screen.getByTitle("考研"));
    const today = container.querySelector(".bear-side-today");
    expect(today?.textContent).toContain(navStrings.busy);
    expect(today?.querySelector(".bear-side-pulse")?.getAttribute("aria-label")).toBe(navStrings.busy);
  });

  it("今天上过的课显示「接着上课」", async () => {
    renderSidebar({
      folders: [
        folder({
          key: "custom:f1",
          name: "考研",
          custom: true,
          todayRows: [
            { label: "", full: "离散", topic: "", busy: false, active: false, started: true, when: "today", open: vi.fn() },
          ],
        }),
      ],
    });
    await userEvent.click(screen.getByTitle("考研"));
    expect(screen.getByText(navStrings.continueLesson)).toBeTruthy();
  });

  it("拖放会话进自建文件夹调 move(file, id)", async () => {
    const api = customApi();
    const mine = folder({ key: "custom:f1", name: "考研", custom: true, rows: [lessonRow({ file: "e1", title: "D5 集合", current: true })] });
    const { container } = renderSidebar({ api, folders: [mine] });
    const row = screen.getByTitle("D5 集合");
    const target = container.querySelector('.bear-side-folder[data-key="custom:f1"]');
    if (target === null) throw new Error("missing custom folder");
    const store = new Map<string, string>();
    const dataTransfer = {
      setData: (key: string, value: string) => store.set(key, value),
      getData: (key: string) => store.get(key) ?? "",
    };
    fireEvent.dragStart(row, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });
    expect(api.move).toHaveBeenCalledWith("e1", "f1");
  });

  it("拖一条自建文件夹里的会话到列表项上移出自建文件夹", async () => {
    const api = customApi();
    const mine = folder({ key: "custom:f1", name: "考研", custom: true, rows: [lessonRow({ file: "e1", title: "D5 集合", current: true })] });
    const subject = folder({ rows: [lessonRow({ file: "e2", title: "D4 逻辑" })] });
    renderSidebar({ api, folders: [subject, mine] });
    const row = screen.getByTitle("D5 集合");
    const target = screen.getByTitle("离散数学 · 书籍学习");
    const dataTransfer = { setData: vi.fn(), getData: () => "e1" };
    fireEvent.dragStart(row, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });
    expect(api.move).toHaveBeenCalledWith("e1", null);
  });
});

describe("BearSidebar 角标与周期", () => {
  const tiles: PanelTile[] = [
    { key: "cycle", value: "C1 · 第 2 周", sub: "预计 12-29 收尾", warn: false },
    { key: "today", value: "0 / 4 项", sub: "", warn: false },
    { key: "week", value: "3 / 17 项", sub: "", warn: false },
    { key: "shelf", value: "3 本在读", sub: "", warn: false },
    { key: "routine", value: "1/2", sub: "每日必做", warn: false },
    { key: "cards", value: "全部已同步", sub: "", warn: false },
  ];

  it("今天 / 计划本 / 书房 / 每日必做各有角标，文字与面板一致", () => {
    const { container } = renderSidebar({ tiles });
    const labels = [...container.querySelectorAll(".bear-side-rail .bear-side-rail-item")].map((el) => el.getAttribute("aria-label"));
    expect(labels).toEqual(["总控 · 0 / 4 项", "计划本 · 本周 3 / 17 项", "地图", "书房 · 3 本在读", "每日必做 · 1/2", "技能与设置"]);
  });

  it("warn 的角标带 data-warn", () => {
    const { container } = renderSidebar({ tiles: [{ key: "shelf", value: "3 本在读", sub: "", warn: true }] });
    const shelf = screen.getByRole("button", { name: "书房 · 3 本在读" });
    expect(shelf.querySelector('.bear-side-rail-dot[data-warn="true"]')).not.toBeNull();
    expect(container.querySelector(".bear-side-badge")).toBeNull();
  });

  it("底部有一行周期进度", () => {
    const { container } = renderSidebar({ tiles });
    const cycle = container.querySelector(".bear-side-cycle");
    expect(cycle?.textContent).toContain("C1 · 第 2 周");
    expect(cycle?.textContent).toContain("预计 12-29 收尾");
  });

  it("没有周期时底部不画周期那一行，读取中也不画空行", () => {
    const noCycle = renderSidebar({ tiles: [{ key: "cycle", value: strings.panel.tileNoCycle, sub: "", warn: false }] });
    expect(noCycle.container.querySelector(".bear-side-cycle")).toBeNull();
    cleanup();
    const loading = renderSidebar({ tiles: [{ key: "cycle", value: "", sub: "", warn: false }] });
    expect(loading.container.querySelector(".bear-side-cycle")).toBeNull();
  });

  it("没有周期时「总控」能点", async () => {
    const onToday = vi.fn();
    renderSidebar({ sidebarView: view({ onToday }), tiles: [{ key: "cycle", value: "", sub: "", warn: false }] });
    const today = screen.getByRole("button", { name: navStrings.today });
    expect(today.hasAttribute("disabled")).toBe(false);
    await userEvent.click(today);
    expect(onToday).toHaveBeenCalledTimes(1);
  });

  it("收起时没有角标和周期", () => {
    const { container } = renderSidebar({ collapsed: true, tiles });
    expect(container.querySelector(".bear-side-badge")).toBeNull();
    expect(container.querySelector(".bear-side-cycle")).toBeNull();
  });
});

describe("BearSidebar 滚动提示", () => {
  let frames: { id: number; callback: FrameRequestCallback }[] = [];
  let nextId = 1;

  function flushFrames(): void {
    const due = frames;
    frames = [];
    act(() => {
      for (const frame of due) frame.callback(0);
    });
  }

  beforeEach(() => {
    frames = [];
    nextId = 1;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      const id = nextId++;
      frames.push({ id, callback });
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => {
      frames = frames.filter((frame) => frame.id !== id);
    });
  });

  function setScroll(el: Element, { scrollHeight, clientHeight, scrollTop }: { scrollHeight: number; clientHeight: number; scrollTop: number }): void {
    Object.defineProperty(el, "scrollHeight", { configurable: true, value: scrollHeight });
    Object.defineProperty(el, "clientHeight", { configurable: true, value: clientHeight });
    Object.defineProperty(el, "scrollTop", { configurable: true, value: scrollTop });
  }

  function sidebarElement(folders: Folder[]): ReturnType<typeof BearSidebar> {
    return (
      <BearSidebar
        view={view()}
        page="session"
        onPage={vi.fn()}
        collapsed={false}
        onToggle={vi.fn()}
        onOpenTool={vi.fn()}
        tiles={[]}
        folders={folders}
        customApi={customApi()}
        createSubject={createSubjectApi()}
        onPickSession={vi.fn()}
        onOpenSubject={vi.fn()}
        subjectId={null}
        trashCount={0}
      />
    );
  }

  it("还能往下滚时给滚动区加 data-more，到底后去掉", () => {
    const { container } = renderSidebar();
    const main = container.querySelector(".bear-side-main");
    expect(main).not.toBeNull();
    if (main === null) return;
    setScroll(main, { scrollHeight: 500, clientHeight: 300, scrollTop: 0 });
    fireEvent.scroll(main);
    flushFrames();
    expect(main.getAttribute("data-more")).toBe("true");
    setScroll(main, { scrollHeight: 500, clientHeight: 300, scrollTop: 200 });
    fireEvent.scroll(main);
    flushFrames();
    expect(main.getAttribute("data-more")).toBeNull();
  });

  it("内容装得下时一开始就没有 data-more", () => {
    const { container } = renderSidebar();
    const main = container.querySelector(".bear-side-main");
    if (main === null) throw new Error("no main");
    setScroll(main, { scrollHeight: 300, clientHeight: 300, scrollTop: 0 });
    fireEvent.scroll(main);
    flushFrames();
    expect(main.getAttribute("data-more")).toBeNull();
  });

  it("folders 换新数组但内容相同，不再读 scrollHeight", () => {
    const makeFolders = (): Folder[] => [
      folder({ key: "subject:discrete", name: "离散数学", rows: [lessonRow({ file: "e1", title: "D5 量词" })] }),
    ];
    const { container, rerender } = render(sidebarElement(makeFolders()));
    const main = container.querySelector(".bear-side-main");
    if (main === null) throw new Error("no main");
    let reads = 0;
    Object.defineProperty(main, "scrollHeight", { configurable: true, get: () => { reads += 1; return 300; } });
    Object.defineProperty(main, "clientHeight", { configurable: true, value: 300 });
    Object.defineProperty(main, "scrollTop", { configurable: true, value: 0 });
    flushFrames();
    expect(reads).toBe(1);
    reads = 0;
    rerender(sidebarElement(makeFolders()));
    flushFrames();
    expect(reads).toBe(0);
  });

  it("同一帧多次滚动只读一次 scrollHeight", () => {
    const { container } = renderSidebar();
    const main = container.querySelector(".bear-side-main");
    if (main === null) throw new Error("no main");
    let reads = 0;
    Object.defineProperty(main, "scrollHeight", { configurable: true, get: () => { reads += 1; return 300; } });
    Object.defineProperty(main, "clientHeight", { configurable: true, value: 300 });
    Object.defineProperty(main, "scrollTop", { configurable: true, value: 0 });
    flushFrames();
    reads = 0;
    fireEvent.scroll(main);
    fireEvent.scroll(main);
    fireEvent.scroll(main);
    expect(reads).toBe(0);
    flushFrames();
    expect(reads).toBe(1);
  });
});

describe("BearSidebar 搜索", () => {
  function folders(): Folder[] {
    return [
      folder({
        key: "subject:discrete",
        name: "离散数学",
        rows: [lessonRow({ file: "e1", title: "D5 量词", time: "11:30" }), lessonRow({ file: "e2", title: "D4 逻辑", time: "10:00" })],
      }),
      folder({ key: "subject:ctm", name: "编程范式", rows: [lessonRow({ file: "c1", title: "CTM D1" })] }),
    ];
  }

  it("搜索行用内联 SVG 图标", () => {
    renderSidebar({ folders: folders() });
    const button = screen.getByRole("button", { name: navStrings.search });
    const svg = button.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute("width")).toBe("14");
    expect(svg?.getAttribute("height")).toBe("14");
  });

  it("点搜索按钮出搜索框", async () => {
    renderSidebar({ folders: folders() });
    expect(screen.queryByPlaceholderText(navStrings.searchPlaceholder)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: navStrings.search }));
    expect(screen.getByPlaceholderText(navStrings.searchPlaceholder)).toBeTruthy();
  });

  it("输入后只剩匹配的那一项和对话，且对话已展开", async () => {
    renderSidebar({ folders: folders() });
    await userEvent.click(screen.getByRole("button", { name: navStrings.search }));
    await userEvent.type(screen.getByPlaceholderText(navStrings.searchPlaceholder), "量词");
    expect(screen.getByTitle("离散数学 · 书籍学习")).toBeTruthy();
    expect(screen.queryByTitle("编程范式 · 书籍学习")).toBeNull();
    expect(screen.getByTitle("D5 量词")).toBeTruthy();
    expect(screen.queryByTitle("D4 逻辑")).toBeNull();
  });

  it("无匹配显示「没有找到」", async () => {
    renderSidebar({ folders: folders() });
    await userEvent.click(screen.getByRole("button", { name: navStrings.search }));
    await userEvent.type(screen.getByPlaceholderText(navStrings.searchPlaceholder), "不存在");
    expect(screen.getByText(navStrings.noMatch)).toBeTruthy();
  });

  it("Esc 收起搜索框并恢复全部文件夹", async () => {
    renderSidebar({ folders: folders() });
    await userEvent.click(screen.getByRole("button", { name: navStrings.search }));
    const input = screen.getByPlaceholderText(navStrings.searchPlaceholder);
    await userEvent.type(input, "量词");
    expect(screen.queryByTitle("编程范式 · 书籍学习")).toBeNull();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByPlaceholderText(navStrings.searchPlaceholder)).toBeNull();
    expect(screen.getByTitle("离散数学 · 书籍学习")).toBeTruthy();
    expect(screen.getByTitle("编程范式 · 书籍学习")).toBeTruthy();
  });
});

describe("BearSidebar 搜索行和窄栏", () => {
  function CollapsedShell(): ReactElement {
    const [collapsed, setCollapsed] = useState(true);
    return (
      <BearSidebar
        view={view()}
        page={"session" as NavPage}
        onPage={vi.fn()}
        collapsed={collapsed}
        onToggle={() => setCollapsed((value) => !value)}
        onOpenTool={vi.fn() as never}
        tiles={[]}
        folders={[]}
        customApi={customApi()}
        createSubject={createSubjectApi()}
        onPickSession={vi.fn()}
      />
    );
  }

  it("展开时 .bear-side-chrome 里只有 ◧；头像和总控在窄栏，搜索行在面板顶上，文字含搜索与 ⌘K", () => {
    const { container } = renderSidebar();
    const chrome = container.querySelector(".bear-side-chrome");
    expect(chrome?.querySelectorAll("button")).toHaveLength(1);
    expect(chrome?.querySelector(".bear-side-toggle")).not.toBeNull();
    const rail = container.querySelector(".bear-side-rail");
    const panel = container.querySelector(".bear-side-panel");
    const brand = container.querySelector(".bear-side-brand");
    const row = container.querySelector(".bear-side-searchrow");
    const today = screen.getByRole("button", { name: navStrings.today });
    if (rail === null || panel === null || brand === null || row === null) throw new Error("missing parts");
    expect(rail.contains(brand)).toBe(true);
    expect(panel.contains(row)).toBe(true);
    expect(brand.compareDocumentPosition(today) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(row.compareDocumentPosition(today) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(row.textContent).toContain(navStrings.searchRow);
    expect(row.textContent).toContain("⌘K");
  });

  it("点搜索行在同一位置换成输入框；Esc 后搜索行回来", async () => {
    const { container } = renderSidebar();
    const row = container.querySelector(".bear-side-searchrow");
    if (row === null) throw new Error("no search row");
    await userEvent.click(row);
    const input = container.querySelector("input.bear-side-search");
    expect(input).not.toBeNull();
    expect(container.querySelector(".bear-side-searchrow")).toBeNull();
    fireEvent.keyDown(input as Element, { key: "Escape" });
    expect(container.querySelector(".bear-side-searchrow")).not.toBeNull();
    expect(container.querySelector("input.bear-side-search")).toBeNull();
  });

  it("收起时有搜索图标，点它侧栏展开并打开输入框", async () => {
    render(<CollapsedShell />);
    const icon = screen.getByRole("button", { name: navStrings.search });
    expect(icon.classList.contains("bear-side-searchicon")).toBe(true);
    await userEvent.click(icon);
    expect(document.querySelector(".bear-side[data-collapsed]")).toBeNull();
    expect(document.querySelector("input.bear-side-search")).not.toBeNull();
  });

  it("展开时没有空着的那一格，搜索图标在每日必做下面、画布图标上面", () => {
    const expanded = renderSidebar();
    expect(expanded.container.querySelector(".bear-side-rail-slot")).toBeNull();
    expect(expanded.container.querySelector(".bear-side-searchicon")).toBeNull();
    expanded.unmount();
    const collapsed = renderSidebar({ collapsed: true });
    const rail = collapsed.container.querySelector(".bear-side-rail");
    const routine = screen.getByRole("button", { name: navStrings.routine });
    const search = screen.getByRole("button", { name: navStrings.search });
    const canvasButton = screen.getByRole("button", { name: canvasStrings.groupTitle });
    expect(rail?.contains(routine)).toBe(true);
    expect(routine.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(search.compareDocumentPosition(canvasButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("收起时六个方块取最前面六项的第一个字，空名字和 emoji 取对", () => {
    const canvases = [
      canvas("a", { title: "" }),
      canvas("b", { title: "😀数学" }),
      ...Array.from({ length: 5 }, (_, index) => canvas(`c${index}`, { title: `画布${index}` })),
    ];
    const { container } = renderSidebar({ collapsed: true, canvases });
    const tiles = [...container.querySelectorAll<HTMLButtonElement>(".bear-side-tile")];
    expect(tiles).toHaveLength(6);
    expect(tiles[0]?.textContent).toContain("没");
    expect(tiles[1]?.textContent).toContain("😀");
  });

  it("收起时方块点了和点那一行一样；选中的有描边和 aria-current", async () => {
    const onOpenCanvas = vi.fn();
    const { container } = renderSidebar({ collapsed: true, page: "canvas", canvasId: "a", canvases: [canvas("a", { title: "甲" }), canvas("b", { title: "乙" })], onOpenCanvas });
    const tiles = [...container.querySelectorAll<HTMLButtonElement>(".bear-side-tile")];
    expect(tiles[0]?.classList.contains("is-on")).toBe(true);
    expect(tiles[0]?.getAttribute("aria-current")).toBe("page");
    expect(tiles[1]?.classList.contains("is-on")).toBe(false);
    await userEvent.click(tiles[1]!);
    expect(onOpenCanvas).toHaveBeenCalledWith("b");
    expect(decl(cssRule('[data-skin="bear"] .bear-side-tile.is-on'), "outline")).toBe("2px solid var(--ink)");
  });

  it("展开时没有方块", () => {
    const { container } = renderSidebar({ folders: [folder()] });
    expect(container.querySelector(".bear-side-tile")).toBeNull();
  });

  it("收起时方块有今日蓝点和待答点，提示用 tooltip 不带 title", async () => {
    const { container } = renderSidebar({
      collapsed: true,
      folders: [folder({ key: "subject:discrete", name: "离散数学", dot: "today", waiting: true, rows: [lessonRow({ file: "e1", title: "D5", waiting: true })] })],
    });
    const tile = container.querySelector<HTMLButtonElement>(".bear-side-tile");
    expect(tile?.getAttribute("title")).toBeNull();
    expect(tile?.querySelector(".bear-side-tile-dot")).not.toBeNull();
    expect(tile?.querySelector(".bear-side-tile-ask")?.getAttribute("aria-label")).toBe(askStrings.waitingDot);
    await userEvent.hover(tile as HTMLButtonElement);
    expect((await screen.findByRole("tooltip")).textContent).toBe("离散数学");
  });
});

describe("BearSidebar 待答标签 (#196)", () => {
  it("行在 waiting 时带「待答」标签，点了直接打开那条对话", async () => {
    const onPickSession = vi.fn();
    const onOpenCanvas = vi.fn();
    const subject = folder({
      key: "course:ctm",
      name: "CTM",
      waiting: true,
      rows: [lessonRow({ file: "e1", title: "D5 集合", waiting: true }), lessonRow({ file: "e2", title: "D4 逻辑" })],
    });
    const { container } = renderSidebar({ folders: [subject], canvases: [canvas("a")], onPickSession, onOpenCanvas });
    const row = container.querySelector('.bear-side-row[data-key="course:ctm"]');
    const headTag = row?.querySelector(".bear-side-ask");
    expect(headTag?.getAttribute("aria-label")).toBe(askStrings.waitingDot);
    expect(headTag?.textContent).toBe(askStrings.waitingTag);
    await userEvent.click(headTag as HTMLElement);
    expect(onPickSession).toHaveBeenCalledWith("e1");
    expect(onOpenCanvas).not.toHaveBeenCalled();
  });

  it("今天有课和待答同时出现时两个都显示", () => {
    const { container } = renderSidebar({ folders: [folder({ waiting: true, dot: "today", rows: [lessonRow({ file: "e1", title: "D5", waiting: true })] })] });
    const row = container.querySelector(".bear-side-row");
    expect(row?.querySelector(".bear-side-ask")).not.toBeNull();
    expect(row?.querySelector(".bear-side-dot")).not.toBeNull();
  });

  it("只有「今天有课」时照旧画点，不画待答标签", () => {
    const { container } = renderSidebar({ folders: [folder({ dot: "today" })] });
    const row = container.querySelector(".bear-side-row");
    expect(row?.querySelector(".bear-side-dot")?.getAttribute("aria-label")).toBe("今天有课");
    expect(row?.querySelector(".bear-side-ask")).toBeNull();
  });

  it("总控在等答话时图标上有待答的点，读屏名字里写等你答", () => {
    const { container } = renderSidebar({ sidebarView: view({ controlWaiting: true }) });
    const today = screen.getByRole("button", { name: /总控/ });
    expect(today.getAttribute("aria-label")).toContain(askStrings.waitingTag);
    expect(today.querySelector(".bear-side-rail-dot")).not.toBeNull();
    expect(today.querySelector(".bear-side-rail-dot")?.hasAttribute("data-warn")).toBe(false);
    expect(container.querySelectorAll(".bear-side-rail .bear-side-rail-dot")).toHaveLength(1);
  });

  it("等你答和 warn 角标同时出现时只画等你答的点", () => {
    renderSidebar({ tiles: [{ key: "today", value: "0 / 2 项", sub: "", warn: true }], sidebarView: view({ controlWaiting: true }) });
    const today = screen.getByRole("button", { name: /总控/ });
    expect(today.getAttribute("aria-label")).toContain(askStrings.waitingTag);
    expect(today.querySelector(".bear-side-rail-dot")).not.toBeNull();
    expect(today.querySelector('.bear-side-rail-dot[data-warn="true"]')).toBeNull();
  });
});

describe("BearSidebar 往日总控、其他和回收站", () => {
  it("往日总控、其他沉底，排在列表之后", () => {
    const subject = folder({ key: "subject:discrete", name: "离散数学" });
    const past = folder({ key: "past-control", name: navStrings.pastControl });
    const other = folder({ key: "other", name: navStrings.other });
    const { container } = renderSidebar({ folders: [subject, past, other] });
    const minor = container.querySelector(".bear-side-minor");
    expect(minor).not.toBeNull();
    const minorKeys = [...(minor?.querySelectorAll(".bear-side-folder") ?? [])].map((el) => el.getAttribute("data-key"));
    expect(minorKeys).toEqual(["past-control", "other"]);
    const allKeys = [...container.querySelectorAll(".bear-side-folder")].map((el) => el.getAttribute("data-key"));
    expect(allKeys).toEqual(["past-control", "other"]);
  });

  it("其他一节下写「回收站 · n」，点了进回收站页", async () => {
    const onPage = vi.fn();
    renderSidebar({ folders: [folder({ key: "other", name: navStrings.other })], trashCount: 2, onPage });
    const row = screen.getByTitle(trashStrings.title);
    expect(row.textContent).toBe(trashStrings.nav(2));
    await userEvent.click(row);
    expect(onPage).toHaveBeenCalledWith("trash");
  });

  it("回收站为空时只写「回收站」，没有其他会话时也留一行", () => {
    const empty = renderSidebar({ folders: [folder({ key: "other", name: navStrings.other })], trashCount: 0 });
    expect(screen.getByTitle(trashStrings.title).textContent).toBe(trashStrings.title);
    empty.unmount();
    renderSidebar({ trashCount: 1 });
    expect(screen.getByTitle(trashStrings.title).textContent).toBe(trashStrings.nav(1));
  });

  it("回收站行的字号、字重、颜色与「其他」相同，左内边距对齐", () => {
    const head = cssRule('[data-skin="bear"] .bear-side-minor .bear-side-folder-head');
    const trash = cssRule('[data-skin="bear"] .bear-side-minor .bear-side-trash');
    for (const property of ["font-size", "font-weight", "color"]) {
      expect(decl(trash, property), property).toBe(decl(head, property));
    }
    expect(decl(trash, "padding-left")).toBe("26px");
  });
});

describe("BearSidebar 以前的对话子菜单", () => {
  it("默认只有一行，菜单里列出全部对话并给当前那条打勾", async () => {
    const rows = Array.from({ length: 5 }, (_, index) =>
      lessonRow({ file: `e${index + 1}`, title: `D${9 - index} 12-1${8 - index} 主题${index + 1}`, lesson: `D${9 - index}`, date: `12-1${8 - index}`, topic: `主题${index + 1}`, current: index === 1 }),
    );
    const subject = folder({ rows });
    const { container } = renderSidebar({ folders: [subject] });
    expect(container.querySelectorAll(".bear-side-row")).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions("离散数学") }));
    await userEvent.click(screen.getByRole("menuitem", { name: navStrings.previousChats(5) }));
    await screen.findByText("主题5");
    const menu = document.querySelector(".bear-side-chat-menu");
    if (menu === null) throw new Error("no chat menu");
    expect(menu.querySelectorAll(".bear-side-chat-item")).toHaveLength(5);
    const current = menu.querySelector('.bear-side-chat-item[data-current="true"]');
    expect(current?.textContent).toContain("✓");
    expect(current?.textContent).toContain("主题2");
  });

  it("没课号的课程对话写日期和标题，开课或接着上次换成科目名", async () => {
    const subject = folder({
      rows: [
        lessonRow({ file: "e1", title: "抽象机语义", date: "12-16" }),
        lessonRow({ file: "e2", title: strings.actions.open, date: "12-01" }),
        lessonRow({ file: "e3", title: strings.actions.resume, date: "11-30" }),
      ],
    });
    renderSidebar({ folders: [subject] });
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions("离散数学") }));
    await userEvent.click(screen.getByRole("menuitem", { name: navStrings.previousChats(3) }));
    const titled = await screen.findByRole("menuitem", { name: /抽象机语义/ });
    expect(titled.textContent).toContain("12-16");
    expect(screen.getAllByRole("menuitem", { name: /离散数学/ })).toHaveLength(2);
  });

  it("搜索时对上的对话列在这一项下面，点了直接打开", async () => {
    const onPickSession = vi.fn();
    const subject = folder({ rows: [lessonRow({ file: "e1", title: "D5 量词", lesson: "D5", topic: "量词" }), lessonRow({ file: "e2", title: "D4 逻辑" })] });
    renderSidebar({ folders: [subject], onPickSession });
    await userEvent.click(screen.getByRole("button", { name: navStrings.search }));
    await userEvent.type(screen.getByPlaceholderText(navStrings.searchPlaceholder), "量词");
    expect(screen.getByTitle("D5 量词")).toBeTruthy();
    await userEvent.click(screen.getByTitle("D5 量词"));
    expect(onPickSession).toHaveBeenCalledWith("e1");
  });
});
