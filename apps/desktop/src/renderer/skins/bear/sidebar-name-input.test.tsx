import "./test-element-animate.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import { CANVAS_TYPES, type CanvasType } from "@shared/canvas-types.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { Folder } from "../../core/nav/folders.js";
import type { CustomFoldersApi } from "../../core/nav/use-custom-folders.js";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";
import type { PanelTile } from "../../core/board/panel.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { navStrings } from "../../core/nav/strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { BearSidebar } from "./sidebar.js";
import { SidebarListRow, type EntryActions } from "./sidebar-list-row.js";
import { SidebarNameInput } from "./sidebar-name-input.js";
import { readBearCss } from "./read-bear-css.js";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function view(): SidebarView {
  return { todayActive: false, onToday: vi.fn(), courses: [], controlWaiting: false };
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
  folders = [] as Folder[],
  canvases = [] as CanvasListItem[],
  page = "session" as NavPage,
  canvasId = null as string | null,
  onRenameCanvas = vi.fn(),
  createSubject = createSubjectApi(),
  api = customApi(),
}: {
  folders?: Folder[];
  canvases?: CanvasListItem[];
  page?: NavPage;
  canvasId?: string | null;
  onRenameCanvas?: (id: string, title: string) => void;
  createSubject?: CreateSubjectApi;
  api?: CustomFoldersApi;
} = {}) {
  return render(
    <BearSidebar
      view={view()}
      page={page}
      onPage={vi.fn()}
      collapsed={false}
      onToggle={vi.fn()}
      onOpenTool={vi.fn() as never}
      tiles={[] as PanelTile[]}
      folders={folders}
      customApi={api}
      createSubject={createSubject}
      onPickSession={vi.fn()}
      canvases={canvases}
      canvasId={canvasId}
      onRenameCanvas={onRenameCanvas}
    />,
  );
}

async function openRowRename(name: string): Promise<HTMLInputElement> {
  await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions(name) }));
  await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.rename }));
  return screen.getByRole("textbox", { name: navStrings.nameLabel }) as HTMLInputElement;
}

async function openFolderRename(container: HTMLElement): Promise<HTMLInputElement> {
  const target = container.querySelector<HTMLElement>('.bear-side-folder[data-key="custom:f1"]');
  if (target === null) throw new Error("missing custom folder");
  await userEvent.click(target.querySelector<HTMLButtonElement>(`[aria-label="${navStrings.rename}"]`)!);
  await userEvent.click(await screen.findByRole("menuitem", { name: navStrings.rename }));
  return screen.getByRole("textbox", { name: navStrings.nameLabel }) as HTMLInputElement;
}

async function openBookInput(): Promise<HTMLInputElement> {
  await userEvent.click(screen.getByRole("button", { name: navStrings.create }));
  await userEvent.click(screen.getByRole("menuitem", { name: new RegExp(CANVAS_TYPES[1]!.name) }));
  return screen.getByPlaceholderText(navStrings.subjectPlaceholder) as HTMLInputElement;
}

function actions(): EntryActions {
  return {
    onOpen: vi.fn(),
    onOpenWaiting: vi.fn(),
    onOpenChat: vi.fn(),
    onOpenSubjectPage: vi.fn(),
    onRename: vi.fn(),
    onTrash: vi.fn(),
    onChangeType: vi.fn(),
  };
}

function entryOf(type: CanvasType, overrides: Partial<SidebarEntry> = {}): SidebarEntry {
  return {
    key: `canvas:${type}`,
    type,
    name: "旧名字",
    canvasId: "c1",
    subjectId: null,
    broken: false,
    usedAt: 0,
    today: true,
    waiting: "w1",
    busy: true,
    chats: [],
    open: "canvas",
    isChat: false,
    ...overrides,
  };
}

function cssRule(selector: string): string {
  const css = readBearCss();
  const head = `${selector} {`;
  const start = css.indexOf(head);
  expect(start, `no rule for ${head}`).toBeGreaterThan(-1);
  return css.slice(start + head.length, css.indexOf("}", start));
}

function declaration(body: string, property: string): string | null {
  const match = new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+);`).exec(body);
  return match?.[1]?.trim() ?? null;
}

describe("改名时只换名字那一段", () => {
  const now = new Date(2026, 11, 31, 12, 0, 0).getTime();
  const usedAt = now - 2 * 3_600_000;

  it("两种类型、选中和没选中时图标、类型、待答、在忙、蓝点、多久以前都在，没有 ⋯，类名和高度不变", () => {
    for (const type of ["note", "book"] as const) {
      for (const selected of [false, true]) {
        const entry = entryOf(type, { usedAt });
        const { container, unmount } = render(
          <SidebarListRow
            entry={entry}
            folder={undefined}
            selected={selected}
            now={now}
            renaming={true}
            draft="新名字"
            onDraftChange={vi.fn()}
            onCommitRename={vi.fn()}
            onCancelRename={vi.fn()}
            onStartRename={vi.fn()}
            actions={actions()}
          />,
        );
        const rowElement = container.querySelector<HTMLElement>(".bear-side-row");
        expect(rowElement).not.toBeNull();
        expect(rowElement?.className).toBe(selected ? "bear-side-row is-on" : "bear-side-row");
        expect(rowElement?.getAttribute("data-type")).toBe(type);
        expect(rowElement?.getAttribute("aria-current")).toBe(selected ? "page" : null);
        expect(rowElement?.querySelector(".bear-side-row-icon svg")).not.toBeNull();
        expect(rowElement?.querySelector(".bear-side-row-name")).toBeNull();
        expect(rowElement?.querySelector(".bear-side-name-input")).not.toBeNull();
        expect(rowElement?.querySelector(".bear-side-ask")?.textContent).toBe(askStrings.waitingTag);
        expect(rowElement?.querySelector(".bear-side-pulse")).not.toBeNull();
        expect(rowElement?.querySelector(".bear-side-dot")).not.toBeNull();
        expect(rowElement?.querySelector(".bear-side-row-ago")?.textContent).toBe(navStrings.agoHours(2));
        expect(rowElement?.querySelector(".bear-side-row-more")).toBeNull();
        expect(screen.queryByRole("button", { name: canvasStrings.moreActions("旧名字") })).toBeNull();
        unmount();
      }
    }
    const css = readBearCss();
    expect(cssRule('[data-skin="bear"] .bear-side-row')).toContain("height:34px");
    expect(css).toContain('[data-skin="bear"] .bear-side-row[data-type="book"] .bear-side-row-icon');
  });

  it("空标题的画布输入框是空的，占位写没有标题的画布", async () => {
    renderSidebar({ canvases: [canvas("a", { title: "" })] });
    const input = await openRowRename(canvasStrings.untitled);
    expect(input.value).toBe("");
    expect(input.placeholder).toBe(canvasStrings.titlePlaceholder);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(0);
  });

  it("进入改名就聚焦并全选名字", async () => {
    renderSidebar({ canvases: [canvas("a", { title: "旧名字" })] });
    const input = await openRowRename("旧名字");
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe("旧名字".length);

    cleanup();
    const folderRender = renderSidebar({
      folders: [folder({ key: "custom:f1", name: "考研", custom: true })],
    });
    const folderInput = await openFolderRename(folderRender.container);
    expect(document.activeElement).toBe(folderInput);
    expect(folderInput.selectionStart).toBe(0);
    expect(folderInput.selectionEnd).toBe("考研".length);
  });

  it("文件夹改名箭头留在原位，名字原地换成同一个输入框，字号字重跟文件夹名，失焦保存", async () => {
    const api = customApi();
    const { container } = renderSidebar({
      folders: [folder({ key: "custom:f1", name: "考研", custom: true })],
      api,
    });
    const input = await openFolderRename(container);
    const headrow = container.querySelector('.bear-side-folder[data-key="custom:f1"] .bear-side-folder-headrow');
    expect(headrow?.querySelector(".bear-side-caret-btn svg")).not.toBeNull();
    expect(input.closest(".bear-side-folder-head")).not.toBeNull();
    expect(input.closest(".bear-side-folder-headrow")).toBe(headrow);
    fireEvent.change(input, { target: { value: "新文件夹" } });
    fireEvent.blur(input);
    expect(api.rename).toHaveBeenCalledWith("f1", "新文件夹");
    expect(api.rename).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".bear-side-name-input")).toBeNull();
  });

  it("新建书籍学习排成列表一行，有书籍学习图标底块、同一个输入框，出错在下面和名字左对齐", async () => {
    const createSubject = createSubjectApi({
      create: vi.fn().mockResolvedValue(false),
      error: "名字不对",
    });
    const { container } = renderSidebar({ createSubject });
    const input = await openBookInput();
    const rowElement = container.querySelector(".bear-side-subject-input .bear-side-row");
    expect(rowElement?.getAttribute("data-type")).toBe("book");
    expect(rowElement?.querySelector(".bear-side-row-icon svg path")?.getAttribute("d")).toContain("M12 6.5");
    expect(input.closest(".bear-side-row")).toBe(rowElement);
    expect(input.getAttribute("aria-label")).toBe(navStrings.subjectPlaceholder);
    expect(input.placeholder).toBe(navStrings.subjectPlaceholder);
    expect(cssRule('[data-skin="bear"] .bear-side-row')).toContain("height:34px");
    fireEvent.change(input, { target: { value: "操作系统" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("名字不对"));
    const errorBody = cssRule('[data-skin="bear"] .bear-side-folder-error');
    expect(errorBody).toMatch(/margin:0 0 6px 42px/);
  });
});

describe("改名输入框的按键和失焦", () => {
  it("输入法选字时的回车不保存、Esc 不取消，选完以后的回车才保存（画布行）", async () => {
    const onRenameCanvas = vi.fn();
    renderSidebar({ canvases: [canvas("a", { title: "旧名字" })], onRenameCanvas });
    let input = await openRowRename("旧名字");
    fireEvent.change(input, { target: { value: "新名字" } });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
    expect(onRenameCanvas).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: navStrings.nameLabel })).toBeTruthy();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onRenameCanvas).toHaveBeenCalledWith("a", "新名字");

    cleanup();
    onRenameCanvas.mockClear();
    renderSidebar({ canvases: [canvas("a", { title: "旧名字" })], onRenameCanvas });
    input = await openRowRename("旧名字");
    fireEvent.keyDown(input, { key: "Escape", isComposing: true });
    fireEvent.keyDown(input, { key: "Escape", keyCode: 229 });
    expect(screen.getByRole("textbox", { name: navStrings.nameLabel })).toBeTruthy();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: navStrings.nameLabel })).toBeNull();
    expect(onRenameCanvas).not.toHaveBeenCalled();
  });

  it("输入法选字时的回车不保存、Esc 不取消，选完以后的回车才保存（文件夹）", async () => {
    const rename = vi.fn();
    const api = customApi({ rename });
    const { container } = renderSidebar({
      folders: [folder({ key: "custom:f1", name: "考研", custom: true })],
      api,
    });
    let input = await openFolderRename(container);
    fireEvent.change(input, { target: { value: "新文件夹" } });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
    expect(rename).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: navStrings.nameLabel })).toBeTruthy();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(rename).toHaveBeenCalledWith("f1", "新文件夹");

    cleanup();
    rename.mockClear();
    const second = renderSidebar({
      folders: [folder({ key: "custom:f1", name: "考研", custom: true })],
      api,
    });
    input = await openFolderRename(second.container);
    fireEvent.keyDown(input, { key: "Escape", isComposing: true });
    fireEvent.keyDown(input, { key: "Escape", keyCode: 229 });
    expect(screen.getByRole("textbox", { name: navStrings.nameLabel })).toBeTruthy();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: navStrings.nameLabel })).toBeNull();
    expect(rename).not.toHaveBeenCalled();
  });

  it("输入法选字时的回车不保存、Esc 不取消，选完以后的回车才保存（新建书籍学习）", async () => {
    const createSubject = createSubjectApi();
    renderSidebar({ createSubject });
    let input = await openBookInput();
    fireEvent.change(input, { target: { value: "操作系统" } });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
    expect(createSubject.create).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText(navStrings.subjectPlaceholder)).toBeTruthy();
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(createSubject.create).toHaveBeenCalledWith("操作系统"));

    cleanup();
    const secondApi = createSubjectApi();
    renderSidebar({ createSubject: secondApi });
    input = await openBookInput();
    fireEvent.keyDown(input, { key: "Escape", isComposing: true });
    fireEvent.keyDown(input, { key: "Escape", keyCode: 229 });
    expect(screen.getByPlaceholderText(navStrings.subjectPlaceholder)).toBeTruthy();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByPlaceholderText(navStrings.subjectPlaceholder)).toBeNull();
    expect(secondApi.create).not.toHaveBeenCalled();
  });

  it("回车只保存一次，紧跟着的失焦不再保存一遍", () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    render(
      <SidebarNameInput
        value="新名字"
        label={navStrings.nameLabel}
        onChange={vi.fn()}
        onCommit={onCommit}
        onCancel={onCancel}
      />,
    );
    const input = screen.getByRole("textbox", { name: navStrings.nameLabel });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("Esc 后不保存，失焦也不保存；文件夹和画布失焦保存，新建书籍学习失焦不保存", async () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    const direct = render(
      <SidebarNameInput
        value="新名字"
        label={navStrings.nameLabel}
        onChange={vi.fn()}
        onCommit={onCommit}
        onCancel={onCancel}
      />,
    );
    const directInput = screen.getByRole("textbox", { name: navStrings.nameLabel });
    fireEvent.keyDown(directInput, { key: "Escape" });
    fireEvent.blur(directInput);
    expect(onCommit).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
    direct.unmount();

    const onRenameCanvas = vi.fn();
    renderSidebar({ canvases: [canvas("a", { title: "旧名字" })], onRenameCanvas });
    const rowInput = await openRowRename("旧名字");
    fireEvent.change(rowInput, { target: { value: "失焦保存" } });
    fireEvent.blur(rowInput);
    expect(onRenameCanvas).toHaveBeenCalledWith("a", "失焦保存");
    expect(onRenameCanvas).toHaveBeenCalledTimes(1);
    cleanup();

    const api = customApi();
    const folderRender = renderSidebar({
      folders: [folder({ key: "custom:f1", name: "考研", custom: true })],
      api,
    });
    const folderInput = await openFolderRename(folderRender.container);
    fireEvent.change(folderInput, { target: { value: "不要" } });
    fireEvent.keyDown(folderInput, { key: "Escape" });
    fireEvent.blur(folderInput);
    expect(api.rename).not.toHaveBeenCalled();
    cleanup();

    const createSubject = createSubjectApi();
    renderSidebar({ createSubject });
    const bookInput = await openBookInput();
    fireEvent.change(bookInput, { target: { value: "操作系统" } });
    fireEvent.blur(bookInput);
    expect(createSubject.create).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText(navStrings.subjectPlaceholder)).toBeTruthy();
  });

  it("一次编辑的回车和 Esc 在输入框出现时就已聚焦全选，空值失焦按取消处理", () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    render(
      <SidebarNameInput
        value="旧名字"
        label={navStrings.nameLabel}
        onChange={vi.fn()}
        onCommit={onCommit}
        onCancel={onCancel}
      />,
    );
    const input = screen.getByRole("textbox", { name: navStrings.nameLabel }) as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe("旧名字".length);
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });
});

describe("侧栏共用起名输入框样式", () => {
  const css = readBearCss();

  it("字号 --fs-1b，高 24，圆角 --r-1，1px 边，底色 --side-row-on，聚焦没有 outline，负外边距等于边加内边距", () => {
    const body = cssRule('[data-skin="bear"] .bear-side-name-input');
    expect(declaration(body, "font-size")).toBe("var(--fs-1b)");
    expect(declaration(body, "height")).toBe("24px");
    expect(declaration(body, "border-radius")).toBe("var(--r-1)");
    expect(declaration(body, "background")).toBe("var(--side-row-on)");
    const border = declaration(body, "border");
    expect(border).toMatch(/^1px solid var\(--accent-9\)$/);
    const padding = declaration(body, "padding") ?? "";
    const paddingLeft = /(?:^|\s)(\d+)px(?=\s|$)/.exec(padding.split(/\s+/)[1] ?? padding)?.[1];
    const paddingValue = paddingLeft === undefined ? Number(/(\d+)px/.exec(padding)?.[1]) : Number(paddingLeft);
    const margin = declaration(body, "margin") ?? "";
    const marginLeft = Number(/(-?\d+)px/.exec(margin.split(/\s+/).at(-1) ?? margin)?.[1]);
    expect(marginLeft).toBe(-(1 + paddingValue));
    expect(cssRule('[data-skin="bear"] .bear-side-name-input:focus')).toContain("outline:none");
    expect(cssRule('[data-skin="bear"] .bear-side-name-input:focus-visible')).toContain("outline:none");
  });

  it("改名时的行不画选中白底、阴影和悬停底色，多久以前不藏，旧的单独输入框类删掉", () => {
    expect(css).toContain('[data-skin="bear"] .bear-side-row[data-renaming="true"]');
    expect(css).toContain('[data-skin="bear"] .bear-side-row[data-renaming="true"]:hover');
    expect(css).toContain('[data-skin="bear"] .bear-side-row[data-renaming="true"].is-on');
    expect(css).toContain('[data-skin="bear"] .bear-side-row[data-renaming="true"] .bear-side-row-ago');
    expect(css).not.toContain(".bear-side-folder-input");
    expect(css).not.toContain(".bear-side-row-input");
  });
});
