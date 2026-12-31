import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import { CANVAS_TYPES } from "@shared/canvas-types.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { CustomFoldersApi } from "../../core/nav/use-custom-folders.js";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import type { PanelTile } from "../../core/board/panel.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { navStrings } from "../../core/nav/strings.js";
import { BearSidebar } from "./sidebar.js";
import { IconBookOpen, IconCanvas } from "./side-icons.js";
import { sidebarCanvasItems } from "../../core/nav/canvas-list.js";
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

function typeName(type: CanvasListItem["type"]): string {
  return CANVAS_TYPES.find((entry) => entry.id === type)?.name ?? type;
}

function titleWithType(title: string, type: CanvasListItem["type"] = "note"): string {
  return `${title} · ${typeName(type)}`;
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
  onChangeCanvasType = vi.fn(),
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
      onChangeCanvasType={onChangeCanvasType}
    />,
  );
}

async function openRowMenu(name: string): Promise<void> {
  await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions(name) }));
  await screen.findByRole("menu");
}

describe("侧栏画布列表", () => {
  it("没有画布时也显示画布标题和「新建」＋，没有空说明", async () => {
    const onCreateCanvas = vi.fn();
    const { container } = renderSidebar({ onCreateCanvas });
    expect(container.textContent).toContain(canvasStrings.groupTitle);
    expect(container.querySelector(".bear-side-row")).toBeNull();
    expect(container.textContent).not.toContain(canvasStrings.noCanvas);
    await userEvent.click(screen.getByRole("button", { name: navStrings.create }));
    await userEvent.click(screen.getByRole("menuitem", { name: new RegExp(CANVAS_TYPES[0]!.name) }));
    expect(onCreateCanvas).toHaveBeenCalledWith("note");
  });

  it("按最近改动时间倒序，全部列出，不再有「更多 N 张」", () => {
    const items = Array.from({ length: 10 }, (_, index) =>
      item(`c${index + 1}`, {
        title: `画布 ${index + 1}`,
        updated: `2026-12-${String(22 - index).padStart(2, "0")}T09:00:00.000Z`,
      }),
    );
    const shuffled = [items[5]!, items[0]!, ...items.slice(1, 5), ...items.slice(6)];
    const { container } = renderSidebar({ canvases: shuffled });
    const titles = [...container.querySelectorAll(".bear-side-row-main")].map((button) => button.getAttribute("title"));
    expect(titles).toEqual(Array.from({ length: 10 }, (_, index) => titleWithType(`画布 ${index + 1}`)));
    expect(screen.getByTitle(titleWithType("画布 10"))).toBeTruthy();
    expect(screen.queryByText(/更多 \d+ 张/)).toBeNull();
  });

  it("空标题写占位，坏文件写打不开，选中行带 aria-current，点了打开", async () => {
    const onOpenCanvas = vi.fn();
    renderSidebar({
      canvases: [item("a", { title: "" }), item("b", { title: "坏掉", broken: true })],
      canvasId: "a",
      onOpenCanvas,
      page: "canvas",
    });
    const untitled = screen.getByTitle(titleWithType(canvasStrings.untitled));
    expect(untitled.getAttribute("aria-current")).toBe("page");
    expect(untitled.closest(".bear-side-row")?.classList.contains("is-on")).toBe(true);
    const broken = screen.getByTitle(titleWithType("坏掉"));
    expect(broken.closest(".bear-side-row")?.textContent).toContain(canvasStrings.broken);
    await userEvent.click(broken);
    expect(onOpenCanvas).toHaveBeenCalledWith("b");
  });

  it("行尾 ⋯ 有读屏名字和展开状态", async () => {
    renderSidebar({ canvases: [item("a", { title: "甲" })] });
    const more = screen.getByRole("button", { name: "甲 的更多操作" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    await screen.findByRole("menu");
  });

  it("改名在行内变输入框，失焦保存", async () => {
    const onRenameCanvas = vi.fn();
    renderSidebar({ canvases: [item("a", { title: "旧名字" })], onRenameCanvas });
    await openRowMenu("旧名字");
    await userEvent.click(screen.getByRole("menuitem", { name: canvasStrings.rename }));
    const input = await screen.findByDisplayValue("旧名字");
    await userEvent.clear(input);
    await userEvent.type(input, "失焦保存");
    fireEvent.blur(input);
    expect(onRenameCanvas).toHaveBeenCalledWith("a", "失焦保存");
  });

  it("改名回车保存，Esc 取消", async () => {
    const onRenameCanvas = vi.fn();
    renderSidebar({ canvases: [item("a", { title: "旧名字" })], onRenameCanvas });
    await openRowMenu("旧名字");
    await userEvent.click(screen.getByRole("menuitem", { name: canvasStrings.rename }));
    const input = await screen.findByDisplayValue("旧名字");
    await userEvent.clear(input);
    await userEvent.type(input, "新名字{Enter}");
    expect(onRenameCanvas).toHaveBeenCalledWith("a", "新名字");

    await openRowMenu("旧名字");
    await userEvent.click(screen.getByRole("menuitem", { name: canvasStrings.rename }));
    const again = await screen.findByDisplayValue("旧名字");
    fireEvent.change(again, { target: { value: "不要" } });
    fireEvent.keyDown(again, { key: "Escape" });
    expect(screen.getByTitle(titleWithType("旧名字"))).toBeTruthy();
  });

  it("移到回收站从行菜单里点，菜单项用危险色", async () => {
    const onTrashCanvas = vi.fn();
    renderSidebar({ canvases: [item("a", { title: "甲" })], onTrashCanvas });
    await openRowMenu("甲");
    const trash = screen.getByRole("menuitem", { name: canvasStrings.moveToTrash });
    expect(trash.className).toContain("bear-menu-item--danger");
    await userEvent.click(trash);
    expect(onTrashCanvas).toHaveBeenCalledWith("a");
  });

  it("搜索时画布按标题过滤，过滤后的行照样有图标和菜单", async () => {
    renderSidebar({ canvases: [item("a", { title: "代数笔记" }), item("b", { title: "几何笔记" })] });
    await userEvent.click(screen.getByRole("button", { name: navStrings.search }));
    await userEvent.type(screen.getByPlaceholderText(navStrings.searchPlaceholder), "代数");
    expect(screen.getByTitle(titleWithType("代数笔记"))).toBeTruthy();
    expect(screen.queryByTitle(titleWithType("几何笔记"))).toBeNull();
    const row = screen.getByTitle(titleWithType("代数笔记")).closest(".bear-side-row");
    expect(row?.querySelector(".bear-side-row-icon svg")).not.toBeNull();
    const more = row?.querySelector<HTMLButtonElement>(".bear-side-row-more");
    if (more === null || more === undefined) throw new Error("no more button");
    await userEvent.click(more);
    await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.switchMenu }));
    expect(await screen.findByRole("menuitem", { name: canvasStrings.switchType("book") })).toBeTruthy();
  });

  it("收起时只有画布图标和方块，点画布图标展开侧栏", async () => {
    const onToggle = vi.fn();
    const { container } = renderSidebar({ collapsed: true, canvases: [item("a", { title: "甲" })], onToggle });
    expect(container.querySelector(".bear-side-row")).toBeNull();
    expect(container.querySelector(".bear-side-row-icon")).toBeNull();
    const button = screen.getByRole("button", { name: canvasStrings.groupTitle });
    expect(button.querySelector("svg")).not.toBeNull();
    await userEvent.click(button);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("行高 34，图标底块 26×26 圆角 7，改名输入框不带图标", async () => {
    const css = readBearCss();
    const decl = (selector: string, property: string): string | null => {
      const start = css.indexOf(`${selector} {`);
      expect(start, selector).toBeGreaterThan(-1);
      const body = css.slice(start + selector.length + 2, css.indexOf("}", start));
      return body.match(new RegExp(`${property}:\\s*([^;]+);`))?.[1]?.trim() ?? null;
    };
    expect(decl('[data-skin="bear"] .bear-side-row', "height")).toBe("34px");
    expect(decl('[data-skin="bear"] .bear-side-row-icon', "width")).toBe("26px");
    expect(decl('[data-skin="bear"] .bear-side-row-icon', "height")).toBe("26px");
    expect(decl('[data-skin="bear"] .bear-side-row-icon', "border-radius")).toBe("7px");
    expect(decl('[data-skin="bear"] .bear-side-row-input', "margin")).toBe("0");
    renderSidebar({ canvases: [item("a", { title: "旧名字", type: "book" })] });
    await openRowMenu("旧名字");
    await userEvent.click(screen.getByRole("menuitem", { name: canvasStrings.rename }));
    const input = await screen.findByDisplayValue("旧名字");
    expect(input.closest(".bear-side-row")?.querySelector(".bear-side-row-icon")).toBeNull();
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

  it("IconBookOpen 用摊开的书、24 viewBox 和 1.6 线宽", () => {
    const { container } = render(<IconBookOpen />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelectorAll("path")).toHaveLength(1);
    expect(container.querySelector("path")?.getAttribute("d")).toContain("M12 6.5");
    for (const element of container.querySelectorAll("path")) {
      expect(element.getAttribute("stroke-width")).toBe("1.6");
      expect(element.getAttribute("stroke-linejoin")).toBe("round");
    }
  });

  it("两类画布各显示对的图标，存着 note 又放了资料仍是画布笔记，坏文件写打不开", () => {
    const { container } = renderSidebar({
      canvases: [
        item("note", { title: "笔记", type: "note" }),
        item("note-material", { title: "有资料", type: "note", nodes: 3 }),
        item("book", { title: "书", type: "book" }),
        item("broken", { title: "坏", type: "book", broken: true }),
      ],
    });
    const iconOf = (key: string): SVGSVGElement => {
      const svg = container.querySelector<SVGSVGElement>(`.bear-side-row[data-key="canvas:${key}"] .bear-side-row-icon svg`);
      if (svg === null) throw new Error(`no icon ${key}`);
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      return svg;
    };
    expect(iconOf("note").querySelectorAll("rect")).toHaveLength(2);
    expect(iconOf("note-material").querySelectorAll("rect")).toHaveLength(2);
    expect(iconOf("book").querySelectorAll("rect")).toHaveLength(0);
    expect(iconOf("book").querySelector("path")?.getAttribute("d")).toContain("M12 6.5");
    expect(iconOf("broken").querySelectorAll("rect")).toHaveLength(0);
    expect(container.querySelector('.bear-side-row[data-key="canvas:broken"]')?.getAttribute("data-type")).toBe("book");
    expect(screen.getByTitle(titleWithType("笔记")).textContent).toContain("笔记");
    expect(screen.getByTitle(titleWithType("有资料")).textContent).toContain("有资料");
    expect(screen.getByTitle(titleWithType("书", "book")).textContent).toContain("书");
    expect(screen.getByTitle(titleWithType("坏", "book")).closest(".bear-side-row")?.textContent).toContain(canvasStrings.broken);
  });

  it("换成… 子菜单文字跟着类型变，坏文件没有这一项；点了调用对的一对，菜单收起焦点回到 ⋯", async () => {
    const onChangeCanvasType = vi.fn();
    renderSidebar({
      canvases: [item("note", { title: "笔记", type: "note" }), item("book", { title: "书", type: "book" }), item("broken", { title: "坏", broken: true })],
      onChangeCanvasType,
    });
    const noteMore = screen.getByRole("button", { name: "笔记 的更多操作" });
    await userEvent.click(noteMore);
    await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.switchMenu }));
    expect(screen.queryByRole("menuitem", { name: canvasStrings.switchType("note") })).toBeNull();
    await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.switchType("book") }));
    expect(onChangeCanvasType).toHaveBeenCalledWith("note", "book");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(document.activeElement).toBe(noteMore);

    const bookMore = screen.getByRole("button", { name: "书 的更多操作" });
    await userEvent.click(bookMore);
    await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.switchMenu }));
    expect(await screen.findByRole("menuitem", { name: canvasStrings.switchType("note") })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: canvasStrings.switchType("book") })).toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    await userEvent.click(screen.getByRole("button", { name: "坏 的更多操作" }));
    await screen.findByRole("menu");
    expect(screen.queryByRole("menuitem", { name: canvasStrings.switchMenu })).toBeNull();
  });

  it("键盘能开菜单、选换用法，焦点回到这一行的 ⋯", async () => {
    const onChangeCanvasType = vi.fn();
    renderSidebar({ canvases: [item("a", { title: "甲", type: "note" })], onChangeCanvasType });
    const more = screen.getByRole("button", { name: "甲 的更多操作" });
    more.focus();
    await userEvent.keyboard("{Enter}");
    await screen.findByRole("menu");
    await userEvent.keyboard("{ArrowDown}");
    await userEvent.keyboard("{ArrowRight}");
    const target = await screen.findByRole("menuitem", { name: canvasStrings.switchType("book") });
    await waitFor(() => expect(document.activeElement).toBe(target));
    await userEvent.keyboard("{Enter}");
    expect(onChangeCanvasType).toHaveBeenCalledWith("a", "book");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(document.activeElement).toBe(more);
  });
});

describe("sidebarCanvasItems", () => {
  it("自己建的画布全留，科目画布只在科目不在侧栏时留下", () => {
    const items = [item("own", { title: "自己" }), item("sub", { title: "科目", subject: "discrete", home: true }), item("orphan", { title: "孤儿", subject: "gone", home: true })];
    expect(sidebarCanvasItems(items, ["discrete"]).map((one) => one.id)).toEqual(["own", "orphan"]);
  });

  it("科目清单还没读到时科目画布先不列", () => {
    const items = [item("own", { title: "自己" }), item("sub", { title: "科目", subject: "discrete", home: true })];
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
