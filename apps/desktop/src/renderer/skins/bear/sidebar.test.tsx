// BearSidebar：品牌、今天 / 计划本 / 书房 / 卡片、科目文件夹、收起态与角标。
import { useState, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readBearCss } from "./read-bear-css.js";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BearSidebar } from "./sidebar.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { Folder, FolderRow } from "../../core/nav/folders.js";
import type { CustomFoldersApi } from "../../core/nav/use-custom-folders.js";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import type { PanelTile } from "../../core/board/panel.js";
import { navStrings } from "../../core/nav/strings.js";
import { strings } from "../../core/strings.js";
import { trashStrings } from "../../core/nav/trash-strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";

afterEach(cleanup);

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
  return {
    todayActive: false,
    onToday: vi.fn(),
    courses: [],
    controlWaiting: false,
    ...overrides,
  };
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

function customApi(overrides: Partial<CustomFoldersApi> = {}): CustomFoldersApi {
  return {
    folders: [],
    rename: vi.fn(),
    remove: vi.fn(),
    move: vi.fn(),
    ...overrides,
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
  onPage = vi.fn(),
  onOpenTool = vi.fn(),
  collapsed = false,
  sidebarView = view(),
  tiles = [],
  folders = [],
  api = customApi(),
  createSubject = createSubjectApi(),
  onPickSession = vi.fn(),
  onOpenSubject = vi.fn(),
  subjectId = null,
  trashCount = 0,
}: {
  page?: NavPage;
  onPage?: (page: NavPage) => void;
  onOpenTool?: (tool: string) => void;
  collapsed?: boolean;
  sidebarView?: SidebarView;
  tiles?: PanelTile[];
  folders?: Folder[];
  api?: CustomFoldersApi;
  createSubject?: CreateSubjectApi;
  onPickSession?: (file: string) => void;
  onOpenSubject?: (id: string) => void;
  subjectId?: string | null;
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
      subjectId={subjectId}
      trashCount={trashCount}
    />,
  );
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
    expect(labels).toEqual([
      navStrings.today,
      navStrings.planbook,
      navStrings.map,
      navStrings.shelf,
      navStrings.routine,
    ]);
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
      sidebarView: view({
        courses: [{ key: "course:epp", label: "EPP", active: false, busy: false, open: vi.fn() }],
      }),
      folders: [folder({ rows: [lessonRow({ file: "e1", title: "D5 集合" })] })],
    });
    expect(container.querySelectorAll(".bear-side-text")).toHaveLength(0);
    expect(container.querySelector(".bear-side-group")).toBeNull();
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
});

describe("BearSidebar 科目文件夹", () => {
  it("「新建科目」按钮是带提示的 ＋ 图标，点开后出现占位「科目名」的输入框", async () => {
    renderSidebar();
    const button = screen.getByRole("button", { name: navStrings.newFolderLabel });
    expect(button.getAttribute("aria-label")).toBe("新建科目");
    expect(button.getAttribute("title")).toBe("新建科目");
    expect(button.querySelector("svg")).not.toBeNull();
    expect(button.textContent).not.toContain("＋");
    await userEvent.click(button);
    expect(screen.getByPlaceholderText("科目名")).toBeTruthy();
  });

  it("渲染科目文件夹和组标题", () => {
    const { container } = renderSidebar({ folders: [folder()] });
    expect(container.querySelector(".bear-side-group-label")?.textContent).toBe(navStrings.subjects);
    expect(screen.getByTitle("离散数学")).toBeTruthy();
  });

  it("点箭头展开 / 收起，箭头用 data-open 表示开合", async () => {
    const subject = folder({ key: "course:ctm", name: "CTM", rows: [lessonRow({ file: "e1", title: "D5 集合" })] });
    const { container } = renderSidebar({ folders: [subject] });
    const caret = (): Element | null => container.querySelector(".bear-side-caret");
    expect(screen.queryByTitle("D5 集合")).toBeNull();
    expect(caret()?.getAttribute("data-open")).toBeNull();
    expect(caret()?.querySelector("svg")).not.toBeNull();
    await userEvent.click(screen.getByLabelText("展开 / 收起"));
    expect(screen.getByTitle("D5 集合")).toBeTruthy();
    expect(caret()?.getAttribute("data-open")).toBe("true");
    await userEvent.click(screen.getByLabelText("展开 / 收起"));
    expect(screen.queryByTitle("D5 集合")).toBeNull();
    expect(caret()?.getAttribute("data-open")).toBeNull();
  });

  it("书的会话行在标题前画书本图标", async () => {
    const subject = folder({ rows: [lessonRow({ file: "b1", title: "Epp", book: true })] });
    const { container } = renderSidebar({ folders: [subject] });
    await userEvent.click(screen.getByLabelText("展开 / 收起"));
    expect(container.querySelector(".bear-side-bookicon")).not.toBeNull();
    expect(screen.getByTitle("Epp").textContent).toContain("Epp");
  });

  it("点科目名字打开这科，不展开；当前科目名字带 is-on", async () => {
    const onOpenSubject = vi.fn();
    const subject = folder({ rows: [lessonRow({ file: "e1", title: "D5 集合" })] });
    renderSidebar({ folders: [subject], onOpenSubject, subjectId: "discrete" });
    const name = screen.getByTitle("离散数学");
    expect(name.className).toContain("is-on");
    await userEvent.click(name);
    expect(onOpenSubject).toHaveBeenCalledWith("discrete");
    expect(screen.queryByTitle("D5 集合")).toBeNull();
  });

  it("「其他」和没有科目的课程文件夹点名字仍是展开", async () => {
    const other = folder({
      key: "other",
      name: navStrings.other,
      rows: [lessonRow({ file: "o1", title: "随手一问" })],
    });
    const course = folder({
      key: "course:ctm",
      name: "CTM",
      rows: [lessonRow({ file: "c1", title: "D1 范式" })],
    });
    renderSidebar({ folders: [other, course] });
    await userEvent.click(screen.getByTitle(navStrings.other));
    expect(screen.getByTitle("随手一问")).toBeTruthy();
    await userEvent.click(screen.getByTitle("CTM"));
    expect(screen.getByTitle("D1 范式")).toBeTruthy();
    await userEvent.click(screen.getByTitle(navStrings.other));
    expect(screen.queryByTitle("随手一问")).toBeNull();
    await userEvent.click(screen.getByTitle("CTM"));
    expect(screen.queryByTitle("D1 范式")).toBeNull();
  });

  it("自建文件夹点名字仍是展开", async () => {
    const onOpenSubject = vi.fn();
    const mine = folder({
      key: "custom:f1",
      name: "考研",
      custom: true,
      rows: [lessonRow({ file: "e1", title: "D5 集合" })],
    });
    renderSidebar({ folders: [mine], onOpenSubject });
    await userEvent.click(screen.getByTitle("考研"));
    expect(screen.getByTitle("D5 集合")).toBeTruthy();
    expect(onOpenSubject).not.toHaveBeenCalled();
  });

  it("默认只列 3 条历史，多了显示「更早 N 个」，点开后可收起", async () => {
    const rows = Array.from({ length: 5 }, (_, index) =>
      lessonRow({ file: `e${index}`, title: `会话 ${index + 1}` }),
    );
    renderSidebar({ folders: [folder({ key: "course:ctm", name: "CTM", rows })] });
    await userEvent.click(screen.getByLabelText("展开 / 收起"));
    expect(screen.getByTitle("会话 3")).toBeTruthy();
    expect(screen.queryByTitle("会话 4")).toBeNull();
    expect(screen.getByText(navStrings.older(2))).toBeTruthy();
    await userEvent.click(screen.getByText(navStrings.older(2)));
    expect(screen.getByTitle("会话 5")).toBeTruthy();
    expect(screen.getByText(navStrings.less)).toBeTruthy();
    await userEvent.click(screen.getByText(navStrings.less));
    expect(screen.queryByTitle("会话 4")).toBeNull();
  });

  it("点会话行切到会话页并按文件打开", async () => {
    const onPage = vi.fn();
    const onPickSession = vi.fn();
    renderSidebar({
      onPage,
      onPickSession,
      folders: [folder({ key: "course:ctm", name: "CTM", rows: [lessonRow({ file: "e1", title: "D5 集合" })] })],
    });
    await userEvent.click(screen.getByLabelText("展开 / 收起"));
    await userEvent.click(screen.getByTitle("D5 集合"));
    expect(onPage).toHaveBeenCalledWith("session");
    expect(onPickSession).toHaveBeenCalledWith("e1");
  });

  it("不再出现「在 X 里问」", async () => {
    const { container } = renderSidebar({ folders: [folder({ rows: [lessonRow({ file: "e1", title: "D5 集合" })] })] });
    await userEvent.click(screen.getByLabelText("展开 / 收起"));
    expect(container.textContent).not.toContain("里问");
  });

  it("今天行是「今天」+ 课次 + 主题，右边是动作词「开课」", () => {
    const open = vi.fn();
    const { container } = renderSidebar({
      folders: [
        folder({
          key: "course:ctm",
          name: "CTM",
          today: { label: "D5", full: "离散 D5", topic: "集合", busy: false, active: false, started: false, when: "today", open },
          dot: "today",
        }),
      ],
    });
    const today = container.querySelector(".bear-side-today");
    expect(today).not.toBeNull();
    expect(today?.querySelector(".bear-side-when")?.textContent).toBe(navStrings.todayRow);
    expect(today?.querySelector(".bear-side-topic.is-today")?.textContent).toBe("D5 集合");
    expect(today?.textContent).toContain("D5");
    expect(today?.textContent).toContain("集合");
    expect(today?.textContent).toContain(navStrings.startLesson);
  });

  it("今天已回答中时显示忙碌，不显示动作词", () => {
    renderSidebar({
      folders: [
        folder({
          key: "course:ctm",
          name: "CTM",
          today: { label: "D5", full: "离散 D5", topic: "", busy: true, active: false, started: false, when: "today", open: vi.fn() },
          dot: "today",
        }),
      ],
    });
    expect(screen.getByText(navStrings.busy)).toBeTruthy();
  });

  it("今天行回答中时带呼吸点，文字照旧", () => {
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
    const today = container.querySelector(".bear-side-today");
    expect(today?.textContent).toContain(navStrings.busy);
    const pulse = today?.querySelector(".bear-side-pulse");
    expect(pulse).not.toBeNull();
    expect(pulse?.getAttribute("aria-label")).toBe(navStrings.busy);
  });

  it("今天上过的课显示「接着上课」", () => {
    renderSidebar({
      folders: [
        folder({
          key: "course:ctm",
          name: "CTM",
          today: { label: "", full: "离散", topic: "", busy: false, active: false, started: true, when: "today", open: vi.fn() },
          dot: "today",
        }),
      ],
    });
    expect(screen.getByText(navStrings.continueLesson)).toBeTruthy();
  });

  it("今天没课时今天行不显示「今天」，只显示动作词", () => {
    const { container } = renderSidebar({
      folders: [
        folder({
          key: "course:ctm",
          name: "CTM",
          today: { label: "", full: "离散", topic: "", busy: false, active: false, started: false, when: "today", open: vi.fn() },
          dot: "none",
        }),
      ],
    });
    const today = container.querySelector(".bear-side-today");
    expect(today).not.toBeNull();
    expect(today?.textContent).not.toContain(navStrings.todayRow);
    expect(today?.querySelector(".bear-side-when")).toBeNull();
    expect(today?.querySelector(".bear-side-topic")).toBeNull();
    expect(today?.textContent).toContain(navStrings.startLesson);
    expect(today?.querySelector(".bear-side-go-solo")).not.toBeNull();
  });

  it("历史课程行显示课次、日期和主题", async () => {
    const { container } = renderSidebar({
      folders: [
        folder({
          key: "course:ctm",
          name: "CTM",
          rows: [
            lessonRow({ file: "e1", title: "D3 11-17 声明性与递归", lesson: "D3", date: "11-17", topic: "声明性与递归" }),
          ],
        }),
      ],
    });
    await userEvent.click(screen.getByLabelText("展开 / 收起"));
    expect(container.querySelector(".bear-side-lesson")?.textContent).toBe("D3");
    expect(container.querySelector(".bear-side-date")?.textContent).toBe("11-17");
    expect(container.querySelector(".bear-side-topic")?.textContent).toBe("声明性与递归");
  });

  it("回答中的会话行带呼吸点，不在回答的没有", async () => {
    const { container } = renderSidebar({
      folders: [
        folder({
          key: "course:ctm",
          name: "CTM",
          rows: [
            lessonRow({
              file: "e1",
              title: "D3 11-17 声明性与递归",
              lesson: "D3",
              date: "11-17",
              topic: "声明性与递归",
              busy: true,
            }),
            lessonRow({
              file: "e2",
              title: "D2 11-16 命题",
              lesson: "D2",
              date: "11-16",
              topic: "命题",
              busy: false,
            }),
          ],
        }),
      ],
    });
    await userEvent.click(screen.getByLabelText("展开 / 收起"));
    const pulses = [...container.querySelectorAll(".bear-side-pulse")];
    expect(pulses).toHaveLength(1);
    expect(pulses[0]?.getAttribute("aria-label")).toBe(navStrings.busy);
    expect(pulses[0]?.closest(".bear-side-item")?.textContent).toContain("D3");
  });

  it("「＋」输入名字回车调新建科目，不多出 custom: 文件夹", async () => {
    const api = customApi();
    const createSubject = createSubjectApi();
    const { container } = renderSidebar({ api, createSubject });
    await userEvent.click(screen.getByRole("button", { name: navStrings.newFolderLabel }));
    await userEvent.type(screen.getByPlaceholderText(navStrings.folderNamePlaceholder), "操作系统{Enter}");
    expect(createSubject.create).toHaveBeenCalledWith("操作系统");
    expect(screen.queryByPlaceholderText(navStrings.folderNamePlaceholder)).toBeNull();
    expect(container.querySelector('.bear-side-folder[data-key^="custom:"]')).toBeNull();
  });

  it("新建科目失败时输入框和名字留着，下面写原因，Esc 取消", async () => {
    const createSubject = createSubjectApi({
      create: vi.fn().mockResolvedValue(false),
      error: "科目名里不能有 [、] 或 |",
    });
    renderSidebar({ createSubject });
    await userEvent.click(screen.getByRole("button", { name: navStrings.newFolderLabel }));
    const input = screen.getByPlaceholderText(navStrings.folderNamePlaceholder);
    await userEvent.type(input, "操作系统{Enter}");
    expect(createSubject.create).toHaveBeenCalledWith("操作系统");
    expect(screen.getByPlaceholderText(navStrings.folderNamePlaceholder)).toBeTruthy();
    expect((screen.getByPlaceholderText(navStrings.folderNamePlaceholder) as HTMLInputElement).value).toBe("操作系统");
    expect(screen.getByRole("alert").textContent).toContain("没建成：科目名里不能有 [、] 或 |");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByPlaceholderText(navStrings.folderNamePlaceholder)).toBeNull();
  });

  it("侧栏输入框空着失去焦点就收起，有字时不收；正在建时只读不 disabled", async () => {
    renderSidebar();
    await userEvent.click(screen.getByRole("button", { name: navStrings.newFolderLabel }));
    const emptyInput = screen.getByPlaceholderText(navStrings.folderNamePlaceholder);
    fireEvent.blur(emptyInput);
    expect(screen.queryByPlaceholderText(navStrings.folderNamePlaceholder)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: navStrings.newFolderLabel }));
    const filled = screen.getByPlaceholderText(navStrings.folderNamePlaceholder);
    await userEvent.type(filled, "操作系统");
    fireEvent.blur(filled);
    expect(screen.getByPlaceholderText(navStrings.folderNamePlaceholder)).toBeTruthy();
    cleanup();
    const busy = renderSidebar({ createSubject: createSubjectApi({ busy: true }) });
    await userEvent.click(busy.getByRole("button", { name: navStrings.newFolderLabel }));
    const input = busy.getByPlaceholderText(navStrings.folderNamePlaceholder);
    expect(input.getAttribute("readonly")).not.toBeNull();
    expect(input.hasAttribute("disabled")).toBe(false);
  });

  it("拖放会话进自建文件夹调 move(file, id)", async () => {
    const api = customApi();
    const mine = folder({
      key: "custom:f1",
      name: "考研",
      custom: true,
      rows: [lessonRow({ file: "e1", title: "D5 集合", current: true })],
    });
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

  it("拖到科目文件夹移出自建文件夹", async () => {
    const api = customApi();
    const mine = folder({ custom: true, key: "custom:f1", name: "考研" });
    const subject = folder({ rows: [lessonRow({ file: "e1", title: "D5 集合", current: true })] });
    renderSidebar({ api, folders: [subject, mine] });
    const row = screen.getByTitle("D5 集合");
    const dataTransfer = {
      setData: vi.fn(),
      getData: () => "e1",
    };
    fireEvent.dragStart(row, { dataTransfer });
    fireEvent.drop(screen.getByTitle("离散数学"), { dataTransfer });
    expect(api.move).toHaveBeenCalledWith("e1", null);
  });
});

/** 侧栏改版 2/3：线条图标、数字配色、科目行、往日总控沉底。 */
describe("BearSidebar 改版 2/3", () => {
  it("五个导航项和设置里各有一个线条 svg，不再用字符图标", () => {
    renderSidebar();
    for (const title of [navStrings.today, navStrings.planbook, navStrings.map, navStrings.shelf, navStrings.routine, navStrings.skills]) {
      const item = screen.getByRole("button", { name: title });
      expect(item.querySelector("svg"), `${title} 缺 svg`).not.toBeNull();
      for (const glyph of "◉▦❒▤⚙") {
        expect(item.textContent, `${title} 仍有 ${glyph}`).not.toContain(glyph);
      }
    }
  });

  it("侧栏没有「卡片」页，也没有 Anki 字样", () => {
    const { container } = renderSidebar();
    expect(container.textContent).not.toContain("卡片");
    expect(container.textContent).not.toContain("Anki");
  });

  it("每日必做角标用面板 routine 格的值，不带 data-due", () => {
    const routine = { key: "routine", value: "1 / 3", sub: "", warn: false } as PanelTile;
    const { container } = renderSidebar({
      tiles: [{ key: "today", value: "0 / 2 项", sub: "", warn: false }, routine],
      sidebarView: view({ todayActive: true }),
    });
    const todayButton = screen.getByRole("button", { name: "总控 · 0 / 2 项" });
    expect(todayButton.getAttribute("aria-label")).toBe("总控 · 0 / 2 项");
    expect(todayButton.querySelector(".bear-side-badge")).toBeNull();

    const routineButton = screen.getByRole("button", { name: "每日必做 · 1 / 3" });
    expect(routineButton.getAttribute("aria-label")).toBe("每日必做 · 1 / 3");
    expect(routineButton.querySelector(".bear-side-badge")).toBeNull();
    expect(container.querySelectorAll(".bear-side-badge[data-due]")).toHaveLength(0);
  });

  it("当天没有要做的条目时每日必做不显示角标", () => {
    const routine = { key: "routine", value: "", sub: "", warn: false } as PanelTile;
    renderSidebar({ tiles: [routine] });
    expect(screen.getByRole("button", { name: navStrings.routine }).getAttribute("aria-label")).toBe(navStrings.routine);
  });

  it("往日总控、其他沉底，排在所有科目文件夹之后", () => {
    const subject = folder({ key: "subject:discrete", name: "离散数学" });
    const past = folder({ key: "past-control", name: navStrings.pastControl });
    const other = folder({ key: "other", name: navStrings.other });
    const { container } = renderSidebar({ folders: [subject, past, other] });
    const minor = container.querySelector(".bear-side-minor");
    expect(minor).not.toBeNull();
    const minorKeys = [...(minor?.querySelectorAll(".bear-side-folder") ?? [])].map((el) =>
      el.getAttribute("data-key"),
    );
    expect(minorKeys).toEqual(["past-control", "other"]);
    const allKeys = [...container.querySelectorAll(".bear-side-folder")].map((el) =>
      el.getAttribute("data-key"),
    );
    expect(allKeys).toEqual(["subject:discrete", "past-control", "other"]);
  });

  it("在学行：前缀写「在学」，右边写「接着学」，点了打开画布不切会话", async () => {
    const open = vi.fn();
    const onPage = vi.fn();
    const { container } = renderSidebar({
      onPage,
      folders: [
        folder({
          key: "course:ctm",
          name: "CTM",
          today: {
            label: "D9",
            full: "离散 D9",
            topic: "强归纳",
            busy: false,
            active: false,
            started: true,
            when: "learning",
            date: null,
            open,
          },
        }),
      ],
    });
    const today = container.querySelector(".bear-side-today");
    expect(today?.querySelector(".bear-side-when")?.textContent).toBe(navStrings.learningRow);
    expect(today?.querySelector(".bear-side-go")?.textContent).toBe(navStrings.continueLearning);
    await userEvent.click(today as HTMLElement);
    expect(open).toHaveBeenCalledTimes(1);
    expect(onPage).not.toHaveBeenCalled();
  });

  it("今日行：.bear-side-when 是「今天」，主题带 is-today", () => {
    const { container } = renderSidebar({
      folders: [
        folder({
          key: "course:ctm",
          name: "CTM",
          today: {
            label: "D4",
            full: "编程 D4",
            topic: "效率、高阶编程、抽象数据类型",
            busy: false,
            active: false,
            started: false,
            when: "today",
            open: vi.fn(),
          },
          dot: "today",
        }),
      ],
    });
    const today = container.querySelector(".bear-side-today");
    expect(today?.querySelector(".bear-side-when")?.textContent).toBe("今天");
    expect(today?.querySelector(".bear-side-topic.is-today")?.textContent).toBe(
      "D4 效率、高阶编程、抽象数据类型",
    );
  });
});

/** 总控改版 3/7 ①：统计数字进侧栏角标，周期进度在底部。 */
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
    const labels = [...container.querySelectorAll(".bear-side-rail .bear-side-rail-item")].map(
      (el) => el.getAttribute("aria-label"),
    );
    expect(labels).toEqual([
      "总控 · 0 / 4 项",
      "计划本 · 本周 3 / 17 项",
      "地图",
      "书房 · 3 本在读",
      "每日必做 · 1/2",
      "技能与设置",
    ]);
  });

  it("warn 的角标带 data-warn", () => {
    const { container } = renderSidebar({
      tiles: [{ key: "shelf", value: "3 本在读", sub: "", warn: true }],
    });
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
    const noCycle = renderSidebar({
      tiles: [{ key: "cycle", value: strings.panel.tileNoCycle, sub: "", warn: false }],
    });
    expect(noCycle.container.querySelector(".bear-side-cycle")).toBeNull();
    cleanup();
    const loading = renderSidebar({
      tiles: [{ key: "cycle", value: "", sub: "", warn: false }],
    });
    expect(loading.container.querySelector(".bear-side-cycle")).toBeNull();
  });

  it("没有周期时「总控」能点", async () => {
    const onToday = vi.fn();
    renderSidebar({
      sidebarView: view({ onToday }),
      tiles: [{ key: "cycle", value: "", sub: "", warn: false }],
    });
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

/** 总控改版 7/7：⌘K 侧栏搜索会话。 */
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

  afterEach(() => {
    vi.unstubAllGlobals();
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
    expect(main).not.toBeNull();
    if (main === null) return;

    setScroll(main, { scrollHeight: 300, clientHeight: 300, scrollTop: 0 });
    fireEvent.scroll(main);
    flushFrames();
    expect(main.getAttribute("data-more")).toBeNull();
  });

  it("folders 换新数组但内容相同，不再读 scrollHeight", () => {
    const makeFolders = (): Folder[] => [
      folder({
        key: "subject:discrete",
        name: "离散数学",
        rows: [lessonRow({ file: "e1", title: "D5 量词" })],
      }),
    ];
    const { container, rerender } = render(sidebarElement(makeFolders()));
    const main = container.querySelector(".bear-side-main");
    expect(main).not.toBeNull();
    if (main === null) return;
    let reads = 0;
    Object.defineProperty(main, "scrollHeight", {
      configurable: true,
      get: () => {
        reads += 1;
        return 300;
      },
    });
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
    expect(main).not.toBeNull();
    if (main === null) return;
    let reads = 0;
    Object.defineProperty(main, "scrollHeight", {
      configurable: true,
      get: () => {
        reads += 1;
        return 300;
      },
    });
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
        rows: [
          lessonRow({ file: "e1", title: "D5 量词", time: "11:30" }),
          lessonRow({ file: "e2", title: "D4 逻辑", time: "10:00" }),
        ],
      }),
      folder({
        key: "subject:ctm",
        name: "编程范式",
        rows: [lessonRow({ file: "c1", title: "CTM D1" })],
      }),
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

  it("输入后只剩匹配的文件夹且已展开", async () => {
    renderSidebar({ folders: folders() });
    await userEvent.click(screen.getByRole("button", { name: navStrings.search }));
    await userEvent.type(screen.getByPlaceholderText(navStrings.searchPlaceholder), "量词");
    expect(screen.getByTitle("离散数学")).toBeTruthy();
    expect(screen.queryByTitle("编程范式")).toBeNull();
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
    expect(screen.queryByTitle("编程范式")).toBeNull();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByPlaceholderText(navStrings.searchPlaceholder)).toBeNull();
    expect(screen.getByTitle("离散数学")).toBeTruthy();
    expect(screen.getByTitle("编程范式")).toBeTruthy();
  });
});

/** 侧栏改版 3/3：窄栏科目首字方块、明天行。 */
describe("BearSidebar 改版 3/3", () => {
  function subjectTileFolder(overrides: Partial<Folder> = {}): Folder {
    return folder({ ...overrides });
  }

  it("收起时每门科目一个首字方块，有今日课的带蓝点", () => {
    const { container } = renderSidebar({
      collapsed: true,
      folders: [
        subjectTileFolder({
          key: "subject:discrete",
          name: "离散数学",
          today: { label: "D5", full: "离散 D5", topic: "集合", busy: false, active: false, started: false, when: "today", open: vi.fn() },
          dot: "today",
        }),
        subjectTileFolder({ key: "subject:ctm", name: "编程范式" }),
      ],
    });
    const tiles = [...container.querySelectorAll<HTMLButtonElement>(".bear-side-subtile")];
    expect(tiles.map((el) => el.textContent?.[0])).toEqual(["离", "编"]);
    expect(tiles[0]?.querySelector(".bear-side-subtile-dot")).not.toBeNull();
    expect(tiles[1]?.querySelector(".bear-side-subtile-dot")).toBeNull();
  });

  it("收起时正在看的科目方块带 is-on 与 aria-current，其他科目不带", () => {
    const { container } = renderSidebar({
      collapsed: true,
      subjectId: "discrete",
      folders: [
        subjectTileFolder({ key: "subject:discrete", name: "离散数学" }),
        subjectTileFolder({ key: "subject:ctm", name: "编程范式" }),
      ],
    });
    const tiles = [...container.querySelectorAll<HTMLButtonElement>(".bear-side-subtile")];
    expect(tiles[0]?.classList.contains("is-on")).toBe(true);
    expect(tiles[0]?.getAttribute("aria-current")).toBe("page");
    expect(tiles[1]?.classList.contains("is-on")).toBe(false);
    expect(tiles[1]?.getAttribute("aria-current")).toBeNull();
  });

  it("高亮的科目方块用 1px --gray-8 描边", () => {
    const body = cssRule('[data-skin="bear"] .bear-side-subtile.is-on');
    expect(decl(body, "outline")).toBe("1px solid var(--gray-8)");
  });

  it("点科目方块打开这科", async () => {
    const onOpenSubject = vi.fn();
    renderSidebar({
      collapsed: true,
      onOpenSubject,
      folders: [subjectTileFolder({ key: "subject:discrete", name: "离散数学" })],
    });
    await userEvent.click(screen.getByRole("button", { name: /离散数学/ }));
    expect(onOpenSubject).toHaveBeenCalledWith("discrete");
  });

  it("展开时没有科目方块", () => {
    const { container } = renderSidebar({ folders: [subjectTileFolder()] });
    expect(container.querySelector(".bear-side-subtile")).toBeNull();
  });

  it("收起时在学方块的提示写「科目 · 在学 D9」", () => {
    renderSidebar({
      collapsed: true,
      folders: [
        subjectTileFolder({
          key: "subject:discrete",
          name: "离散数学",
          today: {
            label: "D9",
            full: "离散 D9",
            topic: "强归纳",
            busy: false,
            active: false,
            started: true,
            when: "learning",
            date: null,
            open: vi.fn(),
          },
        }),
      ],
    });
    expect(screen.getByRole("button", { name: "离散数学 · 在学 D9" })).toBeTruthy();
  });

  it("明天有课的今日行标「明天」", () => {
    const { container } = renderSidebar({
      folders: [
        subjectTileFolder({
          key: "course:ctm",
          name: "CTM",
          today: { label: "D5", full: "离散 D5", topic: "多重量词", busy: false, active: false, started: false, when: "tomorrow", open: vi.fn() },
        }),
      ],
    });
    const today = container.querySelector(".bear-side-today");
    expect(today?.querySelector(".bear-side-when")?.textContent).toBe(navStrings.tomorrowRow);
  });
});

/** 外观返修 E：◧ 只留标题带，搜索做成侧栏里的一整行。 */
describe("BearSidebar 搜索行", () => {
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
    expect(chrome?.querySelector(".bear-side-search-btn")).toBeNull();

    const rail = container.querySelector(".bear-side-rail");
    const panel = container.querySelector(".bear-side-panel");
    const brand = container.querySelector(".bear-side-brand");
    const row = container.querySelector(".bear-side-searchrow");
    const today = screen.getByRole("button", { name: navStrings.today });
    expect(rail).not.toBeNull();
    expect(panel).not.toBeNull();
    expect(brand).not.toBeNull();
    expect(row).not.toBeNull();
    if (rail === null || panel === null || brand === null || row === null) return;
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
    expect(row).not.toBeNull();
    await userEvent.click(row as Element);
    const input = container.querySelector("input.bear-side-search");
    expect(input).not.toBeNull();
    expect(container.querySelector(".bear-side-searchrow")).toBeNull();
    const brand = container.querySelector(".bear-side-brand");
    const panel = container.querySelector(".bear-side-panel");
    const today = screen.getByRole("button", { name: navStrings.today });
    if (brand === null || panel === null || input === null) return;
    expect(brand.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(panel.contains(input)).toBe(true);
    expect(input.compareDocumentPosition(today) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();

    fireEvent.keyDown(input, { key: "Escape" });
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
});

/** 问你一下 #196：侧栏「待答」标签（与「今天有课」的点分开）。 */
describe("BearSidebar 待答标签 (#196)", () => {
  it("科目文件夹和会话行在 waiting 时带「待答」标签", async () => {
    const subject = folder({
      key: "course:ctm",
      name: "CTM",
      waiting: true,
      rows: [lessonRow({ file: "e1", title: "D5 集合", waiting: true }), lessonRow({ file: "e2", title: "D4 逻辑" })],
    });
    const { container } = renderSidebar({ folders: [subject] });
    const head = container.querySelector(".bear-side-folder-head");
    const headTag = head?.querySelector(".bear-side-ask");
    expect(headTag?.getAttribute("aria-label")).toBe(askStrings.waitingDot);
    expect(headTag?.textContent).toBe(askStrings.waitingTag);
    await userEvent.click(screen.getByLabelText("展开 / 收起"));
    const waitingRow = screen.getByTitle("D5 集合");
    expect(waitingRow.querySelector(".bear-side-ask")?.textContent).toBe(askStrings.waitingTag);
    const otherRow = screen.getByTitle("D4 逻辑");
    expect(otherRow.querySelector(".bear-side-ask")).toBeNull();
  });

  it("文件夹同时有「今天有课」点和待答时只显示待答标签", () => {
    const subject = folder({ waiting: true, dot: "today" });
    const { container } = renderSidebar({ folders: [subject] });
    const head = container.querySelector(".bear-side-folder-head");
    expect(head?.querySelector(".bear-side-ask")).not.toBeNull();
    expect(head?.querySelector(".bear-side-dot")).toBeNull();
  });

  it("文件夹只有「今天有课」时照旧画点，不画待答标签", () => {
    const subject = folder({ dot: "today" });
    const { container } = renderSidebar({ folders: [subject] });
    const head = container.querySelector(".bear-side-folder-head");
    expect(head?.querySelector(".bear-side-dot")?.getAttribute("aria-label")).toBe("今天有课");
    expect(head?.querySelector(".bear-side-ask")).toBeNull();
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
    renderSidebar({
      tiles: [{ key: "today", value: "0 / 2 项", sub: "", warn: true }],
      sidebarView: view({ controlWaiting: true }),
    });
    const today = screen.getByRole("button", { name: /总控/ });
    expect(today.getAttribute("aria-label")).toContain(askStrings.waitingTag);
    expect(today.querySelector(".bear-side-rail-dot")).not.toBeNull();
    expect(today.querySelector('.bear-side-rail-dot[data-warn="true"]')).toBeNull();
  });
});

describe("BearSidebar 回收站 (#175)", () => {
  it("其他一节下写「回收站 · n」，点了进回收站页", async () => {
    const onPage = vi.fn();
    renderSidebar({ folders: [folder({ key: "other", name: navStrings.other })], trashCount: 2, onPage });
    const row = screen.getByTitle(trashStrings.title);
    expect(row.textContent).toBe(trashStrings.nav(2));

    await userEvent.click(row);
    expect(onPage).toHaveBeenCalledWith("trash");
  });

  it("回收站为空时只写「回收站」", () => {
    renderSidebar({ folders: [folder({ key: "other", name: navStrings.other })], trashCount: 0 });
    expect(screen.getByTitle(trashStrings.title).textContent).toBe(trashStrings.title);
  });

  it("没有其他会话时也留一行回收站", () => {
    renderSidebar({ trashCount: 1 });
    expect(screen.getByTitle(trashStrings.title).textContent).toBe(trashStrings.nav(1));
  });
});

describe("BearSidebar 回收站行与「其他」对齐 (#175 r1)", () => {
  it("回收站行的字号、字重、颜色与「其他」相同", () => {
    const head = cssRule('[data-skin="bear"] .bear-side-minor .bear-side-folder-head');
    const trash = cssRule('[data-skin="bear"] .bear-side-minor .bear-side-trash');
    for (const property of ["font-size", "font-weight", "color"]) {
      expect(decl(trash, property), property).toBe(decl(head, property));
    }
  });

  it("回收站行的左内边距让文字落在「其他」文字的左缘", () => {
    const trash = cssRule('[data-skin="bear"] .bear-side-minor .bear-side-trash');
    expect(decl(trash, "padding-left")).toBe("26px");
  });
});

describe("BearSidebar 科目组以前的上课对话 (#623)", () => {
  function pastRows() {
    return [
      lessonRow({ file: "e1", title: "D9 12-18 数学归纳法", lesson: "D9", date: "12-18", topic: "数学归纳法" }),
      lessonRow({ file: "e2", title: "D8 12-16 显式通项", lesson: "D8", date: "12-16", topic: "显式通项" }),
      lessonRow({ file: "e3", title: "D7 12-14 分情况证明", lesson: "D7", date: "12-14", topic: "分情况证明" }),
      lessonRow({ file: "e4", title: "D6 12-11 直接证明", lesson: "D6", date: "12-11", topic: "直接证明" }),
      lessonRow({ file: "e5", title: "D5 12-09 嵌套量词", lesson: "D5", date: "12-09", topic: "嵌套量词" }),
    ];
  }

  it("默认只有一行「以前的上课对话 N」，点开出 3 条和「更早」", async () => {
    const subject = folder({ rows: pastRows() });
    renderSidebar({ folders: [subject] });
    await userEvent.click(screen.getByLabelText("展开 / 收起"));
    const label = screen.getByText(navStrings.pastLessons(5));
    const head = label.closest("button");
    expect(head?.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByTitle("D9 12-18 数学归纳法")).toBeNull();
    await userEvent.click(head as HTMLElement);
    expect(head?.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByTitle("D9 12-18 数学归纳法")).toBeTruthy();
    expect(screen.getByTitle("D8 12-16 显式通项")).toBeTruthy();
    expect(screen.getByTitle("D7 12-14 分情况证明")).toBeTruthy();
    expect(screen.queryByTitle("D6 12-11 直接证明")).toBeNull();
    expect(screen.getByText(navStrings.older(2))).toBeTruthy();
    const first = screen.getByTitle("D9 12-18 数学归纳法");
    expect(first.querySelector(".bear-side-lesson")?.textContent).toBe("D9");
    expect(first.querySelector(".bear-side-date")?.textContent).toBe("12-18");
    expect(first.querySelector(".bear-side-topic")?.textContent).toBe("数学归纳法");
  });

  it("当前会话在里面时默认展开", () => {
    const subject = folder({ rows: [lessonRow({ file: "e1", title: "D5 量词", current: true })] });
    renderSidebar({ folders: [subject] });
    expect(screen.getByTitle("D5 量词")).toBeTruthy();
    expect(screen.getByText(navStrings.pastLessons(1)).closest("button")?.getAttribute("aria-expanded")).toBe("true");
  });

  it("搜索时默认展开", async () => {
    const subject = folder({
      rows: [lessonRow({ file: "e1", title: "D5 量词" }), lessonRow({ file: "e2", title: "D4 逻辑" })],
    });
    renderSidebar({ folders: [subject] });
    await userEvent.click(screen.getByRole("button", { name: navStrings.search }));
    await userEvent.type(screen.getByPlaceholderText(navStrings.searchPlaceholder), "量词");
    expect(screen.getByTitle("D5 量词")).toBeTruthy();
    expect(screen.getByText(navStrings.pastLessons(1))).toBeTruthy();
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
    await userEvent.click(screen.getByLabelText("展开 / 收起"));
    await userEvent.click(screen.getByText(navStrings.pastLessons(3)).closest("button") as HTMLElement);
    const titled = screen.getByTitle("抽象机语义");
    expect(titled.querySelector(".bear-side-date")?.textContent).toBe("12-16");
    expect(titled.textContent).toContain("抽象机语义");
    const opened = screen.getByTitle(strings.actions.open);
    expect(opened.querySelector(".bear-side-date")?.textContent).toBe("12-01");
    expect(opened.textContent).toContain("离散数学");
    const resumed = screen.getByTitle(strings.actions.resume);
    expect(resumed.querySelector(".bear-side-date")?.textContent).toBe("11-30");
    expect(resumed.textContent).toContain("离散数学");
  });

  it("书的会话照旧直接列在下面", async () => {
    const subject = folder({
      rows: [
        lessonRow({ file: "e1", title: "D5 量词", lesson: "D5", date: "12-09", topic: "量词" }),
        lessonRow({ file: "b1", title: "Epp", book: true }),
      ],
    });
    renderSidebar({ folders: [subject] });
    await userEvent.click(screen.getByLabelText("展开 / 收起"));
    expect(screen.getByTitle("Epp")).toBeTruthy();
    expect(screen.getByText(navStrings.pastLessons(1))).toBeTruthy();
    expect(screen.queryByTitle("D5 量词")).toBeNull();
  });

  it("收着时有待答标签和呼吸点", async () => {
    const waiting = folder({
      key: "subject:waiting",
      name: "等答",
      rows: [lessonRow({ file: "e1", title: "D5 量词", waiting: true })],
    });
    const busy = folder({
      key: "subject:busy",
      name: "在答",
      rows: [lessonRow({ file: "e2", title: "D4 逻辑", busy: true })],
    });
    const { container } = renderSidebar({ folders: [waiting, busy] });
    for (const caret of screen.getAllByLabelText("展开 / 收起")) await userEvent.click(caret);
    const heads = [...container.querySelectorAll(".bear-side-past-head")];
    expect(heads[0]?.querySelector(".bear-side-ask")?.textContent).toBe(askStrings.waitingTag);
    expect(heads[0]?.querySelector(".bear-side-pulse")).toBeNull();
    expect(heads[1]?.querySelector(".bear-side-pulse")?.getAttribute("aria-label")).toBe(navStrings.busy);
    expect(heads[1]?.querySelector(".bear-side-ask")).toBeNull();
  });

  it("什么都没有的科目组不画箭头，名字左缘对齐", () => {
    const subject = folder({
      rows: [],
      today: { label: "", full: "离散", topic: "", busy: false, active: false, started: false, when: "today", open: vi.fn() },
    });
    const { container } = renderSidebar({ folders: [subject] });
    expect(screen.queryByLabelText("展开 / 收起")).toBeNull();
    expect(container.querySelector(".bear-side-folder-kids")).toBeNull();
    const headrow = container.querySelector(".bear-side-folder-headrow");
    expect(headrow?.getAttribute("data-solo")).toBe("true");
    expect(screen.getByTitle("离散数学").textContent).toBe("离散数学");
    const css = cssRule('[data-skin="bear"] .bear-side-folder-headrow[data-solo] > .bear-side-folder-head');
    expect(decl(css, "padding-left")).toBe("26px");
  });

  it("科目组里没有开课、接着上课、接着学", () => {
    const folders = [
      folder({
        key: "subject:a",
        name: "甲",
        rows: [lessonRow({ file: "e1", title: "D5 量词" })],
        today: { label: "D5", full: "甲 D5", topic: "", busy: false, active: false, started: false, when: "today", open: vi.fn() },
      }),
      folder({
        key: "subject:b",
        name: "乙",
        rows: [lessonRow({ file: "e2", title: "D4 逻辑" })],
        today: { label: "D4", full: "乙 D4", topic: "", busy: false, active: false, started: true, when: "today", open: vi.fn() },
      }),
      folder({
        key: "subject:c",
        name: "丙",
        rows: [lessonRow({ file: "e3", title: "D3 命题" })],
        today: { label: "D3", full: "丙 D3", topic: "", busy: false, active: false, started: true, when: "learning", date: null, open: vi.fn() },
      }),
    ];
    const { container } = renderSidebar({ folders });
    expect(container.textContent).not.toContain(navStrings.startLesson);
    expect(container.textContent).not.toContain(navStrings.continueLesson);
    expect(container.textContent).not.toContain(navStrings.continueLearning);
    expect(container.querySelector(".bear-side-today")).toBeNull();
  });

  it("拖一条科目组里的对话进自建文件夹照旧能用", async () => {
    const api = customApi();
    const subject = folder({ rows: [lessonRow({ file: "e1", title: "D5 量词", current: true })] });
    const mine = folder({ key: "custom:f1", name: "考研", custom: true });
    const { container } = renderSidebar({ api, folders: [subject, mine] });
    const row = screen.getByTitle("D5 量词");
    const target = container.querySelector('.bear-side-folder[data-key="custom:f1"]');
    if (target === null) throw new Error("missing custom folder");
    const dataTransfer = {
      setData: vi.fn(),
      getData: () => "e1",
    };
    fireEvent.dragStart(row, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });
    expect(api.move).toHaveBeenCalledWith("e1", "f1");
  });
});
