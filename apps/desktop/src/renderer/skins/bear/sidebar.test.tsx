// BearSidebar：品牌、今天 / 计划本 / 书房 / 领域 / 卡片、科目文件夹、收起态与角标。
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BearSidebar } from "./sidebar.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { Folder } from "../../core/nav/folders.js";
import type { CustomFoldersApi } from "../../core/nav/use-custom-folders.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import type { PanelTile } from "../../core/board/panel.js";
import { navStrings } from "../../core/nav/strings.js";

afterEach(cleanup);

function view(overrides: Partial<SidebarView> = {}): SidebarView {
  return {
    todayActive: false,
    onToday: vi.fn(),
    courses: [],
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
    ask: null,
    dot: "none",
    ...overrides,
  };
}

function customApi(overrides: Partial<CustomFoldersApi> = {}): CustomFoldersApi {
  return {
    folders: [],
    create: vi.fn(),
    rename: vi.fn(),
    remove: vi.fn(),
    move: vi.fn(),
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
  onPickSession = vi.fn(),
}: {
  page?: NavPage;
  onPage?: (page: NavPage) => void;
  onOpenTool?: (tool: string) => void;
  collapsed?: boolean;
  sidebarView?: SidebarView;
  tiles?: PanelTile[];
  folders?: Folder[];
  api?: CustomFoldersApi;
  onPickSession?: (file: string) => void;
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
      onPickSession={onPickSession}
    />,
  );
}

describe("BearSidebar", () => {
  it("渲染学根头像", () => {
    const { container } = renderSidebar();
    expect(container.querySelector(".bear-side-logo")).not.toBeNull();
  });

  it("有「领域」", () => {
    renderSidebar();
    expect(screen.getByTitle(navStrings.domain)).toBeTruthy();
  });

  it("书房走页面切换，不再调 onOpenTool；技能与设置仍是弹框", async () => {
    const onPage = vi.fn();
    const onOpenTool = vi.fn();
    renderSidebar({ onPage, onOpenTool });
    await userEvent.click(screen.getByTitle(navStrings.shelf));
    expect(onPage).toHaveBeenCalledWith("shelf");
    expect(onOpenTool).not.toHaveBeenCalled();

    await userEvent.click(screen.getByTitle(navStrings.planbook));
    expect(onPage).toHaveBeenCalledWith("planbook");
    await userEvent.click(screen.getByTitle(navStrings.cards));
    expect(onPage).toHaveBeenCalledWith("cards");
    await userEvent.click(screen.getByTitle(navStrings.domain));
    expect(onPage).toHaveBeenCalledWith("domain");

    await userEvent.click(screen.getByTitle(navStrings.skills));
    expect(onOpenTool).toHaveBeenCalledWith("skills");
  });

  it("page=shelf 时「书房」是当前页，「今天」不是", () => {
    renderSidebar({ page: "shelf", sidebarView: view({ todayActive: true }) });
    expect(screen.getByTitle(navStrings.shelf).classList.contains("is-on")).toBe(true);
    expect(screen.getByTitle(navStrings.today).classList.contains("is-on")).toBe(false);
  });

  it("收起时只剩图标，没有文字和分组", () => {
    const { container } = renderSidebar({
      collapsed: true,
      sidebarView: view({
        courses: [{ key: "course:epp", label: "EPP", active: false, busy: false, open: vi.fn() }],
      }),
      folders: [folder({ rows: [{ file: "e1", title: "D5 集合", time: "09:00", current: false }] })],
    });
    expect(container.querySelectorAll(".bear-side-text")).toHaveLength(0);
    expect(container.querySelector(".bear-side-group")).toBeNull();
    expect(container.querySelector(".bear-side-folder")).toBeNull();
    for (const button of container.querySelectorAll<HTMLButtonElement>(".bear-side-item")) {
      expect(button.title).not.toBe("");
    }
  });

  it("今天激活时带 is-on 与 aria-current", () => {
    renderSidebar({ sidebarView: view({ todayActive: true }) });
    const today = screen.getByTitle(navStrings.today);
    expect(today.classList.contains("is-on")).toBe(true);
    expect(today.getAttribute("aria-current")).toBe("page");
  });
});

describe("BearSidebar 科目文件夹", () => {
  it("「＋ 科目」按钮点开后出现占位「科目名」的输入框", async () => {
    renderSidebar();
    await userEvent.click(screen.getByText("＋ 科目"));
    expect(screen.getByPlaceholderText("科目名")).toBeTruthy();
  });

  it("渲染科目文件夹和组标题", () => {
    const { container } = renderSidebar({ folders: [folder()] });
    expect(container.querySelector(".bear-side-group-label")?.textContent).toBe(navStrings.subjects);
    expect(screen.getByTitle("离散数学")).toBeTruthy();
  });

  it("点文件夹头展开 / 收起", async () => {
    const subject = folder({ rows: [{ file: "e1", title: "D5 集合", time: "09:00", current: false }] });
    renderSidebar({ folders: [subject] });
    expect(screen.queryByTitle("D5 集合")).toBeNull();
    await userEvent.click(screen.getByTitle("离散数学"));
    expect(screen.getByTitle("D5 集合")).toBeTruthy();
    await userEvent.click(screen.getByTitle("离散数学"));
    expect(screen.queryByTitle("D5 集合")).toBeNull();
  });

  it("超过 5 条出「更多…」，点开列出全部", async () => {
    const rows = Array.from({ length: 6 }, (_, index) => ({
      file: `e${index}`,
      title: `会话 ${index + 1}`,
      time: "09:00",
      current: false,
    }));
    renderSidebar({ folders: [folder({ rows })] });
    await userEvent.click(screen.getByTitle("离散数学"));
    expect(screen.queryByTitle("会话 6")).toBeNull();
    await userEvent.click(screen.getByText(navStrings.more));
    expect(screen.getByTitle("会话 6")).toBeTruthy();
  });

  it("点会话行切到会话页并按文件打开", async () => {
    const onPage = vi.fn();
    const onPickSession = vi.fn();
    renderSidebar({
      onPage,
      onPickSession,
      folders: [folder({ rows: [{ file: "e1", title: "D5 集合", time: "09:00", current: false }] })],
    });
    await userEvent.click(screen.getByTitle("离散数学"));
    await userEvent.click(screen.getByTitle("D5 集合"));
    expect(onPage).toHaveBeenCalledWith("session");
    expect(onPickSession).toHaveBeenCalledWith("e1");
  });

  it("点「＋ 在离散数学里问」调这一科的 ask", async () => {
    const ask = vi.fn();
    const onPage = vi.fn();
    renderSidebar({ onPage, folders: [folder({ ask })] });
    await userEvent.click(screen.getByTitle("离散数学"));
    await userEvent.click(screen.getByText(navStrings.askIn("离散数学")));
    expect(onPage).toHaveBeenCalledWith("session");
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("今天的课显示「课 · 」并在回答中时标出", async () => {
    const open = vi.fn();
    renderSidebar({
      folders: [
        folder({
          today: { label: "D5", full: "离散 D5", busy: true, active: false, started: false, open },
          dot: "today",
        }),
      ],
    });
    expect(screen.getByTitle("离散 D5").textContent).toContain(`${navStrings.lessonPrefix}D5`);
    expect(screen.getByTitle("离散 D5").textContent).not.toContain("离散 D5");
    expect(screen.getByText(navStrings.busy)).toBeTruthy();
  });

  it("今天的课没有课次时显示「开课」", () => {
    renderSidebar({
      folders: [
        folder({
          today: { label: "", full: "离散", busy: false, active: false, started: false, open: vi.fn() },
          dot: "today",
        }),
      ],
    });
    expect(screen.getByTitle("离散").textContent).toContain(navStrings.startLesson);
    expect(screen.getByTitle("离散").textContent).not.toContain(navStrings.lessonPrefix);
  });

  it("今天上过、没有课次的课显示「接着上课」", () => {
    renderSidebar({
      folders: [
        folder({
          today: { label: "", full: "离散", busy: false, active: false, started: true, open: vi.fn() },
          dot: "today",
        }),
      ],
    });
    expect(screen.getByTitle("离散").textContent).toContain(navStrings.continueLesson);
    expect(screen.getByTitle("离散").textContent).not.toContain(navStrings.startLesson);
  });

  it("新建文件夹：输入名字回车后出现并调 create", async () => {
    const api = customApi();
    renderSidebar({ api });
    await userEvent.click(screen.getByText(navStrings.newFolder));
    await userEvent.type(screen.getByPlaceholderText(navStrings.folderNamePlaceholder), "考研{Enter}");
    expect(api.create).toHaveBeenCalledWith("考研");
    expect(screen.queryByPlaceholderText(navStrings.folderNamePlaceholder)).toBeNull();
  });

  it("拖放会话进自建文件夹调 move(file, id)", async () => {
    const api = customApi();
    const mine = folder({
      key: "custom:f1",
      name: "考研",
      custom: true,
      rows: [{ file: "e1", title: "D5 集合", time: "09:00", current: true }],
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
    const subject = folder({ rows: [{ file: "e1", title: "D5 集合", time: "09:00", current: true }] });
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

  it("今天 / 计划本 / 书房各有角标，文字与原统计条一致", () => {
    const { container } = renderSidebar({ tiles });
    const badges = [...container.querySelectorAll(".bear-side-badge")].map((el) => el.textContent);
    expect(badges).toEqual(["0 / 4 项", "本周 3 / 17 项", "3 本在读"]);
  });

  it("warn 的角标带 data-warn", () => {
    const { container } = renderSidebar({
      tiles: [{ key: "shelf", value: "3 本在读", sub: "", warn: true }],
    });
    const warn = container.querySelector(".bear-side-badge[data-warn]");
    expect(warn?.textContent).toBe("3 本在读");
  });

  it("底部有一行周期进度", () => {
    const { container } = renderSidebar({ tiles });
    const cycle = container.querySelector(".bear-side-cycle");
    expect(cycle?.textContent).toContain("C1 · 第 2 周");
    expect(cycle?.textContent).toContain("预计 12-29 收尾");
  });

  it("收起时没有角标和周期", () => {
    const { container } = renderSidebar({ collapsed: true, tiles });
    expect(container.querySelector(".bear-side-badge")).toBeNull();
    expect(container.querySelector(".bear-side-cycle")).toBeNull();
  });
});

/** 总控改版 7/7：⌘K 侧栏搜索会话。 */
describe("BearSidebar 滚动提示", () => {
  function setScroll(el: Element, { scrollHeight, clientHeight, scrollTop }: { scrollHeight: number; clientHeight: number; scrollTop: number }): void {
    Object.defineProperty(el, "scrollHeight", { configurable: true, value: scrollHeight });
    Object.defineProperty(el, "clientHeight", { configurable: true, value: clientHeight });
    Object.defineProperty(el, "scrollTop", { configurable: true, value: scrollTop });
  }

  it("还能往下滚时给滚动区加 data-more，到底后去掉", () => {
    const { container } = renderSidebar();
    const main = container.querySelector(".bear-side-main");
    expect(main).not.toBeNull();
    if (main === null) return;

    setScroll(main, { scrollHeight: 500, clientHeight: 300, scrollTop: 0 });
    fireEvent.scroll(main);
    expect(main.getAttribute("data-more")).toBe("true");

    setScroll(main, { scrollHeight: 500, clientHeight: 300, scrollTop: 200 });
    fireEvent.scroll(main);
    expect(main.getAttribute("data-more")).toBeNull();
  });

  it("内容装得下时一开始就没有 data-more", () => {
    const { container } = renderSidebar();
    const main = container.querySelector(".bear-side-main");
    expect(main).not.toBeNull();
    if (main === null) return;

    setScroll(main, { scrollHeight: 300, clientHeight: 300, scrollTop: 0 });
    fireEvent.scroll(main);
    expect(main.getAttribute("data-more")).toBeNull();
  });
});

describe("BearSidebar 搜索", () => {
  function folders(): Folder[] {
    return [
      folder({
        key: "subject:discrete",
        name: "离散数学",
        rows: [
          { file: "e1", title: "D5 量词", time: "11:30", current: false },
          { file: "e2", title: "D4 逻辑", time: "10:00", current: false },
        ],
      }),
      folder({
        key: "subject:ctm",
        name: "编程范式",
        rows: [{ file: "c1", title: "CTM D1", time: "09:00", current: false }],
      }),
    ];
  }

  it("搜索按钮用内联 SVG 图标", () => {
    renderSidebar({ folders: folders() });
    const button = screen.getByRole("button", { name: navStrings.search });
    const svg = button.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute("width")).toBe("18");
    expect(svg?.getAttribute("height")).toBe("18");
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
