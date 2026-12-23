import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  emptyRest,
  type CanvasDoc,
  type CanvasDocNode,
  type CanvasListItem,
  type CanvasPatch,
  type CanvasTrashEntry,
} from "@shared/canvas-doc.js";
import { canvasStrings } from "../../core/canvas/strings.js";

const NOW = "2026-12-22T09:00:00.000Z";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));

vi.mock("../../core/client.js", () => ({
  data: clientMock.data,
  subscribe: () => () => undefined,
}));

import { CanvasPage, type CanvasPageProps } from "./canvas-page.js";

let docs: Map<string, CanvasDoc>;
let listItems: CanvasListItem[];
let trashItems: CanvasTrashEntry[];
let readErrors: Map<string, string>;
let patchCalls: Array<{ id: string; patch: CanvasPatch }>;
let nextCreate: number;

function node(id: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 340,
    height: 80,
    text: id,
    xuegen: { kind: "note", shape: "box" },
    ...over,
  };
}

function makeDoc(title = "画布", nodes: CanvasDocNode[] = [], edges: CanvasDoc["edges"] = []): CanvasDoc {
  const doc = emptyCanvasDoc({ title, subject: null, now: NOW });
  return { ...doc, nodes, edges, rest: emptyRest() };
}

function listItem(id: string, title: string, over: Partial<CanvasListItem> = {}): CanvasListItem {
  return { id, title, subject: null, updated: NOW, nodes: 0, ...over };
}

class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}

beforeEach(() => {
  docs = new Map();
  listItems = [];
  trashItems = [];
  readErrors = new Map();
  patchCalls = [];
  nextCreate = 1;
  window.localStorage.clear();
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    const kind = request.kind as string;
    if (kind === "canvas.list") return Promise.resolve({ ok: true, data: listItems });
    if (kind === "canvas.read") {
      const id = request.id as string;
      const error = readErrors.get(id);
      if (error !== undefined) return Promise.resolve({ ok: false, code: "invalid-request", error });
      const doc = docs.get(id);
      if (doc === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      return Promise.resolve({ ok: true, data: doc });
    }
    if (kind === "canvas.create") {
      const id = `new-${nextCreate}`;
      nextCreate += 1;
      const doc = makeDoc((request.title as string) ?? "");
      docs.set(id, doc);
      listItems = [listItem(id, doc.xuegen.title), ...listItems];
      return Promise.resolve({ ok: true, data: { id, doc } });
    }
    if (kind === "canvas.patch") {
      const id = request.id as string;
      const patch = request.patch as CanvasPatch;
      const current = docs.get(id);
      if (current === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      patchCalls.push({ id, patch });
      const result = applyCanvasPatch(current, patch, NOW);
      if (!result.ok) return Promise.resolve({ ok: false, code: "invalid-request", error: result.reason });
      docs.set(id, result.doc);
      listItems = listItems.map((item) =>
        item.id === id ? { ...item, title: result.doc.xuegen.title, updated: NOW } : item,
      );
      return Promise.resolve({ ok: true, data: { doc: result.doc, changed: result.changed } });
    }
    if (kind === "canvas.trash") {
      const id = request.id as string;
      const doc = docs.get(id);
      if (doc === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      docs.delete(id);
      const entry = listItems.find((item) => item.id === id) ?? listItem(id, doc.xuegen.title);
      listItems = listItems.filter((item) => item.id !== id);
      trashItems = [...trashItems, entry];
      return Promise.resolve({ ok: true, data: { id, file: "" } });
    }
    if (kind === "canvas.trashList") return Promise.resolve({ ok: true, data: trashItems });
    if (kind === "canvas.restore") {
      const id = request.id as string;
      const entry = trashItems.find((item) => item.id === id);
      if (entry === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "回收站里没有这张画布。" });
      trashItems = trashItems.filter((item) => item.id !== id);
      const doc = docs.get(id) ?? makeDoc(entry.title);
      docs.set(id, doc);
      listItems = [entry, ...listItems];
      return Promise.resolve({ ok: true, data: { id, file: "" } });
    }
    return Promise.resolve({ ok: false, code: "unknown", error: `no handler ${kind}` });
  });
  vi.stubGlobal("PointerEvent", TestPointerEvent);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(340);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(80);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function canvasProps(id: string | null, extra: Partial<CanvasPageProps> = {}): CanvasPageProps {
  const create = vi.fn(async () => {
    const result = await clientMock.data({ kind: "canvas.create", title: "", subject: null });
    return result.ok ? (result.data as { id: string }).id : null;
  });
  const rename = vi.fn(async (target: string, title: string) => {
    const result = await clientMock.data({ kind: "canvas.patch", id: target, patch: { title } });
    return result.ok;
  });
  const onOpen = vi.fn();
  return { canvasId: id, items: listItems, create, rename, onOpen, ...extra };
}

function renderPage(id: string | null, extra: Partial<CanvasPageProps> = {}) {
  return render(<CanvasPage {...canvasProps(id, extra)} />);
}

describe("CanvasPage 基本", () => {
  it("没有画布时显示还没有画布和新建画布主按钮", async () => {
    const create = vi.fn().mockResolvedValue("new-1");
    render(<CanvasPage {...canvasProps(null, { create })} />);
    expect(screen.getByText(canvasStrings.noCanvas)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.newCanvas }));
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("标题点一下变输入框，回车保存；空标题显示占位", async () => {
    docs.set("a", makeDoc("旧标题", []));
    renderPage("a");
    const titleButton = await screen.findByTitle("旧标题");
    await userEvent.click(titleButton);
    const input = screen.getByDisplayValue("旧标题");
    await userEvent.clear(input);
    await userEvent.type(input, "新标题{Enter}");
    await waitFor(() => expect(patchCalls.some((call) => call.patch.title === "新标题")).toBe(true));
    expect(screen.getByTitle("新标题")).toBeTruthy();
  });

  it("新建后光标进标题框", async () => {
    function Harness() {
      const [id, setId] = useState<string | null>(null);
      const base = canvasProps(id, { onOpen: (next) => setId(next) });
      return (
        <CanvasPage
          {...base}
          create={async () => {
            const result = await clientMock.data({ kind: "canvas.create", title: "", subject: null });
            return result.ok ? (result.data as { id: string }).id : null;
          }}
        />
      );
    }
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.newCanvas }));
    await waitFor(() => {
      const input = screen.getByPlaceholderText(canvasStrings.titlePlaceholder);
      expect(document.activeElement).toBe(input);
    });
  });

  it("空画布显示淡字提示，有节点后消失", async () => {
    docs.set("a", makeDoc("", []));
    renderPage("a");
    expect(await screen.findByText(canvasStrings.emptyHint)).toBeTruthy();
    docs.set("a", makeDoc("", [node("n1")]));
    cleanup();
    renderPage("a");
    await screen.findByDisplayValue("n1");
    expect(screen.queryByText(canvasStrings.emptyHint)).toBeNull();
  });

  it("双击空白新建笔记并进入输入", async () => {
    docs.set("a", makeDoc("", []));
    const { container } = renderPage("a");
    const canvas = await waitFor(() => {
      const element = container.querySelector<HTMLElement>(".bear-canvas");
      if (element === null) throw new Error("no canvas");
      return element;
    });
    fireEvent.doubleClick(canvas, { clientX: 300, clientY: 200 });
    await waitFor(() => expect(patchCalls.some((call) => (call.patch.addNodes ?? []).length === 1)).toBe(true));
    const textarea = await screen.findByPlaceholderText("写点什么…");
    await waitFor(() => expect(document.activeElement).toBe(textarea));
  });

  it("新建笔记时节点还隐藏 focus 不生效，等尺寸量好后再聚焦", async () => {
    docs.set("a", makeDoc("", []));
    const originalFocus = HTMLTextAreaElement.prototype.focus;
    let hiddenAttempts = 0;
    vi.spyOn(HTMLTextAreaElement.prototype, "focus").mockImplementation(function (
      this: HTMLTextAreaElement,
      options?: FocusOptions,
    ) {
      const slot = this.closest<HTMLElement>("[data-node-slot]");
      if (slot?.style.visibility === "hidden") {
        hiddenAttempts += 1;
        return;
      }
      originalFocus.call(this, options);
    });
    const { container } = renderPage("a");
    const canvas = await waitFor(() => {
      const element = container.querySelector<HTMLElement>(".bear-canvas");
      if (element === null) throw new Error("no canvas");
      return element;
    });
    fireEvent.doubleClick(canvas, { clientX: 300, clientY: 200 });
    const textarea = await screen.findByPlaceholderText("写点什么…");
    await waitFor(() => expect(document.activeElement).toBe(textarea));
    expect(hiddenAttempts).toBeGreaterThan(0);
  });

  it("画布页笔记小标题写「笔记」，不写「节点」", async () => {
    docs.set("a", makeDoc("", [node("n1", { text: "甲" })]));
    const { container } = renderPage("a");
    await screen.findByDisplayValue("甲");
    const head = container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-node-head');
    expect(head?.textContent).toContain("笔记");
    expect(head?.textContent).not.toContain("节点");
  });

  it("其它 kind 渲染为只读节点：text 用 Markdown，file / url 显示文件名和网址", async () => {
    docs.set("a", makeDoc("", [
      node("m1", { type: "text", text: "**重点**", xuegen: { kind: "material" } }),
      node("m2", { type: "file", file: "/tmp/CTM.pdf", xuegen: { kind: "material" } }),
      node("m3", { type: "link", url: "https://example.com/a", xuegen: { kind: "card" } }),
    ]));
    const { container } = renderPage("a");
    await waitFor(() => expect(container.querySelectorAll(".bear-node")).toHaveLength(3));
    expect(container.querySelector("strong")?.textContent).toBe("重点");
    expect(container.textContent).toContain("CTM.pdf");
    expect(container.textContent).toContain("https://example.com/a");
    expect(container.querySelector("textarea")).toBeNull();
  });

  it("加载 300ms 内不显示读取中，超过才显示", async () => {
    docs.set("a", makeDoc("", []));
    let resolveRead: ((value: unknown) => void) | null = null;
    clientMock.data.mockImplementation((request: Record<string, unknown>) => {
      if (request.kind === "canvas.read") {
        return new Promise((resolve) => {
          resolveRead = resolve;
        });
      }
      return Promise.resolve({ ok: true, data: [] });
    });
    vi.useFakeTimers();
    renderPage("a");
    expect(screen.queryByText(canvasStrings.loading)).toBeNull();
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByText(canvasStrings.loading)).toBeTruthy();
    await act(async () => {
      resolveRead?.({ ok: true, data: makeDoc("", []) });
      await Promise.resolve();
    });
  });

  it("坏文件显示打不开的原因，不许编辑", async () => {
    readErrors.set("bad", "画布文件损坏：缺少 nodes 数组。");
    renderPage("bad");
    expect(await screen.findByText("这张画布打不开：画布文件损坏：缺少 nodes 数组。")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByPlaceholderText(canvasStrings.titlePlaceholder)).toBeNull();
    expect(screen.queryByTitle(canvasStrings.emptyHint)).toBeNull();
  });

  it("missing 显示这张画布不在了", async () => {
    renderPage("gone");
    expect(await screen.findByText(canvasStrings.missing)).toBeTruthy();
  });

  it("保存失败显示原因和再试一次", async () => {
    docs.set("a", makeDoc("", [node("n1", { text: "甲" })]));
    renderPage("a");
    await screen.findByDisplayValue("甲");
    clientMock.data.mockImplementationOnce(() =>
      Promise.resolve({ ok: false, code: "invalid-request", error: "写不进去" }),
    );
    const canvas = document.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.click(document.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-node-head')!);
    fireEvent.keyDown(canvas, { key: "Delete" });
    expect(await screen.findByText("写不进去")).toBeTruthy();
    expect(screen.getByRole("button", { name: canvasStrings.retry })).toBeTruthy();
  });
});

describe("CanvasPage 节点操作", () => {
  it("拖动结束只发一个位置补丁", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 10, y: 20, text: "甲" })]));
    const { container } = renderPage("a");
    await screen.findByDisplayValue("甲");
    const head = container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-node-head')!;
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(head, { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(head, { pointerId: 1, clientX: 50, clientY: 30 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 50, clientY: 30 });
    await waitFor(() => expect(patchCalls).toHaveLength(1));
    expect(patchCalls[0]?.patch).toEqual({ setNodes: [{ id: "n1", x: 50, y: 40 }] });
  });

  it("从节点手柄拖到另一节点生成 user 连线", async () => {
    docs.set("a", makeDoc("", [
      node("a1", { x: 0, y: 0, text: "甲" }),
      node("b1", { x: 500, y: 0, text: "乙" }),
    ]));
    const { container } = renderPage("a");
    await screen.findByDisplayValue("甲");
    const handle = container.querySelector<HTMLElement>('[data-node-slot="a1"] .bear-canvas-handle')!;
    const target = container.querySelector<HTMLElement>('[data-node-slot="b1"] .bear-node')!;
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 550, clientY: 20 });
    fireEvent.pointerUp(target, { pointerId: 1, clientX: 550, clientY: 20 });
    await waitFor(() => expect(patchCalls.some((call) => (call.patch.addEdges ?? []).length === 1)).toBe(true));
    const added = patchCalls.flatMap((call) => call.patch.addEdges ?? [])[0];
    expect(added).toMatchObject({ fromNode: "a1", toNode: "b1", xuegen: { by: "user" } });
    await waitFor(() => expect(container.querySelector('.bear-canvas-edge[data-kind="link"]')).not.toBeNull());
  });

  it("连完线不自动选中，点线才出工具条", async () => {
    docs.set("a", makeDoc("", [
      node("a1", { x: 0, y: 0, text: "甲" }),
      node("b1", { x: 500, y: 0, text: "乙" }),
    ]));
    const { container } = renderPage("a");
    await screen.findByDisplayValue("甲");
    const handle = container.querySelector<HTMLElement>('[data-node-slot="a1"] .bear-canvas-handle')!;
    const target = container.querySelector<HTMLElement>('[data-node-slot="b1"] .bear-node')!;
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 550, clientY: 20 });
    fireEvent.pointerUp(target, { pointerId: 1, clientX: 550, clientY: 20 });
    await waitFor(() => expect(container.querySelector('.bear-canvas-edge[data-kind="link"]')).not.toBeNull());
    expect(container.querySelector(".bear-canvas-link-tool")).toBeNull();
    const hit = container.querySelector<SVGPathElement>(".bear-canvas-edge-hit")!;
    fireEvent.click(hit);
    await waitFor(() => expect(container.querySelector(".bear-canvas-link-tool")).not.toBeNull());
  });

  it("选中节点按 Delete 删除，提示删掉了，撤销放回原位和连线", async () => {
    docs.set("a", makeDoc("", [
      node("a1", { x: 10, y: 20, text: "甲" }),
      node("b1", { x: 500, y: 20, text: "乙" }),
    ], [{ id: "e1", fromNode: "a1", toNode: "b1", xuegen: { by: "user" } }]));
    const { container } = renderPage("a");
    await screen.findByDisplayValue("甲");
    const head = container.querySelector<HTMLElement>('[data-node-slot="a1"] .bear-node-head')!;
    fireEvent.click(head);
    fireEvent.keyDown(container.querySelector<HTMLElement>(".bear-canvas")!, { key: "Delete" });
    await waitFor(() => expect(patchCalls.some((call) => (call.patch.removeNodes ?? []).includes("a1"))).toBe(true));
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain("笔记删掉了");
    expect(toast.textContent).toContain(canvasStrings.undo);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(patchCalls.some((call) => (call.patch.addNodes ?? []).some((entry) => entry.id === "a1"))).toBe(true));
    const restore = patchCalls.find((call) => (call.patch.addNodes ?? []).some((entry) => entry.id === "a1"));
    expect(restore?.patch.addNodes?.[0]).toMatchObject({ id: "a1", x: 10, y: 20 });
    expect(restore?.patch.addEdges?.[0]).toMatchObject({ id: "e1", fromNode: "a1", toNode: "b1" });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("删非笔记提示「删掉了」，不带「笔记」", async () => {
    docs.set("a", makeDoc("", [node("m1", { text: "资料", xuegen: { kind: "material" } })]));
    const { container } = renderPage("a");
    await screen.findByText("资料");
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="m1"] .bear-node-head')!);
    fireEvent.keyDown(container.querySelector<HTMLElement>(".bear-canvas")!, { key: "Delete" });
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain("删掉了");
    expect(toast.textContent).not.toContain("笔记");
  });

  it("节点工具条：非笔记只给颜色和删除，笔记给形状不给放回自动排", async () => {
    docs.set("a", makeDoc("", [
      node("m1", { text: "资料", xuegen: { kind: "material" } }),
      node("n1", { text: "笔记", xuegen: { kind: "note", shape: "box" } }),
    ]));
    const { container } = renderPage("a");
    await screen.findByDisplayValue("笔记");
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="m1"] .bear-node-head')!);
    const tool = container.querySelector<HTMLElement>(".bear-canvas-node-tool")!;
    expect(within(tool).getByRole("button", { name: canvasStrings.remove })).toBeTruthy();
    expect(screen.queryByRole("button", { name: canvasStrings.shapeBox })).toBeNull();
    expect(screen.queryByRole("button", { name: canvasStrings.addChild })).toBeNull();
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-node-head')!);
    expect(screen.getByRole("button", { name: canvasStrings.shapeBox })).toBeTruthy();
    expect(screen.queryByRole("button", { name: canvasStrings.unpin })).toBeNull();
  });

  it("Esc 取消选中", async () => {
    docs.set("a", makeDoc("", [node("n1", { text: "甲" })]));
    const { container } = renderPage("a");
    await screen.findByDisplayValue("甲");
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-node-head')!);
    expect(container.querySelector(".bear-node[data-selected]")).not.toBeNull();
    fireEvent.keyDown(container.querySelector<HTMLElement>(".bear-canvas")!, { key: "Escape" });
    expect(container.querySelector(".bear-node[data-selected]")).toBeNull();
  });
});

describe("CanvasPage 换画布与视野", () => {
  it("换画布不串节点、选中和提示", async () => {
    docs.set("a", makeDoc("", [node("n1", { text: "甲" })]));
    docs.set("b", makeDoc("", [node("n2", { text: "乙" })]));
    const { container, rerender } = renderPage("a");
    await screen.findByDisplayValue("甲");
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-node-head')!);
    fireEvent.keyDown(container.querySelector<HTMLElement>(".bear-canvas")!, { key: "Delete" });
    await screen.findByRole("status");
    rerender(<CanvasPage {...canvasProps("b")} />);
    await screen.findByDisplayValue("乙");
    expect(screen.queryByDisplayValue("甲")).toBeNull();
    expect(container.querySelector(".bear-node[data-selected]")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("记住每张画布的视野；没有记录的空画布回到 100% 原点居中", async () => {
    docs.set("a", makeDoc("", []));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 11, y: 22, scale: 1.5 }));
    const { container, unmount } = renderPage("a");
    await waitFor(() => expect(container.querySelector<HTMLElement>(".bear-canvas-world")?.style.transform).toBe("translate(11px, 22px) scale(1.5)"));
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.zoomIn }));
    const saved = JSON.parse(window.localStorage.getItem("xuegen.canvas.view.a") ?? "null") as { scale: number };
    expect(saved.scale).toBeGreaterThan(1.5);
    unmount();

    docs.set("b", makeDoc("", []));
    const second = renderPage("b");
    await waitFor(() => {
      expect(second.container.querySelector<HTMLElement>(".bear-canvas-world")?.style.transform).toBe("translate(400px, 300px) scale(1)");
    });
  });

  it("记着的那张没了显示最近的一张，并记下新的当前画布", async () => {
    docs.set("b", makeDoc("乙", [node("n2", { text: "乙" })]));
    window.localStorage.setItem("xuegen.canvas.current", "gone");
    const props = canvasProps(null, { items: [listItem("b", "乙")] });
    render(<CanvasPage {...props} />);
    await screen.findByDisplayValue("乙");
    expect(props.onOpen).toHaveBeenCalledWith("b");
    expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("b");
  });

  it("列表里少了一张不自己猜删除，不出撤销提示", async () => {
    docs.set("a", makeDoc("甲", [node("n1", { text: "甲" })]));
    docs.set("b", makeDoc("乙", [node("n2", { text: "乙" })]));
    const itemsA = [listItem("a", "甲"), listItem("b", "乙", { updated: "2026-12-21T09:00:00.000Z" })];
    const props = canvasProps("a", { items: itemsA });
    const { rerender } = render(<CanvasPage {...props} />);
    await screen.findByDisplayValue("甲");
    rerender(
      <CanvasPage
        {...props}
        items={[listItem("b", "乙", { updated: "2026-12-21T09:00:00.000Z" })]}
      />,
    );
    expect(screen.queryByRole("status")).toBeNull();
    expect(props.onOpen).not.toHaveBeenCalled();
  });

  it("看全部、缩小、百分比回 100% 都更新视野", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, text: "甲" })]));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1.5 }));
    renderPage("a");
    await screen.findByDisplayValue("甲");
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.zoomOut }));
    const afterOut = JSON.parse(window.localStorage.getItem("xuegen.canvas.view.a") ?? "null") as { scale: number };
    expect(afterOut.scale).toBeLessThan(1.5);
    await userEvent.click(screen.getByRole("button", { name: "125%" }));
    const reset = JSON.parse(window.localStorage.getItem("xuegen.canvas.view.a") ?? "null") as { scale: number };
    expect(reset.scale).toBe(1);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.fitAll }));
    const fitted = JSON.parse(window.localStorage.getItem("xuegen.canvas.view.a") ?? "null") as { scale: number };
    expect(fitted.scale).toBeLessThanOrEqual(1);
  });
});
