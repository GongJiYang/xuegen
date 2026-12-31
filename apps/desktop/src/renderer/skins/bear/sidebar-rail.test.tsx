import { useState, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BearSidebar } from "./sidebar.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { Folder } from "../../core/nav/folders.js";
import type { CustomFoldersApi } from "../../core/nav/use-custom-folders.js";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import type { PanelTile } from "../../core/board/panel.js";
import { navStrings } from "../../core/nav/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { useSidebarCollapsed } from "../../core/nav/use-sidebar-collapsed.js";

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

function customApi(): CustomFoldersApi {
  return { folders: [], rename: vi.fn(), remove: vi.fn(), move: vi.fn() };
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
  onOpenSubject = vi.fn(),
  subjectId = null as string | null,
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
      customApi={customApi()}
      createSubject={createSubjectApi()}
      onPickSession={vi.fn()}
      onOpenSubject={onOpenSubject}
      subjectId={subjectId}
    />,
  );
}

function railLabels(container: HTMLElement): string[] {
  return [...container.querySelectorAll(".bear-side-rail .bear-side-rail-item")].map(
    (item) => item.getAttribute("aria-label") ?? "",
  );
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
      customApi={customApi()}
      createSubject={createSubjectApi()}
      onPickSession={vi.fn()}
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

  it("收起时列表方块和画布图标留在窄栏里，方块也有提示、没有 title", async () => {
    const onOpenSubject = vi.fn();
    const { container } = renderSidebar({
      collapsed: true,
      page: "subject",
      onOpenSubject,
      subjectId: "discrete",
      folders: [folder({ today: { label: "D9", full: "离散 D9", topic: "强归纳", busy: false, active: false, started: true, when: "learning", date: null, open: vi.fn() } })],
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
