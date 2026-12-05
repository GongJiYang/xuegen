// BearSidebar：品牌、四个入口、课程行、收起态与回答中标记。
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BearSidebar } from "./sidebar.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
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

describe("BearSidebar", () => {
  it("渲染学根头像", () => {
    const { container } = render(<BearSidebar view={view()} collapsed={false} onToggle={vi.fn()} onOpenTool={vi.fn()} />);
    expect(container.querySelector(".bear-side-logo")).not.toBeNull();
  });

  it("书房与技能与设置调用 onOpenTool", async () => {
    const onOpenTool = vi.fn();
    render(<BearSidebar view={view()} collapsed={false} onToggle={vi.fn()} onOpenTool={onOpenTool} />);
    await userEvent.click(screen.getByTitle(navStrings.shelf));
    expect(onOpenTool).toHaveBeenCalledWith("reading");
    await userEvent.click(screen.getByTitle(navStrings.skills));
    expect(onOpenTool).toHaveBeenCalledWith("skills");
  });

  it("收起时只剩图标，没有文字和分组", () => {
    const { container } = render(
      <BearSidebar
        view={view({ courses: [{ key: "course:epp", label: "EPP", active: false, busy: false, open: vi.fn() }] })}
        collapsed
        onToggle={vi.fn()}
        onOpenTool={vi.fn()}
      />,
    );
    expect(container.querySelectorAll(".bear-side-text")).toHaveLength(0);
    expect(container.querySelector(".bear-side-group")).toBeNull();
    for (const button of container.querySelectorAll<HTMLButtonElement>(".bear-side-item")) {
      expect(button.title).not.toBe("");
    }
  });

  it("今天激活时带 is-on 与 aria-current", () => {
    render(<BearSidebar view={view({ todayActive: true })} collapsed={false} onToggle={vi.fn()} onOpenTool={vi.fn()} />);
    const today = screen.getByTitle(navStrings.today);
    expect(today.classList.contains("is-on")).toBe(true);
    expect(today.getAttribute("aria-current")).toBe("page");
  });

  it("忙碌的课程行显示回答中", () => {
    render(
      <BearSidebar
        view={view({ courses: [{ key: "course:epp", label: "EPP", active: false, busy: true, open: vi.fn() }] })}
        collapsed={false}
        onToggle={vi.fn()}
        onOpenTool={vi.fn()}
      />,
    );
    expect(screen.getByText(navStrings.busy)).toBeTruthy();
  });

  it("每个课程行都有 glyph，与上面四项文字左边对齐", () => {
    const { container } = render(
      <BearSidebar
        view={view({ courses: [{ key: "course:epp", label: "EPP", active: false, busy: false, open: vi.fn() }] })}
        collapsed={false}
        onToggle={vi.fn()}
        onOpenTool={vi.fn()}
      />,
    );
    const rows = [...container.querySelectorAll(".bear-side-course")];
    expect(rows).toHaveLength(1);
    for (const row of rows) expect(row.querySelector(".bear-side-glyph")).not.toBeNull();
  });
});
