// BearSidebar：品牌、今天、计划本 / 书房 / 领域 / 卡片、课程行、收起态与回答中标记。
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BearSidebar } from "./sidebar.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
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

function renderSidebar({
  page = "session" as NavPage,
  onPage = vi.fn(),
  onOpenTool = vi.fn(),
  collapsed = false,
  sidebarView = view(),
}: {
  page?: NavPage;
  onPage?: (page: NavPage) => void;
  onOpenTool?: (tool: string) => void;
  collapsed?: boolean;
  sidebarView?: SidebarView;
} = {}) {
  return render(
    <BearSidebar
      view={sidebarView}
      page={page}
      onPage={onPage}
      collapsed={collapsed}
      onToggle={vi.fn()}
      onOpenTool={onOpenTool as never}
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
    });
    expect(container.querySelectorAll(".bear-side-text")).toHaveLength(0);
    expect(container.querySelector(".bear-side-group")).toBeNull();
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

  it("点课程行回到会话并打开课程", async () => {
    const open = vi.fn();
    const onPage = vi.fn();
    renderSidebar({
      onPage,
      sidebarView: view({
        courses: [{ key: "course:epp", label: "EPP", active: false, busy: false, open }],
      }),
    });
    await userEvent.click(screen.getByTitle("EPP"));
    expect(onPage).toHaveBeenCalledWith("session");
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("忙碌的课程行显示回答中", () => {
    renderSidebar({
      sidebarView: view({
        courses: [{ key: "course:epp", label: "EPP", active: false, busy: true, open: vi.fn() }],
      }),
    });
    expect(screen.getByText(navStrings.busy)).toBeTruthy();
  });

  it("每个课程行都有 glyph，与上面各项文字左边对齐", () => {
    const { container } = renderSidebar({
      sidebarView: view({
        courses: [{ key: "course:epp", label: "EPP", active: false, busy: false, open: vi.fn() }],
      }),
    });
    const rows = [...container.querySelectorAll(".bear-side-course")];
    expect(rows).toHaveLength(1);
    for (const row of rows) expect(row.querySelector(".bear-side-glyph")).not.toBeNull();
  });
});
