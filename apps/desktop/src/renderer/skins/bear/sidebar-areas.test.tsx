import "./test-element-animate.js";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import type { CanvasType } from "@shared/canvas-types.js";
import {
  applySidebarLayoutOp,
  type SidebarLayout,
  type SidebarLayoutOp,
} from "@shared/sidebar-layout.js";
import { buildCanvasList } from "../../core/nav/canvas-list.js";
import { buildFolders, type Folder, type FolderRow } from "../../core/nav/folders.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import type { SidebarUpdateOutcome } from "../../core/nav/use-sidebar-layout.js";
import { navStrings } from "../../core/nav/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { BearSidebar } from "./sidebar.js";
import { readBearCss } from "./read-bear-css.js";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

function view(over: Partial<SidebarView> = {}): SidebarView {
  return { todayActive: false, onToday: vi.fn(), courses: [], controlWaiting: false, ...over };
}

function canvas(id: string, over: Partial<CanvasListItem> = {}): CanvasListItem {
  return {
    id,
    title: `画布${id}`,
    subject: null,
    type: "note",
    created: "2026-12-01T00:00:00.000Z",
    updated: "2026-12-20T09:00:00.000Z",
    worked: "2026-12-20T09:00:00.000Z",
    nodes: 0,
    ...over,
  };
}

function folder(over: Partial<Folder> = {}): Folder {
  return { key: "subject:math", name: "数学", custom: false, rows: [], today: null, dot: "none", waiting: false, ...over };
}

function lessonRow(file: string, over: Partial<FolderRow> = {}): FolderRow {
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

function layoutOf(over: Partial<SidebarLayout> = {}): SidebarLayout {
  return { version: 1, pins: [], areas: [], loose: [], ...over };
}

interface HarnessProps {
  initialLayout: SidebarLayout;
  initialCanvases?: CanvasListItem[];
  initialFolders?: Folder[];
  page?: "session" | "canvas" | "subject" | "trash";
  canvasId?: string | null;
  subjectId?: string | null;
  subjectLayers?: Record<string, string> | null;
  autoCreateCanvas?: boolean;
  autoSubjectId?: string | null;
  createSubject?: CreateSubjectApi;
  onPickSession?: (file: string) => void;
  onPage?: (page: "session" | "canvas" | "subject" | "trash") => void;
  onOpenCanvas?: (id: string) => void;
  onRenameCanvas?: (id: string, title: string) => void;
  onOpenWaiting?: (file: string) => void;
  observe?: () => void;
}

function SidebarHarness(props: HarnessProps): ReactElement {
  const [layout, setLayout] = useState(props.initialLayout);
  const layoutRef = useRef(layout);
  const [canvases, setCanvases] = useState(props.initialCanvases ?? []);
  const [folders, setFolders] = useState(props.initialFolders ?? []);
  const [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(null);
  const [ops, setOps] = useState<SidebarLayoutOp[]>([]);
  const seqRef = useRef(0);
  const setBoth = (next: SidebarLayout): void => {
    layoutRef.current = next;
    setLayout(next);
  };
  const onLayoutOp = async (op: SidebarLayoutOp): Promise<SidebarUpdateOutcome> => {
    setOps((current) => [...current, op]);
    const before = layoutRef.current;
    const after = applySidebarLayoutOp(before, op);
    setBoth(after);
    return {
      ok: true,
      undo: async () => {
        setBoth(before);
        return { ok: true };
      },
    };
  };
  const fallbackCreate = (): CreateSubjectApi => {
    const createIn = async (title: string, onOpened?: (id: string) => void) => {
      const id = props.autoSubjectId ?? `subject${++seqRef.current}`;
      onOpened?.(id);
      if (props.autoSubjectId !== null && props.autoSubjectId !== undefined) {
        setFolders((current) => [...current, folder({ key: `subject:${id}`, name: title })]);
      }
      return { id, title };
    };
    return {
      create: async (title) => (await createIn(title)) !== null,
      createIn,
      busy: false,
      error: null,
      clearError: vi.fn(),
    };
  };
  const createSubject = props.createSubject ?? fallbackCreate();
  const onCreateCanvas = props.autoCreateCanvas
    ? async (type?: CanvasType): Promise<string | null> => {
        const id = `new${++seqRef.current}`;
        setCanvases((current) => [canvas(id, { title: `新${id}`, type: type ?? "note" }), ...current]);
        return id;
      }
    : undefined;
  const onToast = (message: string, undo?: () => void): void => {
    setToast(undo === undefined ? { message } : { message, undo });
  };
  useEffect(() => {
    props.observe?.();
  });
  return (
    <div>
      <BearSidebar
        view={view()}
        page={props.page ?? "session"}
        onPage={props.onPage ?? vi.fn()}
        collapsed={false}
        onToggle={vi.fn()}
        onOpenTool={vi.fn() as never}
        tiles={[]}
        folders={folders}
        createSubject={createSubject}
        onPickSession={props.onPickSession ?? vi.fn()}
        onOpenCanvas={props.onOpenCanvas ?? vi.fn()}
        canvases={canvases}
        canvasId={props.canvasId ?? null}
        subjectId={props.subjectId ?? null}
        subjectLayers={props.subjectLayers ?? null}
        layout={layout}
        onLayoutOp={onLayoutOp}
        onToast={onToast}
        onClearToast={() => setToast(null)}
        onCreateCanvas={onCreateCanvas}
        onRenameCanvas={props.onRenameCanvas ?? vi.fn()}
      />
      {toast !== null && (
        <div role="status" data-testid="toast">
          {toast.message}
          {toast.undo !== undefined && (
            <button type="button" onClick={toast.undo}>
              {canvasStrings.undo}
            </button>
          )}
        </div>
      )}
      <span data-testid="layout" hidden>{JSON.stringify(layout)}</span>
      <span data-testid="ops" hidden>{JSON.stringify(ops)}</span>
    </div>
  );
}

function currentLayout(): SidebarLayout {
  return JSON.parse(screen.getByTestId("layout").textContent ?? "{}") as SidebarLayout;
}

function allOps(): SidebarLayoutOp[] {
  return JSON.parse(screen.getByTestId("ops").textContent ?? "[]") as SidebarLayoutOp[];
}

function rowOf(container: HTMLElement, key: string): HTMLElement {
  const row = container.querySelector<HTMLElement>(`.bear-side-row[data-key="${key}"]`);
  if (row === null) throw new Error(`missing row ${key}`);
  return row;
}

function areaSection(container: HTMLElement, id: string): HTMLElement {
  const section = container.querySelector<HTMLElement>(`.bear-side-area[data-area-id="${id}"]`);
  if (section === null) throw new Error(`missing area ${id}`);
  return section;
}

function areaHead(container: HTMLElement, id: string): HTMLElement {
  const head = container.querySelector<HTMLElement>(`.bear-side-area-head[data-area-id="${id}"]`);
  if (head === null) throw new Error(`missing area head ${id}`);
  return head;
}

function makeRect(element: Element, top = 100, height = 34): void {
  Object.defineProperty(element, "getBoundingClientRect", {
    configurable: true,
    value: () => ({
      top,
      bottom: top + height,
      left: 0,
      right: 220,
      width: 220,
      height,
      x: 0,
      y: top,
      toJSON: () => ({}),
    }),
  });
}

function dataTransfer(): { effectAllowed: string; setData: (key: string, value: string) => void; getData: (key: string) => string } {
  const store = new Map<string, string>();
  return {
    effectAllowed: "",
    setData: (key: string, value: string) => store.set(key, value),
    getData: (key: string) => store.get(key) ?? "",
  };
}

async function dragRow(source: HTMLElement, target: HTMLElement, position: "before" | "after" = "after"): Promise<void> {
  const transfer = dataTransfer();
  makeRect(source);
  makeRect(target);
  const y = position === "before" ? 103 : 125;
  fireEvent.dragStart(source, { dataTransfer: transfer });
  fireEvent.dragOver(target, { dataTransfer: transfer, clientY: y });
  fireEvent.drop(target, { dataTransfer: transfer, clientY: y });
}

async function dragArea(source: HTMLElement, target: HTMLElement, position: "before" | "after" = "before"): Promise<void> {
  const transfer = dataTransfer();
  makeRect(source, 100, 30);
  makeRect(target, 140, 30);
  const y = position === "before" ? 143 : 165;
  fireEvent.dragStart(source, { dataTransfer: transfer });
  fireEvent.dragOver(target, { dataTransfer: transfer, clientY: y });
  fireEvent.drop(target, { dataTransfer: transfer, clientY: y });
}

async function openAreaMenu(container: HTMLElement, id: string): Promise<void> {
  await userEvent.click(within(areaSection(container, id)).getByRole("button", { name: navStrings.areaMore }));
  await screen.findByRole("menu");
}

async function openRowMenu(name: string): Promise<void> {
  await userEvent.click(screen.getByRole("button", { name: canvasStrings.moreActions(name) }));
  await screen.findByRole("menu");
}

describe("侧栏按领域分组：建、改名、收起、删和撤销", () => {
  it("顶上的＋里有领域，点在最后面行内起名，回车建，空着或 Esc 取消", async () => {
    const { container } = render(<SidebarHarness initialLayout={layoutOf({ loose: ["canvas:a"] })} initialCanvases={[canvas("a")]} />);
    await userEvent.click(screen.getByRole("button", { name: navStrings.create }));
    await userEvent.click(screen.getByRole("menuitem", { name: new RegExp(navStrings.newArea) }));
    const input = screen.getByPlaceholderText(navStrings.areaNamePlaceholder);
    await userEvent.type(input, "数学{Enter}");
    await waitFor(() => expect(currentLayout().areas).toEqual([{ id: expect.any(String), name: "数学", items: [] }]));
    expect(screen.getByText(navStrings.areaEmpty)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: navStrings.create }));
    await userEvent.click(screen.getByRole("menuitem", { name: new RegExp(navStrings.newArea) }));
    const cancel = screen.getByPlaceholderText(navStrings.areaNamePlaceholder);
    await userEvent.type(cancel, "不要");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByPlaceholderText(navStrings.areaNamePlaceholder)).toBeNull();
    expect(currentLayout().areas).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: navStrings.create }));
    await userEvent.click(screen.getByRole("menuitem", { name: new RegExp(navStrings.newArea) }));
    const empty = screen.getByPlaceholderText(navStrings.areaNamePlaceholder);
    fireEvent.blur(empty);
    expect(screen.queryByPlaceholderText(navStrings.areaNamePlaceholder)).toBeNull();
    expect(currentLayout().areas).toHaveLength(1);
    expect(container.textContent).toContain("数学");
  });

  it("领域 ⋯ 改名，行内输入回车保存，F2 也能改名", async () => {
    const { container } = render(
      <SidebarHarness
        initialLayout={layoutOf({ areas: [{ id: "math", name: "数学", items: ["canvas:a"] }] })}
        initialCanvases={[canvas("a")]}
      />,
    );
    await openAreaMenu(container, "math");
    await userEvent.click(screen.getByRole("menuitem", { name: navStrings.rename }));
    const input = screen.getByRole("textbox", { name: navStrings.areaNameLabel });
    expect((input as HTMLInputElement).value).toBe("数学");
    await userEvent.clear(input);
    await userEvent.type(input, "离散数学{Enter}");
    await waitFor(() => expect(currentLayout().areas[0]?.name).toBe("离散数学"));
    const head = areaHead(container, "math");
    head.focus();
    await userEvent.keyboard("{F2}");
    const again = screen.getByRole("textbox", { name: navStrings.areaNameLabel });
    await userEvent.clear(again);
    await userEvent.type(again, "代数{Enter}");
    await waitFor(() => expect(currentLayout().areas[0]?.name).toBe("代数"));
  });

  it("领域改名失焦保存、Esc 取消，输入框出现时聚焦全选", async () => {
    const { container } = render(
      <SidebarHarness initialLayout={layoutOf({ areas: [{ id: "math", name: "数学", items: [] }] })} />,
    );
    await openAreaMenu(container, "math");
    await userEvent.click(screen.getByRole("menuitem", { name: navStrings.rename }));
    const input = screen.getByRole("textbox", { name: navStrings.areaNameLabel }) as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe("数学".length);
    await userEvent.clear(input);
    await userEvent.type(input, "失焦改名");
    fireEvent.blur(input);
    await waitFor(() => expect(currentLayout().areas[0]?.name).toBe("失焦改名"));
    await openAreaMenu(container, "math");
    await userEvent.click(screen.getByRole("menuitem", { name: navStrings.rename }));
    const again = screen.getByRole("textbox", { name: navStrings.areaNameLabel });
    await userEvent.clear(again);
    await userEvent.type(again, "不要");
    fireEvent.keyDown(again, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: navStrings.areaNameLabel })).toBeNull();
    expect(currentLayout().areas[0]?.name).toBe("失焦改名");
  });

  it("收起只记本机 xuegen.sidebar.areas.closed，默认展开，← → 也能收起展开", async () => {
    const { container } = render(
      <SidebarHarness
        initialLayout={layoutOf({ areas: [{ id: "math", name: "数学", items: ["canvas:a"] }] })}
        initialCanvases={[canvas("a")]}
      />,
    );
    expect(rowOf(container, "canvas:a")).toBeTruthy();
    await userEvent.click(within(areaSection(container, "math")).getByRole("button", { name: navStrings.collapseArea }));
    expect(container.querySelector('.bear-side-row[data-key="canvas:a"]')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem("xuegen.sidebar.areas.closed") ?? "[]")).toEqual(["math"]);
    expect(areaHead(container, "math").getAttribute("aria-expanded")).toBe("false");
    expect(within(areaSection(container, "math")).getByText("1")).toBeTruthy();
    const head = areaHead(container, "math");
    head.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(rowOf(container, "canvas:a")).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem("xuegen.sidebar.areas.closed") ?? "[]")).toEqual([]);
    head.focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(container.querySelector('.bear-side-row[data-key="canvas:a"]')).toBeNull();
  });

  it("删掉领域：里面的按顺序移到未归类，提示说几项并带撤销，撤销回来", async () => {
    const { container } = render(
      <SidebarHarness
        initialLayout={layoutOf({
          areas: [{ id: "math", name: "数学", items: ["canvas:a", "canvas:b"] }],
          loose: ["canvas:c"],
        })}
        initialCanvases={[canvas("a"), canvas("b"), canvas("c")]}
      />,
    );
    await openAreaMenu(container, "math");
    await userEvent.click(screen.getByRole("menuitem", { name: navStrings.areaDelete }));
    await waitFor(() =>
      expect(currentLayout()).toMatchObject({ areas: [], loose: ["canvas:a", "canvas:b", "canvas:c"] }),
    );
    expect(screen.getByTestId("toast").textContent).toContain(navStrings.areaDeleted("数学", 2));
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() =>
      expect(currentLayout().areas).toEqual([{ id: "math", name: "数学", items: ["canvas:a", "canvas:b"] }]),
    );
  });

  it("领域上移下移到头不出现", async () => {
    const { container } = render(
      <SidebarHarness
        initialLayout={layoutOf({
          areas: [
            { id: "a", name: "甲", items: [] },
            { id: "b", name: "乙", items: [] },
            { id: "c", name: "丙", items: [] },
          ],
        })}
      />,
    );
    await openAreaMenu(container, "a");
    expect(screen.queryByRole("menuitem", { name: navStrings.moveAreaUp })).toBeNull();
    expect(screen.getByRole("menuitem", { name: navStrings.moveAreaDown })).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    await openAreaMenu(container, "c");
    expect(screen.getByRole("menuitem", { name: navStrings.moveAreaUp })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: navStrings.moveAreaDown })).toBeNull();
    await userEvent.keyboard("{Escape}");
    await openAreaMenu(container, "b");
    await userEvent.click(screen.getByRole("menuitem", { name: navStrings.moveAreaUp }));
    await waitFor(() => expect(currentLayout().areas.map((area) => area.id)).toEqual(["b", "a", "c"]));
  });
});

describe("侧栏按领域分组：置顶、移到领域和拖动", () => {
  it("置顶和取消置顶：置顶项带领域名标签，提示带撤销，取消回到原位", async () => {
    const { container } = render(
      <SidebarHarness
        initialLayout={layoutOf({ areas: [{ id: "math", name: "数学", items: ["canvas:a", "canvas:b"] }] })}
        initialCanvases={[canvas("a"), canvas("b")]}
      />,
    );
    await openRowMenu("画布a");
    await userEvent.click(screen.getByRole("menuitem", { name: navStrings.pin }));
    await waitFor(() => expect(currentLayout().pins).toEqual(["canvas:a"]));
    expect(rowOf(container, "canvas:a").closest('.bear-side-area[data-area-id="pin"]')).not.toBeNull();
    expect(rowOf(container, "canvas:a").querySelector(".bear-side-area-chip")?.textContent).toBe("数学");
    expect(screen.getByTestId("toast").textContent).toContain(navStrings.pinnedToast);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(currentLayout().pins).toEqual([]));
    expect(rowOf(container, "canvas:a").closest('.bear-side-area[data-area-id="math"]')).not.toBeNull();
    await openRowMenu("画布a");
    await userEvent.click(screen.getByRole("menuitem", { name: navStrings.pin }));
    await waitFor(() => expect(currentLayout().pins).toEqual(["canvas:a"]));
    await openRowMenu("画布a");
    await userEvent.click(screen.getByRole("menuitem", { name: navStrings.unpin }));
    await waitFor(() => expect(currentLayout().pins).toEqual([]));
    expect(screen.getByTestId("toast").textContent).toContain(navStrings.unpinnedToast);
    expect(rowOf(container, "canvas:a").closest('.bear-side-area[data-area-id="math"]')).not.toBeNull();
  });

  it("移到领域子菜单列出全部领域和未归类，当前的打勾，点了移过去并带撤销", async () => {
    const { container } = render(
      <SidebarHarness
        initialLayout={layoutOf({
          areas: [
            { id: "math", name: "数学", items: ["canvas:a"] },
            { id: "life", name: "生活", items: ["canvas:b"] },
          ],
          loose: ["canvas:c"],
        })}
        initialCanvases={[canvas("a"), canvas("b"), canvas("c")]}
      />,
    );
    await openRowMenu("画布a");
    await userEvent.click(screen.getByRole("menuitem", { name: navStrings.moveToArea }));
    const mathItem = await screen.findByRole("menuitem", { name: "数学" });
    expect(mathItem.textContent).toContain("✓");
    expect(screen.getByRole("menuitem", { name: "生活" }).textContent).not.toContain("✓");
    expect(screen.getByRole("menuitem", { name: navStrings.unclassified })).toBeTruthy();
    await userEvent.click(screen.getByRole("menuitem", { name: "生活" }));
    await waitFor(() =>
      expect(currentLayout()).toMatchObject({
        areas: [
          { id: "math", name: "数学", items: [] },
          { id: "life", name: "生活", items: ["canvas:a", "canvas:b"] },
        ],
        loose: ["canvas:c"],
      }),
    );
    expect(screen.getByTestId("toast").textContent).toContain(navStrings.movedToArea("生活"));
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() =>
      expect(currentLayout().areas).toEqual([
        { id: "math", name: "数学", items: ["canvas:a"] },
        { id: "life", name: "生活", items: ["canvas:b"] },
      ]),
    );
    expect(container).toBeTruthy();
  });

  it("同一组里拖动只换顺序不提示，拖到别的领域或领域名上移过去并提示", async () => {
    window.localStorage.setItem("xuegen.sidebar.areas.closed", JSON.stringify(["life"]));
    const { container } = render(
      <SidebarHarness
        initialLayout={layoutOf({
          areas: [
            { id: "math", name: "数学", items: ["canvas:a", "canvas:b", "canvas:c"] },
            { id: "life", name: "生活", items: ["canvas:d"] },
          ],
        })}
        initialCanvases={[canvas("a"), canvas("b"), canvas("c"), canvas("d")]}
      />,
    );
    await dragRow(rowOf(container, "canvas:a"), rowOf(container, "canvas:c"), "after");
    await waitFor(() => expect(currentLayout().areas[0]?.items).toEqual(["canvas:b", "canvas:c", "canvas:a"]));
    expect(screen.queryByTestId("toast")).toBeNull();
    const lifeHead = areaHead(container, "life");
    await dragRow(rowOf(container, "canvas:c"), lifeHead);
    await waitFor(() => expect(currentLayout().areas[1]?.items).toEqual(["canvas:c", "canvas:d"]));
    expect(JSON.parse(window.localStorage.getItem("xuegen.sidebar.areas.closed") ?? "[]")).toEqual(["life"]);
    expect(screen.getByTestId("toast").textContent).toContain(navStrings.movedToArea("生活"));
  });

  it("领域拖着换顺序", async () => {
    const { container } = render(
      <SidebarHarness
        initialLayout={layoutOf({
          areas: [
            { id: "math", name: "数学", items: [] },
            { id: "life", name: "生活", items: [] },
            { id: "obs", name: "观察", items: [] },
          ],
        })}
      />,
    );
    await dragArea(areaHead(container, "math"), areaHead(container, "obs"), "after");
    await waitFor(() => expect(currentLayout().areas.map((area) => area.id)).toEqual(["life", "obs", "math"]));
    expect(screen.queryByTestId("toast")).toBeNull();
  });

  it("置顶之间能换顺序；别的拖进置顶会置顶；置顶的拖进领域取消置顶并放过去", async () => {
    const { container } = render(
      <SidebarHarness
        initialLayout={layoutOf({
          pins: ["canvas:a", "canvas:b"],
          areas: [
            { id: "math", name: "数学", items: ["canvas:a", "canvas:b"] },
            { id: "life", name: "生活", items: [] },
          ],
          loose: ["canvas:c"],
        })}
        initialCanvases={[canvas("a"), canvas("b"), canvas("c")]}
      />,
    );
    await dragRow(rowOf(container, "canvas:a"), rowOf(container, "canvas:b"), "after");
    await waitFor(() => expect(currentLayout().pins).toEqual(["canvas:b", "canvas:a"]));
    expect(screen.queryByTestId("toast")).toBeNull();
    const pinHead = container.querySelector<HTMLElement>(".bear-side-area-head.is-pinned");
    if (pinHead === null) throw new Error("missing pin head");
    await dragRow(rowOf(container, "canvas:c"), pinHead);
    await waitFor(() => expect(currentLayout().pins).toEqual(["canvas:b", "canvas:a", "canvas:c"]));
    expect(screen.getByTestId("toast").textContent).toContain(navStrings.pinnedToast);
    cleanup();
    const second = render(
      <SidebarHarness
        initialLayout={layoutOf({
          pins: ["canvas:a"],
          areas: [{ id: "math", name: "数学", items: ["canvas:b"] }],
          loose: ["canvas:a"],
        })}
        initialCanvases={[canvas("a"), canvas("b")]}
      />,
    );
    await dragRow(rowOf(second.container, "canvas:a"), areaHead(second.container, "math"));
    await waitFor(() =>
      expect(currentLayout()).toMatchObject({
        pins: [],
        areas: [{ id: "math", name: "数学", items: ["canvas:a", "canvas:b"] }],
        loose: [],
      }),
    );
    expect(screen.getByTestId("toast").textContent).toContain(navStrings.movedToArea("数学"));
  });
  it("拖到一半按 Esc 取消，不变", async () => {
    const { container } = render(
      <SidebarHarness
        initialLayout={layoutOf({ areas: [{ id: "math", name: "数学", items: ["canvas:a", "canvas:b"] }] })}
        initialCanvases={[canvas("a"), canvas("b")]}
      />,
    );
    const source = rowOf(container, "canvas:a");
    const target = rowOf(container, "canvas:b");
    const transfer = dataTransfer();
    makeRect(source);
    makeRect(target);
    fireEvent.dragStart(source, { dataTransfer: transfer });
    fireEvent.dragOver(target, { dataTransfer: transfer, clientY: 125 });
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.drop(target, { dataTransfer: transfer, clientY: 125 });
    expect(currentLayout().areas[0]?.items).toEqual(["canvas:a", "canvas:b"]);
  });
});

describe("侧栏按领域分组：键盘、选中、新建位置", () => {
  it("↑↓ 走到前后，Option+↑↓ 换位置（行和领域都能换），F2 改名能改的", async () => {
    const onRenameCanvas = vi.fn();
    const { container } = render(
      <SidebarHarness
        initialLayout={layoutOf({
          areas: [
            { id: "math", name: "数学", items: ["canvas:a", "canvas:b"] },
            { id: "life", name: "生活", items: ["canvas:c"] },
          ],
        })}
        initialCanvases={[canvas("a"), canvas("b"), canvas("c")]}
        onRenameCanvas={onRenameCanvas}
      />,
    );
    const mainA = rowOf(container, "canvas:a").querySelector<HTMLButtonElement>(".bear-side-row-main")!;
    const mainB = rowOf(container, "canvas:b").querySelector<HTMLButtonElement>(".bear-side-row-main")!;
    mainA.focus();
    fireEvent.keyDown(mainA, { key: "ArrowDown" });
    expect(document.activeElement).toBe(mainB);
    fireEvent.keyDown(mainB, { key: "ArrowDown" });
    expect(document.activeElement).toBe(areaHead(container, "life"));
    fireEvent.keyDown(mainA, { key: "ArrowDown", altKey: true });
    await waitFor(() => expect(currentLayout().areas[0]?.items).toEqual(["canvas:b", "canvas:a"]));
    const mainA2 = rowOf(container, "canvas:a").querySelector<HTMLButtonElement>(".bear-side-row-main")!;
    mainA2.focus();
    fireEvent.keyDown(mainA2, { key: "ArrowUp", altKey: true });
    await waitFor(() => expect(currentLayout().areas[0]?.items).toEqual(["canvas:a", "canvas:b"]));
    const mathHead = areaHead(container, "math");
    mathHead.focus();
    fireEvent.keyDown(mathHead, { key: "ArrowDown", altKey: true });
    await waitFor(() => expect(currentLayout().areas.map((area) => area.id)).toEqual(["life", "math"]));
    const movedHead = areaHead(container, "math");
    movedHead.focus();
    fireEvent.keyDown(movedHead, { key: "F2" });
    const input = screen.getByRole("textbox", { name: navStrings.areaNameLabel });
    fireEvent.change(input, { target: { value: "新数学" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(currentLayout().areas.find((area) => area.id === "math")?.name).toBe("新数学"));
    const rowMain = rowOf(container, "canvas:a").querySelector<HTMLButtonElement>(".bear-side-row-main")!;
    rowMain.focus();
    fireEvent.keyDown(rowMain, { key: "F2" });
    const rowInput = screen.getByRole("textbox", { name: navStrings.nameLabel });
    fireEvent.change(rowInput, { target: { value: "新名字" } });
    fireEvent.keyDown(rowInput, { key: "Enter" });
    expect(onRenameCanvas).toHaveBeenCalledWith("a", "新名字");
  });

  it("点开任何一项前后所有行顺序不变；收起的领域里打开一项不自动展开，只有一处选中", async () => {
    const onOpenCanvas = vi.fn();
    const first = render(
      <SidebarHarness
        initialLayout={layoutOf({
          areas: [
            { id: "math", name: "数学", items: ["canvas:a", "canvas:b"] },
            { id: "life", name: "生活", items: ["canvas:c"] },
          ],
        })}
        initialCanvases={[canvas("a"), canvas("b"), canvas("c")]}
        onOpenCanvas={onOpenCanvas}
      />,
    );
    const keys = (): (string | null)[] =>
      [...first.container.querySelectorAll(".bear-side-row")].map((element) => element.getAttribute("data-key"));
    const before = keys();
    await userEvent.click(rowOf(first.container, "canvas:b").querySelector<HTMLButtonElement>(".bear-side-row-main")!);
    expect(onOpenCanvas).toHaveBeenCalledWith("b");
    expect(keys()).toEqual(before);
    cleanup();
    window.localStorage.setItem("xuegen.sidebar.areas.closed", JSON.stringify(["math"]));
    const second = render(
      <SidebarHarness
        initialLayout={layoutOf({
          areas: [
            { id: "math", name: "数学", items: ["canvas:a", "canvas:b"] },
            { id: "life", name: "生活", items: ["canvas:c"] },
          ],
        })}
        initialCanvases={[canvas("a"), canvas("b"), canvas("c")]}
        page="canvas"
        canvasId="a"
      />,
    );
    const head = areaHead(second.container, "math");
    expect(head.getAttribute("aria-current")).toBe("page");
    expect(second.container.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(second.container.querySelector('.bear-side-row[data-key="canvas:a"]')).toBeNull();
    await userEvent.click(rowOf(second.container, "canvas:c").querySelector<HTMLButtonElement>(".bear-side-row-main")!);
    expect(JSON.parse(window.localStorage.getItem("xuegen.sidebar.areas.closed") ?? "[]")).toEqual(["math"]);
    expect(second.container.querySelector('.bear-side-row[data-key="canvas:a"]')).toBeNull();
    expect(second.container.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  });

  it("收起的领域里有今天有课、待答和在忙时照样显示，点待答直接打开那条对话", async () => {
    window.localStorage.setItem("xuegen.sidebar.areas.closed", JSON.stringify(["math"]));
    const onPickSession = vi.fn();
    const { container } = render(
      <SidebarHarness
        initialLayout={layoutOf({ areas: [{ id: "math", name: "数学", items: ["subject:math"] }] })}
        initialFolders={[
          folder({
            key: "subject:math",
            name: "数学",
            dot: "today",
            waiting: true,
            rows: [lessonRow("w1", { title: "等答的", waiting: true, busy: true })],
          }),
        ]}
        onPickSession={onPickSession}
      />,
    );
    const section = areaSection(container, "math");
    expect(section.querySelector(".bear-side-dot")?.getAttribute("aria-label")).toBe("今天有课");
    expect(section.querySelector(".bear-side-pulse")?.getAttribute("aria-label")).toBe(navStrings.busy);
    expect(section.textContent).toContain(askStrings.waitingTag);
    await userEvent.click(within(section).getByRole("button", { name: askStrings.waitingDot }));
    expect(onPickSession).toHaveBeenCalledWith("w1");
    expect(container.querySelector('.bear-side-row[data-key="subject:math"]')).toBeNull();
  });

  it("领域上的＋新建画布笔记和书籍学习，第一次画出来就在这个领域最上面；顶上的＋建在未归类最上面", async () => {
    const locations: string[] = [];
    const { container } = render(
      <SidebarHarness
        initialLayout={layoutOf({ areas: [{ id: "math", name: "数学", items: [] }], loose: ["canvas:old"] })}
        initialCanvases={[canvas("old")]}
        autoCreateCanvas
        autoSubjectId="os"
        observe={() => {
          for (const key of ["canvas:new1", "subject:os"]) {
            const row = document.querySelector(`.bear-side-row[data-key="${key}"]`);
            if (row !== null) locations.push(`${key}@${row.closest(".bear-side-area")?.getAttribute("data-area-id") ?? "none"}`);
          }
        }}
      />,
    );
    await userEvent.click(within(areaSection(container, "math")).getByRole("button", { name: navStrings.createHere }));
    expect(screen.queryByRole("menuitem", { name: new RegExp(navStrings.newArea) })).toBeNull();
    await userEvent.click(screen.getByRole("menuitem", { name: new RegExp("画布笔记") }));
    await waitFor(() => expect(currentLayout().areas[0]?.items).toEqual(["canvas:new1"]));
    await waitFor(() => expect(currentLayout().areas[0]?.items).toEqual(["canvas:new1"]));
    await waitFor(() => expect(locations.filter((item) => item.startsWith("canvas:new1@")).length).toBeGreaterThan(0));
    expect(locations.filter((item) => item.startsWith("canvas:new1@")).every((item) => item === "canvas:new1@math")).toBe(true);
    await userEvent.click(within(areaSection(container, "math")).getByRole("button", { name: navStrings.createHere }));
    await userEvent.click(screen.getByRole("menuitem", { name: new RegExp("书籍学习") }));
    const bookInput = screen.getByPlaceholderText(navStrings.subjectPlaceholder);
    expect(bookInput.closest('.bear-side-area[data-area-id="math"]')).not.toBeNull();
    await userEvent.type(bookInput, "操作系统{Enter}");
    await waitFor(() => expect(currentLayout().areas[0]?.items).toEqual(["subject:os", "canvas:new1"]));
    await waitFor(() =>
      expect(locations.filter((item) => item.startsWith("subject:os@")).length).toBeGreaterThan(0),
    );
    expect(locations.filter((item) => item.startsWith("subject:os@")).every((item) => item === "subject:os@math")).toBe(true);
    expect(within(areaSection(container, "math")).getByTitle("操作系统 · 书籍学习")).toBeTruthy();
    cleanup();
    const second = render(
      <SidebarHarness
        initialLayout={layoutOf({ loose: ["canvas:old"] })}
        initialCanvases={[canvas("old")]}
        autoCreateCanvas
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: navStrings.create }));
    await userEvent.click(screen.getByRole("menuitem", { name: new RegExp("画布笔记") }));
    await waitFor(() => expect(currentLayout().loose).toEqual(["canvas:new1", "canvas:old"]));
    expect(rowOf(second.container, "canvas:new1").closest('.bear-side-area[data-area-id="no"]')).not.toBeNull();
  });
});

describe("侧栏按领域分组：第一次的建议、旧对话、搜索和样式", () => {
  const subjects = [
    folder({ key: "subject:math", name: "数学" }),
    folder({ key: "subject:prog", name: "编程" }),
  ];
  const layers = { math: "A 数学与理论基础", prog: "A 数学与理论基础" };

  it("建议：不点不写；看看怎么分不改；不用写 hint 以后不出现；自己建了领域也不出现；没层名不出现", async () => {
    const first = render(
      <SidebarHarness
        initialLayout={layoutOf({ loose: ["subject:math", "subject:prog"] })}
        initialFolders={subjects}
        subjectLayers={layers}
      />,
    );
    expect(screen.getByText(navStrings.suggestHint)).toBeTruthy();
    expect(allOps()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: navStrings.suggestPreview }));
    expect(screen.getByText("数学与理论基础")).toBeTruthy();
    expect(first.container.querySelector(".bear-side-hint")?.textContent).toContain("数学");
    expect(first.container.querySelector(".bear-side-hint")?.textContent).toContain("编程");
    expect(allOps()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: navStrings.suggestDismiss }));
    await waitFor(() => expect(currentLayout().hint).toBe("done"));
    expect(screen.queryByText(navStrings.suggestHint)).toBeNull();
    cleanup();
    render(
      <SidebarHarness
        initialLayout={layoutOf({ loose: ["subject:math", "subject:prog"], hint: "done" })}
        initialFolders={subjects}
        subjectLayers={layers}
      />,
    );
    expect(screen.queryByText(navStrings.suggestHint)).toBeNull();
    cleanup();
    render(
      <SidebarHarness
        initialLayout={layoutOf({ areas: [{ id: "x", name: "别的", items: ["subject:math"] }], loose: ["subject:prog"], hint: "done" })}
        initialFolders={subjects}
        subjectLayers={layers}
      />,
    );
    expect(screen.queryByText(navStrings.suggestHint)).toBeNull();
    cleanup();
    render(
      <SidebarHarness
        initialLayout={layoutOf({ areas: [{ id: "old", name: "搬来的", items: [] }], loose: ["subject:math", "subject:prog"] })}
        initialFolders={subjects}
        subjectLayers={layers}
      />,
    );
    expect(screen.getByText(navStrings.suggestHint)).toBeTruthy();
    cleanup();
    render(
      <SidebarHarness
        initialLayout={layoutOf({ loose: ["subject:math", "subject:prog"] })}
        initialFolders={subjects}
        subjectLayers={null}
      />,
    );
    expect(screen.queryByText(navStrings.suggestHint)).toBeNull();
  });

  it("建议分好后提示「分好了」带撤销，撤销后建议还能再出现", async () => {
    render(
      <SidebarHarness
        initialLayout={layoutOf({ loose: ["subject:math", "subject:prog"] })}
        initialFolders={subjects}
        subjectLayers={layers}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: navStrings.suggestPreview }));
    await userEvent.click(screen.getByRole("button", { name: navStrings.suggestApply }));
    await waitFor(() =>
      expect(currentLayout()).toMatchObject({
        hint: "done",
        areas: [{ id: "suggested-1", name: "数学与理论基础", items: ["subject:math", "subject:prog"] }],
        loose: [],
      }),
    );
    expect(screen.getByTestId("toast").textContent).toContain(navStrings.suggestDone);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(currentLayout().areas).toEqual([]));
    expect(currentLayout().hint).toBeUndefined();
    expect(screen.getByText(navStrings.suggestHint)).toBeTruthy();
  });

  it("建议和已有领域重名时并进那个领域，不建第二个同名的", async () => {
    render(
      <SidebarHarness
        initialLayout={layoutOf({
          areas: [{ id: "old", name: "数学与理论基础", items: ["canvas:x"] }],
          loose: ["subject:math", "subject:prog"],
        })}
        initialCanvases={[canvas("x")]}
        initialFolders={subjects}
        subjectLayers={layers}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: navStrings.suggestPreview }));
    await userEvent.click(screen.getByRole("button", { name: navStrings.suggestApply }));
    await waitFor(() =>
      expect(currentLayout().areas).toEqual([
        { id: "old", name: "数学与理论基础", items: ["canvas:x", "subject:math", "subject:prog"] },
      ]),
    );
    expect(currentLayout().hint).toBe("done");
  });

  it("自己建第一个领域就记 hint，建议不再出现", async () => {
    render(
      <SidebarHarness
        initialLayout={layoutOf({ loose: ["subject:math", "subject:prog"] })}
        initialFolders={subjects}
        subjectLayers={layers}
      />,
    );
    expect(screen.getByText(navStrings.suggestHint)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: navStrings.create }));
    await userEvent.click(screen.getByRole("menuitem", { name: new RegExp(navStrings.newArea) }));
    await userEvent.type(screen.getByPlaceholderText(navStrings.areaNamePlaceholder), "数学{Enter}");
    await waitFor(() => expect(currentLayout().hint).toBe("done"));
    expect(screen.queryByText(navStrings.suggestHint)).toBeNull();
  });

  it("领域和未归类上的＋菜单开着时标 data-menu-open，关了就去掉", async () => {
    const { container } = render(
      <SidebarHarness
        initialLayout={layoutOf({ areas: [{ id: "math", name: "数学", items: [] }], loose: ["canvas:a"] })}
        initialCanvases={[canvas("a")]}
      />,
    );
    expect(areaHead(container, "math").getAttribute("data-menu-open")).toBeNull();
    await userEvent.click(within(areaHead(container, "math")).getByRole("button", { name: navStrings.createHere }));
    await screen.findByRole("menu");
    await waitFor(() => expect(areaHead(container, "math").getAttribute("data-menu-open")).toBe("true"));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(areaHead(container, "math").getAttribute("data-menu-open")).toBeNull());

    const looseHead = areaHead(container, "no");
    await userEvent.click(within(looseHead).getByRole("button", { name: navStrings.createHere }));
    await screen.findByRole("menu");
    await waitFor(() => expect(areaHead(container, "no").getAttribute("data-menu-open")).toBe("true"));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(areaHead(container, "no").getAttribute("data-menu-open")).toBeNull());
  });

  it("看「其他」里第 20 条旧对话：不在前三条也列出来并选中；收起后组名那一行选中", async () => {
    const rows = Array.from({ length: 20 }, (_, index) =>
      lessonRow(`o${index + 1}`, { title: `第${index + 1}条`, current: index === 19 }),
    );
    const { container } = render(
      <SidebarHarness
        initialLayout={layoutOf({ loose: [] })}
        initialFolders={[folder({ key: "other", name: navStrings.other, rows })]}
        page="session"
      />,
    );
    const row20 = screen.getByTitle("第20条");
    expect(row20.getAttribute("aria-current")).toBe("page");
    expect(row20.closest(".bear-side-item")?.classList.contains("is-on")).toBe(true);
    expect(screen.queryByTitle("第4条")).toBeNull();
    await userEvent.click(screen.getByTitle(navStrings.other));
    expect(screen.queryByTitle("第20条")).toBeNull();
    const head = container.querySelector<HTMLElement>('.bear-side-folder[data-key="other"] .bear-side-folder-head');
    expect(head?.getAttribute("aria-current")).toBe("page");
    expect(head?.classList.contains("is-on")).toBe(true);
    expect(container.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  });

  it("搜索时不分组平铺，每项右边写领域名；清空后回到原样，收起的还是收起的", async () => {
    window.localStorage.setItem("xuegen.sidebar.areas.closed", JSON.stringify(["life"]));
    const { container } = render(
      <SidebarHarness
        initialLayout={layoutOf({
          areas: [
            { id: "math", name: "数学", items: ["canvas:a"] },
            { id: "life", name: "生活", items: ["canvas:b"] },
          ],
          loose: ["canvas:c"],
        })}
        initialCanvases={[
          canvas("a", { title: "共同甲" }),
          canvas("b", { title: "共同乙" }),
          canvas("c", { title: "共同丙" }),
        ]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: navStrings.search }));
    const input = screen.getByPlaceholderText(navStrings.searchPlaceholder);
    await userEvent.type(input, "共同");
    expect(container.querySelector(".bear-side-areas")).toBeNull();
    expect(container.querySelectorAll(".bear-side-row")).toHaveLength(3);
    const chips = [...container.querySelectorAll(".bear-side-row")].map((row) => [
      row.getAttribute("data-key"),
      row.querySelector(".bear-side-area-chip")?.textContent,
    ]);
    expect(chips).toEqual([
      ["canvas:a", "数学"],
      ["canvas:b", "生活"],
      ["canvas:c", navStrings.unclassified],
    ]);
    await userEvent.clear(input);
    expect(container.querySelector(".bear-side-areas")).not.toBeNull();
    expect(container.querySelector('.bear-side-row[data-key="canvas:b"]')).toBeNull();
    expect(rowOf(container, "canvas:a")).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem("xuegen.sidebar.areas.closed") ?? "[]")).toEqual(["life"]);
  });

  it("旧自建文件夹搬过来后对话在领域里，找得到也点得开，其他里不重复", async () => {
    const layout = layoutOf({ areas: [{ id: "f1", name: "考研", items: ["chat:2026-01-01_a.jsonl"] }] });
    const folders = buildFolders({
      groups: [
        {
          date: "2026-12-10",
          label: "12-10",
          rows: [
            {
              file: "2026-01-01_a.jsonl",
              time: "09:00",
              kind: "free",
              slug: null,
              tag: "自由",
              title: "自建里的",
              count: 1,
              question: null,
              current: false,
            },
          ],
        },
      ],
      courses: [],
      courseRows: [],
      domains: null,
      custom: [],
      today: "2026-12-10",
      layout,
    });
    const entries = buildCanvasList({ canvases: [], folders, subjectsReady: true, layout });
    expect(entries.map((entry) => entry.key)).toContain("chat:2026-01-01_a.jsonl");
    const onPickSession = vi.fn();
    const { container } = render(
      <SidebarHarness initialLayout={layout} initialFolders={folders} onPickSession={onPickSession} />,
    );
    const row = within(areaSection(container, "f1")).getByText("自建里的").closest(".bear-side-row");
    expect(row).not.toBeNull();
    expect(row?.querySelector(".bear-side-row-icon svg path")?.getAttribute("d")).toContain("M4 5.500h16v10H9l-5 4z");
    await userEvent.click(row!.querySelector<HTMLButtonElement>(".bear-side-row-main")!);
    expect(onPickSession).toHaveBeenCalledWith("2026-01-01_a.jsonl");
    expect(container.querySelector('.bear-side-folder[data-key="other"]')).toBeNull();
  });

  it("窄栏按 置顶 → 领域 → 未归类 的顺序显示，点领域块看到里面的", async () => {
    const canvases = ["p", "a", "b", "l", "m", "n"].map((id, index) =>
      canvas(id, { title: ["甲", "乙", "丙", "丁", "戊", "己"][index] ?? id }),
    );
    const layout = layoutOf({
      pins: ["canvas:p"],
      areas: [{ id: "math", name: "数学", items: ["canvas:a", "canvas:b"] }],
      loose: ["canvas:l", "canvas:m", "canvas:n"],
    });
    const { container } = render(
      <BearSidebar
        view={view()}
        page="session"
        onPage={vi.fn()}
        collapsed
        onToggle={vi.fn()}
        onOpenTool={vi.fn() as never}
        tiles={[]}
        folders={[]}
        createSubject={{ create: vi.fn().mockResolvedValue(true), busy: false, error: null, clearError: vi.fn() }}
        onPickSession={vi.fn()}
        canvases={canvases}
        layout={layout}
      />,
    );
    const tiles = [...container.querySelectorAll<HTMLButtonElement>(".bear-side-tile")];
    expect(tiles.map((tile) => tile.textContent)).toEqual(["甲", "数学", "…"]);
    expect(tiles.map((tile) => tile.getAttribute("aria-label"))).toEqual(["甲", "数学，2 项", "未归类，3 项"]);
    expect(container.querySelector(".bear-side-rail-sep")).not.toBeNull();
    await userEvent.click(tiles[1]!);
    const dialog = await screen.findByRole("dialog", { name: "数学" });
    expect([...dialog.querySelectorAll(".bear-side-row")].map((node) => node.getAttribute("data-key"))).toEqual([
      "canvas:a",
      "canvas:b",
    ]);
  });

  it("悬停才出现的按钮上面没有透明的东西盖着；长领域名省略，三个按钮不被挤掉；都用变量", () => {
    const css = readBearCss();
    const body = (selector: string): string => {
      const head = `${selector} {`;
      const start = css.indexOf(head);
      expect(start, selector).toBeGreaterThan(-1);
      return css.slice(start + head.length, css.indexOf("}", start));
    };
    const ago = body('[data-skin="bear"] .bear-side-row-ago, [data-skin="bear"] .bear-side-row-broken');
    expect(ago).toContain("pointer-events:none");
    const count = body('[data-skin="bear"] .bear-side-area-count');
    expect(count).toContain("pointer-events:none");
    expect(count).toContain("opacity:1");
    const actions = body('[data-skin="bear"] .bear-side-area-actions');
    expect(actions).not.toContain("display:none");
    expect(actions).toContain("flex:none");
    expect(actions).toContain("opacity:0");
    expect(actions).toContain("pointer-events:none");
    const hoverActions = css.slice(
      css.indexOf('[data-skin="bear"] .bear-side-area-head:hover .bear-side-area-actions'),
      css.indexOf("}", css.indexOf('[data-skin="bear"] .bear-side-area-head:hover .bear-side-area-actions')),
    );
    expect(hoverActions).toContain("opacity:1");
    expect(hoverActions).toContain("pointer-events:auto");
    const hoverCount = css.slice(
      css.indexOf('[data-skin="bear"] .bear-side-area-head:hover .bear-side-area-count'),
      css.indexOf("}", css.indexOf('[data-skin="bear"] .bear-side-area-head:hover .bear-side-area-count')),
    );
    expect(hoverCount).toContain("opacity:0");
    expect(hoverCount).not.toContain("display:none");
    const rowMore = body('[data-skin="bear"] .bear-side-row-more');
    expect(rowMore).not.toContain("display:none");
    expect(rowMore).toContain("opacity:0");
    expect(rowMore).toContain("pointer-events:none");
    const rowMoreOn = css.slice(
      css.indexOf('[data-skin="bear"] .bear-side-row:hover .bear-side-row-more'),
      css.indexOf("}", css.indexOf('[data-skin="bear"] .bear-side-row:hover .bear-side-row-more')),
    );
    expect(rowMoreOn).toContain("opacity:1");
    expect(rowMoreOn).toContain("pointer-events:auto");
    const head = body('[data-skin="bear"] .bear-side-area-head');
    expect(head).toContain("height:30px");
    expect(head).toContain("border-radius:var(--r-2)");
    const icon = body('[data-skin="bear"] .bear-side-area-icon');
    expect(icon).toContain("width:16px");
    expect(icon).toContain("height:16px");
    const name = body('[data-skin="bear"] .bear-side-area-name');
    expect(name).toContain("overflow:hidden");
    expect(name).toContain("text-overflow:ellipsis");
    expect(name).toContain("white-space:nowrap");
    const chip = body('[data-skin="bear"] .bear-side-area-chip');
    expect(chip).toContain("max-width:48px");
    expect(chip).toContain("background:var(--gray-4)");
    expect(chip).toContain("color:var(--soft)");
    const start = css.indexOf('[data-skin="bear"] .bear-side-areas');
    const added = css.slice(start);
    expect(added).not.toContain("#");
    expect(added).not.toMatch(/font-size:\s*\d+px/);
  });
});
