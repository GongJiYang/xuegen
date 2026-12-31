import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { CustomFoldersApi } from "../../core/nav/use-custom-folders.js";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import type { PanelTile } from "../../core/board/panel.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { navStrings } from "../../core/nav/strings.js";
import { BearSidebar } from "./sidebar.js";
import { IconCanvas } from "./side-icons.js";
import { sidebarCanvasItems } from "./sidebar-canvases.js";
import { readBearCss } from "./read-bear-css.js";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function item(id: string, over: Partial<CanvasListItem> = {}): CanvasListItem {
  return {
    id,
    title: id,
    subject: null,
    type: "note",
    created: "2026-12-01T00:00:00.000Z",
    updated: "2026-12-22T09:00:00.000Z",
    nodes: 0,
    ...over,
  };
}

function view(): SidebarView {
  return { todayActive: false, onToday: vi.fn(), courses: [], controlWaiting: false };
}

function customApi(): CustomFoldersApi {
  return { folders: [], rename: vi.fn(), remove: vi.fn(), move: vi.fn() };
}

function createSubjectApi(): CreateSubjectApi {
  return { create: vi.fn().mockResolvedValue(true), busy: false, error: null, clearError: vi.fn() };
}

function renderSidebar({
  collapsed = false,
  page = "session" as NavPage,
  canvases = [] as CanvasListItem[],
  canvasId = null as string | null,
  onOpenCanvas = vi.fn(),
  onCreateCanvas = vi.fn(),
  onRenameCanvas = vi.fn(),
  onTrashCanvas = vi.fn(),
  onToggle = vi.fn(),
} = {}) {
  return render(
    <BearSidebar
      view={view()}
      page={page}
      onPage={vi.fn()}
      collapsed={collapsed}
      onToggle={onToggle}
      onOpenTool={vi.fn() as never}
      tiles={[] as PanelTile[]}
      folders={[]}
      customApi={customApi()}
      createSubject={createSubjectApi()}
      onPickSession={vi.fn()}
      canvases={canvases}
      canvasId={canvasId}
      onOpenCanvas={onOpenCanvas}
      onCreateCanvas={onCreateCanvas}
      onRenameCanvas={onRenameCanvas}
      onTrashCanvas={onTrashCanvas}
    />,
  );
}

describe("SidebarCanvases", () => {
  it("shows the group title and new button even with no canvases, with no empty explanation", async () => {
    const onCreateCanvas = vi.fn();
    const { container } = renderSidebar({ onCreateCanvas });
    expect(container.textContent).toContain(canvasStrings.groupTitle);
    expect(container.querySelector(".bear-side-canvas")).toBeNull();
    const add = screen.getByRole("button", { name: canvasStrings.newCanvas });
    await userEvent.click(add);
    expect(onCreateCanvas).toHaveBeenCalledTimes(1);
  });

  it("sorts by updated time, shows 8 first and expands the rest with 更多 N 张", async () => {
    const items = Array.from({ length: 10 }, (_, index) =>
      item(`c${index + 1}`, {
        title: `画布 ${index + 1}`,
        updated: `2026-12-${String(22 - index).padStart(2, "0")}T09:00:00.000Z`,
      }),
    );
    const shuffled = [items[5]!, items[0]!, ...items.slice(1, 5), ...items.slice(6)];
    renderSidebar({ canvases: shuffled });
    expect(screen.getByTitle("画布 1")).toBeTruthy();
    expect(screen.getByTitle("画布 8")).toBeTruthy();
    expect(screen.queryByTitle("画布 9")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.more(2) }));
    expect(screen.getByTitle("画布 10")).toBeTruthy();
  });

  it("shows untitled placeholder, broken tag, current selection and opens on click", async () => {
    const onOpenCanvas = vi.fn();
    renderSidebar({
      canvases: [item("a", { title: "" }), item("b", { title: "坏掉", broken: true })],
      canvasId: "a",
      onOpenCanvas,
      page: "canvas",
    });
    const untitled = screen.getByTitle(canvasStrings.untitled);
    expect(untitled.classList.contains("is-on")).toBe(true);
    expect(screen.getByTitle("坏掉").textContent).toContain(canvasStrings.broken);
    await userEvent.click(screen.getByTitle("坏掉"));
    expect(onOpenCanvas).toHaveBeenCalledWith("b");
  });

  it("row more button has an accessible name and expanded state", async () => {
    renderSidebar({ canvases: [item("a", { title: "甲" })] });
    const more = screen.getByRole("button", { name: "甲 的更多操作" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
  });

  it("renames inline, saves on blur, and cancels only on Escape", async () => {
    const onRenameCanvas = vi.fn();
    renderSidebar({ canvases: [item("a", { title: "旧名字" })], onRenameCanvas });
    await userEvent.click(screen.getByText("⋯"));
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.rename }));
    const input = screen.getByDisplayValue("旧名字");
    await userEvent.clear(input);
    await userEvent.type(input, "失焦保存");
    fireEvent.blur(input);
    expect(onRenameCanvas).toHaveBeenCalledWith("a", "失焦保存");
  });

  it("renames inline with Enter and cancels with Escape", async () => {
    const onRenameCanvas = vi.fn();
    renderSidebar({ canvases: [item("a", { title: "旧名字" })], onRenameCanvas });
    await userEvent.click(screen.getByText("⋯"));
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.rename }));
    const input = screen.getByDisplayValue("旧名字");
    await userEvent.clear(input);
    await userEvent.type(input, "新名字{Enter}");
    expect(onRenameCanvas).toHaveBeenCalledWith("a", "新名字");

    await userEvent.click(screen.getByText("⋯"));
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.rename }));
    const again = screen.getByDisplayValue("旧名字");
    fireEvent.change(again, { target: { value: "不要" } });
    fireEvent.keyDown(again, { key: "Escape" });
    expect(screen.getByTitle("旧名字")).toBeTruthy();
  });

  it("moves a canvas to trash from the row menu", async () => {
    const onTrashCanvas = vi.fn();
    renderSidebar({ canvases: [item("a", { title: "甲" })], onTrashCanvas });
    await userEvent.click(screen.getByText("⋯"));
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moveToTrash }));
    expect(onTrashCanvas).toHaveBeenCalledWith("a");
  });

  it("filters canvases by title together with sidebar search", async () => {
    renderSidebar({
      canvases: [item("a", { title: "代数笔记" }), item("b", { title: "几何笔记" })],
    });
    await userEvent.click(screen.getByRole("button", { name: navStrings.search }));
    await userEvent.type(screen.getByPlaceholderText(navStrings.searchPlaceholder), "代数");
    expect(screen.getByTitle("代数笔记")).toBeTruthy();
    expect(screen.queryByTitle("几何笔记")).toBeNull();
  });

  it("collapsed sidebar shows a 画布 icon button that expands the sidebar", async () => {
    const onToggle = vi.fn();
    const { container } = renderSidebar({
      collapsed: true,
      canvases: [item("a", { title: "甲" })],
      onToggle,
    });
    expect(container.querySelector(".bear-side-canvas")).toBeNull();
    const button = screen.getByTitle(canvasStrings.groupTitle);
    expect(button.querySelector("svg")).not.toBeNull();
    await userEvent.click(button);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("canvas row text and rename input line up with subject folder names", () => {
    const css = readBearCss();
    const decl = (selector: string, property: string): string | null => {
      const start = css.indexOf(`${selector} {`);
      expect(start, selector).toBeGreaterThan(-1);
      const body = css.slice(start + selector.length + 2, css.indexOf("}", start));
      return body.match(new RegExp(`${property}:\\s*([^;]+);`))?.[1]?.trim() ?? null;
    };
    expect(decl('[data-skin="bear"] .bear-side-canvas-row .bear-side-canvas-open', "padding-left")).toBe("26px");
    expect(decl('[data-skin="bear"] .bear-side-canvas-input', "padding-left")).toBe("25px");
  });

  it("IconCanvas uses a 24 viewBox and 1.6 stroke", () => {
    const { container } = render(<IconCanvas />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(container.querySelectorAll("rect")).toHaveLength(2);
    expect(container.querySelector("line, path")).not.toBeNull();
    for (const element of container.querySelectorAll("rect, line, path")) {
      expect(element.getAttribute("stroke-width")).toBe("1.6");
    }
  });
});


describe("sidebarCanvasItems", () => {
  it("自己建的画布全留，科目画布只在科目不在侧栏时留下", () => {
    const items = [
      item("own", { title: "自己" }),
      item("sub", { title: "科目", subject: "discrete", home: true }),
      item("orphan", { title: "孤儿", subject: "gone", home: true }),
    ];
    expect(sidebarCanvasItems(items, ["discrete"]).map((one) => one.id)).toEqual(["own", "orphan"]);
  });

  it("科目清单还没读到时科目画布先不列", () => {
    const items = [
      item("own", { title: "自己" }),
      item("sub", { title: "科目", subject: "discrete", home: true }),
    ];
    expect(sidebarCanvasItems(items, null).map((one) => one.id)).toEqual(["own"]);
  });

  it("一科有两张 home 时只藏选中的那张，多出的和坏文件照常列出", () => {
    const items = [
      item("late", { title: "晚", subject: "discrete", home: true, created: "2026-02-01T00:00:00.000Z" }),
      item("early", { title: "早", subject: "discrete", home: true, created: "2026-01-01T00:00:00.000Z" }),
      item("broken", { title: "坏", subject: "discrete", home: true, broken: true, created: "2025-01-01T00:00:00.000Z" }),
    ];
    expect(sidebarCanvasItems(items, ["discrete"]).map((one) => one.id)).toEqual(["late", "broken"]);
  });
});
