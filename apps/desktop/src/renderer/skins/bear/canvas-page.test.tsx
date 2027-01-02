import { StrictMode, useState, type ComponentType } from "react";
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
import type { MaterialChoice } from "@shared/material.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { resetTeachStore } from "../../core/canvas/teach-store.js";
import { askDraftKey, resetAskStore } from "../../core/canvas/ask-store.js";
import { resetGradeStore } from "../../core/canvas/grade-store.js";
import { resetLinkStore, startLink } from "../../core/canvas/link-store.js";
import { resetFindStore } from "../../core/canvas/find-store.js";
import { findStrings } from "../../core/canvas/find-strings.js";
import { pluginsStrings } from "../../core/canvas/plugins-strings.js";
import { ShellNavContext } from "./tiles-context.js";
import { learningCardKey } from "../../core/canvas/learning-store.js";
import { LearningProvider } from "../../core/settings/learning-context.js";

if (typeof Element.prototype.animate !== "function") {
  Element.prototype.getAnimations = vi.fn(() => []) as unknown as Element["getAnimations"];
  Element.prototype.animate = vi.fn(() => ({
    cancel: vi.fn(),
    finish: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    commitStyles: vi.fn(),
    persist: vi.fn(),
    reverse: vi.fn(),
    updatePlaybackRate: vi.fn(),
    ready: Promise.resolve(),
    finished: Promise.resolve(),
    currentTime: 0,
    playState: "running",
    replaceState: "active",
    startTime: 0,
    timeline: null,
    effect: null,
    id: "",
    pending: false,
    playbackRate: 1,
    autoScroll: false,
    oncancel: null,
    onfinish: null,
    onremove: null,
    dispatchEvent: vi.fn(),
  })) as unknown as Element["animate"];
}


const NOW = "2026-12-22T09:00:00.000Z";

async function waitCall<T>(
  list: () => T[],
  count: number,
): Promise<T> {
  await waitFor(() => expect(list().length).toBeGreaterThanOrEqual(count));
  return list()[count - 1]!;
}

async function waitSend(
  type: string,
  predicate: (message: Record<string, unknown>) => boolean = () => true,
): Promise<Record<string, unknown>> {
  await waitFor(() =>
    expect(
      clientMock.send.mock.calls.some((call) => {
        const message = call[0] as Record<string, unknown>;
        return message?.type === type && predicate(message);
      }),
    ).toBe(true),
  );
  const found = clientMock.send.mock.calls
    .map((call) => call[0] as Record<string, unknown>)
    .find((message) => message?.type === type && predicate(message));
  return found!;
}

const clientMock = vi.hoisted(() => ({
  data: vi.fn(),
  pathForFile: vi.fn(),
  send: vi.fn(),
  listeners: [] as ((event: unknown) => void)[],
}));

vi.mock("../../core/client.js", () => ({
  data: clientMock.data,
  pathForFile: clientMock.pathForFile,
  send: clientMock.send,
  subscribe: (listener: (event: unknown) => void) => {
    clientMock.listeners.push(listener);
    return () => {
      const index = clientMock.listeners.indexOf(listener);
      if (index >= 0) clientMock.listeners.splice(index, 1);
    };
  },
}));

const cardRenders = vi.hoisted(() => ({ byId: {} as Record<string, number> }));

vi.mock("./canvas-page-card.js", async (importOriginal) => {
  const actual = await importOriginal<{ CanvasPageCard: ComponentType<CanvasPageCardProps> }>();
  const React = await import("react");
  const Actual = actual.CanvasPageCard;
  const Tracked = function Tracked(props: CanvasPageCardProps) {
    cardRenders.byId[props.node.id] = (cardRenders.byId[props.node.id] ?? 0) + 1;
    return React.createElement(Actual, props);
  };
  return { ...actual, CanvasPageCard: React.memo(Tracked) };
});

import type { CanvasPageCardProps } from "./canvas-page-card.js";
import { CanvasPage, type CanvasPageProps } from "./canvas-page.js";

let docs: Map<string, CanvasDoc>;
let listItems: CanvasListItem[];
let trashItems: CanvasTrashEntry[];
let readErrors: Map<string, string>;
let patchCalls: Array<{ id: string; patch: CanvasPatch }>;
let nextCreate: number;
let materialChoices: MaterialChoice[];
let addMaterialImpl: (request: Record<string, unknown>) => Promise<unknown>;
let openCalls: string[];
let nextMaterial: number;
let offsetWidthSpy: ReturnType<typeof vi.spyOn>;
let offsetHeightSpy: ReturnType<typeof vi.spyOn>;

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

function materialNode(id: string, over: Record<string, unknown> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 320,
    height: 240,
    text: "# CTM",
    xuegen: {
      kind: "material",
      format: "pdf",
      title: "CTM 第 4 章",
      file: "raw/books/ctm.pdf",
      pages: 40,
      status: "ready",
      sections: [
        { id: "s1", level: 1, title: "Ch1", from: 1, to: 19 },
        { id: "s2", level: 2, title: "Sec 1.1", from: 3, to: 8 },
      ],
      ...over,
    },
  };
}

function defaultAddMaterial(request: Record<string, unknown>): Promise<unknown> {
  const id = request.id as string;
  const doc = docs.get(id);
  if (doc === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
  const source = request.source as Record<string, string>;
  const file = source.path !== undefined ? `raw/articles/${source.path.split("/").pop() ?? "file"}` : (source.file ?? "raw/articles/web.md");
  const title = source.path !== undefined ? (source.path.split("/").pop() ?? "file") : (source.shelf ?? source.url ?? file);
  const nodeId = `mat-${nextMaterial++}`;
  const added = materialNode(nodeId, {
    title,
    file,
    format: file.endsWith(".pdf") ? "pdf" : "md",
    status: "ready",
    sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 1 }],
    ...(source.shelf === undefined ? {} : { shelf: source.shelf }),
    ...(source.url === undefined ? {} : { url: source.url }),
  });
  added.x = request.x as number;
  added.y = request.y as number;
  docs.set(id, { ...doc, nodes: [...doc.nodes, added] });
  return Promise.resolve({ ok: true, data: { nodeId, status: "ready", reused: false } });
}

function listItem(id: string, title: string, over: Partial<CanvasListItem> = {}): CanvasListItem {
  return { id, title, subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 0, ...over };
}

class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}

beforeEach(() => {
  resetTeachStore();
  resetAskStore();
  resetGradeStore();
  resetLinkStore();
  resetFindStore();
  docs = new Map();
  listItems = [];
  trashItems = [];
  readErrors = new Map();
  patchCalls = [];
  nextCreate = 1;
  materialChoices = [];
  openCalls = [];
  nextMaterial = 1;
  addMaterialImpl = defaultAddMaterial;
  clientMock.pathForFile.mockReset();
  clientMock.pathForFile.mockReturnValue("/tmp/CTM.pdf");
  clientMock.send.mockReset();
  clientMock.listeners.length = 0;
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
    if (kind === "material.choices") return Promise.resolve({ ok: true, data: materialChoices });
    if (kind === "canvas.addMaterial") return addMaterialImpl(request);
    if (kind === "material.open") {
      openCalls.push(request.file as string);
      return Promise.resolve({ ok: true, data: { file: request.file } });
    }
    return Promise.resolve({ ok: false, code: "unknown", error: `no handler ${kind}` });
  });
  vi.stubGlobal("PointerEvent", TestPointerEvent);
  offsetWidthSpy = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(340);
  offsetHeightSpy = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(80);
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

function openAsk(container: HTMLElement): HTMLElement {
  const box = container.querySelector<HTMLElement>(".bear-canvas-ask");
  if (box === null) throw new Error("no ask box");
  if (box.hasAttribute("data-folded")) {
    fireEvent.click(within(box).getByRole("button", { name: canvasStrings.askXuegen }));
  }
  return box;
}

function wheelOn(target: Element, init: WheelEventInit = {}, timeStamp?: number): WheelEvent {
  const event = new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init });
  if (timeStamp !== undefined) Object.defineProperty(event, "timeStamp", { value: timeStamp });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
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

  it("空画布中间显示想学什么放进来和三个按钮，有节点后消失", async () => {
    docs.set("a", makeDoc("", []));
    const first = renderPage("a");
    expect(await screen.findByText(canvasStrings.emptyTitle)).toBeTruthy();
    expect(screen.getByText(canvasStrings.emptyLine)).toBeTruthy();
    expect(screen.getByRole("button", { name: canvasStrings.fromComputer })).toBeTruthy();
    expect(screen.getByRole("button", { name: canvasStrings.fromShelf })).toBeTruthy();
    expect(screen.getByRole("button", { name: canvasStrings.pasteUrl })).toBeTruthy();
    expect(screen.getByText(canvasStrings.emptyDoubleClick)).toBeTruthy();
    const input = first.container.querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(input.multiple).toBe(true);
    expect(input.accept).toBe(".pdf,.epub,.md,.markdown,.txt");
    expect(input.hidden).toBe(true);
    first.unmount();
    docs.set("a", makeDoc("", [node("n1")]));
    renderPage("a");
    await screen.findAllByText("n1");
    expect(screen.queryByText(canvasStrings.emptyTitle)).toBeNull();
  });

  it("在按钮和提问框上滚轮也移动画布", async () => {
    docs.set("a", makeDoc("", [node("n1", { text: "甲" })]));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const targets = [
      screen.getByRole("button", { name: canvasStrings.zoomOut }),
      container.querySelector<HTMLElement>(".bear-canvas-ask")!,
    ];
    for (const target of targets) {
      const before = window.localStorage.getItem("xuegen.canvas.view.a");
      const event = wheelOn(target, { deltaY: 60, clientX: 200, clientY: 200 }, 1000);
      expect(event.defaultPrevented).toBe(true);
      expect(window.localStorage.getItem("xuegen.canvas.view.a")).not.toBe(before);
    }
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
    await screen.findAllByText("甲");
    const head = container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-node-head');
    expect(head?.textContent).toContain("笔记");
    expect(head?.textContent).not.toContain("节点");
  });

  it("组标题胶囊笔记的外框跟着内容最宽 480，旧文件里存的 220 不写死", async () => {
    docs.set("a", makeDoc("", [
      node("h1", { text: "Ch1 · 集合", width: 220, xuegen: { kind: "note", shape: "pill" } }),
      node("b1", { text: "方框", width: 340, xuegen: { kind: "note", shape: "box" } }),
      node("s1", { text: "便签", width: 300, xuegen: { kind: "note", shape: "sticky" } }),
    ]));
    const { container } = renderPage("a");
    await screen.findAllByText("Ch1 · 集合");
    const slot = container.querySelector<HTMLElement>('[data-node-slot="h1"]')!;
    expect(slot.style.width).toBe("fit-content");
    expect(slot.style.maxWidth).toBe("480px");
    expect(slot.querySelector<HTMLElement>(".bear-node-head")?.textContent).toBe("×");
    expect(container.querySelector<HTMLElement>('[data-node-slot="b1"]')?.style.width).toBe("340px");
    expect(container.querySelector<HTMLElement>('[data-node-slot="s1"]')?.style.width).toBe("300px");
    expect(container.querySelector<HTMLElement>('[data-node-slot="b1"]')?.style.maxWidth).toBe("");
  });

  it("其它 kind 渲染为只读节点：text 用 Markdown，file / url 显示文件名和网址", async () => {
    docs.set("a", makeDoc("", [
      node("m1", { type: "text", text: "**重点**", xuegen: { kind: "card" } }),
      node("m2", { type: "file", file: "/tmp/CTM.pdf", xuegen: { kind: "material" } }),
      node("m3", { type: "link", url: "https://example.com/a", xuegen: { kind: "card" } }),
    ]));
    const { container } = renderPage("a");
    await waitFor(() => expect(container.querySelectorAll(".bear-node")).toHaveLength(3));
    expect(container.querySelector("strong")?.textContent).toBe("重点");
    expect(container.textContent).toContain("CTM.pdf");
    expect(container.textContent).toContain("https://example.com/a");
    expect(container.querySelector("[data-node-slot] textarea")).toBeNull();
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
    expect(screen.queryByText(canvasStrings.emptyTitle)).toBeNull();
  });

  it("missing 显示这张画布不在了", async () => {
    renderPage("gone");
    expect(await screen.findByText(canvasStrings.missing)).toBeTruthy();
  });

  it("保存失败显示原因和再试一次", async () => {
    docs.set("a", makeDoc("", [node("n1", { text: "甲" })]));
    renderPage("a");
    await screen.findAllByText("甲");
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
    await screen.findAllByText("甲");
    const head = container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-node-head')!;
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(head, { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(head, { pointerId: 1, clientX: 50, clientY: 30 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 50, clientY: 30 });
    await waitFor(() => expect(patchCalls).toHaveLength(1));
    expect(patchCalls[0]?.patch).toEqual({
      setNodes: [{ id: "n1", x: 50, y: 40 }],
      raiseNodes: ["n1"],
    });
  });

  it("拖一次：没被拖的卡不重画，移动中不查 DOM，松手只发一个带位置和 raise 的补丁", async () => {
    docs.set("a", makeDoc("", [
      node("a", { x: 0, y: 0, text: "甲" }),
      node("b", { x: 400, y: 0, text: "乙" }),
    ]));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    cardRenders.byId = {};
    const slotA = container.querySelector<HTMLElement>('[data-node-slot="a"]')!;
    const headA = slotA.querySelector<HTMLElement>(".bear-node-head")!;
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(headA, { button: 0, pointerId: 31, clientX: 10, clientY: 10 });
    expect(Number(slotA.style.zIndex)).toBeGreaterThan(
      Number(container.querySelector<HTMLElement>('[data-node-slot="b"]')!.style.zIndex),
    );
    expect(patchCalls).toHaveLength(0);
    offsetWidthSpy.mockClear();
    offsetHeightSpy.mockClear();
    const querySpy = vi.spyOn(Element.prototype, "querySelectorAll");
    for (let index = 1; index <= 50; index += 1) {
      fireEvent.pointerMove(headA, { pointerId: 31, clientX: 10 + index, clientY: 10 + index / 2 });
    }
    expect(offsetWidthSpy).not.toHaveBeenCalled();
    expect(offsetHeightSpy).not.toHaveBeenCalled();
    expect(querySpy).not.toHaveBeenCalled();
    fireEvent.pointerUp(canvas, { pointerId: 31, clientX: 60, clientY: 35 });
    await waitFor(() => expect(patchCalls).toHaveLength(1));
    expect(patchCalls[0]?.patch).toEqual({
      setNodes: [{ id: "a", x: 50, y: 25 }],
      raiseNodes: ["a"],
    });
    expect(cardRenders.byId["b"] ?? 0).toBe(0);
    expect(slotA.style.left).toBe("50px");
    expect(slotA.style.top).toBe("25px");
    expect(slotA.style.transform).toBe("");
  });

  it("平移 50 下：所有卡渲染 0 次，data-panning 直接写画布元素", async () => {
    docs.set("a", makeDoc("", [
      node("a", { x: 0, y: 0, text: "甲" }),
      node("b", { x: 400, y: 0, text: "乙" }),
    ]));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    cardRenders.byId = {};
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 32, clientX: 100, clientY: 100 });
    expect(canvas.hasAttribute("data-panning")).toBe(true);
    for (let index = 1; index <= 50; index += 1) {
      fireEvent.pointerMove(canvas, { pointerId: 32, clientX: 100 + index, clientY: 100 + index });
    }
    expect(canvas.hasAttribute("data-panning")).toBe(true);
    fireEvent.pointerUp(canvas, { pointerId: 32, clientX: 150, clientY: 150 });
    expect(canvas.hasAttribute("data-panning")).toBe(false);
    expect(cardRenders.byId["a"] ?? 0).toBe(0);
    expect(cardRenders.byId["b"] ?? 0).toBe(0);
  });

  it("从节点手柄拖到另一节点生成 user 连线", async () => {
    docs.set("a", makeDoc("", [
      node("a1", { x: 0, y: 0, text: "甲" }),
      node("b1", { x: 500, y: 0, text: "乙" }),
    ]));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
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
    await screen.findAllByText("甲");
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
    await screen.findAllByText("甲");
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
    docs.set("a", makeDoc("", [node("c1", { text: "卡片", xuegen: { kind: "card" } })]));
    const { container } = renderPage("a");
    await screen.findByText("卡片");
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.keyDown(container.querySelector<HTMLElement>(".bear-canvas")!, { key: "Delete" });
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain("删掉了");
    expect(toast.textContent).not.toContain("笔记");
  });

  it("删资料节点只从画布拿掉，提示文件还在库里，撤销放回", async () => {
    docs.set("a", makeDoc("", [materialNode("m1")]));
    const { container } = renderPage("a");
    await screen.findByText("CTM 第 4 章");
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="m1"] .bear-node-head')!);
    fireEvent.keyDown(container.querySelector<HTMLElement>(".bear-canvas")!, { key: "Delete" });
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain(canvasStrings.materialRemoved);
    const undo = screen.getByRole("button", { name: canvasStrings.materialUndoLabel });
    expect(undo).toBeTruthy();
    expect(clientMock.data.mock.calls.some((call) => (call[0] as { kind: string }).kind === "material.delete")).toBe(false);
    fireEvent.click(undo);
    await waitFor(() => expect(docs.get("a")?.nodes.some((entry) => entry.id === "m1")).toBe(true));
  });

  it("节点工具条：非笔记只给颜色和删除，笔记给形状不给放回自动排", async () => {
    docs.set("a", makeDoc("", [
      node("m1", { text: "资料", xuegen: { kind: "material" } }),
      node("n1", { text: "笔记", xuegen: { kind: "note", shape: "box" } }),
    ]));
    const { container } = renderPage("a");
    await waitFor(() => expect(container.querySelector('[data-node-slot="n1"] .bear-note-md')).not.toBeNull());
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
    await screen.findAllByText("甲");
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
    await screen.findAllByText("甲");
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-node-head')!);
    fireEvent.keyDown(container.querySelector<HTMLElement>(".bear-canvas")!, { key: "Delete" });
    await screen.findByRole("status");
    rerender(<CanvasPage {...canvasProps("b")} />);
    await screen.findAllByText("乙");
    expect(screen.queryByText("甲")).toBeNull();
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
    await screen.findAllByText("乙");
    expect(props.onOpen).toHaveBeenCalledWith("b");
    expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("b");
  });

  it("列表里少了一张不自己猜删除，不出撤销提示", async () => {
    docs.set("a", makeDoc("甲", [node("n1", { text: "甲" })]));
    docs.set("b", makeDoc("乙", [node("n2", { text: "乙" })]));
    const itemsA = [listItem("a", "甲"), listItem("b", "乙", { updated: "2026-12-21T09:00:00.000Z" })];
    const props = canvasProps("a", { items: itemsA });
    const { rerender } = render(<CanvasPage {...props} />);
    await screen.findAllByText("甲");
    rerender(
      <CanvasPage
        {...props}
        items={[listItem("b", "乙", { updated: "2026-12-21T09:00:00.000Z" })]}
      />,
    );
    expect(screen.queryByRole("status")).toBeNull();
    expect(props.onOpen).not.toHaveBeenCalled();
  });

  it("第一次打开有节点时按上 72、下 120、左右 32 留白并居中", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, width: 340, height: 80, text: "甲" })]));
    renderPage("a");
    await screen.findAllByText("甲");
    await waitFor(() => {
      const saved = JSON.parse(window.localStorage.getItem("xuegen.canvas.view.a") ?? "null") as unknown;
      expect(saved).toEqual({ x: 230, y: 236, scale: 1 });
    });
  });

  it("看全部按上 72、下 120、左右 32 留白居中，缩放不超过 100%", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 100, y: 50, width: 340, height: 80, text: "甲" })]));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1.5 }));
    renderPage("a");
    await screen.findAllByText("甲");
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.fitAll }));
    await waitFor(() => {
      const saved = JSON.parse(window.localStorage.getItem("xuegen.canvas.view.a") ?? "null") as unknown;
      expect(saved).toEqual({ x: 130, y: 186, scale: 1 });
    });
  });

  it("看全部最小缩到 10%，缩小按钮和百分比显示都到 10% 为止", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, width: 40000, height: 40000, text: "甲" })]));
    offsetWidthSpy.mockReturnValue(40000);
    offsetHeightSpy.mockReturnValue(40000);
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1.5 }));
    const { unmount } = renderPage("a");
    await screen.findAllByText("甲");
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.fitAll }));
    await waitFor(() => {
      const saved = JSON.parse(window.localStorage.getItem("xuegen.canvas.view.a") ?? "null") as { scale: number };
      expect(saved.scale).toBe(0.1);
    });
    expect(screen.getByRole("button", { name: "10%" })).toBeTruthy();
    unmount();
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 0.12 }));
    const second = renderPage("a");
    await screen.findAllByText("甲");
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.zoomOut }));
    await waitFor(() => {
      const saved = JSON.parse(window.localStorage.getItem("xuegen.canvas.view.a") ?? "null") as { scale: number };
      expect(saved.scale).toBe(0.1);
    });
    expect(second.container.querySelector(".bear-canvas")).toBeTruthy();
  });

  it("看全部、缩小、百分比回 100% 都更新视野", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, text: "甲" })]));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1.5 }));
    renderPage("a");
    await screen.findAllByText("甲");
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

describe("CanvasPage 放资料", () => {
  it("不空的画布右上角浮条最前面有 ＋ 资料，菜单有三项，Esc 和点外面关", async () => {
    docs.set("a", makeDoc("", [node("n1", { text: "甲" })]));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const float = container.querySelector<HTMLElement>(".bear-canvas-tools .bear-float")!;
    const first = float.querySelector<HTMLButtonElement>("button")!;
    expect(first.textContent).toBe(canvasStrings.addMaterialMenu);
    await userEvent.click(first);
    expect(await screen.findByRole("menuitem", { name: canvasStrings.fromComputer })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: canvasStrings.fromShelf })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: canvasStrings.pasteUrl })).toBeTruthy();
    await userEvent.keyboard("{ArrowDown}");
    await userEvent.keyboard("{ArrowDown}");
    await userEvent.keyboard("{ArrowUp}");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menuitem", { name: canvasStrings.fromComputer })).toBeNull());
    await userEvent.click(first);
    await screen.findByRole("menuitem", { name: canvasStrings.fromComputer });
    await userEvent.click(document.body);
    await waitFor(() => expect(screen.queryByRole("menuitem", { name: canvasStrings.fromComputer })).toBeNull());
  });

  it("从电脑选点按钮触发隐藏文件框，选文件后先出占位卡，好了换成资料卡", async () => {
    docs.set("a", makeDoc("", []));
    const pending: Array<{ request: Record<string, unknown>; resolve: (value: unknown) => void }> = [];
    addMaterialImpl = vi.fn(
      (request: Record<string, unknown>) =>
        new Promise((resolve) => {
          pending.push({ request, resolve });
        }),
    );
    const { container } = renderPage("a");
    await screen.findByText(canvasStrings.emptyTitle);
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => undefined);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.fromComputer }));
    expect(clickSpy).toHaveBeenCalled();
    clickSpy.mockRestore();
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    clientMock.pathForFile.mockReturnValue("/tmp/Notes.md");
    fireEvent.change(input, { target: { files: [new File(["x"], "Notes.md")] } });
    await waitFor(() => expect(pending).toHaveLength(1));
    expect(pending[0]?.request).toMatchObject({
      kind: "canvas.addMaterial",
      id: "a",
      source: { path: "/tmp/Notes.md" },
    });
    expect(screen.getByText("Notes.md")).toBeTruthy();
    expect(screen.getByText(canvasStrings.materialLoading)).toBeTruthy();
    expect(container.querySelector(".bear-mat-placeholder .bear-spin")).toBeTruthy();
    expect(screen.queryByText(canvasStrings.emptyTitle)).toBeNull();
    docs.set("a", makeDoc("", [materialNode("m1", { title: "Notes.md", file: "raw/articles/Notes.md", format: "md", pages: undefined })]));
    act(() => {
      pending[0]?.resolve({ ok: true, data: { nodeId: "m1", status: "ready", reused: false } });
    });
    await screen.findByText("Notes.md");
    await waitFor(() => expect(container.querySelector(".bear-mat-placeholder")).toBeNull());
  });

  it("拖文件进来画一圈边，松手位置换算成画布坐标，多个向右排开", async () => {
    docs.set("a", makeDoc("", []));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 10, y: 20, scale: 2 }));
    const pending: Array<{ request: Record<string, unknown>; resolve: (value: unknown) => void }> = [];
    addMaterialImpl = vi.fn(
      (request: Record<string, unknown>) =>
        new Promise((resolve) => {
          pending.push({ request, resolve });
        }),
    );
    clientMock.pathForFile.mockImplementation((file: File) => `/tmp/${file.name}`);
    const { container } = renderPage("a");
    const canvas = await waitFor(() => {
      const element = container.querySelector<HTMLElement>(".bear-canvas");
      if (element === null) throw new Error("no canvas");
      return element;
    });
    fireEvent.dragOver(canvas, { dataTransfer: { types: ["Files"], files: [] } });
    expect(canvas.dataset.drop).toBeDefined();
    const drop = new MouseEvent("drop", { bubbles: true, cancelable: true, clientX: 210, clientY: 120 });
    Object.defineProperty(drop, "dataTransfer", {
      value: { types: ["Files"], files: [new File(["a"], "A.pdf"), new File(["b"], "B.pdf")] },
    });
    canvas.dispatchEvent(drop);
    await waitFor(() => expect(canvas.dataset.drop).toBeUndefined());
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(pending[0]?.request).toMatchObject({
      kind: "canvas.addMaterial",
      source: { path: "/tmp/A.pdf" },
      x: 100,
      y: 50,
    });
    expect(pending[1]?.request).toMatchObject({
      source: { path: "/tmp/B.pdf" },
      x: 444,
      y: 50,
    });
    expect(container.querySelectorAll(".bear-mat-placeholder")).toHaveLength(2);
    docs.set("a", makeDoc("", [
      materialNode("m1", { title: "A.pdf", file: "raw/papers/A.pdf", format: "pdf" }),
      materialNode("m2", { title: "B.pdf", file: "raw/papers/B.pdf", format: "pdf" }),
    ]));
    act(() => {
      pending[0]?.resolve({ ok: true, data: { nodeId: "m1", status: "ready", reused: false } });
      pending[1]?.resolve({ ok: true, data: { nodeId: "m2", status: "ready", reused: false } });
    });
    await waitFor(() => expect(container.querySelectorAll(".bear-mat-placeholder")).toHaveLength(0));
    expect(screen.getByText("A.pdf")).toBeTruthy();
    expect(screen.getByText("B.pdf")).toBeTruthy();
  });

  it("拖的不是文件不响应；窗口别处松手阻止默认跳转", async () => {
    docs.set("a", makeDoc("", []));
    const { container } = renderPage("a");
    const canvas = await waitFor(() => {
      const element = container.querySelector<HTMLElement>(".bear-canvas");
      if (element === null) throw new Error("no canvas");
      return element;
    });
    fireEvent.dragOver(canvas, { dataTransfer: { types: ["text/plain"], files: [] } });
    expect(canvas.dataset.drop).toBeUndefined();
    fireEvent.drop(canvas, { dataTransfer: { types: ["text/plain"], files: [] } });
    expect(clientMock.data.mock.calls.some((call) => (call[0] as { kind: string }).kind === "canvas.addMaterial")).toBe(false);
    const event = new Event("drop", { cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: { types: ["Files"], files: [] } });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("失败占位卡变成原因和知道了，点了消失，不写进画布文件", async () => {
    docs.set("a", makeDoc("", []));
    addMaterialImpl = vi.fn(async () => ({
      ok: false,
      code: "invalid-request",
      error: "现在只收 PDF、epub、Markdown",
    }));
    const { container } = renderPage("a");
    await screen.findByText(canvasStrings.emptyTitle);
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    clientMock.pathForFile.mockReturnValue("/tmp/pic.png");
    fireEvent.change(input, { target: { files: [new File(["x"], "pic.png")] } });
    expect(await screen.findByText("现在只收 PDF、epub、Markdown")).toBeTruthy();
    expect(screen.getByRole("button", { name: canvasStrings.materialDismiss })).toBeTruthy();
    expect(docs.get("a")?.nodes).toHaveLength(0);
    expect(patchCalls).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.materialDismiss }));
    expect(container.querySelector(".bear-mat-placeholder")).toBeNull();
  });

  it("鼠标点空画布按钮、菜单项和弹框不会拖画布或捕获指针", async () => {
    docs.set("a", makeDoc("", [node("n1", { text: "甲" })]));
    materialChoices = [{ kind: "book", title: "Book A", subtitle: "数学", source: { shelf: "book-a" } }];
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const capture = vi.fn();
    Object.defineProperty(canvas, "setPointerCapture", { value: capture, configurable: true });
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.addMaterialMenu }));
    const shelfItem = await screen.findByRole("menuitem", { name: canvasStrings.fromShelf });
    fireEvent.pointerDown(shelfItem, { button: 0, pointerId: 7 });
    expect(capture).not.toHaveBeenCalled();
    await userEvent.click(shelfItem);
    const search = await screen.findByLabelText(canvasStrings.shelfSearch);
    await waitFor(() => expect(document.activeElement).toBe(search));
    const checkbox = screen.getAllByRole("checkbox")[0]!;
    fireEvent.pointerDown(checkbox, { button: 0, pointerId: 8 });
    expect(capture).not.toHaveBeenCalled();
    expect(canvas.hasAttribute("data-panning")).toBe(false);
    expect(capture).not.toHaveBeenCalled();
  });

  it("弹框里双击、滚轮和 Backspace 不影响画布", async () => {
    docs.set("a", makeDoc("", [node("n1", { text: "甲" })]));
    materialChoices = [{ kind: "book", title: "Book A", subtitle: "数学", source: { shelf: "book-a" } }];
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-node-head')!);
    const beforeView = window.localStorage.getItem("xuegen.canvas.view.a");
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.addMaterialMenu }));
    await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.fromShelf }));
    const checkbox = await screen.findByRole("checkbox", { name: /Book A/ });
    fireEvent.doubleClick(checkbox, { clientX: 20, clientY: 20 });
    fireEvent.wheel(checkbox, { deltaY: 120, deltaX: 30 });
    fireEvent.keyDown(checkbox, { key: "Backspace" });
    expect(patchCalls.some((call) => (call.patch.addNodes ?? []).length > 0)).toBe(false);
    expect(window.localStorage.getItem("xuegen.canvas.view.a")).toBe(beforeView);
    expect(docs.get("a")?.nodes.some((entry) => entry.id === "n1")).toBe(true);
  });

  it("拖落点已有节点时往右找空位", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 100, y: 50, width: 340, height: 200, text: "甲" })]));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const pending: Array<{ request: Record<string, unknown>; resolve: (value: unknown) => void }> = [];
    addMaterialImpl = vi.fn(
      (request: Record<string, unknown>) =>
        new Promise((resolve) => {
          pending.push({ request, resolve });
        }),
    );
    clientMock.pathForFile.mockImplementation((file: File) => `/tmp/${file.name}`);
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const drop = new MouseEvent("drop", { bubbles: true, cancelable: true, clientX: 150, clientY: 80 });
    Object.defineProperty(drop, "dataTransfer", {
      value: { types: ["Files"], files: [new File(["a"], "A.pdf")] },
    });
    canvas.dispatchEvent(drop);
    await waitFor(() => expect(pending).toHaveLength(1));
    expect(pending[0]?.request).toMatchObject({ x: 150 + 344, y: 80 });
  });

  it("贴网址先往右找空位，放好后不在视野里就平移到看得见且不改缩放", async () => {
    offsetHeightSpy.mockReturnValue(240);
    docs.set("a", makeDoc("", [materialNode("m1", { x: 240, y: 200 })]));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const calls: Record<string, unknown>[] = [];
    addMaterialImpl = vi.fn(async (request: Record<string, unknown>) => {
      calls.push(request);
      return defaultAddMaterial(request);
    });
    renderPage("a");
    await screen.findByText("CTM 第 4 章");
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.addMaterialMenu }));
    await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.pasteUrl }));
    const input = await screen.findByPlaceholderText(canvasStrings.urlPlaceholder);
    await userEvent.type(input, "https://example.com/a{Enter}");
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ kind: "canvas.addMaterial", x: 584, y: 200 });
    await waitFor(() => {
      const saved = JSON.parse(window.localStorage.getItem("xuegen.canvas.view.a") ?? "null") as unknown;
      expect(saved).toEqual({ x: -128, y: -112, scale: 1 });
    });
  });

  it("从学房选也先往右找空位，不盖住已有卡", async () => {
    offsetHeightSpy.mockReturnValue(240);
    docs.set("a", makeDoc("", [materialNode("m1", { x: 240, y: 200 })]));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    materialChoices = [{ kind: "book", title: "Book A", subtitle: "math", source: { shelf: "book-a" } }];
    const calls: Record<string, unknown>[] = [];
    addMaterialImpl = vi.fn(async (request: Record<string, unknown>) => {
      calls.push(request);
      return defaultAddMaterial(request);
    });
    renderPage("a");
    await screen.findByText("CTM 第 4 章");
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.addMaterialMenu }));
    await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.fromShelf }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Book A" }));
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.shelfSubmit(1) }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ kind: "canvas.addMaterial", source: { shelf: "book-a" }, x: 584, y: 200 });
  });

  it("从学房选弹框勾多份后放到画布上", async () => {
    docs.set("a", makeDoc("", []));
    materialChoices = [
      { kind: "book", title: "Book A", subtitle: "math · 有文件", source: { shelf: "book-a" } },
      { kind: "paper", title: "Paper A", subtitle: "Someone · 2024", source: { file: "raw/papers/a.pdf" } },
      { kind: "file", title: "Missing", subtitle: "raw/x.pdf", source: { file: "raw/x.pdf" }, missing: true },
    ];
    renderPage("a");
    await screen.findByText(canvasStrings.emptyTitle);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.fromShelf }));
    await screen.findByText("Book A");
    expect(screen.getByText(/找不到文件/)).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Book A" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Paper A" }));
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.shelfSubmit(2) }));
    await waitFor(() => {
      const calls = clientMock.data.mock.calls
        .map((call) => call[0] as Record<string, unknown>)
        .filter((request) => request.kind === "canvas.addMaterial");
      expect(calls).toHaveLength(2);
      expect(calls[0]).toMatchObject({ source: { shelf: "book-a" } });
      expect(calls[1]).toMatchObject({ source: { file: "raw/papers/a.pdf" } });
    });
    await waitFor(() => expect(screen.queryByText("Book A")).toBeNull());
  });

  it("贴网址失败原因写在输入框下面且不关弹框，成功才关", async () => {
    docs.set("a", makeDoc("", []));
    addMaterialImpl = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, code: "invalid-request", error: "这个网址不能放" })
      .mockImplementation(defaultAddMaterial);
    renderPage("a");
    await screen.findByText(canvasStrings.emptyTitle);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.pasteUrl }));
    const input = await screen.findByPlaceholderText(canvasStrings.urlPlaceholder);
    await userEvent.type(input, "http://localhost/a{Enter}");
    expect(await screen.findByText("这个网址不能放")).toBeTruthy();
    expect(screen.getByPlaceholderText(canvasStrings.urlPlaceholder)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.urlSubmit }));
    await waitFor(() => expect(screen.queryByPlaceholderText(canvasStrings.urlPlaceholder)).toBeNull());
  });

  it("资料卡打开原文走 material.open", async () => {
    docs.set("a", makeDoc("", [materialNode("m1")]));
    renderPage("a");
    await screen.findByText("CTM 第 4 章");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.materialOpenOriginal }));
    await waitFor(() => expect(openCalls).toEqual(["raw/books/ctm.pdf"]));
  });

  it("让学根拆发 material-split 请求，成功后重读节点", async () => {
    docs.set("a", makeDoc("", [
      materialNode("m1", {
        status: "needs-model",
        sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 40 }],
      }),
    ]));
    renderPage("a");
    await screen.findByText(canvasStrings.materialNoOutline);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.materialSplit }));
    await waitFor(() => expect(clientMock.send).toHaveBeenCalled());
    const request = clientMock.send.mock.calls[0]?.[0] as {
      type: string;
      requestId: string;
      canvasId: string;
      nodeId: string;
    };
    expect(request).toMatchObject({ type: "material-split", canvasId: "a", nodeId: "m1" });
    docs.set("a", makeDoc("", [
      materialNode("m1", {
        status: "ready",
        sections: [
          { id: "s1", level: 1, title: "Ch1", from: 1, to: 20 },
          { id: "s2", level: 1, title: "Ch2", from: 21, to: 40 },
        ],
      }),
    ]));
    act(() => {
      for (const listener of [...clientMock.listeners]) {
        listener({ type: "material-split-reply", requestId: request.requestId, ok: true });
      }
    });
    await screen.findByText("Ch1");
  });
});

describe("CanvasPage 叠在一起的卡", () => {
  function slotIds(container: HTMLElement): (string | undefined)[] {
    return Array.from(container.querySelectorAll<HTMLElement>("[data-node-slot]")).map(
      (element) => element.dataset.nodeSlot,
    );
  }

  function makeDrag(container: HTMLElement, id: string, toX: number, toY: number): void {
    const head = container.querySelector<HTMLElement>(`[data-node-slot="${id}"] .bear-node-head`)!;
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(head, { button: 0, pointerId: 21, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(head, { pointerId: 21, clientX: toX, clientY: toY });
    fireEvent.pointerUp(canvas, { pointerId: 21, clientX: toX, clientY: toY });
  }

  it("点选一张卡浮到最上，DOM 顺序不变，已在最上不发补丁", async () => {
    docs.set("a", makeDoc("", [
      node("a", { x: 0, y: 0, text: "甲" }),
      node("b", { x: 400, y: 0, text: "乙" }),
    ]));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const before = slotIds(container);
    expect(before).toEqual(["a", "b"]);

    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="b"] .bear-node-head')!);
    await waitFor(() => expect(container.querySelector('[data-node-slot="b"] [data-selected]')).not.toBeNull());
    expect(patchCalls.some((call) => (call.patch.raiseNodes ?? []).includes("b"))).toBe(false);

    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="a"] .bear-node-head')!);
    await waitFor(() => {
      const zA = Number(container.querySelector<HTMLElement>('[data-node-slot="a"]')!.style.zIndex);
      const zB = Number(container.querySelector<HTMLElement>('[data-node-slot="b"]')!.style.zIndex);
      expect(zA).toBeGreaterThan(zB);
    });
    expect(docs.get("a")?.nodes.map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(slotIds(container)).toEqual(before);
    expect(patchCalls.filter((call) => call.patch.raiseNodes !== undefined)).toHaveLength(0);

    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="a"] .bear-node-head')!);
    await waitFor(() => expect(container.querySelector('[data-node-slot="a"] [data-selected]')).not.toBeNull());
    expect(patchCalls.filter((call) => call.patch.raiseNodes !== undefined)).toHaveLength(0);
  });

  it("输入中浮上不丢光标和选区", async () => {
    docs.set("a", makeDoc("", [
      node("a", { x: 0, y: 0, text: "甲" }),
      node("b", { x: 400, y: 0, text: "乙" }),
    ]));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    fireEvent.doubleClick(container.querySelector<HTMLElement>('[data-node-slot="a"] .bear-note-md')!);
    const area = await waitFor(() => {
      const element = container.querySelector<HTMLTextAreaElement>('[data-node-slot="a"] textarea');
      if (element === null) throw new Error("no note textarea");
      return element;
    });
    area.focus();
    await waitFor(() => {
      const zA = Number(container.querySelector<HTMLElement>('[data-node-slot="a"]')!.style.zIndex);
      const zB = Number(container.querySelector<HTMLElement>('[data-node-slot="b"]')!.style.zIndex);
      expect(zA).toBeGreaterThan(zB);
    });
    expect(docs.get("a")?.nodes.map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(slotIds(container)).toEqual(["a", "b"]);
    expect(document.activeElement).toBe(area);
    const current = container.querySelector<HTMLTextAreaElement>('[data-node-slot="a"] textarea');
    expect(current).toBe(area);
    area.setSelectionRange(1, 1);
    await userEvent.type(area, "乙");
    await waitFor(() => expect((area as HTMLTextAreaElement).value).toBe("甲乙"));
    await waitFor(() => expect(docs.get("a")?.nodes.map((entry) => entry.id)).toEqual(["b", "a"]));
    expect(document.activeElement).toBe(area);
  });

  it("拖动一张非最上的卡也会把它浮上来", async () => {
    docs.set("a", makeDoc("", [
      node("a", { x: 0, y: 0, text: "甲" }),
      node("b", { x: 400, y: 0, text: "乙" }),
    ]));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    makeDrag(container, "a", 60, 20);
    await waitFor(() => expect(patchCalls.some((call) => call.patch.raiseNodes?.[0] === "a")).toBe(true));
    await waitFor(() => expect(patchCalls.some((call) => (call.patch.setNodes ?? []).some((item) => item.id === "a" && item.x === 60))).toBe(true));
  });

  it("重叠的摞在顶卡出 +N 胶囊，缩放小于 50% 时反比放大最多 2 倍", async () => {
    docs.set("a", makeDoc("", [
      node("a", { x: 0, y: 0, text: "甲" }),
      node("b", { x: 10, y: 0, text: "乙" }),
      node("c", { x: 20, y: 0, text: "丙" }),
    ]));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 0.4 }));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const caps = container.querySelectorAll<HTMLButtonElement>(".bear-canvas-stack-cap");
    expect(caps).toHaveLength(1);
    expect(caps[0]?.textContent).toBe("+2");
    expect(caps[0]?.getAttribute("aria-label")).toBe("下面还压着 2 张，点开摊开");
    expect(caps[0]?.closest('[data-node-slot="c"]')).not.toBeNull();
    expect(caps[0]?.style.transform).toContain("scale(2)");
  });

  it("点胶囊摊开一摞：一个补丁、视野看全、提示和撤销，带过渡类名", async () => {
    docs.set("a", makeDoc("", [
      node("a", { x: 100, y: 100, width: 340, height: 80, text: "甲" }),
      node("b", { x: 100, y: 100, width: 340, height: 80, text: "乙" }),
      node("c", { x: 100, y: 100, width: 340, height: 80, text: "丙" }),
    ]));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const cap = container.querySelector<HTMLButtonElement>(".bear-canvas-stack-cap")!;
    expect(container.querySelector('[data-node-slot="b"]')?.classList.contains("is-moving")).toBe(false);
    fireEvent.click(cap);
    expect(container.querySelector('[data-node-slot="b"]')?.classList.contains("is-moving")).toBe(true);
    expect(container.querySelector('[data-node-slot="a"]')?.classList.contains("is-moving")).toBe(true);
    await waitFor(() => {
      const expand = patchCalls.find((call) => (call.patch.setNodes ?? []).length === 2);
      expect(expand).toBeTruthy();
      expect(expand?.patch.setNodes).toEqual(expect.arrayContaining([
        { id: "b", x: 464, y: 100 },
        { id: "a", x: 828, y: 100 },
      ]));
    });
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain("摊开了 3 张");
    expect(toast.textContent).toContain("撤销");
    const saved = JSON.parse(window.localStorage.getItem("xuegen.canvas.view.a") ?? "null") as { scale: number };
    expect(saved.scale).toBeLessThan(1);
    expect(container.querySelector(".bear-canvas-stack-cap")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "撤销" }));
    await waitFor(() => {
      expect(docs.get("a")?.nodes.find((entry) => entry.id === "a")).toMatchObject({ x: 100, y: 100 });
      expect(docs.get("a")?.nodes.find((entry) => entry.id === "b")).toMatchObject({ x: 100, y: 100 });
    });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("没有重叠时整理禁用并写 title；有重叠时启用、只推叠住的、没叠的不动、提示和过渡", async () => {
    docs.set("a", makeDoc("", [
      node("a", { x: 0, y: 0, width: 340, height: 80, text: "甲" }),
      node("b", { x: 400, y: 0, width: 340, height: 80, text: "乙" }),
    ]));
    const first = renderPage("a");
    await screen.findAllByText("甲");
    const disabled = await screen.findByRole("button", { name: "整理" }) as HTMLButtonElement;
    expect(disabled.disabled).toBe(true);
    expect(disabled.title).toBe("没有叠在一起的卡");
    const floatButtons = Array.from(first.container.querySelectorAll<HTMLButtonElement>(".bear-canvas-tools .bear-float-btn"));
    const tidyIndex = floatButtons.findIndex((button) => button.textContent === "整理");
    const fitIndex = floatButtons.findIndex((button) => button.textContent === canvasStrings.fitAll);
    expect(tidyIndex).toBeGreaterThanOrEqual(0);
    expect(tidyIndex).toBeLessThan(fitIndex);
    first.unmount();

    docs.set("a", makeDoc("", [
      node("a", { x: 0, y: 0, width: 340, height: 80, text: "甲" }),
      node("b", { x: 100, y: 0, width: 340, height: 80, text: "乙" }),
      node("c", { x: 1000, y: 0, width: 340, height: 80, text: "丙" }),
    ]));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const tidy = await screen.findByRole("button", { name: "整理" }) as HTMLButtonElement;
    expect(tidy.disabled).toBe(false);
    expect(container.querySelector('[data-node-slot="a"]')?.classList.contains("is-moving")).toBe(false);
    fireEvent.click(tidy);
    expect(container.querySelector('[data-node-slot="a"]')?.classList.contains("is-moving")).toBe(true);
    await waitFor(() => expect(patchCalls.some((call) => (call.patch.setNodes ?? []).some((item) => item.id === "a"))).toBe(true));
    const tidyCall = patchCalls.find((call) => (call.patch.setNodes ?? []).some((item) => item.id === "a"));
    expect(tidyCall?.patch.setNodes?.map((item) => item.id).sort()).toEqual(["a", "b"]);
    expect(docs.get("a")?.nodes.find((entry) => entry.id === "c")).toMatchObject({ x: 1000, y: 0 });
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain("整理好了，挪了 2 张");
    expect(toast.textContent).toContain("撤销");
  });

  it("整理后撤销把挪过的放回原位，之后单独拖过的那张不动", async () => {
    docs.set("a", makeDoc("", [
      node("a", { x: 0, y: 0, width: 340, height: 80, text: "甲" }),
      node("b", { x: 100, y: 0, width: 340, height: 80, text: "乙" }),
      node("c", { x: 1000, y: 0, width: 340, height: 80, text: "丙" }),
    ]));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    fireEvent.click(await screen.findByRole("button", { name: "整理" }));
    await waitFor(() => {
      const moved = docs.get("a")?.nodes.find((entry) => entry.id === "a");
      expect(moved?.x !== 0 || moved?.y !== 0).toBe(true);
    });
    const start = docs.get("a")?.nodes.find((entry) => entry.id === "b");
    expect(start).toBeTruthy();
    if (start === undefined) return;
    makeDrag(container, "b", 700 - start.x, 300 - start.y);
    await waitFor(() => expect(docs.get("a")?.nodes.find((entry) => entry.id === "b")).toMatchObject({ x: 700, y: 300 }));
    fireEvent.click(screen.getByRole("button", { name: "撤销" }));
    await waitFor(() => expect(docs.get("a")?.nodes.find((entry) => entry.id === "a")).toMatchObject({ x: 0, y: 0 }));
    expect(docs.get("a")?.nodes.find((entry) => entry.id === "b")).toMatchObject({ x: 700, y: 300 });
  });
});

describe("CanvasPage 画布讲课", () => {
  const sections = [
    { id: "s1", level: 1 as const, title: "Ch1", from: 1, to: 19 },
    { id: "s2", level: 2 as const, title: "Sec 1.1", from: 3, to: 8 },
    { id: "s3", level: 1 as const, title: "Ch2", from: 20, to: 40 },
  ];

  function teachMaterial(over: Record<string, unknown> = {}): CanvasDocNode {
    return materialNode("m1", { sections, ...over });
  }

  function lessonNode(
    id: string,
    n: number,
    over: {
      section?: string;
      title?: string;
      paragraphs?: string[];
      check?: string;
      pages?: { from: number; to: number };
      total?: number;
      x?: number;
      y?: number;
      height?: number;
      moved?: boolean;
      summary?: string | null;
    } = {},
  ): CanvasDocNode {
    const section = over.section ?? "s3";
    const title = over.title ?? `卡${n}`;
    const summary = over.summary === undefined ? "小结" : over.summary;
    return node(id, {
      x: over.x ?? 480,
      y: over.y ?? 0,
      width: 480,
      height: over.height ?? 80,
      text: `## ${title}`,
      xuegen: {
        kind: "card",
        card: {
          n,
          total: over.total ?? 2,
          title,
          paragraphs: over.paragraphs ?? ["正文"],
          ...(over.check === undefined ? {} : { check: over.check }),
          terms: [],
          ...(over.pages === undefined ? {} : { pages: over.pages }),
        },
        ...(summary === null ? {} : { summary }),
        source: {
          material: "m1",
          section,
          title: section === "s2" ? "Sec 1.1" : "Ch2",
        },
        at: "2026-12-22T10:00:00.000Z",
        ...(over.moved === true ? { moved: true } : {}),
      },
    });
  }

  function teachCalls(): Array<{
    type: string;
    requestId: string;
    canvasId: string;
    materialId: string;
    sectionId: string;
    action: string;
  }> {
    return clientMock.send.mock.calls
      .map((call) => call[0] as Record<string, unknown>)
      .filter((message) => message?.type === "canvas-teach")
      .map((message) => message as unknown as {
        type: string;
        requestId: string;
        canvasId: string;
        materialId: string;
        sectionId: string;
        action: string;
      });
  }

  function replyTeach(
    requestId: string,
    reply: { ok: true; nodeId?: string; done: boolean } | { ok: false; error: string },
  ): void {
    act(() => {
      for (const listener of [...clientMock.listeners]) {
        listener({ type: "canvas-teach-reply", requestId, ...reply });
      }
    });
  }

  function rowOf(container: HTMLElement, title: string): HTMLElement {
    const row = Array.from(container.querySelectorAll<HTMLElement>(".bear-mat-sec")).find(
      (entry) => entry.querySelector(".bear-mat-sec-title")?.textContent === title,
    );
    if (row === undefined) throw new Error(`no row ${title}`);
    return row;
  }

  function setView(id: string, view: { x: number; y: number; scale: number }): void {
    window.localStorage.setItem(`xuegen.canvas.view.${id}`, JSON.stringify(view));
  }

  function savedView(id: string): { x: number; y: number; scale: number } {
    return JSON.parse(window.localStorage.getItem(`xuegen.canvas.view.${id}`) ?? "null") as {
      x: number;
      y: number;
      scale: number;
    };
  }

  it("leaf rows show 讲这节 on hover, rows with children only expand, rows stay unclickable, and no-text / needs-model have no 讲这节", async () => {
    docs.set("a", makeDoc("", [teachMaterial()]));
    const { container } = renderPage("a");
    await screen.findByText("CTM 第 4 章");
    const ch1 = rowOf(container, "Ch1");
    const ch2 = rowOf(container, "Ch2");
    expect(ch1.textContent).not.toContain("讲这节");
    expect(ch1.querySelector(".bear-mat-tri")).not.toBeNull();
    expect(ch2.querySelector(".bear-mat-act--hover")?.textContent).toBe(canvasStrings.teachSection);
    expect(ch2.querySelector(".bear-mat-range")?.textContent).toBe("PDF pp.20–40");
    fireEvent.click(ch2.querySelector(".bear-mat-sec-title")!);
    await waitFor(() => expect(teachCalls()).toHaveLength(0));
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.teachSection }));
    await waitFor(() => expect(teachCalls()).toHaveLength(1));
    expect((await waitCall(teachCalls, 1))).toMatchObject({
      canvasId: "a",
      materialId: "m1",
      sectionId: "s3",
      action: "next",
    });
    cleanup();

    docs.set("b", makeDoc("", [teachMaterial({ status: "no-text" })]));
    const noText = renderPage("b");
    await screen.findByText("CTM 第 4 章");
    expect(noText.container.textContent).not.toContain("讲这节");
    noText.unmount();
    docs.set("c", makeDoc("", [teachMaterial({ status: "needs-model" })]));
    const needsModel = renderPage("c");
    await screen.findByText("CTM 第 4 章");
    expect(needsModel.container.textContent).not.toContain("讲这节");
  });

  it("single-section material puts 讲这份 before 打开原文", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial({
        format: "md",
        file: "raw/articles/a.md",
        url: "https://example.com/a",
        pages: undefined,
        sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 1 }],
      }),
    ]));
    const { container } = renderPage("a");
    await screen.findByText("CTM 第 4 章");
    const foot = container.querySelector<HTMLElement>(".bear-mat-foot")!;
    const whole = screen.getByRole("button", { name: canvasStrings.teachWhole });
    const open = screen.getByRole("button", { name: canvasStrings.materialOpenOriginal });
    expect(foot.textContent?.indexOf(canvasStrings.teachWhole)).toBeLessThan(
      foot.textContent?.indexOf(canvasStrings.materialOpenOriginal) ?? -1,
    );
    expect(whole.compareDocumentPosition(open) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(whole);
    expect((await waitCall(teachCalls, 1))).toMatchObject({ materialId: "m1", sectionId: "s1", action: "next" });
    expect(container.querySelector("[data-teach-slot]")).not.toBeNull();
  });

  it("shows 在讲 / 讲过 on the row, changes to 去看 on hover, and pans to the section's last card", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: {
          s3: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1"] },
        },
      }),
      lessonNode("c1", 1, { x: 480, y: 900 }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const first = renderPage("a");
    await screen.findByText("卡1");
    const row = rowOf(first.container, "Ch2");
    expect(row.textContent).toContain(canvasStrings.teachTeaching);
    expect(row.textContent).toContain(canvasStrings.teachGo);
    expect(row.querySelector(".bear-mat-range")).toBeNull();
    expect(row.querySelector(".bear-mat-act--status")?.getAttribute("data-status")).toBe("teaching");
    expect(row.querySelector(".bear-mat-act--status")?.getAttribute("title")).toBe("PDF pp.20–40");
    fireEvent.click(row.querySelector(".bear-mat-act--status")!);
    await waitFor(() => expect(savedView("a").y).toBeLessThan(0));
    first.unmount();

    docs.set("b", makeDoc("", [
      teachMaterial({
        teach: {
          s3: { status: "done", plan: [{ title: "A" }], cards: ["c1"] },
        },
      }),
      lessonNode("c1", 1, { x: 480, y: 0, total: 1 }),
    ]));
    setView("b", { x: 0, y: 0, scale: 1 });
    const second = renderPage("b");
    await screen.findByText("卡1");
    const doneRow = rowOf(second.container, "Ch2");
    expect(doneRow.textContent).toContain(canvasStrings.teachDone);
    expect(doneRow.querySelector(".bear-mat-act--status")?.getAttribute("data-status")).toBe("done");
  });

  it("keeps the expanded section open after clicking 讲这节 and marks the row 在讲", async () => {
    docs.set("a", makeDoc("", [teachMaterial()]));
    const { container } = renderPage("a");
    await screen.findByText("CTM 第 4 章");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.expandSection("Ch1") }));
    expect(screen.getByText("Sec 1.1")).toBeTruthy();
    const row = rowOf(container, "Sec 1.1");
    fireEvent.click(row.querySelector(".bear-mat-act--hover")!);
    expect(screen.getByText("Sec 1.1")).toBeTruthy();
    expect(rowOf(container, "Sec 1.1").textContent).toContain(canvasStrings.teachTeaching);
  });

  it("keeps the list scroll position and expanded rows when a teach reply refreshes the material", async () => {
    docs.set("a", makeDoc("", [teachMaterial()]));
    const { container } = renderPage("a");
    await screen.findByText("CTM 第 4 章");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.expandSection("Ch1") }));
    const list = container.querySelector<HTMLElement>(".bear-mat-list")!;
    Object.defineProperty(list, "scrollTop", { configurable: true, writable: true, value: 120 });
    const row = rowOf(container, "Sec 1.1");
    fireEvent.click(row.querySelector(".bear-mat-act--hover")!);
    const request = (await waitCall(teachCalls, 1))!;
    docs.set("a", makeDoc("", [
      teachMaterial({ teach: { s2: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1"] } } }),
      lessonNode("c1", 1, { section: "s2" }),
    ]));
    replyTeach(request.requestId, { ok: true, nodeId: "c1", done: false });
    await waitFor(() => expect(rowOf(container, "Sec 1.1").textContent).toContain(canvasStrings.teachTeaching));
    expect(container.querySelector(".bear-mat-list")).toBe(list);
    expect(list.scrollTop).toBe(120);
    expect(screen.getByText("Sec 1.1")).toBeTruthy();
  });

  it("clicking 讲这节 shows a skeleton at the planned spot, switches to 在写 after 10s, pans to it, and writes nothing", async () => {
    docs.set("a", makeDoc("", [teachMaterial()]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("CTM 第 4 章");
    vi.useFakeTimers();
    const before = patchCalls.length;
    fireEvent.click(rowOf(container, "Ch2").querySelector(".bear-mat-act--hover")!);
    const slot = container.querySelector<HTMLElement>("[data-teach-slot]");
    expect(slot).not.toBeNull();
    expect(slot?.textContent).toContain("在读原文 PDF pp.20–40…");
    expect(slot?.querySelectorAll(".bear-node-sk").length).toBeGreaterThan(0);
    expect(savedView("a").x).toBeLessThan(0);
    await act(async () => {
      for (let index = 0; index < 6; index += 1) await Promise.resolve();
    });
    expect(patchCalls.length).toBe(before + 1);
    expect(patchCalls[before]?.patch).toMatchObject({
      quiet: true,
      setNodes: [{ id: "m1", height: 80 }],
    });
    expect(patchCalls[before]?.patch.addNodes).toBeUndefined();
    expect(docs.get("a")?.nodes).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(container.querySelector("[data-teach-slot]")?.textContent).toContain("在写第 1 张…");
  });

  it("skeleton failure shows the reason with 再试一次 and 算了", async () => {
    docs.set("a", makeDoc("", [teachMaterial()]));
    const { container } = renderPage("a");
    await screen.findByText("CTM 第 4 章");
    fireEvent.click(rowOf(container, "Ch2").querySelector(".bear-mat-act--hover")!);
    const request = (await waitCall(teachCalls, 1))!;
    replyTeach(request.requestId, { ok: false, error: "读不出原文" });
    expect(await screen.findByText("读不出原文")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.teachRetry }));
    await waitFor(() => expect(teachCalls()).toHaveLength(2));
    expect(container.textContent).not.toContain("读不出原文");
    const second = (await waitCall(teachCalls, 2))!;
    replyTeach(second.requestId, { ok: false, error: "还是读不出" });
    expect(await screen.findByText("还是读不出")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.teachDismiss }));
    expect(container.querySelector("[data-teach-slot]")).toBeNull();
  });

  it("renders lesson cards with head, markdown body, check without inputs, pages link, next button and done text", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: {
          s3: {
            status: "teaching",
            plan: [{ title: "A" }, { title: "B" }, { title: "C" }],
            cards: ["c1", "c2"],
          },
        },
      }),
      lessonNode("c1", 1, {
        title: "第一张",
        paragraphs: ["**重点** 和 $x$"],
        check: "为什么？",
        pages: { from: 12, to: 13 },
        total: 2,
      }),
      lessonNode("c2", 2, { title: "第二张", total: 2 }),
    ]));
    const { container } = renderPage("a");
    await screen.findByText("第二张");
    const slot = container.querySelector<HTMLElement>('[data-node-slot="c1"]')!;
    expect(slot.textContent).toContain("Ch2 · 第 1 / 2 张");
    expect(slot.querySelector("strong")?.textContent).toBe("重点");
    expect(slot.textContent).toContain(canvasStrings.teachThink);
    expect(slot.textContent).toContain("为什么？");
    expect(slot.querySelector("input, textarea")).toBeNull();
    expect(slot.textContent).not.toContain("提交");
    const link = within(slot).getByRole("button", { name: "看原文 PDF pp.12–13" });
    expect(link.getAttribute("title")).toContain("PDF pp.12–13");
    fireEvent.click(link);
    await waitFor(() => expect(openCalls).toEqual(["raw/books/ctm.pdf"]));
    expect(within(slot).queryByRole("button", { name: canvasStrings.teachNext })).toBeNull();
    const newest = container.querySelector<HTMLElement>('[data-node-slot="c2"]')!;
    expect(within(newest).getByRole("button", { name: canvasStrings.teachNext })).toBeTruthy();
    expect(container.textContent).not.toContain(canvasStrings.teachSectionDone);
  });

  it("shows 这一节讲完了 on the last card when done", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: { s3: { status: "done", plan: [{ title: "A" }], cards: ["c1"] } },
      }),
      lessonNode("c1", 1, { total: 1 }),
    ]));
    renderPage("a");
    await screen.findByText("卡1");
    expect(screen.getByText(canvasStrings.teachSectionDone)).toBeTruthy();
    expect(screen.queryByRole("button", { name: canvasStrings.teachNext })).toBeNull();
  });

  it("讲下一张 disables with spinner and pans to the new card when it arrives", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: {
          s3: { status: "teaching", plan: [{ title: "A" }, { title: "B" }, { title: "C" }], cards: ["c1"] },
        },
      }),
      lessonNode("c1", 1, { x: 480, y: 0, total: 3 }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡1");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.teachNext }));
    const button = screen.getByRole("button", { name: canvasStrings.teachWritingNext }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.querySelector(".bear-spin")).not.toBeNull();
    const request = (await waitCall(teachCalls, 1))!;
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: {
          s3: {
            status: "teaching",
            plan: [{ title: "A" }, { title: "B" }, { title: "C" }],
            cards: ["c1", "c2"],
          },
        },
      }),
      lessonNode("c1", 1, { x: 480, y: 0, total: 3 }),
      lessonNode("c2", 2, { x: 480, y: 500, total: 3 }),
    ]));
    replyTeach(request.requestId, { ok: true, nodeId: "c2", done: false });
    await screen.findByText("卡2");
    await waitFor(() => expect(savedView("a").y).toBeLessThan(0));
    expect(container.querySelector('[data-node-slot="c2"]')?.textContent).toContain(canvasStrings.teachNext);
  });

  it("does not steal the view if the user panned or typed while waiting; shows the bottom hint instead", async () => {
    const makeTeachDoc = (cards: CanvasDocNode[], teachCards: string[]): CanvasDoc => makeDoc("", [
      teachMaterial({
        teach: {
          s3: {
            status: "teaching",
            plan: [{ title: "A" }, { title: "B" }, { title: "C" }],
            cards: teachCards,
          },
        },
      }),
      ...cards,
    ]);
    docs.set("a", makeTeachDoc([lessonNode("c1", 1, { x: 480, y: 0, total: 3 })], ["c1"]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const first = renderPage("a");
    await screen.findByText("卡1");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.teachNext }));
    const canvas = first.container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 41, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(canvas, { pointerId: 41, clientX: 160, clientY: 140 });
    fireEvent.pointerUp(canvas, { pointerId: 41, clientX: 160, clientY: 140 });
    const panned = savedView("a");
    const request = (await waitCall(teachCalls, 1))!;
    docs.set("a", makeTeachDoc([
      lessonNode("c1", 1, { x: 480, y: 0, total: 3 }),
      lessonNode("c2", 2, { x: 480, y: 500, total: 3 }),
    ], ["c1", "c2"]));
    replyTeach(request.requestId, { ok: true, nodeId: "c2", done: false });
    const hint = await screen.findByRole("button", { name: canvasStrings.teachNextReady });
    expect(savedView("a")).toEqual(panned);
    fireEvent.click(hint);
    await waitFor(() => expect(savedView("a").y).not.toBe(panned.y));
    first.unmount();

    docs.set("b", makeTeachDoc([
      lessonNode("c1", 1, { x: 480, y: 0, total: 3 }),
      node("n1", { x: 0, y: 0, text: "笔记" }),
    ], ["c1"]));
    setView("b", { x: 0, y: 0, scale: 1 });
    const second = renderPage("b");
    await screen.findByText("卡1");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.teachNext }));
    fireEvent.doubleClick(second.container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-note-md')!);
    const textarea = second.container.querySelector<HTMLTextAreaElement>('[data-node-slot="n1"] textarea')!;
    fireEvent.change(textarea, { target: { value: "正在写" } });
    await waitFor(() => expect(teachCalls().filter((call) => call.action === "next").length).toBeGreaterThanOrEqual(2));
    const typedRequest = teachCalls().filter((call) => call.action === "next").at(-1)!;
    const viewBeforeReply = savedView("b");
    docs.set("b", makeTeachDoc([
      lessonNode("c1", 1, { x: 480, y: 0, total: 3 }),
      node("n1", { x: 0, y: 0, text: "笔记" }),
      lessonNode("c2", 2, { x: 480, y: 500, total: 3 }),
    ], ["c1", "c2"]));
    replyTeach(typedRequest.requestId, { ok: true, nodeId: "c2", done: false });
    expect(await screen.findByRole("button", { name: canvasStrings.teachNextReady })).toBeTruthy();
    expect(savedView("b")).toEqual(viewBeforeReply);
  });

  it("auto-sends prepare after a card is released when ahead is on, and not when ahead is off", async () => {
    const base = (): CanvasDoc => makeDoc("", [
      teachMaterial({
        teach: {
          s3: { status: "teaching", plan: [{ title: "A" }, { title: "B" }, { title: "C" }], cards: ["c1"] },
        },
      }),
      lessonNode("c1", 1, { total: 3 }),
    ]);
    docs.set("a", base());
    const first = renderPage("a");
    await screen.findByText("卡1");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.teachNext }));
    const request = (await waitCall(teachCalls, 1))!;
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: {
          s3: {
            status: "teaching",
            plan: [{ title: "A" }, { title: "B" }, { title: "C" }],
            cards: ["c1", "c2"],
          },
        },
      }),
      lessonNode("c1", 1, { total: 3 }),
      lessonNode("c2", 2, { total: 3 }),
    ]));
    replyTeach(request.requestId, { ok: true, nodeId: "c2", done: false });
    await waitFor(() => expect(teachCalls().some((call) => call.action === "prepare")).toBe(true));
    expect(teachCalls().filter((call) => call.action === "prepare")[0]).toMatchObject({
      canvasId: "a",
      materialId: "m1",
      sectionId: "s3",
    });
    first.unmount();

    resetTeachStore();
    clientMock.send.mockClear();
    docs.set("b", base());
    const props = canvasProps("b");
    render(
      <LearningProvider settings={{ ahead: false }} update={() => undefined}>
        <CanvasPage {...props} />
      </LearningProvider>,
    );
    await screen.findByText("卡1");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.teachNext }));
    const offRequest = (await waitCall(teachCalls, 1))!;
    docs.set("b", makeDoc("", [
      teachMaterial({
        teach: {
          s3: {
            status: "teaching",
            plan: [{ title: "A" }, { title: "B" }, { title: "C" }],
            cards: ["c1", "c2"],
          },
        },
      }),
      lessonNode("c1", 1, { total: 3 }),
      lessonNode("c2", 2, { total: 3 }),
    ]));
    replyTeach(offRequest.requestId, { ok: true, nodeId: "c2", done: false });
    await screen.findByText("卡2");
    expect(teachCalls().some((call) => call.action === "prepare")).toBe(false);
  });

  it("keeps request state across unmount and finishes requests while away", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: {
          s3: {
            status: "teaching",
            plan: [{ title: "A" }, { title: "B" }, { title: "C" }],
            cards: ["c1"],
          },
        },
      }),
      lessonNode("c1", 1, { total: 3 }),
    ]));
    const first = renderPage("a");
    await screen.findByText("卡1");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.teachNext }));
    const request = (await waitCall(teachCalls, 1))!;
    first.unmount();
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: {
          s3: {
            status: "teaching",
            plan: [{ title: "A" }, { title: "B" }, { title: "C" }],
            cards: ["c1", "c2"],
          },
        },
      }),
      lessonNode("c1", 1, { total: 3 }),
      lessonNode("c2", 2, { total: 3 }),
    ]));
    replyTeach(request.requestId, { ok: true, nodeId: "c2", done: false });
    expect(teachCalls().some((call) => call.action === "prepare")).toBe(true);
    const second = renderPage("a");
    await screen.findByText("卡2");
    expect(second.container.querySelector('[data-node-slot="c2"]')?.textContent).toContain(canvasStrings.teachNext);
  });

  it("keeps the skeleton across unmount until dismissed or answered", async () => {
    docs.set("a", makeDoc("", [teachMaterial()]));
    const first = renderPage("a");
    await screen.findByText("CTM 第 4 章");
    fireEvent.click(rowOf(first.container, "Ch2").querySelector(".bear-mat-act--hover")!);
    expect(first.container.querySelector("[data-teach-slot]")).not.toBeNull();
    first.unmount();
    const second = renderPage("a");
    await screen.findByText("CTM 第 4 章");
    expect(second.container.querySelector("[data-teach-slot]")?.textContent).toContain("在读原文 PDF pp.20–40…");
  });

  it("deletes the newest lesson card with undo and moves 讲下一张 back to the previous card", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: {
          s3: { status: "done", plan: [{ title: "A" }, { title: "B" }], cards: ["c1", "c2"] },
        },
      }),
      lessonNode("c1", 1, { title: "第一张", total: 2 }),
      lessonNode("c2", 2, { title: "第二张", total: 2 }),
    ]));
    const { container } = renderPage("a");
    await screen.findByText("第二张");
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="c2"] .bear-node-head')!);
    fireEvent.keyDown(container.querySelector<HTMLElement>(".bear-canvas")!, { key: "Delete" });
    await waitFor(() => expect(docs.get("a")?.nodes.some((entry) => entry.id === "c2")).toBe(false));
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain(canvasStrings.undo);
    expect(within(container.querySelector<HTMLElement>('[data-node-slot="c1"]')!).getByRole("button", {
      name: canvasStrings.teachNext,
    })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(docs.get("a")?.nodes.some((entry) => entry.id === "c2")).toBe(true));
    await screen.findByText("第二张");
    expect(screen.getByText(canvasStrings.teachSectionDone)).toBeTruthy();
  });

  it("uses 看原书 for books and 看原文 for papers", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial({ pages: 61 }),
      lessonNode("c1", 1, { pages: { from: 12, to: 13 }, total: 1 }),
    ]));
    const book = renderPage("a");
    await screen.findByText("卡1");
    const bookSlot = book.container.querySelector<HTMLElement>('[data-node-slot="c1"]')!;
    expect(within(bookSlot).getByRole("button", { name: "看原书 PDF pp.12–13" })).toBeTruthy();
    book.unmount();

    docs.set("b", makeDoc("", [
      teachMaterial({ format: "md", pages: undefined, file: "raw/articles/a.md", url: "https://example.com/a" }),
      lessonNode("c1", 1, { pages: { from: 12, to: 13 }, total: 1 }),
    ]));
    const web = renderPage("b");
    await screen.findByText("卡1");
    const webSlot = web.container.querySelector<HTMLElement>('[data-node-slot="c1"]')!;
    expect(within(webSlot).getByRole("button", { name: "看原文 p.12–13" })).toBeTruthy();
  });

  it("shows printed pages in the material directory and lesson card, and still opens the PDF file", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial({
        pageOffset: 23,
        sections: [
          { id: "s1", level: 1, title: "Ch1", from: 281, to: 282 },
          { id: "s3", level: 1, title: "Ch2", from: 1, to: 10 },
        ],
        teach: { s3: { status: "teaching", plan: [{ title: "A" }], cards: ["c1"] } },
      }),
      lessonNode("c1", 1, { pages: { from: 281, to: 282 }, total: 1 }),
    ]));
    const { container } = renderPage("a");
    await screen.findByText("卡1");
    expect(rowOf(container, "Ch1").querySelector(".bear-mat-range")?.textContent).toBe("原书 pp.258–259");
    const slot = container.querySelector<HTMLElement>('[data-node-slot="c1"]')!;
    const link = within(slot).getByRole("button", { name: "看原书 pp.258–259" });
    expect(link.textContent).toContain("原书 pp.258–259");
    fireEvent.click(link);
    await waitFor(() => expect(openCalls).toEqual(["raw/books/ctm.pdf"]));
  });

  it("adds data-title to lesson and material titles for the far overlay", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial(),
      lessonNode("c1", 1, { title: "第一张", total: 1 }),
    ]));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 0.29 }));
    const { container } = renderPage("a");
    await screen.findByText("第一张");
    expect(container.querySelector(".bear-node-title")?.getAttribute("data-title")).toBe("第一张");
    expect(container.querySelector(".bear-mat-title")?.getAttribute("data-title")).toBe("CTM 第 4 章");
  });

  it("does not measure or write back card heights while far", async () => {
    offsetHeightSpy.mockReturnValue(200);
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: {
          s3: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1", "c2"] },
        },
      }),
      lessonNode("c1", 1, { y: 0, height: 100, total: 2 }),
      lessonNode("c2", 2, { y: 150, height: 200, total: 2 }),
    ]));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 0.29 }));
    renderPage("a");
    await screen.findByText("卡2");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(patchCalls).toHaveLength(0);
    expect(offsetWidthSpy).not.toHaveBeenCalled();
    expect(offsetHeightSpy).not.toHaveBeenCalled();

    cleanup();
    patchCalls.length = 0;
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 0.41 }));
    const near = renderPage("a");
    await screen.findByText("卡2");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(patchCalls).toHaveLength(0);
    patchCalls.length = 0;
    offsetWidthSpy.mockClear();
    offsetHeightSpy.mockClear();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.zoomOut }));
    await waitFor(() => expect(near.container.querySelector(".bear-canvas")?.hasAttribute("data-far")).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(offsetWidthSpy).not.toHaveBeenCalled();
    expect(offsetHeightSpy).not.toHaveBeenCalled();
    expect(patchCalls).toHaveLength(0);
  });

  it("缩放不超过 40% 时画布根带 data-far，超过就去掉", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial({ teach: { s3: { status: "done", plan: [{ title: "A" }], cards: ["c1"] } } }),
      lessonNode("c1", 1, { total: 1 }),
      node("n1", { x: 0, y: 400, text: "笔记" }),
    ]));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 0.4 }));
    const { container } = renderPage("a");
    await screen.findByText("卡1");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    expect(canvas.hasAttribute("data-far")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "40%" }));
    await waitFor(() => expect(canvas.hasAttribute("data-far")).toBe(false));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 0.41 }));
    const second = renderPage("a");
    await screen.findByText("卡1");
    expect(second.container.querySelector<HTMLElement>(".bear-canvas")?.hasAttribute("data-far")).toBe(false);
  });

  it("writes back a card's measured height once and pushes an unmoved next card down in the same patch", async () => {
    offsetHeightSpy.mockReturnValue(200);
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: {
          s3: {
            status: "teaching",
            plan: [{ title: "A" }, { title: "B" }, { title: "C" }],
            cards: ["c1", "c2"],
          },
        },
      }),
      lessonNode("c1", 1, { y: 0, height: 100, total: 3 }),
      lessonNode("c2", 2, { y: 150, height: 200, total: 3 }),
    ]));
    const { container } = renderPage("a");
    await screen.findByText("卡2");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(patchCalls).toHaveLength(0);
    fireEvent.doubleClick(container.querySelector(".bear-canvas")!, { clientX: 600, clientY: 400 });
    await waitFor(() => expect(patchCalls.length).toBeGreaterThanOrEqual(2));
    expect(patchCalls[0]?.patch.setNodes).toEqual(
      expect.arrayContaining([
        { id: "m1", height: 200 },
        { id: "c1", height: 200 },
        { id: "c2", y: 250 },
      ]),
    );
    expect(patchCalls[0]?.patch.setNodes).toHaveLength(3);
    expect(patchCalls[0]?.patch.quiet).toBe(true);
    expect(screen.queryByRole("status")).toBeNull();
    expect(container.textContent).not.toContain(canvasStrings.undo);
    const heightWrites = patchCalls.filter((call) => call.patch.setNodes?.some((entry) => entry.id === "c1"));
    expect(heightWrites).toHaveLength(1);
  });

  it("does not push the first card of the next column when a card grows", async () => {
    offsetHeightSpy.mockReturnValue(200);
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: {
          s3: {
            status: "teaching",
            plan: [{ title: "A" }, { title: "B" }, { title: "C" }, { title: "D" }],
            cards: ["c1", "c2", "c3", "c4"],
          },
        },
      }),
      lessonNode("c1", 1, { x: 480, y: 0, height: 200, total: 4 }),
      lessonNode("c2", 2, { x: 480, y: 248, height: 200, total: 4 }),
      lessonNode("c3", 3, { x: 480, y: 496, height: 100, total: 4 }),
      lessonNode("c4", 4, { x: 1056, y: 650, height: 200, total: 4 }),
    ]));
    const { container } = renderPage("a");
    await screen.findByText("卡4");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(patchCalls).toHaveLength(0);
    fireEvent.doubleClick(container.querySelector(".bear-canvas")!, { clientX: 600, clientY: 400 });
    await waitFor(() => expect(patchCalls.length).toBeGreaterThanOrEqual(2));
    expect(patchCalls[0]?.patch.setNodes).toEqual([
      { id: "m1", height: 200 },
      { id: "c3", height: 200 },
    ]);
  });

  it("does not push a next card marked moved and marks user-dragged cards moved", async () => {
    offsetHeightSpy.mockReturnValue(200);
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: {
          s3: {
            status: "teaching",
            plan: [{ title: "A" }, { title: "B" }, { title: "C" }],
            cards: ["c1", "c2"],
          },
        },
      }),
      lessonNode("c1", 1, { y: 0, height: 100, total: 3 }),
      lessonNode("c2", 2, { y: 150, height: 200, total: 3, moved: true }),
    ]));
    const first = renderPage("a");
    await screen.findByText("卡2");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(patchCalls).toHaveLength(0);
    fireEvent.doubleClick(first.container.querySelector(".bear-canvas")!, { clientX: 600, clientY: 400 });
    await waitFor(() => expect(patchCalls.length).toBeGreaterThanOrEqual(2));
    expect(patchCalls[0]?.patch.setNodes).toEqual([
      { id: "m1", height: 200 },
      { id: "c1", height: 200 },
    ]);
    first.unmount();

    offsetWidthSpy.mockReturnValue(480);
    offsetHeightSpy.mockReturnValue(80);
    docs.set("b", makeDoc("", [
      teachMaterial(),
      lessonNode("c1", 1, { x: 480, y: 0, height: 80 }),
    ]));
    setView("b", { x: 0, y: 0, scale: 1 });
    const second = renderPage("b");
    await screen.findByText("卡1");
    patchCalls.length = 0;
    const head = second.container.querySelector<HTMLElement>('[data-node-slot="c1"] .bear-node-head')!;
    const canvas = second.container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(head, { button: 0, pointerId: 51, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(head, { pointerId: 51, clientX: 40, clientY: 30 });
    fireEvent.pointerUp(canvas, { pointerId: 51, clientX: 40, clientY: 30 });
    await waitFor(() => expect(patchCalls.length).toBeGreaterThan(0));
    const moved = patchCalls.find((call) => call.patch.setNodes?.[0]?.id === "c1");
    expect(moved?.patch.setNodes?.[0]).toMatchObject({
      id: "c1",
      x: 520,
      y: 30,
      xuegen: { moved: true },
    });
  });

  it("does not rerender a lesson card while dragging another card", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: {
          s3: { status: "teaching", plan: [{ title: "A" }], cards: ["c1"] },
        },
      }),
      lessonNode("c1", 1, { x: 480, y: 0, total: 1 }),
      node("n1", { x: 0, y: 0, text: "笔记" }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡1");
    cardRenders.byId = {};
    const head = container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-node-head')!;
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(head, { button: 0, pointerId: 61, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(head, { pointerId: 61, clientX: 30, clientY: 20 });
    fireEvent.pointerUp(canvas, { pointerId: 61, clientX: 30, clientY: 20 });
    await waitFor(() => expect(patchCalls.some((call) => call.patch.setNodes?.[0]?.id === "n1")).toBe(true));
    expect(cardRenders.byId["c1"] ?? 0).toBe(0);
  });

  it("far lesson card shows a stripped summary and falls back to the first sentence", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial(),
      lessonNode("c1", 1, { title: "公式", summary: "看 $x^2$ 和 `code`", total: 1 }),
      lessonNode("c2", 2, { title: "无小结", summary: null, paragraphs: ["第一句。第二句。"], x: 1000, total: 1 }),
    ]));
    setView("a", { x: 0, y: 0, scale: 0.3 });
    const { container } = renderPage("a");
    await screen.findByText("公式");
    const summaries = container.querySelectorAll<HTMLElement>(".bear-lesson-far-summary");
    expect(Array.from(summaries).map((entry) => entry.textContent)).toEqual(["看 x² 和 code", "第一句。"]);
  });

  it("hides the far summary at tiny scales", async () => {
    docs.set("a", makeDoc("", [teachMaterial(), lessonNode("c1", 1, { total: 1 })]));
    setView("a", { x: 0, y: 0, scale: 0.3 });
    const first = renderPage("a");
    await screen.findByText("卡1");
    expect(first.container.querySelector(".bear-canvas")?.hasAttribute("data-far-tiny")).toBe(false);
    first.unmount();
    setView("a", { x: 0, y: 0, scale: 0.2 });
    const second = renderPage("a");
    await screen.findByText("卡1");
    expect(second.container.querySelector(".bear-canvas")?.hasAttribute("data-far-tiny")).toBe(true);
  });

  it("far material card shows section and taught counts, or pages when there is no outline", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: {
          s3: { status: "done", plan: [{ title: "A" }], cards: ["c1"], tone: 1 },
        },
      }),
      lessonNode("c1", 1, { total: 1 }),
    ]));
    setView("a", { x: 0, y: 0, scale: 0.4 });
    const first = renderPage("a");
    await screen.findByText("卡1");
    expect(first.container.querySelector(".bear-mat-far-meta")?.textContent).toBe("3 节 · 讲过 1 节");
    first.unmount();

    docs.set("b", makeDoc("", [teachMaterial()]));
    setView("b", { x: 0, y: 0, scale: 0.3 });
    const second = renderPage("b");
    await screen.findByText("CTM 第 4 章");
    expect(second.container.querySelector(".bear-mat-far-meta")?.textContent).toBe("3 节");
    second.unmount();

    docs.set("c", makeDoc("", [
      materialNode("m1", {
        sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 40 }],
      }),
    ]));
    setView("c", { x: 0, y: 0, scale: 0.4 });
    const third = renderPage("c");
    await screen.findByText("CTM 第 4 章");
    expect(third.container.querySelector(".bear-mat-far-meta")?.textContent).toBe("共 40 页");
  });

  it("writes whole-line clamps into the far overlays and hides them when no whole line fits", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial({ teach: { s3: { status: "teaching", plan: [{ title: "A" }], cards: ["c1", "c2"] } } }),
      lessonNode("c1", 1, { y: 0, height: 400, total: 2, summary: "这是一段小结。" }),
      lessonNode("c2", 2, { y: 500, height: 80, total: 2, summary: "放不下的小结。" }),
    ]));
    setView("a", { x: 0, y: 0, scale: 0.3 });
    const { container } = renderPage("a");
    await screen.findByText("卡2");
    const tall = container.querySelector<HTMLElement>('[data-node-slot="c1"]');
    expect(tall?.querySelector<HTMLElement>(".bear-lesson-far-title")?.style.webkitLineClamp).toBe("1");
    expect(tall?.querySelector<HTMLElement>(".bear-lesson-far-summary")?.style.webkitLineClamp).toBe("3");
    const short = container.querySelector<HTMLElement>('[data-node-slot="c2"]');
    expect(short?.querySelector<HTMLElement>(".bear-lesson-far-title")?.style.display).toBe("none");
    expect(short?.querySelector<HTMLElement>(".bear-lesson-far-summary")?.style.display).toBe("none");
  });

  it("falls back to the short material meta when the far card is too narrow", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: {
          s3: { status: "done", plan: [{ title: "A" }], cards: ["c1"], tone: 1 },
        },
      }),
      lessonNode("c1", 1, { total: 1 }),
    ]));
    setView("a", { x: 0, y: 0, scale: 0.3 });
    const { container } = renderPage("a");
    await screen.findByText("卡1");
    const meta = container.querySelector<HTMLElement>(".bear-mat-far-meta");
    expect(meta?.textContent).toBe("3 节");
  });

  it("double-clicking a far card zooms to 100% and centers it at 64px, but not on a note input", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial(),
      lessonNode("c1", 1, { x: 120, y: 200, total: 1 }),
      node("n1", { x: 800, y: 300, text: "笔记" }),
    ]));
    setView("a", { x: 0, y: 0, scale: 0.3 });
    const { container } = renderPage("a");
    await screen.findByText("卡1");
    fireEvent.doubleClick(container.querySelector<HTMLElement>('[data-node-slot="c1"] .bear-node')!, {
      clientX: 100,
      clientY: 100,
    });
    await waitFor(() => expect(savedView("a")).toEqual({ x: 400 - 360, y: 64 - 200, scale: 1 }));
    expect(container.querySelector(".bear-canvas")?.hasAttribute("data-far")).toBe(false);
  });

  it("double-clicking blank space while far does not create a note", async () => {
    docs.set("a", makeDoc("", [node("n1", { text: "笔记" })]));
    setView("a", { x: 0, y: 0, scale: 0.3 });
    const { container } = renderPage("a");
    await waitFor(() => expect(container.querySelector('[data-node-slot="n1"] .bear-note-md')).not.toBeNull());
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.doubleClick(canvas, { clientX: 300, clientY: 200 });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(patchCalls.some((call) => (call.patch.addNodes ?? []).length > 0)).toBe(false);
    expect(container.querySelectorAll(".bear-node")).toHaveLength(1);
  });

  it("double-clicking a near lesson or material card also zooms, while a note stays editable", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial(),
      lessonNode("c1", 1, { x: 480, y: 100, total: 1 }),
      node("n1", { x: 0, y: 400, text: "笔记" }),
    ]));
    setView("a", { x: 10, y: 20, scale: 1 });
    const first = renderPage("a");
    await screen.findByText("卡1");
    fireEvent.doubleClick(first.container.querySelector<HTMLElement>('[data-node-slot="c1"] .bear-node')!, {
      clientX: 500,
      clientY: 100,
    });
    await waitFor(() => expect(savedView("a")).toEqual({ x: 400 - (480 + 240), y: 64 - 100, scale: 1 }));
    first.unmount();
    setView("b", { x: 10, y: 20, scale: 1 });
    docs.set("b", makeDoc("", [node("n1", { x: 0, y: 400, text: "笔记" })]));
    const second = renderPage("b");
    await waitFor(() => expect(second.container.querySelector('[data-node-slot="n1"] .bear-note-md')).not.toBeNull());
    fireEvent.doubleClick(second.container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-note-md')!, {
      clientX: 100,
      clientY: 100,
    });
    await waitFor(() =>
      expect(second.container.querySelector('[data-node-slot="n1"] textarea')).not.toBeNull(),
    );
    expect(savedView("b")).toEqual({ x: 10, y: 20, scale: 1 });
  });

  it("pressing Enter on a selected card zooms it to 100%", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 120, y: 200, width: 340, height: 80, text: "笔记" })]));
    setView("a", { x: 0, y: 0, scale: 0.3 });
    const { container } = renderPage("a");
    await waitFor(() => expect(container.querySelector('[data-node-slot="n1"] .bear-note-md')).not.toBeNull());
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-node')!);
    fireEvent.keyDown(canvas, { key: "Enter" });
    await waitFor(() => expect(savedView("a")).toEqual({ x: 400 - 290, y: 64 - 200, scale: 1 }));
  });

  it("far selection shows no node toolbar, and far cards show the zoom title", async () => {
    docs.set("a", makeDoc("", [teachMaterial(), lessonNode("c1", 1, { total: 1 })]));
    setView("a", { x: 0, y: 0, scale: 0.3 });
    const { container } = renderPage("a");
    await screen.findByText("卡1");
    const card = container.querySelector<HTMLElement>('[data-node-slot="c1"] .bear-node')!;
    expect(card.getAttribute("title")).toBe("双击放大");
    fireEvent.click(card);
    expect(container.querySelector(".bear-node[data-selected]")).not.toBeNull();
    expect(container.querySelector(".bear-canvas-node-tool")).toBeNull();
  });

  it("colors cards and material status dots by section tone and preserves stored tones", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: {
          s1: { status: "done", plan: [{ title: "A" }], cards: ["c1"], tone: 1 },
          s3: { status: "teaching", plan: [{ title: "A" }], cards: ["c2"], tone: 3 },
        },
      }),
      lessonNode("c1", 1, { section: "s1", title: "卡1", x: 480, y: 0, total: 1 }),
      lessonNode("c2", 1, { section: "s3", title: "卡2", x: 480, y: 200, total: 1 }),
    ]));
    const { container } = renderPage("a");
    await screen.findByText("卡1");
    expect(container.querySelector('[data-node-slot="c1"] .bear-node')?.getAttribute("data-tone")).toBe("1");
    expect(container.querySelector('[data-node-slot="c2"] .bear-node')?.getAttribute("data-tone")).toBe("3");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.expandSection("Ch1") }));
    const row = Array.from(container.querySelectorAll<HTMLElement>(".bear-mat-sec")).find(
      (entry) => entry.querySelector(".bear-mat-sec-title")?.textContent === "Ch2",
    )!;
    expect(row.querySelector(".bear-mat-sec-dot")?.getAttribute("data-tone")).toBe("3");
  });

  it("far cards do not rerender while zooming within far", async () => {
    docs.set("a", makeDoc("", [
      teachMaterial({
        teach: {
          s3: { status: "teaching", plan: [{ title: "A" }], cards: ["c1"] },
        },
      }),
      lessonNode("c1", 1, { x: 480, y: 0, total: 1 }),
      node("n1", { x: 0, y: 0, text: "笔记" }),
    ]));
    setView("a", { x: 0, y: 0, scale: 0.3 });
    const { container } = renderPage("a");
    await screen.findByText("卡1");
    cardRenders.byId = {};
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    expect(Number(canvas.style.getPropertyValue("--far-k"))).toBeCloseTo(1 / 0.3);
    fireEvent.wheel(canvas, { deltaY: 20, ctrlKey: true, clientX: 300, clientY: 200 });
    await waitFor(() => expect(savedView("a").scale).not.toBe(0.3));
    await waitFor(() =>
      expect(Number(canvas.style.getPropertyValue("--far-k"))).toBeCloseTo(1 / savedView("a").scale),
    );
    expect(cardRenders.byId["c1"] ?? 0).toBe(0);
    expect(cardRenders.byId["n1"] ?? 0).toBe(0);
  });
});

describe("CanvasPage 提问、回答卡、答想一想、回到原处", () => {
  function lessonCard(
    id: string,
    title: string,
    over: {
      x?: number;
      y?: number;
      width?: number;
      height?: number;
      check?: string;
      paragraphs?: string[];
      tries?: unknown[];
      section?: string;
      material?: string;
    } = {},
  ): CanvasDocNode {
    return node(id, {
      x: over.x ?? 480,
      y: over.y ?? 0,
      width: over.width ?? 480,
      height: over.height ?? 200,
      text: `## ${title}`,
      xuegen: {
        kind: "card",
        card: {
          n: 1,
          total: 1,
          title,
          paragraphs: over.paragraphs ?? ["正文第一句。"],
          ...(over.check === undefined ? {} : { check: over.check }),
          terms: [],
        },
        summary: "小结内容",
        source: {
          material: over.material ?? "m1",
          section: over.section ?? "s3",
          title: "Ch2",
        },
        at: NOW,
        ...(over.tries === undefined ? {} : { tries: over.tries }),
      },
    });
  }

  function answerCard(
    id: string,
    over: {
      x?: number;
      y?: number;
      height?: number;
      question?: string;
      quote?: string;
      title?: string;
      paragraphs?: string[];
      summary?: string;
      source?: { node: string | null; material?: string; section?: string };
    } = {},
  ): CanvasDocNode {
    return node(id, {
      x: over.x ?? 1008,
      y: over.y ?? 0,
      width: 340,
      height: over.height ?? 200,
      text: "## 回答",
      xuegen: {
        kind: "answer",
        answer: {
          question: over.question ?? "为什么？",
          ...(over.quote === undefined ? {} : { quote: over.quote }),
          title: over.title ?? "回答标题",
          paragraphs: over.paragraphs ?? ["回答正文。"],
        },
        summary: over.summary ?? "回答小结",
        source: over.source ?? { node: "c1" },
        at: NOW,
      },
    });
  }

  function askCalls(): Array<Record<string, unknown>> {
    return clientMock.send.mock.calls
      .map((call) => call[0] as Record<string, unknown>)
      .filter((message) => message?.type === "canvas-ask");
  }

  function gradeCalls(): Array<Record<string, unknown>> {
    return clientMock.send.mock.calls
      .map((call) => call[0] as Record<string, unknown>)
      .filter((message) => message?.type === "canvas-grade");
  }

  function teachCalls(): Array<Record<string, unknown>> {
    return clientMock.send.mock.calls
      .map((call) => call[0] as Record<string, unknown>)
      .filter((message) => message?.type === "canvas-teach");
  }

  function replyAsk(
    requestId: string,
    reply: { ok: true; nodeId: string } | { ok: false; error: string },
  ): void {
    act(() => {
      for (const listener of [...clientMock.listeners]) {
        listener({ type: "canvas-ask-reply", requestId, ...reply });
      }
    });
  }

  function replyGrade(
    requestId: string,
    reply: { ok: true; verdict: "right" | "partial" | "wrong"; text: string } | { ok: false; error: string },
  ): void {
    act(() => {
      for (const listener of [...clientMock.listeners]) {
        listener({ type: "canvas-grade-reply", requestId, ...reply });
      }
    });
  }

  function replyTeach(
    requestId: string,
    reply: { ok: true; nodeId?: string; done: boolean } | { ok: false; error: string },
  ): void {
    act(() => {
      for (const listener of [...clientMock.listeners]) {
        listener({ type: "canvas-teach-reply", requestId, ...reply });
      }
    });
  }

  function realClick(element: Element): void {
    fireEvent.pointerDown(element, { button: 0, pointerId: 91, clientX: 20, clientY: 20 });
    fireEvent.pointerUp(element, { button: 0, pointerId: 91, clientX: 20, clientY: 20 });
    fireEvent.click(element);
  }

  function savedView(id: string): { x: number; y: number; scale: number } {
    return JSON.parse(window.localStorage.getItem(`xuegen.canvas.view.${id}`) ?? "null") as {
      x: number;
      y: number;
      scale: number;
    };
  }

  function setView(id: string, view: { x: number; y: number; scale: number }): void {
    window.localStorage.setItem(`xuegen.canvas.view.${id}`, JSON.stringify(view));
  }

  function firstTextNode(root: Node): Text | null {
    if (root.nodeType === Node.TEXT_NODE && (root.textContent ?? "").trim() !== "") {
      return root as Text;
    }
    for (const child of Array.from(root.childNodes)) {
      const found = firstTextNode(child);
      if (found !== null) return found;
    }
    return null;
  }

  function selectText(root: Element, start = 0, end = 2): string {
    const textNode = firstTextNode(root);
    if (textNode === null) throw new Error("no text node");
    const length = textNode.textContent?.length ?? 0;
    const range = document.createRange();
    range.setStart(textNode, Math.min(start, length));
    range.setEnd(textNode, Math.min(end, length));
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    return selection.toString().trim();
  }

  function mockRangeRect(rect: { left: number; top: number; width: number; height: number }): void {
    const value = {
      ...rect,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
      x: rect.left,
      y: rect.top,
      toJSON: () => ({}),
    } as DOMRect;
    Object.defineProperty(Range.prototype, "getBoundingClientRect", {
      configurable: true,
      value: () => value,
    });
  }

  function dispatchSelectionChange(): void {
    act(() => {
      document.dispatchEvent(new Event("selectionchange"));
    });
  }

  it("底部输入框：空画布不出现，选卡、学习卡和问整张画布切换，标题按种类取", async () => {
    docs.set("a", makeDoc("", []));
    const empty = renderPage("a");
    await screen.findByText(canvasStrings.emptyTitle);
    expect(screen.queryByPlaceholderText(canvasStrings.askPlaceholder)).toBeNull();
    empty.unmount();

    const noteText = "一二三四五六七八九十十一十二十三";
    const noteExpected = [...noteText].slice(0, 12).join("");
    docs.set("a", makeDoc("", [
      node("n1", { text: noteText }),
      lessonCard("c1", "讲解标题"),
      answerCard("a1", { title: "回答标题" }),
      materialNode("m1"),
    ]));
    const { container } = renderPage("a");
    await screen.findByText("CTM 第 4 章");
    const ctx = (): string => container.querySelector(".bear-canvas-ask-ctx-text")?.textContent ?? "";
    openAsk(container);
    expect(ctx()).toBe(canvasStrings.askAll);
    expect(container.querySelector(".bear-canvas-ask-x")).toBeNull();

    fireEvent.click(container.querySelector('[data-node-slot="n1"] .bear-node-head')!);
    openAsk(container);
    expect(ctx()).toBe(canvasStrings.askContext(noteExpected));
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    openAsk(container);
    expect(ctx()).toBe(canvasStrings.askContext("讲解标题"));
    fireEvent.click(container.querySelector('[data-node-slot="a1"] .bear-node-head')!);
    openAsk(container);
    expect(ctx()).toBe(canvasStrings.askContext("回答标题"));
    fireEvent.click(container.querySelector('[data-node-slot="m1"] .bear-node-head')!);
    openAsk(container);
    expect(ctx()).toBe(canvasStrings.askContext("CTM 第 4 章"));

    fireEvent.click(screen.getByRole("button", { name: canvasStrings.askDropContext }));
    expect(ctx()).toBe(canvasStrings.askAll);
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    openAsk(container);
    expect(ctx()).toBe(canvasStrings.askContext("讲解标题"));
  });

  it("没选中任何卡时用正在学的那张；没有就是问整张画布", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "在学的卡")]));
    window.localStorage.setItem(learningCardKey("a"), "c1");
    const { container } = renderPage("a");
    await screen.findByText("在学的卡");
    openAsk(container);
    expect(container.querySelector(".bear-canvas-ask-ctx-text")?.textContent).toBe(
      canvasStrings.askContext("在学的卡"),
    );
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.askDropContext }));
    expect(container.querySelector(".bear-canvas-ask-ctx-text")?.textContent).toBe(canvasStrings.askAll);
  });

  it("输入框：回车发送、Shift+回车不发送、输入法回车不发送、空时禁用、发完清空可接着问", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "卡一")]));
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    openAsk(container);
    const area = screen.getByPlaceholderText(canvasStrings.askPlaceholder) as HTMLTextAreaElement;
    const send = screen.getByRole("button", { name: canvasStrings.askSend }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);

    fireEvent.change(area, { target: { value: "第一问" } });
    expect(send.disabled).toBe(false);
    fireEvent.keyDown(area, { key: "Enter", shiftKey: true });
    await waitFor(() => expect(askCalls()).toHaveLength(0));
    fireEvent.keyDown(area, { key: "Enter", keyCode: 229 });
    await waitFor(() => expect(askCalls()).toHaveLength(0));
    fireEvent.keyDown(area, { key: "Enter" });
    await waitFor(() => expect(askCalls()).toHaveLength(1));
    expect((await waitCall(askCalls, 1))).toMatchObject({
      type: "canvas-ask",
      canvasId: "a",
      nodeId: "c1",
      question: "第一问",
    });
    expect(container.querySelector(".bear-canvas-ask")?.hasAttribute("data-folded")).toBe(true);
    expect(window.localStorage.getItem(askDraftKey("a"))).toBeNull();

    openAsk(container);
    const again = screen.getByPlaceholderText(canvasStrings.askPlaceholder) as HTMLTextAreaElement;
    expect(again.value).toBe("");
    expect((screen.getByRole("button", { name: canvasStrings.askSend }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(again, { target: { value: "第二问" } });
    fireEvent.keyDown(again, { key: "Enter" });
    await waitFor(() => expect(askCalls()).toHaveLength(2));
    expect((await waitCall(askCalls, 2))).toMatchObject({ question: "第二问" });
  });

  it("草稿按画布记在 localStorage，换画布不串；长了到 5 行再滚；远看也在", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "卡一")]));
    docs.set("b", makeDoc("", [lessonCard("c2", "卡二")]));
    const first = renderPage("a");
    await screen.findByText("卡一");
    openAsk(first.container);
    const area = screen.getByPlaceholderText(canvasStrings.askPlaceholder) as HTMLTextAreaElement;
    Object.defineProperty(area, "scrollHeight", { configurable: true, value: 400 });
    fireEvent.change(area, { target: { value: "很长的一段话" } });
    expect(window.localStorage.getItem(askDraftKey("a"))).toBe("很长的一段话");
    expect(area.style.height).toBe("110px");
    expect(area.style.overflowY).toBe("auto");
    first.unmount();

    const second = renderPage("a");
    await screen.findByText("卡一");
    expect((screen.getByPlaceholderText(canvasStrings.askPlaceholder) as HTMLTextAreaElement).value).toBe(
      "很长的一段话",
    );
    second.unmount();

    setView("b", { x: 0, y: 0, scale: 0.3 });
    const third = renderPage("b");
    await screen.findByText("卡二");
    openAsk(third.container);
    expect((screen.getByPlaceholderText(canvasStrings.askPlaceholder) as HTMLTextAreaElement).value).toBe("");
    expect(third.container.querySelector(".bear-canvas")?.hasAttribute("data-far")).toBe(true);
  });

  it("回答卡：顶上你问的、引用、问题 title、标题、正文，没有别的按钮", async () => {
    docs.set("a", makeDoc("", [
      answerCard("a1", {
        quote: "被引用的原话",
        question: "为什么这样？",
        title: "回答标题",
        paragraphs: ["**重点** 正文。"],
      }),
    ]));
    const { container } = renderPage("a");
    await screen.findByText("回答标题");
    const slot = container.querySelector<HTMLElement>('[data-node-slot="a1"]')!;
    expect(slot.querySelector(".bear-node-head")?.textContent).toContain(canvasStrings.answerHead);
    expect(slot.querySelector(".bear-answer-quote")?.textContent).toBe("“被引用的原话”");
    expect(slot.querySelector(".bear-answer-question")?.textContent).toBe("为什么这样？");
    expect(slot.querySelector(".bear-answer-question")?.getAttribute("title")).toBe("为什么这样？");
    expect(slot.querySelector(".bear-answer-title")?.textContent).toBe("回答标题");
    expect(slot.querySelector("strong")?.textContent).toBe("重点");
    expect(within(slot).queryAllByRole("button")).toHaveLength(0);
  });

  it("回答卡远看：标题、小结、左上角小问字", async () => {
    docs.set("a", makeDoc("", [answerCard("a1", { x: 100, y: 100, title: "远看回答", summary: "远看小结" })]));
    setView("a", { x: 0, y: 0, scale: 0.3 });
    const { container } = renderPage("a");
    await screen.findByText("远看回答");
    const slot = container.querySelector<HTMLElement>('[data-node-slot="a1"]')!;
    expect(slot.querySelector(".bear-answer-far-mark")?.textContent).toBe("问");
    expect(slot.querySelector(".bear-lesson-far-title")?.getAttribute("data-title")).toBe("远看回答");
    expect(slot.querySelector(".bear-lesson-far-summary")?.textContent).toBe("远看小结");
  });

  it("回答卡可拖、上色、连线、删除并撤销，选中后接着问", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "讲解"), answerCard("a1", { x: 100, y: 100 })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("回答标题");
    const slot = container.querySelector<HTMLElement>('[data-node-slot="a1"]')!;
    expect(slot.querySelector('.bear-canvas-handle[data-side="right"]')).not.toBeNull();
    fireEvent.click(slot.querySelector(".bear-node-head")!);
    openAsk(container);
    expect(container.querySelector(".bear-canvas-ask-ctx-text")?.textContent).toBe(
      canvasStrings.askContext("回答标题"),
    );
    fireEvent.change(screen.getByPlaceholderText(canvasStrings.askPlaceholder), { target: { value: "接着问" } });
    fireEvent.keyDown(screen.getByPlaceholderText(canvasStrings.askPlaceholder), { key: "Enter" });
    expect((await waitCall(askCalls, 1))).toMatchObject({ nodeId: "a1", question: "接着问" });
    expect(window.localStorage.getItem(learningCardKey("a"))).toBe("c1");

    patchCalls.length = 0;
    const head = slot.querySelector(".bear-node-head")!;
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(head, { button: 0, pointerId: 31, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(head, { pointerId: 31, clientX: 40, clientY: 30 });
    fireEvent.pointerUp(canvas, { pointerId: 31, clientX: 40, clientY: 30 });
    await waitFor(() => expect(patchCalls.some((call) => call.patch.setNodes?.[0]?.id === "a1")).toBe(true));
    expect(patchCalls.find((call) => call.patch.setNodes?.[0]?.id === "a1")?.patch.setNodes?.[0]).toMatchObject({
      id: "a1",
      x: 140,
      y: 130,
    });

    fireEvent.click(container.querySelector('[data-node-slot="a1"] .bear-node-head')!);
    const color = container.querySelector<HTMLButtonElement>('.bear-canvas-node-tool [aria-label="红"]')!;
    fireEvent.click(color);
    expect(patchCalls.some((call) => call.patch.setNodes?.[0]?.color === "1")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: canvasStrings.remove }));
    await waitFor(() => expect(docs.get("a")?.nodes.some((entry) => entry.id === "a1")).toBe(false));
    expect(await screen.findByRole("status")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(docs.get("a")?.nodes.some((entry) => entry.id === "a1")).toBe(true));
  });

  it("等回答时在预定位置出骨架卡；失败出原因和再试一次、算了；换画布不丢", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "卡一", { x: 480, y: 0 })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const first = renderPage("a");
    await screen.findByText("卡一");
    fireEvent.click(first.container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    openAsk(first.container);
    fireEvent.change(screen.getByPlaceholderText(canvasStrings.askPlaceholder), { target: { value: "问一下" } });
    fireEvent.keyDown(screen.getByPlaceholderText(canvasStrings.askPlaceholder), { key: "Enter" });
    const skeleton = first.container.querySelector<HTMLElement>("[data-answer-slot]");
    expect(skeleton?.textContent).toContain(canvasStrings.askAsking);
    expect(skeleton?.style.left).toBe("1008px");
    expect(skeleton?.style.width).toBe("340px");
    const request = (await waitCall(askCalls, 1))!;
    first.unmount();

    const second = renderPage("a");
    await screen.findByText("卡一");
    expect(second.container.querySelector("[data-answer-slot]")?.textContent).toContain(canvasStrings.askAsking);
    replyAsk(String(request.requestId), { ok: false, error: "没答出来：太长了" });
    expect(await screen.findByText("没答出来：太长了")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.askRetry }));
    await waitFor(() => expect(askCalls()).toHaveLength(2));
    const retry = (await waitCall(askCalls, 2))!;
    replyAsk(String(retry.requestId), { ok: false, error: "还是不行" });
    expect(await screen.findByText("还是不行")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.askDismiss }));
    expect(second.container.querySelector("[data-answer-slot]")).toBeNull();
  });

  it("骨架卡出现和答案出来时整张移进可见区；插列推开用过渡", async () => {
    docs.set("a", makeDoc("", [
      lessonCard("c1", "卡一", { x: 480, y: 0 }),
      node("r1", { x: 1000, y: 0, width: 340, height: 80, text: "右边卡" }),
    ]));
    setView("a", { x: -500, y: 0, scale: 1 });
    const first = renderPage("a");
    await screen.findByText("卡一");
    fireEvent.click(first.container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    openAsk(first.container);
    fireEvent.change(screen.getByPlaceholderText(canvasStrings.askPlaceholder), { target: { value: "在视野里" } });
    fireEvent.keyDown(screen.getByPlaceholderText(canvasStrings.askPlaceholder), { key: "Enter" });
    const skeletonView = savedView("a");
    expect(skeletonView.x).toBeLessThan(-500);
    const inViewRequest = (await waitCall(askCalls, 1))!;
    docs.set("a", makeDoc("", [
      lessonCard("c1", "卡一", { x: 480, y: 0 }),
      node("r1", { x: 1396, y: 0, width: 340, height: 80, text: "右边卡" }),
      answerCard("a1", { x: 1008, y: 0 }),
    ]));
    replyAsk(String(inViewRequest.requestId), { ok: true, nodeId: "a1" });
    await screen.findByText("回答标题");
    expect(screen.queryByRole("button", { name: canvasStrings.askReady })).toBeNull();
    await waitFor(() => expect(savedView("a").y).toBe(56));
    await waitFor(() => expect(first.container.querySelector(".bear-canvas-slot.is-moving")).not.toBeNull());
    first.unmount();

    docs.set("b", makeDoc("", [lessonCard("c1", "卡一", { x: 480, y: 0 })]));
    setView("b", { x: 0, y: 0, scale: 1 });
    const second = renderPage("b");
    await screen.findByText("卡一");
    fireEvent.click(second.container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    openAsk(second.container);
    fireEvent.change(screen.getByPlaceholderText(canvasStrings.askPlaceholder), { target: { value: "在外面" } });
    fireEvent.keyDown(screen.getByPlaceholderText(canvasStrings.askPlaceholder), { key: "Enter" });
    const outRequest = (await waitCall(askCalls, 2))!;
    const canvas = second.container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 71, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(canvas, { pointerId: 71, clientX: 160, clientY: 140 });
    fireEvent.pointerUp(canvas, { pointerId: 71, clientX: 160, clientY: 140 });
    const viewBefore = savedView("b");
    docs.set("b", makeDoc("", [
      lessonCard("c1", "卡一", { x: 480, y: 0 }),
      answerCard("a1", { x: 1008, y: 0 }),
    ]));
    replyAsk(String(outRequest.requestId), { ok: true, nodeId: "a1" });
    const hint = await screen.findByRole("button", { name: canvasStrings.askReady });
    expect(savedView("b")).toEqual(viewBefore);
    fireEvent.click(hint);
    await waitFor(() => expect(savedView("b").x).not.toBe(viewBefore.x));
    expect(savedView("b").scale).toBe(viewBefore.scale);
    expect(screen.queryByRole("button", { name: canvasStrings.askReady })).toBeNull();
  });

  it("选中一句话：浮条问这句、记成笔记、选区没了或 Esc 关，公式照选到的取", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "卡一", { x: 100, y: 100, paragraphs: ["第一句讲清楚。"] })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    mockRangeRect({ left: 120, top: 80, width: 60, height: 20 });
    const paragraph = container.querySelector('[data-node-slot="c1"] .bear-lesson-p')!;
    const selected = selectText(paragraph, 0, 4);
    dispatchSelectionChange();
    const bar = container.querySelector<HTMLElement>(".bear-canvas-sel-float");
    expect(bar?.textContent).toContain(canvasStrings.selectionAsk);
    expect(bar?.textContent).toContain(canvasStrings.selectionNote);

    const viewBefore = savedView("a");
    realClick(screen.getByRole("button", { name: canvasStrings.selectionAsk }));
    expect(savedView("a")).toEqual(viewBefore);
    const area = screen.getByPlaceholderText(canvasStrings.askPlaceholder) as HTMLTextAreaElement;
    expect(document.activeElement).toBe(area);
    expect(container.querySelector(".bear-canvas-ask-ctx-text")?.textContent).toBe(
      canvasStrings.askQuote(selected),
    );
    fireEvent.change(area, { target: { value: "这句什么意思" } });
    fireEvent.keyDown(area, { key: "Enter" });
    expect((await waitCall(askCalls, 1))).toMatchObject({
      nodeId: "c1",
      question: "这句什么意思",
      quote: selected,
    });
    openAsk(container);
    expect(container.querySelector(".bear-canvas-ask-ctx-text")?.textContent).toBe(
      canvasStrings.askContext("卡一"),
    );

    const selectedAgain = selectText(paragraph, 0, 2);
    dispatchSelectionChange();
    expect(container.querySelector(".bear-canvas-sel-float")).not.toBeNull();
    realClick(screen.getByRole("button", { name: canvasStrings.selectionNote }));
    await waitFor(() => expect(patchCalls.some((call) => (call.patch.addNodes ?? []).length === 1)).toBe(true));
    const added = patchCalls.find((call) => (call.patch.addNodes ?? []).length === 1)!;
    const note = added.patch.addNodes?.[0];
    expect(note?.text).toBe(selectedAgain);
    expect(note?.x).toBe(100 + 480 + 48);
    expect(added.patch.addEdges?.[0]).toMatchObject({
      fromNode: "c1",
      toNode: note?.id,
      xuegen: { by: "flow" },
    });
    const noteArea = container.querySelector<HTMLTextAreaElement>(`[data-node-slot="${note?.id}"] textarea`)!;
    await waitFor(() => expect(document.activeElement).toBe(noteArea));
    expect(noteArea.selectionStart).toBe(noteArea.value.length);
    expect(noteArea.selectionEnd).toBe(noteArea.value.length);

    selectText(paragraph, 0, 2);
    dispatchSelectionChange();
    expect(container.querySelector(".bear-canvas-sel-float")).not.toBeNull();
    window.getSelection()?.removeAllRanges();
    dispatchSelectionChange();
    expect(container.querySelector(".bear-canvas-sel-float")).toBeNull();

    selectText(paragraph, 0, 2);
    dispatchSelectionChange();
    expect(container.querySelector(".bear-canvas-sel-float")).not.toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(container.querySelector(".bear-canvas-sel-float")).toBeNull();

    const formulaCard = lessonCard("c2", "公式卡", {
      x: 700,
      y: 100,
      paragraphs: ["看 $x^2$ 这一项。"],
    });
    docs.set("b", makeDoc("", [formulaCard]));
    setView("b", { x: 0, y: 0, scale: 1 });
    const second = renderPage("b");
    await screen.findByText("公式卡");
    const formula = second.container.querySelector('[data-node-slot="c2"] .bear-lesson-p .katex');
    if (formula !== null) {
      const picked = selectText(formula, 0, 1);
      dispatchSelectionChange();
      expect(second.container.querySelector(".bear-canvas-sel-float")).not.toBeNull();
      realClick(screen.getByRole("button", { name: canvasStrings.selectionAsk }));
      expect(second.container.querySelector(".bear-canvas-ask-ctx-text")?.textContent).toBe(
        canvasStrings.askQuote(picked),
      );
    }
  });

  it("画布页提问框默认收起，选中卡片不展开，点问这句才展开并带着引用", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "卡一", { x: 100, y: 100, paragraphs: ["第一句讲清楚。"] })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    const box = container.querySelector(".bear-canvas-ask");
    expect(box?.hasAttribute("data-folded")).toBe(true);
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    expect(container.querySelector(".bear-canvas-ask")?.hasAttribute("data-folded")).toBe(true);

    mockRangeRect({ left: 120, top: 80, width: 60, height: 20 });
    const paragraph = container.querySelector('[data-node-slot="c1"] .bear-lesson-p')!;
    const selected = selectText(paragraph, 0, 4);
    dispatchSelectionChange();
    realClick(screen.getByRole("button", { name: canvasStrings.selectionAsk }));
    expect(container.querySelector(".bear-canvas-ask")?.hasAttribute("data-folded")).toBe(false);
    const area = screen.getByPlaceholderText(canvasStrings.askPlaceholder);
    expect(document.activeElement).toBe(area);
    expect(container.querySelector(".bear-canvas-ask-ctx-text")?.textContent).toBe(
      canvasStrings.askQuote(selected),
    );
  });

  it("问这句可 × 掉；点浮条和输入框不拖画布", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "卡一", { x: 100, y: 100 })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    const viewBefore = savedView("a");
    openAsk(container);
    const area = screen.getByPlaceholderText(canvasStrings.askPlaceholder);
    realClick(area);
    fireEvent.change(area, { target: { value: "打字" } });
    expect(savedView("a")).toEqual(viewBefore);
    expect(container.querySelector(".bear-canvas")?.hasAttribute("data-panning")).toBe(false);

    mockRangeRect({ left: 120, top: 80, width: 60, height: 20 });
    const paragraph = container.querySelector('[data-node-slot="c1"] .bear-lesson-p')!;
    selectText(paragraph, 0, 2);
    dispatchSelectionChange();
    const ask = screen.getByRole("button", { name: canvasStrings.selectionAsk });
    realClick(ask);
    expect(savedView("a")).toEqual(viewBefore);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.askDropQuote }));
    expect(container.querySelector(".bear-canvas-ask-ctx-text")?.textContent).toBe(
      canvasStrings.askContext("卡一"),
    );
  });

  it("答想一想：展开、提交转圈、对了收起显示再答一次、不对留着再答、颜色按结果", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "卡一", { check: "为什么？" })]));
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    expect(screen.queryByText("提交")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkWriteAnswer }));
    const area = screen.getByPlaceholderText(canvasStrings.thinkAnswerPlaceholder) as HTMLTextAreaElement;
    expect(area.getAttribute("maxlength")).toBe("1000");
    const checkButton = screen.getByRole("button", { name: canvasStrings.thinkCheck }) as HTMLButtonElement;
    expect(checkButton.disabled).toBe(true);
    fireEvent.change(area, { target: { value: "因为定义。" } });
    fireEvent.click(checkButton);
    expect(gradeCalls()).toHaveLength(1);
    expect(gradeCalls()[0]).toMatchObject({ canvasId: "a", nodeId: "c1", answer: "因为定义。" });
    const pending = screen.getByRole("button", { name: canvasStrings.thinkCheck }) as HTMLButtonElement;
    expect(pending.disabled).toBe(true);
    expect(pending.querySelector(".bear-spin")).not.toBeNull();
    replyGrade(String(gradeCalls()[0]!.requestId), { ok: true, verdict: "right", text: "抓住了关键。" });
    await waitFor(() =>
      expect(container.querySelector(".bear-grade-result")?.getAttribute("data-verdict")).toBe("right"),
    );
    expect(container.querySelector(".bear-grade-verdict")?.textContent).toBe("对");
    expect(container.querySelector(".bear-grade-text")?.textContent).toContain("抓住了关键。");
    expect(screen.queryByPlaceholderText(canvasStrings.thinkAnswerPlaceholder)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkAnswerAgain }));
    const again = screen.getByPlaceholderText(canvasStrings.thinkAnswerPlaceholder) as HTMLTextAreaElement;
    expect(again.value).toBe("");
    fireEvent.change(again, { target: { value: "第一次答错。" } });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkCheck }));
    expect(gradeCalls()).toHaveLength(2);
    replyGrade(String(gradeCalls()[1]!.requestId), { ok: true, verdict: "wrong", text: "再想想条件。" });
    await waitFor(() =>
      expect(container.querySelector(".bear-grade-result")?.getAttribute("data-verdict")).toBe("wrong"),
    );
    expect(container.querySelector(".bear-grade-verdict")?.textContent).toBe("再想想");
    expect(screen.getByPlaceholderText(canvasStrings.thinkAnswerPlaceholder)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(canvasStrings.thinkAnswerPlaceholder), {
      target: { value: "第二次。" },
    });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkCheck }));
    expect(gradeCalls()).toHaveLength(3);
    replyGrade(String(gradeCalls()[2]!.requestId), { ok: true, verdict: "partial", text: "对了一半。" });
    await waitFor(() =>
      expect(container.querySelector(".bear-grade-result")?.getAttribute("data-verdict")).toBe("partial"),
    );
    expect(container.querySelector(".bear-grade-verdict")?.textContent).toBe("部分对");
  });

  it("答想一想：收起、失败原因、以前答过的只显示最近一次、重开还在、草稿不存、没有题就没有答题", async () => {
    docs.set("a", makeDoc("", [
      lessonCard("c1", "卡一", {
        check: "为什么？",
        tries: [
          { answer: "旧答案", verdict: "right", text: "旧的批语", at: NOW },
          { answer: "最近答案", verdict: "wrong", text: "最近的批语", at: NOW },
        ],
      }),
    ]));
    const first = renderPage("a");
    await screen.findByText("卡一");
    expect(first.container.querySelector(".bear-grade-verdict")?.textContent).toBe("再想想");
    expect(first.container.textContent).toContain("最近的批语");
    expect(first.container.textContent).not.toContain("旧的批语");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkWriteAnswer }));
    fireEvent.change(screen.getByPlaceholderText(canvasStrings.thinkAnswerPlaceholder), {
      target: { value: "草稿" },
    });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkCollapse }));
    expect(screen.queryByPlaceholderText(canvasStrings.thinkAnswerPlaceholder)).toBeNull();
    first.unmount();

    const second = renderPage("a");
    await screen.findByText("卡一");
    expect(second.container.querySelector(".bear-grade-verdict")?.textContent).toBe("再想想");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkWriteAnswer }));
    expect((screen.getByPlaceholderText(canvasStrings.thinkAnswerPlaceholder) as HTMLTextAreaElement).value).toBe("");
    fireEvent.change(screen.getByPlaceholderText(canvasStrings.thinkAnswerPlaceholder), {
      target: { value: "再答" },
    });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkCheck }));
    replyGrade(String(gradeCalls()[0]!.requestId), { ok: false, error: "没批出来：格式不对" });
    expect(await screen.findByText("没批出来：格式不对")).toBeTruthy();
    expect(screen.getByPlaceholderText(canvasStrings.thinkAnswerPlaceholder)).toBeTruthy();
    second.unmount();

    docs.set("b", makeDoc("", [lessonCard("c2", "没题卡")]));
    const third = renderPage("b");
    await screen.findByText("没题卡");
    expect(screen.queryByRole("button", { name: canvasStrings.thinkWriteAnswer })).toBeNull();
    expect(third.container.querySelector(".bear-grade")).toBeNull();
  });

  it("回到原处：完全在视野外才出按钮，点了平移回去不改缩放并选中，带 × 关了下次离开再出，远看不显示", async () => {
    const longTitle = "一二三四五六七八九十十一十二十三十四十五";
    docs.set("a", makeDoc("", [lessonCard("c1", longTitle, { x: 2000, y: 0 })]));
    window.localStorage.setItem(learningCardKey("a"), "c1");
    setView("a", { x: 0, y: 0, scale: 1 });
    const first = renderPage("a");
    await screen.findByText(longTitle);
    const expectedTitle = `${[...longTitle].slice(0, 15).join("")}…`;
    const back = screen.getByRole("button", { name: canvasStrings.backTo(expectedTitle) });
    fireEvent.click(back);
    await waitFor(() => expect(savedView("a").x).not.toBe(0));
    expect(savedView("a").scale).toBe(1);
    expect(first.container.querySelector('[data-node-slot="c1"] .bear-node[data-selected]')).not.toBeNull();
    expect(screen.queryByRole("button", { name: canvasStrings.backTo(expectedTitle) })).toBeNull();
    first.unmount();

    docs.set("a", makeDoc("", [lessonCard("c1", "卡一", { x: 2000, y: 0 })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const second = renderPage("a");
    await screen.findByText("卡一");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.backClose }));
    expect(screen.queryByRole("button", { name: canvasStrings.backTo("卡一") })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.fitAll }));
    await waitFor(() =>
      expect(second.container.querySelector('[data-node-slot="c1"]')).toBeTruthy(),
    );
    await waitFor(() => expect(savedView("a").x).not.toBe(0));
    const canvas = second.container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 55, clientX: 400, clientY: 100 });
    fireEvent.pointerMove(canvas, { pointerId: 55, clientX: -1200, clientY: 100 });
    fireEvent.pointerUp(canvas, { pointerId: 55, clientX: -1200, clientY: 100 });
    expect(await screen.findByRole("button", { name: canvasStrings.backTo("卡一") })).toBeTruthy();
    second.unmount();

    docs.set("b", makeDoc("", [lessonCard("c1", "远看卡", { x: 10000, y: 0 })]));
    window.localStorage.setItem(learningCardKey("b"), "c1");
    setView("b", { x: 0, y: 0, scale: 0.3 });
    renderPage("b");
    await screen.findByText("远看卡");
    expect(screen.queryByRole("button", { name: canvasStrings.backTo("远看卡") })).toBeNull();
  });

  it("回到原处条上滚轮移动画布", async () => {
    const longTitle = "一二三四五六七八九十十一十二十三十四十五";
    docs.set("a", makeDoc("", [lessonCard("c1", longTitle, { x: 2000, y: 0 })]));
    window.localStorage.setItem(learningCardKey("a"), "c1");
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText(longTitle);
    const back = container.querySelector<HTMLElement>(".bear-canvas-back")!;
    const before = savedView("a");
    const event = wheelOn(back, { deltaY: 60, clientX: 300, clientY: 20 }, 1000);
    expect(event.defaultPrevented).toBe(true);
    expect(savedView("a")).not.toEqual(before);
  });

  it("回到原处：讲这节出来和在这张讲解卡上提问都会记成正在学的那张", async () => {
    docs.set("a", makeDoc("", [
      materialNode("m1", { sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 1 }] }),
    ]));
    const first = renderPage("a");
    await screen.findByText("CTM 第 4 章");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.teachWhole }));
    const teachRequest = (await waitCall(teachCalls, 1))!;
    replyTeach(String(teachRequest.requestId), { ok: true, nodeId: "c1", done: false });
    expect(window.localStorage.getItem(learningCardKey("a"))).toBe("c1");
    first.unmount();

    docs.set("b", makeDoc("", [lessonCard("c1", "讲解"), answerCard("a1", { source: { node: "c1" } })]));
    const second = renderPage("b");
    await screen.findAllByText("讲解");
    fireEvent.click(second.container.querySelector('[data-node-slot="a1"] .bear-node-head')!);
    openAsk(second.container);
    fireEvent.change(screen.getByPlaceholderText(canvasStrings.askPlaceholder), { target: { value: "接着问" } });
    fireEvent.keyDown(screen.getByPlaceholderText(canvasStrings.askPlaceholder), { key: "Enter" });
    expect(window.localStorage.getItem(learningCardKey("b"))).toBe("c1");
  });

  it("远看资料卡按实际高度算行数，放不下不显示 N 节；资料卡第一次量到高度也回写一次", async () => {
    offsetHeightSpy.mockReturnValue(80);
    docs.set("a", makeDoc("", [materialNode("m1", { x: 100, y: 100 })]));
    const first = renderPage("a");
    await screen.findByText("CTM 第 4 章");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(patchCalls).toHaveLength(0);
    fireEvent.doubleClick(first.container.querySelector(".bear-canvas")!, { clientX: 300, clientY: 300 });
    await waitFor(() => expect(patchCalls.length).toBeGreaterThanOrEqual(1));
    expect(patchCalls[0]?.patch.setNodes).toContainEqual({ id: "m1", height: 80 });
    expect(patchCalls[0]?.patch.quiet).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(patchCalls.filter((call) => call.patch.setNodes?.some((entry) => entry.id === "m1"))).toHaveLength(1);
    first.unmount();

    setView("a", { x: 0, y: 0, scale: 0.3 });
    const second = renderPage("a");
    await screen.findByText("CTM 第 4 章");
    const meta = second.container.querySelector<HTMLElement>(".bear-mat-far-meta");
    expect(meta?.style.display).toBe("none");
  });

  it("输入时画布不重画，回答卡不重画", async () => {
    docs.set("a", makeDoc("", [
      lessonCard("c1", "讲解"),
      answerCard("a1", { x: 100, y: 300 }),
      node("n1", { x: 100, y: 600, text: "笔记" }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("回答标题");
    openAsk(container);
    cardRenders.byId = {};
    const area = screen.getByPlaceholderText(canvasStrings.askPlaceholder);
    fireEvent.change(area, { target: { value: "一" } });
    fireEvent.change(area, { target: { value: "一二" } });
    fireEvent.change(area, { target: { value: "一二三" } });
    expect(cardRenders.byId["c1"] ?? 0).toBe(0);
    expect(cardRenders.byId["a1"] ?? 0).toBe(0);
    expect(cardRenders.byId["n1"] ?? 0).toBe(0);
    expect(container.querySelector(".bear-canvas-ask-ctx-text")?.textContent).toBe(canvasStrings.askAll);
  });

  it("在回答卡上追问：骨架卡放在它正下方，不往右开新列", async () => {
    offsetWidthSpy.mockReturnValue(340);
    offsetHeightSpy.mockReturnValue(200);
    docs.set("a", makeDoc("", [
      lessonCard("c1", "讲解", { x: 480, y: 0 }),
      answerCard("a1", { x: 1008, y: 0 }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("回答标题");
    fireEvent.click(container.querySelector('[data-node-slot="a1"] .bear-node-head')!);
    openAsk(container);
    fireEvent.change(screen.getByPlaceholderText(canvasStrings.askPlaceholder), { target: { value: "接着问" } });
    fireEvent.keyDown(screen.getByPlaceholderText(canvasStrings.askPlaceholder), { key: "Enter" });
    const skeleton = container.querySelector<HTMLElement>("[data-answer-slot]");
    expect(skeleton?.style.left).toBe("1008px");
    expect(skeleton?.style.top).toBe("232px");
  });

  it("回答卡高度变化时把同列下面的回答卡往下推，和高度回写同一个补丁", async () => {
    offsetWidthSpy.mockReturnValue(340);
    offsetHeightSpy.mockReturnValue(200);
    docs.set("a", makeDoc("", [
      lessonCard("c1", "讲解", { x: 480, y: 0 }),
      answerCard("a1", { x: 1008, y: 0, height: 100 }),
      answerCard("a2", { x: 1008, y: 150, height: 200 }),
    ]));
    const { container } = renderPage("a");
    await waitFor(() => expect(container.querySelectorAll("[data-node-slot]").length).toBe(3));
    await waitFor(() => expect(container.querySelector<HTMLElement>('[data-node-slot="a2"]')?.style.top).toBe("250px"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(patchCalls).toHaveLength(0);
    fireEvent.doubleClick(container.querySelector(".bear-canvas")!, { clientX: 600, clientY: 400 });
    await waitFor(() => expect(patchCalls.length).toBeGreaterThanOrEqual(2));
    expect(patchCalls[0]?.patch.setNodes).toEqual(
      expect.arrayContaining([
        { id: "a1", height: 200 },
        { id: "a2", y: 250 },
      ]),
    );
    expect(container.querySelector<HTMLElement>('[data-node-slot="a2"]')?.style.top).toBe("250px");
  });

  it("远看拿到估高后近看先量到估高再量到实际高度，回答卡写回实际高度并推开下面的卡，写回后不再发", async () => {
    class ManualResizeObserver {
      static instances: ManualResizeObserver[] = [];
      private readonly targets = new Set<Element>();
      constructor(private readonly callback: ResizeObserverCallback) {
        ManualResizeObserver.instances.push(this);
      }
      observe(target: Element): void {
        this.targets.add(target);
      }
      unobserve(target: Element): void {
        this.targets.delete(target);
      }
      disconnect(): void {
        this.targets.clear();
      }
      takeRecords(): ResizeObserverEntry[] {
        return [];
      }
      trigger(target: Element): void {
        if (!this.targets.has(target)) return;
        this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
    }
    vi.stubGlobal("ResizeObserver", ManualResizeObserver);
    offsetWidthSpy.mockReturnValue(340);
    offsetHeightSpy.mockReturnValue(444);
    docs.set("a", makeDoc("", [
      lessonCard("c1", "讲解", { x: 480, y: 0, height: 444 }),
      answerCard("a1", { x: 1008, y: 0, height: 444 }),
      answerCard("a2", { x: 1008, y: 476, height: 444 }),
    ]));
    setView("a", { x: 0, y: 0, scale: 0.3 });
    const { container } = renderPage("a");
    await waitFor(() => expect(container.querySelectorAll("[data-node-slot]").length).toBe(3));
    expect(patchCalls).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "30%" }));
    await waitFor(() => expect(container.querySelector(".bear-canvas")?.hasAttribute("data-far")).toBe(false));
    const a1Slot = container.querySelector<HTMLElement>('[data-node-slot="a1"]')!;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(patchCalls).toHaveLength(0);
    offsetHeightSpy.mockReturnValue(483);
    act(() => {
      for (const observer of ManualResizeObserver.instances) observer.trigger(a1Slot);
    });
    await waitFor(() => expect(container.querySelector<HTMLElement>('[data-node-slot="a2"]')?.style.top).toBe("515px"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(patchCalls).toHaveLength(0);
    fireEvent.doubleClick(container.querySelector(".bear-canvas")!, { clientX: 100, clientY: 400 });
    await waitFor(() => expect(patchCalls.length).toBeGreaterThanOrEqual(2));
    expect(patchCalls[0]?.patch.setNodes).toEqual(
      expect.arrayContaining([
        { id: "a1", height: 483 },
        { id: "a2", y: 515 },
      ]),
    );
    const heightWrites = patchCalls.filter((call) => call.patch.setNodes?.some((entry) => entry.id === "a1" && entry.height === 483));
    expect(heightWrites).toHaveLength(1);
  });

  it("展开输入框临时变高会推开下面的卡，收起退回且不写文件", async () => {
    class ManualResizeObserver {
      static instances: ManualResizeObserver[] = [];
      private readonly targets = new Set<Element>();
      constructor(private readonly callback: ResizeObserverCallback) {
        ManualResizeObserver.instances.push(this);
      }
      observe(target: Element): void {
        this.targets.add(target);
      }
      unobserve(target: Element): void {
        this.targets.delete(target);
      }
      disconnect(): void {
        this.targets.clear();
      }
      takeRecords(): ResizeObserverEntry[] {
        return [];
      }
      trigger(target: Element): void {
        if (!this.targets.has(target)) return;
        this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
    }
    vi.stubGlobal("ResizeObserver", ManualResizeObserver);
    offsetWidthSpy.mockReturnValue(480);
    offsetHeightSpy.mockReturnValue(200);
    docs.set("a", makeDoc("", [
      lessonCard("c1", "卡一", { x: 480, y: 0, height: 200, check: "为什么？" }),
      lessonCard("c2", "卡二", { x: 480, y: 248, height: 200 }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡二");
    await waitFor(() => expect(patchCalls).toHaveLength(0));
    const c1Slot = container.querySelector<HTMLElement>('[data-node-slot="c1"]')!;
    const c2Slot = container.querySelector<HTMLElement>('[data-node-slot="c2"]')!;
    expect(c2Slot.style.top).toBe("248px");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkWriteAnswer }));
    const before = patchCalls.length;
    offsetHeightSpy.mockReturnValue(320);
    act(() => {
      for (const observer of ManualResizeObserver.instances) observer.trigger(c1Slot);
    });
    await waitFor(() => expect(c2Slot.style.top).toBe("368px"));
    expect(patchCalls).toHaveLength(before);
    offsetHeightSpy.mockReturnValue(200);
    act(() => {
      for (const observer of ManualResizeObserver.instances) observer.trigger(c1Slot);
    });
    await waitFor(() => expect(c2Slot.style.top).toBe("248px"));
    expect(patchCalls).toHaveLength(before);
  });

  it("答题结果留下来才把高度和推卡写回文件", async () => {
    class ManualResizeObserver {
      static instances: ManualResizeObserver[] = [];
      private readonly targets = new Set<Element>();
      constructor(private readonly callback: ResizeObserverCallback) {
        ManualResizeObserver.instances.push(this);
      }
      observe(target: Element): void {
        this.targets.add(target);
      }
      unobserve(target: Element): void {
        this.targets.delete(target);
      }
      disconnect(): void {
        this.targets.clear();
      }
      takeRecords(): ResizeObserverEntry[] {
        return [];
      }
      trigger(target: Element): void {
        if (!this.targets.has(target)) return;
        this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
    }
    vi.stubGlobal("ResizeObserver", ManualResizeObserver);
    offsetWidthSpy.mockReturnValue(480);
    offsetHeightSpy.mockReturnValue(100);
    docs.set("a", makeDoc("", [
      lessonCard("c1", "卡一", { x: 480, y: 0, height: 100, check: "为什么？" }),
      lessonCard("c2", "卡二", { x: 480, y: 150, height: 100 }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡二");
    const c1Slot = container.querySelector<HTMLElement>('[data-node-slot="c1"]')!;
    const c2Slot = container.querySelector<HTMLElement>('[data-node-slot="c2"]')!;
    await waitFor(() => expect(c2Slot.style.top).toBe("150px"));
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkWriteAnswer }));
    offsetHeightSpy.mockReturnValue(200);
    act(() => {
      for (const observer of ManualResizeObserver.instances) observer.trigger(c1Slot);
    });
    await waitFor(() => expect(c2Slot.style.top).toBe("250px"));
    expect(patchCalls.some((call) => call.patch.setNodes?.some((node) => node.id === "c1" && node.height === 200))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkCollapse }));
    offsetHeightSpy.mockReturnValue(100);
    act(() => {
      for (const observer of ManualResizeObserver.instances) observer.trigger(c1Slot);
    });
    await waitFor(() => expect(c2Slot.style.top).toBe("150px"));
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkWriteAnswer }));
    offsetHeightSpy.mockReturnValue(200);
    act(() => {
      for (const observer of ManualResizeObserver.instances) observer.trigger(c1Slot);
    });
    await waitFor(() => expect(c2Slot.style.top).toBe("250px"));
    fireEvent.change(screen.getByPlaceholderText(canvasStrings.thinkAnswerPlaceholder), {
      target: { value: "因为定义。" },
    });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkCheck }));
    const request = gradeCalls()[0]!;
    docs.set("a", makeDoc("", [
      lessonCard("c1", "卡一", {
        x: 480,
        y: 0,
        height: 100,
        check: "为什么？",
        tries: [{ answer: "因为定义。", verdict: "wrong", text: "再想想。", at: NOW }],
      }),
      lessonCard("c2", "卡二", { x: 480, y: 150, height: 100 }),
    ]));
    replyGrade(String(request.requestId), { ok: true, verdict: "wrong", text: "再想想。" });
    await waitFor(() =>
      expect(patchCalls.some((call) =>
        call.patch.setNodes?.some((node) => node.id === "c1" && node.height === 200) &&
        call.patch.setNodes?.some((node) => node.id === "c2" && node.y === 250),
      )).toBe(true),
    );
  });

  it("点写答案和出结果后把答题那一块上下移进可见区，底部留出 16", async () => {
    class ManualResizeObserver {
      static instances: ManualResizeObserver[] = [];
      private readonly targets = new Set<Element>();
      constructor(private readonly callback: ResizeObserverCallback) {
        ManualResizeObserver.instances.push(this);
      }
      observe(target: Element): void {
        this.targets.add(target);
      }
      unobserve(target: Element): void {
        this.targets.delete(target);
      }
      disconnect(): void {
        this.targets.clear();
      }
      takeRecords(): ResizeObserverEntry[] {
        return [];
      }
      trigger(target: Element): void {
        if (!this.targets.has(target)) return;
        this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
    }
    vi.stubGlobal("ResizeObserver", ManualResizeObserver);
    offsetWidthSpy.mockReturnValue(480);
    docs.set("a", makeDoc("", [lessonCard("c1", "卡一", { x: 480, y: 0, height: 200, check: "为什么？" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    const slot = container.querySelector<HTMLElement>('[data-node-slot="c1"]')!;
    const question = slot.querySelector<HTMLElement>(".bear-lesson-check-q")!;
    const grade = slot.querySelector<HTMLElement>(".bear-grade")!;
    const makeRect = (top: number, height: number): DOMRect =>
      ({
        left: 480,
        top,
        right: 880,
        bottom: top + height,
        width: 400,
        height,
        x: 480,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;
    const questionSpy = vi.spyOn(question, "getBoundingClientRect").mockReturnValue(makeRect(520, 20));
    const gradeSpy = vi.spyOn(grade, "getBoundingClientRect").mockReturnValue(makeRect(540, 80));
    let gradeHeight = 80;
    vi.spyOn(grade, "offsetHeight", "get").mockImplementation(() => gradeHeight);
    expect(savedView("a").y).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkWriteAnswer }));
    gradeHeight = 120;
    act(() => {
      for (const observer of ManualResizeObserver.instances) observer.trigger(grade);
    });
    await waitFor(() => expect(savedView("a").y).toBe(-52));
    await waitFor(() =>
      expect(container.querySelector<HTMLElement>(".bear-canvas-world")?.style.transform).toContain("-52px"),
    );
    expect(savedView("a").x).toBe(0);
    gradeHeight = 160;
    const settledY = savedView("a").y;
    questionSpy.mockReturnValue(makeRect(520 + settledY, 20));
    gradeSpy.mockReturnValue(makeRect(540 + settledY, 160));
    fireEvent.change(screen.getByPlaceholderText(canvasStrings.thinkAnswerPlaceholder), {
      target: { value: "因为定义。" },
    });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkCheck }));
    replyGrade(String(gradeCalls()[0]!.requestId), { ok: true, verdict: "wrong", text: "再想想。" });
    await waitFor(() =>
      expect(container.querySelector(".bear-grade-result")?.getAttribute("data-verdict")).toBe("wrong"),
    );
    act(() => {
      for (const observer of ManualResizeObserver.instances) observer.trigger(grade);
    });
    await waitFor(() => expect(savedView("a").y).toBe(-132));
    expect(savedView("a").x).toBe(0);
  });

  it("回答卡按估高写入后量出更高，会把同列的笔记和链接一起往下推", async () => {
    offsetWidthSpy.mockReturnValue(340);
    offsetHeightSpy.mockReturnValue(200);
    docs.set("a", makeDoc("", [
      lessonCard("c1", "卡一", { x: 0, y: 0, height: 200 }),
      answerCard("a1", { x: 528, y: 0, height: 100 }),
      node("n1", { x: 528, y: 150, width: 340, height: 80, text: "笔记", xuegen: { kind: "note" } }),
      node("l1", {
        x: 528,
        y: 250,
        width: 340,
        height: 80,
        type: "link",
        url: "https://example.com",
        text: "链接",
        xuegen: { kind: "note" },
      }),
    ]));
    const { container } = renderPage("a");
    await screen.findByText("回答标题");
    await waitFor(() => expect(container.querySelector<HTMLElement>('[data-node-slot="l1"]')?.style.top).toBe("350px"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(patchCalls).toHaveLength(0);
    fireEvent.doubleClick(container.querySelector(".bear-canvas")!, { clientX: 100, clientY: 400 });
    await waitFor(() => expect(patchCalls.length).toBeGreaterThanOrEqual(2));
    expect(patchCalls.some((call) =>
      call.patch.setNodes?.some((entry) => entry.id === "a1" && entry.height === 200) &&
      call.patch.setNodes?.some((entry) => entry.id === "n1" && entry.y === 250) &&
      call.patch.setNodes?.some((entry) => entry.id === "l1" && entry.y === 350),
    )).toBe(true);
    expect(container.querySelector<HTMLElement>('[data-node-slot="n1"]')?.style.top).toBe("250px");
    expect(container.querySelector<HTMLElement>('[data-node-slot="l1"]')?.style.top).toBe("350px");
  });

  it("提交答题时把这张讲解卡记为正在学的那张", async () => {
    docs.set("a", makeDoc("", [
      lessonCard("c1", "卡一", { check: "为什么？" }),
      lessonCard("c2", "卡二"),
    ]));
    window.localStorage.setItem(learningCardKey("a"), "c2");
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkWriteAnswer }));
    fireEvent.change(screen.getByPlaceholderText(canvasStrings.thinkAnswerPlaceholder), {
      target: { value: "因为定义。" },
    });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkCheck }));
    expect(window.localStorage.getItem(learningCardKey("a"))).toBe("c1");
    openAsk(container);
    expect(container.querySelector(".bear-canvas-ask-ctx-text")?.textContent).toBe(
      canvasStrings.askContext("卡一"),
    );
  });

  it("记成笔记按同一规则把下面的卡往下推，撤销把推开的卡一起放回", async () => {
    docs.set("a", makeDoc("", [
      lessonCard("c1", "卡一", { x: 100, y: 100, height: 80, paragraphs: ["第一句讲清楚。"] }),
      answerCard("a1", { x: 628, y: 100, height: 80 }),
      node("n1", { x: 628, y: 250, width: 340, height: 80, text: "下面的笔记", xuegen: { kind: "note" } }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    mockRangeRect({ left: 120, top: 80, width: 60, height: 20 });
    const paragraph = container.querySelector('[data-node-slot="c1"] .bear-lesson-p')!;
    selectText(paragraph, 0, 4);
    dispatchSelectionChange();
    realClick(screen.getByRole("button", { name: canvasStrings.selectionNote }));
    await waitFor(() => expect(patchCalls.some((call) => (call.patch.addNodes ?? []).length === 1)).toBe(true));
    const added = patchCalls.find((call) => (call.patch.addNodes ?? []).length === 1)!;
    const note = added.patch.addNodes?.[0];
    expect(note).toMatchObject({ x: 628, y: 212, width: 340, height: 80 });
    expect(added.patch.setNodes).toContainEqual({ id: "n1", y: 362 });
    expect(await screen.findByText(canvasStrings.noteAdded)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(docs.get("a")?.nodes.some((entry) => entry.id === note?.id)).toBe(false));
    expect(docs.get("a")?.nodes.find((entry) => entry.id === "n1")?.y).toBe(250);
  });

  it("回到按钮与选中卡片的工具条重叠时下移一行，工具条不显示时回到原位", async () => {
    docs.set("a", makeDoc("", [
      lessonCard("c1", "在学卡", { x: 2000, y: 0 }),
      lessonCard("c2", "选中卡", { x: 300, y: 0 }),
      lessonCard("c3", "另一张", { x: 50, y: 100 }),
    ]));
    window.localStorage.setItem(learningCardKey("a"), "c1");
    setView("a", { x: 0, y: 0, scale: 1 });
    const makeRect = (left: number, top: number, width: number, height: number): DOMRect =>
      ({
        left,
        top,
        right: left + width,
        bottom: top + height,
        width,
        height,
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;
    let toolRect = makeRect(320, 10, 200, 40);
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ): DOMRect {
      if (this.classList.contains("bear-canvas-back")) return makeRect(300, 12, 200, 32);
      if (this.classList.contains("bear-canvas-node-tool")) return toolRect;
      if (this.classList.contains("bear-canvas")) return makeRect(0, 0, 800, 600);
      return originalRect.call(this);
    });
    const { container } = renderPage("a");
    await screen.findByText("在学卡");
    fireEvent.click(container.querySelector('[data-node-slot="c2"] .bear-node-head')!);
    await waitFor(() =>
      expect(container.querySelector<HTMLElement>(".bear-canvas-back")?.style.top).toBe("58px"),
    );
    expect(container.querySelector(".bear-canvas-back")?.hasAttribute("data-drop")).toBe(false);
    toolRect = makeRect(320, 22, 200, 34);
    fireEvent.click(container.querySelector('[data-node-slot="c3"] .bear-node-head')!);
    await waitFor(() =>
      expect(container.querySelector<HTMLElement>(".bear-canvas-back")?.style.top).toBe("64px"),
    );
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    await waitFor(() => {
      expect(container.querySelector(".bear-canvas-node-tool")).toBeNull();
      expect(container.querySelector<HTMLElement>(".bear-canvas-back")?.style.top).toBe("");
    });
    toolRect = makeRect(10, 500, 200, 40);
    fireEvent.click(container.querySelector('[data-node-slot="c3"] .bear-node-head')!);
    await waitFor(() =>
      expect(container.querySelector<HTMLElement>(".bear-canvas-back")?.style.top).toBe(""),
    );
  });

  it("底部提示 8 秒后消失，那张卡进入可见区也立刻消失", async () => {
    docs.set("a", makeDoc("", [
      lessonCard("c1", "卡一", { x: 480, y: 0 }),
      node("r1", { x: 1000, y: 0, width: 340, height: 80, text: "右边卡" }),
    ]));
    setView("a", { x: -500, y: 0, scale: 1 });
    const first = renderPage("a");
    await screen.findByText("卡一");
    fireEvent.click(first.container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    openAsk(first.container);
    fireEvent.change(screen.getByPlaceholderText(canvasStrings.askPlaceholder), { target: { value: "问一句" } });
    fireEvent.keyDown(screen.getByPlaceholderText(canvasStrings.askPlaceholder), { key: "Enter" });
    const request = (await waitCall(askCalls, 1))!;
    const canvas = first.container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 81, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(canvas, { pointerId: 81, clientX: 160, clientY: 140 });
    fireEvent.pointerUp(canvas, { pointerId: 81, clientX: 160, clientY: 140 });
    vi.useFakeTimers();
    docs.set("a", makeDoc("", [
      lessonCard("c1", "卡一", { x: 480, y: 0 }),
      answerCard("a1", { x: 1008, y: 0 }),
    ]));
    replyAsk(String(request.requestId), { ok: true, nodeId: "a1" });
    await act(async () => {
      for (let index = 0; index < 12; index += 1) await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: canvasStrings.askReady })).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(screen.queryByRole("button", { name: canvasStrings.askReady })).toBeNull();
    first.unmount();
    vi.useRealTimers();

    docs.set("b", makeDoc("", [
      lessonCard("c1", "卡一", { x: 480, y: 0 }),
      node("r1", { x: 1000, y: 0, width: 340, height: 80, text: "右边卡" }),
    ]));
    setView("b", { x: -500, y: 0, scale: 1 });
    const second = renderPage("b");
    await screen.findByText("卡一");
    fireEvent.click(second.container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    openAsk(second.container);
    fireEvent.change(screen.getByPlaceholderText(canvasStrings.askPlaceholder), { target: { value: "再问一句" } });
    fireEvent.keyDown(screen.getByPlaceholderText(canvasStrings.askPlaceholder), { key: "Enter" });
    const secondRequest = (await waitCall(askCalls, 2))!;
    const secondCanvas = second.container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(secondCanvas, { button: 0, pointerId: 82, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(secondCanvas, { pointerId: 82, clientX: 160, clientY: 140 });
    fireEvent.pointerUp(secondCanvas, { pointerId: 82, clientX: 160, clientY: 140 });
    docs.set("b", makeDoc("", [
      lessonCard("c1", "卡一", { x: 480, y: 0 }),
      answerCard("a1", { x: 1008, y: 0 }),
    ]));
    replyAsk(String(secondRequest.requestId), { ok: true, nodeId: "a1" });
    expect(await screen.findByRole("button", { name: canvasStrings.askReady })).toBeTruthy();
    fireEvent.wheel(secondCanvas, { deltaX: 100, deltaY: 0 });
    await waitFor(() => expect(screen.queryByRole("button", { name: canvasStrings.askReady })).toBeNull());
  });
});

describe("CanvasPage 学根自己连线", () => {
  function card(id: string, title: string, over: Partial<CanvasDocNode> = {}, n = 1): CanvasDocNode {
    return node(id, {
      x: over.x ?? 0,
      y: over.y ?? 0,
      width: over.width ?? 480,
      height: over.height ?? 200,
      text: `## ${title}`,
      xuegen: {
        kind: "card",
        card: { n, total: n, title, covers: [], paragraphs: ["正文"], terms: [] },
        summary: "小结",
        source: { material: "m1", section: "s3", title: "Ch2" },
        at: NOW,
      },
      ...over,
    });
  }

  function answerCard(id: string, title: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
    return node(id, {
      x: over.x ?? 600,
      y: over.y ?? 0,
      width: over.width ?? 340,
      height: over.height ?? 200,
      text: `## ${title}`,
      xuegen: {
        kind: "answer",
        answer: { question: "为什么？", title, paragraphs: ["回答正文。"] },
        summary: "小结",
        source: { node: "c1" },
        at: NOW,
      },
      ...over,
    });
  }

  function aiEdge(
    id: string,
    fromNode: string,
    toNode: string,
    over: Partial<CanvasDoc["edges"][number]> = {},
  ): CanvasDoc["edges"][number] {
    return {
      id,
      fromNode,
      toNode,
      label: "新线",
      color: "6",
      xuegen: { by: "ai", why: "**两边** 都在讲生成与使用分开。", at: "2026-12-22T10:00:00.000Z" },
      ...over,
    };
  }

  function linkCalls(): Array<Record<string, unknown>> {
    return clientMock.send.mock.calls
      .map((call) => call[0] as Record<string, unknown>)
      .filter((message) => message?.type === "canvas-link");
  }

  function replyLink(
    requestId: string,
    reply: { ok: true; edgeId: string | null } | { ok: false; error: string },
  ): void {
    act(() => {
      for (const listener of [...clientMock.listeners]) {
        listener({ type: "canvas-link-reply", requestId, ...reply });
      }
    });
  }

  function replyAsk(
    requestId: string,
    reply: { ok: true; nodeId: string } | { ok: false; error: string },
  ): void {
    act(() => {
      for (const listener of [...clientMock.listeners]) {
        listener({ type: "canvas-ask-reply", requestId, ...reply });
      }
    });
  }

  function replyTeach(
    requestId: string,
    reply: { ok: true; nodeId?: string; done: boolean } | { ok: false; error: string },
  ): void {
    act(() => {
      for (const listener of [...clientMock.listeners]) {
        listener({ type: "canvas-teach-reply", requestId, ...reply });
      }
    });
  }

  function setView(id: string, view: { x: number; y: number; scale: number }): void {
    window.localStorage.setItem(`xuegen.canvas.view.${id}`, JSON.stringify(view));
  }

  function savedView(id: string): { x: number; y: number; scale: number } {
    return JSON.parse(window.localStorage.getItem(`xuegen.canvas.view.${id}`) ?? "null") as {
      x: number;
      y: number;
      scale: number;
    };
  }

  function teachMaterial(): CanvasDocNode {
    return materialNode("m1", {
      sections: [{ id: "s3", level: 1, title: "Ch2", from: 20, to: 40 }],
      teach: {
        s3: {
          status: "teaching",
          plan: [{ title: "A" }, { title: "B" }, { title: "C" }],
          cards: ["c1"],
        },
      },
    });
  }

  it("讲课成功后先 prepare 再 link", async () => {
    docs.set("a", makeDoc("", [teachMaterial(), card("c1", "卡1")]));
    const { container } = renderPage("a");
    await screen.findByText("卡1");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.teachNext }));
    const next = await waitSend("canvas-teach", (message) => message.action === "next");
    docs.set("a", makeDoc("", [
      materialNode("m1", {
        sections: [{ id: "s3", level: 1, title: "Ch2", from: 20, to: 40 }],
        teach: {
          s3: {
            status: "teaching",
            plan: [{ title: "A" }, { title: "B" }, { title: "C" }],
            cards: ["c1", "c2"],
          },
        },
      }),
      card("c1", "卡1"),
      card("c2", "卡2", { y: 400 }),
    ]));
    replyTeach(String(next?.requestId), { ok: true, nodeId: "c2", done: false });
    await screen.findByText("卡2");
    await waitFor(() => expect(linkCalls()).toHaveLength(1));
    const types = clientMock.send.mock.calls
      .map((call) => (call[0] as Record<string, unknown>).type as string)
      .filter((type) => type === "canvas-teach" || type === "canvas-link");
    const prepareIndex = clientMock.send.mock.calls.findIndex(
      (call) => (call[0] as Record<string, unknown>).type === "canvas-teach" && (call[0] as Record<string, unknown>).action === "prepare",
    );
    const linkIndex = clientMock.send.mock.calls.findIndex(
      (call) => (call[0] as Record<string, unknown>).type === "canvas-link",
    );
    expect(prepareIndex).toBeGreaterThan(-1);
    expect(linkIndex).toBeGreaterThan(prepareIndex);
    expect((await waitCall(linkCalls, 1))).toMatchObject({ canvasId: "a", nodeId: "c2" });
    expect(types.length).toBeGreaterThanOrEqual(3);
    expect(container.querySelector('[data-node-slot="c2"]')).not.toBeNull();
  });

  it("提问成功后 link", async () => {
    docs.set("a", makeDoc("", [card("c1", "卡1")]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡1");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    openAsk(container);
    const area = screen.getByPlaceholderText(canvasStrings.askPlaceholder);
    fireEvent.change(area, { target: { value: "问一句" } });
    fireEvent.keyDown(area, { key: "Enter" });
    const ask = await waitSend("canvas-ask");
    docs.set("a", makeDoc("", [card("c1", "卡1"), answerCard("a1", "回答")]));
    replyAsk(String(ask?.requestId), { ok: true, nodeId: "a1" });
    await waitFor(() => expect(linkCalls()).toHaveLength(1));
    expect((await waitCall(linkCalls, 1))).toMatchObject({ canvasId: "a", nodeId: "a1" });
  });

  it("回复 null 不重读画布", async () => {
    docs.set("a", makeDoc("", [card("c1", "卡1"), card("c2", "卡2")]));
    setView("a", { x: 0, y: 0, scale: 1 });
    renderPage("a");
    await screen.findByText("卡1");
    const reads = (): number =>
      clientMock.data.mock.calls.filter((call) => (call[0] as Record<string, unknown>).kind === "canvas.read").length;
    const before = reads();
    startLink({ canvasId: "a", nodeId: "c1" });
    const request = (await waitCall(linkCalls, 1))!;
    replyLink(String(request.requestId), { ok: true, edgeId: null });
    await act(async () => {
      await Promise.resolve();
    });
    expect(reads()).toBe(before);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("新线出现时线和标签和卡片小标淡入一次，不挪视野不弹提示不改选中，重开不再播", async () => {
    docs.set("a", makeDoc("", [card("c1", "旧卡"), answerCard("a1", "新卡")]));
    setView("a", { x: 10, y: 20, scale: 1 });
    const first = renderPage("a");
    await screen.findByText("旧卡");
    const beforeView = savedView("a");
    startLink({ canvasId: "a", nodeId: "a1" });
    const request = (await waitCall(linkCalls, 1))!;
    docs.set("a", makeDoc("", [
      card("c1", "旧卡"),
      answerCard("a1", "新卡"),
    ], [aiEdge("e1", "c1", "a1", { label: "新线" })]));
    replyLink(String(request.requestId), { ok: true, edgeId: "e1" });
    await waitFor(() => expect(first.container.querySelector(".bear-canvas-edge[data-ai]")).not.toBeNull());
    expect(first.container.querySelector(".bear-canvas-edge[data-ai]")?.hasAttribute("data-fresh")).toBe(true);
    const tag = first.container.querySelector<HTMLElement>(".bear-canvas-ai-tag")!;
    expect(tag.hasAttribute("data-fresh")).toBe(true);
    const badges = first.container.querySelectorAll<HTMLElement>(".bear-card-link");
    expect(badges.length).toBe(2);
    expect(Array.from(badges).every((badge) => badge.hasAttribute("data-fresh"))).toBe(true);
    expect(savedView("a")).toEqual(beforeView);
    expect(screen.queryByRole("status")).toBeNull();
    expect(first.container.querySelector(".bear-node[data-selected]")).toBeNull();
    expect(first.container.querySelector(".bear-canvas-why")).toBeNull();
    first.unmount();

    const second = renderPage("a");
    await screen.findByText("旧卡");
    await waitFor(() => expect(second.container.querySelector(".bear-canvas-edge[data-ai]")).not.toBeNull());
    expect(second.container.querySelector(".bear-canvas-edge[data-ai]")?.hasAttribute("data-fresh")).toBe(false);
    expect(second.container.querySelector(".bear-canvas-ai-tag")?.hasAttribute("data-fresh")).toBe(false);
    expect(second.container.querySelector(".bear-card-link")?.hasAttribute("data-fresh")).toBe(false);
  });

  it("ai 标签能点开理由小卡，用户标签还是普通文字", async () => {
    docs.set("a", makeDoc("", [
      card("c1", "旧卡"),
      card("c2", "新卡", { x: 600 }),
    ], [
      { id: "u1", fromNode: "c1", toNode: "c2", label: "我的线", xuegen: { by: "user" } },
      aiEdge("e1", "c1", "c2", { label: "反过来的流" }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("旧卡");
    const userTag = container.querySelector<HTMLElement>(".bear-canvas-edge-label");
    expect(userTag?.tagName).toBe("SPAN");
    expect(userTag?.textContent).toBe("我的线");
    const aiTag = screen.getByRole("button", { name: "学根连的线：反过来的流" });
    expect(aiTag.tagName).toBe("BUTTON");
    expect(aiTag.classList.contains("bear-canvas-ai-tag")).toBe(true);
    expect(aiTag.textContent).toContain("✦");
    expect(aiTag.querySelector("[aria-hidden='true']")?.textContent).toBe("✦");
    fireEvent.click(aiTag);
    const dialog = await screen.findByRole("dialog", { name: "为什么连这条线" });
    expect(dialog.classList.contains("bear-pop")).toBe(true);
    expect(dialog.classList.contains("bear-canvas-float")).toBe(true);
    expect(dialog.classList.contains("bear-canvas-why")).toBe(true);
    expect(dialog.querySelector("strong")?.textContent).toBe("两边");
    expect(screen.getByRole("button", { name: "去看《旧卡》" })).toBeTruthy();
    expect(container.querySelector(".bear-canvas-link-tool")).toBeNull();
  });

  it("卡片小标显示最新一条和等 n 条，两头都有", async () => {
    docs.set("a", makeDoc("", [
      card("old1", "旧一"),
      card("old2", "旧二", { x: 600 }),
      card("new", "新卡", { x: 1200 }),
    ], [
      aiEdge("e1", "old1", "new", {
        label: "旧线",
        xuegen: { by: "ai", why: "旧理由", at: "2026-12-22T09:00:00.000Z" },
      }),
      aiEdge("e2", "old2", "new", {
        label: "新线",
        xuegen: { by: "ai", why: "新理由", at: "2026-12-22T11:00:00.000Z" },
      }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("新卡");
    const newBadge = container.querySelector<HTMLElement>('[data-node-slot="new"] .bear-card-link')!;
    expect(newBadge.textContent).toContain("✦");
    expect(newBadge.textContent).toContain("新线");
    expect(newBadge.textContent).toContain("等 2 条");
    expect(newBadge.getAttribute("title")).toBe("和《旧二》有关");
    const old1Badge = container.querySelector<HTMLElement>('[data-node-slot="old1"] .bear-card-link')!;
    expect(old1Badge.textContent).toContain("旧线");
    expect(old1Badge.getAttribute("title")).toBe("和《新卡》有关");
    const old2Badge = container.querySelector<HTMLElement>('[data-node-slot="old2"] .bear-card-link')!;
    expect(old2Badge.textContent).toContain("新线");
    expect(old2Badge.getAttribute("title")).toBe("和《新卡》有关");
  });

  it("点小标从卡片对面看另一张，点标签从旧的那张看，按小标不拖卡不放大", async () => {
    docs.set("a", makeDoc("", [card("c1", "旧卡"), card("c2", "新卡", { x: 600 })], [
      aiEdge("e1", "c1", "c2"),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("旧卡");
    const badgeOld = container.querySelector<HTMLElement>('[data-node-slot="c1"] .bear-card-link')!;
    const viewBefore = savedView("a");
    patchCalls.length = 0;
    fireEvent.pointerDown(badgeOld, { button: 0, pointerId: 71, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(badgeOld, { pointerId: 71, clientX: 60, clientY: 60 });
    fireEvent.pointerUp(badgeOld, { pointerId: 71, clientX: 60, clientY: 60 });
    fireEvent.doubleClick(badgeOld);
    expect(patchCalls.filter((call) => (call.patch.setNodes ?? []).some((entry) => entry.id === "c1"))).toHaveLength(0);
    expect(savedView("a")).toEqual(viewBefore);
    fireEvent.click(badgeOld);
    expect(await screen.findByRole("button", { name: "去看《新卡》" })).toBeTruthy();
    fireEvent.keyDown(container.querySelector<HTMLElement>(".bear-canvas")!, { key: "Escape" });
    expect(container.querySelector(".bear-canvas-why")).toBeNull();

    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="c2"] .bear-card-link')!);
    expect(await screen.findByRole("button", { name: "去看《旧卡》" })).toBeTruthy();
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 72, clientX: 20, clientY: 20 });
    fireEvent.pointerUp(canvas, { button: 0, pointerId: 72, clientX: 20, clientY: 20 });
    expect(container.querySelector(".bear-canvas-why")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "学根连的线：新线" }));
    expect(await screen.findByRole("button", { name: "去看《旧卡》" })).toBeTruthy();
  });

  it("小标点开的理由小卡贴着小标走，平移缩放时不重新量布局", async () => {
    docs.set("a", makeDoc("", [card("c1", "旧卡", { x: 200, y: 200 }), card("c2", "新卡", { x: 1000, y: 200 })], [
      aiEdge("e1", "c1", "c2"),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("旧卡");
    const slot = container.querySelector<HTMLElement>('[data-node-slot="c1"]')!;
    const badge = slot.querySelector<HTMLElement>(".bear-card-link")!;
    const rect = (left: number, top: number, width: number, height: number): DOMRect =>
      ({
        left,
        top,
        right: left + width,
        bottom: top + height,
        width,
        height,
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;
    const slotSpy = vi.spyOn(slot, "getBoundingClientRect").mockReturnValue(rect(200, 200, 480, 200));
    const badgeSpy = vi
      .spyOn(badge, "getBoundingClientRect")
      .mockReturnValue(rect(450, 210, 60, 20));
    fireEvent.click(badge);
    const dialog = await screen.findByRole("dialog", { name: "为什么连这条线" });
    expect(dialog.style.left).toBe("350px");
    expect(dialog.style.top).toBe("326px");
    const measured = slotSpy.mock.calls.length + badgeSpy.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.zoomIn }));
    await waitFor(() => expect(dialog.style.left).toBe("372px"));
    expect(dialog.style.top).toBe("312px");
    expect(slotSpy.mock.calls.length + badgeSpy.mock.calls.length).toBe(measured);
  });

  it("去看把另一张挪进视野并选中，不改正在学，回到按钮还能带回来", async () => {
    docs.set("a", makeDoc("", [
      card("c1", "旧卡", { x: 0, y: 0 }),
      card("c2", "新卡", { x: 2000, y: 2000 }),
    ], [aiEdge("e1", "c1", "c2")]));
    window.localStorage.setItem(learningCardKey("a"), "c1");
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("旧卡");
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="c1"] .bear-card-link')!);
    fireEvent.click(await screen.findByRole("button", { name: "去看《新卡》" }));
    await waitFor(() => expect(savedView("a")).not.toEqual({ x: 0, y: 0, scale: 1 }));
    expect(window.localStorage.getItem(learningCardKey("a"))).toBe("c1");
    expect(container.querySelector(".bear-canvas-why")).toBeNull();
    expect(container.querySelector('[data-node-slot="c2"] .bear-node[data-selected]')).not.toBeNull();
    const back = await screen.findByRole("button", { name: canvasStrings.backTo("旧卡") });
    fireEvent.click(back);
    await waitFor(() => expect(container.querySelector('[data-node-slot="c1"] .bear-node[data-selected]')).not.toBeNull());
    expect(window.localStorage.getItem(learningCardKey("a"))).toBe("c1");
  });

  it("删掉这条线并撤销原样恢复，Delete 和 Backspace 走同一条路", async () => {
    const original = aiEdge("e1", "c1", "c2", {
      label: "新线",
      color: "6",
      xuegen: { by: "ai", why: "理由", at: "2026-12-22T10:00:00.000Z" },
    });
    docs.set("a", makeDoc("", [card("c1", "旧卡"), card("c2", "新卡", { x: 600 })], [original]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("旧卡");
    fireEvent.click(screen.getByRole("button", { name: "学根连的线：新线" }));
    fireEvent.click(await screen.findByRole("button", { name: "删掉这条线" }));
    await waitFor(() => expect(docs.get("a")?.edges).toHaveLength(0));
    expect(container.querySelector(".bear-canvas-why")).toBeNull();
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain("线删掉了");
    expect(toast.textContent).toContain(canvasStrings.undo);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(docs.get("a")?.edges).toEqual([original]));

    fireEvent.click(await screen.findByRole("button", { name: "学根连的线：新线" }));
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.keyDown(canvas, { key: "Delete" });
    await waitFor(() => expect(docs.get("a")?.edges).toHaveLength(0));
    expect((await screen.findByRole("status")).textContent).toContain("线删掉了");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(docs.get("a")?.edges).toEqual([original]));
    fireEvent.click(await screen.findByRole("button", { name: "学根连的线：新线" }));
    fireEvent.keyDown(canvas, { key: "Backspace" });
    await waitFor(() => expect(docs.get("a")?.edges).toHaveLength(0));
    expect((await screen.findByRole("status")).textContent).toContain("线删掉了");
  });

  it("没有 ai 线变化的卡不重渲染", async () => {
    docs.set("a", makeDoc("", [
      card("c1", "旧卡", {}, 1),
      card("c2", "新卡", { x: 600 }, 2),
      card("c3", "第三卡", { x: 1200 }, 3),
    ], [aiEdge("e1", "c1", "c2")]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("旧卡");
    let settled = -1;
    await waitFor(() => {
      const total = Object.values(cardRenders.byId).reduce((sum, count) => sum + count, 0);
      const stable = total === settled;
      settled = total;
      expect(stable).toBe(true);
    });
    cardRenders.byId = {};
    const head = container.querySelector<HTMLElement>('[data-node-slot="c2"] .bear-node-head')!;
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(head, { button: 0, pointerId: 81, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(head, { pointerId: 81, clientX: 30, clientY: 20 });
    fireEvent.pointerUp(canvas, { pointerId: 81, clientX: 30, clientY: 20 });
    await waitFor(() =>
      expect(patchCalls.some((call) => (call.patch.setNodes ?? []).some((entry) => entry.id === "c2"))).toBe(true),
    );
    expect(cardRenders.byId["c1"] ?? 0).toBe(0);
    expect(cardRenders.byId["c3"] ?? 0).toBe(0);
  });
});

describe("CanvasPage 学根找资料", () => {
  function lessonCard(
    id: string,
    title: string,
    over: { x?: number; y?: number; width?: number; height?: number } = {},
  ): CanvasDocNode {
    return node(id, {
      x: over.x ?? 480,
      y: over.y ?? 0,
      width: over.width ?? 480,
      height: over.height ?? 200,
      text: `## ${title}`,
      xuegen: {
        kind: "card",
        card: { n: 1, total: 1, title, paragraphs: ["正文第一句。"], terms: [] },
        summary: "小结内容",
        source: { material: "m1", section: "s3", title: "Ch2" },
        at: NOW,
      },
    });
  }

  function findCalls(): Array<Record<string, unknown>> {
    return clientMock.send.mock.calls
      .map((call) => call[0] as Record<string, unknown>)
      .filter((message) => message?.type === "canvas-find");
  }

  function replyFind(requestId: string, payload: Record<string, unknown>): void {
    act(() => {
      for (const listener of [...clientMock.listeners]) {
        listener({ type: "canvas-find-reply", requestId, ...payload });
      }
    });
  }

  function replyOk(requestId: string, items: unknown[] = [], over: Record<string, unknown> = {}): void {
    replyFind(requestId, { ok: true, direction: "article", note: "这个概念不难，找了几篇讲得清楚的文章", items, ...over });
  }

  function item(id: string, over: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      id,
      kind: "article",
      title: `文章 ${id}`,
      why: "讲得清楚",
      url: `https://example.com/${id}`,
      canAdd: true,
      ...over,
    };
  }

  function findSlot(container: HTMLElement): HTMLElement | null {
    return container.querySelector<HTMLElement>("[data-find-card]");
  }

  function setView(id: string, view: { x: number; y: number; scale: number }): void {
    window.localStorage.setItem(`xuegen.canvas.view.${id}`, JSON.stringify(view));
  }

  function savedView(id: string): { x: number; y: number; scale: number } {
    return JSON.parse(window.localStorage.getItem(`xuegen.canvas.view.${id}`) ?? "null") as {
      x: number;
      y: number;
      scale: number;
    };
  }

  function toolbarFind(container: HTMLElement): HTMLElement {
    const tool = container.querySelector<HTMLElement>(".bear-canvas-node-tool");
    if (tool === null) throw new Error("no node tool");
    return within(tool).getByRole("button", { name: findStrings.action });
  }

  function askFind(container: HTMLElement): HTMLButtonElement {
    const box = container.querySelector<HTMLElement>(".bear-canvas-ask");
    if (box === null) throw new Error("no ask box");
    return within(box).getByRole("button", { name: findStrings.action }) as HTMLButtonElement;
  }

  it("选中卡的工具条在删除前面有找资料，点了发请求并出临时小卡", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包")]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    const tool = container.querySelector<HTMLElement>(".bear-canvas-node-tool")!;
    const buttons = [...tool.querySelectorAll("button")].map((button) => button.textContent ?? "");
    const findIndex = buttons.indexOf(findStrings.action);
    const removeIndex = buttons.indexOf(canvasStrings.remove);
    expect(findIndex).toBeGreaterThan(-1);
    expect(removeIndex).toBeGreaterThan(findIndex);
    const patchesBefore = patchCalls.length;
    fireEvent.click(within(tool).getByRole("button", { name: findStrings.action }));
    await waitFor(() => expect(findCalls()).toHaveLength(1));
    expect((await waitCall(findCalls, 1))).toMatchObject({
      type: "canvas-find",
      canvasId: "a",
      nodeId: "c1",
      text: "",
      prefer: "auto",
      exclude: [],
    });
    const slot = findSlot(container)!;
    expect(slot.classList.contains("bear-canvas-slot")).toBe(true);
    expect(slot.style.left).toBe("984px");
    expect(slot.style.top).toBe("0px");
    expect(slot.style.width).toBe("360px");
    expect(slot.textContent).toContain(findStrings.header);
    expect(slot.textContent).toContain(findStrings.forCard("闭包"));
    expect(slot.querySelector('[role="status"]')?.textContent).toContain(findStrings.searching);
    expect(screen.getByRole("button", { name: findStrings.stop })).toBeTruthy();
    expect(docs.get("a")?.nodes).toHaveLength(1);
    for (const call of patchCalls.slice(patchesBefore)) {
      expect(call.patch.addNodes).toBeUndefined();
      expect(call.patch.removeNodes).toBeUndefined();
    }
  });

  it("同一张卡再点找资料还是同一张小卡，不重新找", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包")]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.click(toolbarFind(container));
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [item("a1")]);
    await screen.findByText("文章 a1");
    fireEvent.click(toolbarFind(container));
    await waitFor(() => expect(findCalls()).toHaveLength(1));
    expect(container.querySelectorAll("[data-find-card]")).toHaveLength(1);
  });

  it("底部输入框发送键左边有找资料，有字才能点，点了用这句话和上下文卡去找并清空", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包")]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    openAsk(container);
    const area = screen.getByPlaceholderText(canvasStrings.askPlaceholder) as HTMLTextAreaElement;
    const button = askFind(container);
    expect(button.title).toBe(findStrings.actionHint);
    expect(button.disabled).toBe(true);
    fireEvent.change(area, { target: { value: "找点好懂的" } });
    expect(button.disabled).toBe(false);
    expect(window.localStorage.getItem(askDraftKey("a"))).toBe("找点好懂的");
    fireEvent.click(button);
    await waitFor(() => expect(findCalls()).toHaveLength(1));
    expect((await waitCall(findCalls, 1))).toMatchObject({
      type: "canvas-find",
      canvasId: "a",
      nodeId: "c1",
      text: "找点好懂的",
      prefer: "auto",
    });
    expect(container.querySelector(".bear-canvas-ask")?.hasAttribute("data-folded")).toBe(true);
    expect(window.localStorage.getItem(askDraftKey("a"))).toBeNull();
    expect(findSlot(container)?.textContent).toContain(findStrings.forText("找点好懂的"));

    openAsk(container);
    const secondArea = screen.getByPlaceholderText(canvasStrings.askPlaceholder) as HTMLTextAreaElement;
    fireEvent.change(secondArea, { target: { value: "按整张画布找" } });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.askDropContext }));
    fireEvent.click(askFind(container));
    expect((await waitCall(findCalls, 2))).toMatchObject({ nodeId: null, text: "按整张画布找" });
    openAsk(container);
    const thirdArea = screen.getByPlaceholderText(canvasStrings.askPlaceholder) as HTMLTextAreaElement;
    fireEvent.change(thirdArea, { target: { value: "还是提问" } });
    fireEvent.keyDown(thirdArea, { key: "Enter" });
    expect(
      clientMock.send.mock.calls.filter((call) => (call[0] as Record<string, unknown>).type === "canvas-ask"),
    ).toHaveLength(1);
  });

  it("有结果：note、每份的标题链接、小字、why 和按钮，再找几份接在下面，满了不显示", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包")]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.click(toolbarFind(container));
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [
      item("a1", {
        kind: "article",
        site: "某站",
        byline: "作者",
        year: 2024,
        minutes: 12,
        why: "从生活例子讲起",
      }),
      item("a2", { kind: "discussion", canAdd: false, url: "https://example.com/discuss" }),
      item("a3", { kind: "own", canAdd: false, nodeId: "n1", url: "https://example.com/own" }),
    ]);
    const slot = findSlot(container)!;
    expect(slot.textContent).toContain("这个概念不难，找了几篇讲得清楚的文章");
    expect(slot.textContent).toContain("文章 · 某站 · 作者 · 2024 · 约 12 分钟");
    expect(slot.textContent).toContain("从生活例子讲起");
    const titleLink = within(slot).getByRole("link", { name: "文章 a1" }) as HTMLAnchorElement;
    expect(titleLink.href).toBe("https://example.com/a1");
    expect(titleLink.target).toBe("_blank");
    expect(titleLink.rel).toContain("noreferrer");
    expect(within(slot).getByRole("button", { name: findStrings.add })).toBeTruthy();
    expect(within(slot).getByRole("link", { name: findStrings.openLook })).toBeTruthy();
    expect(within(slot).getByRole("button", { name: findStrings.goSee })).toBeTruthy();
    expect(slot.querySelector(".bear-find-title .bear-find-star")?.textContent).toBe("✦");
    expect(slot.querySelector(".bear-find-title")?.textContent).toBe(findStrings.header);
    const metaParts = [...slot.querySelectorAll(".bear-find-meta-part")].map((node) => node.textContent);
    expect(metaParts.slice(0, 5)).toEqual(["文章", " · 某站", " · 作者", " · 2024", " · 约 12 分钟"]);
    fireEvent.click(within(slot).getByRole("button", { name: findStrings.more }));
    await waitFor(() => expect(findCalls()).toHaveLength(2));
    expect((await waitCall(findCalls, 2))).toMatchObject({
      text: "",
      prefer: "article",
      exclude: [
        "a1",
        "https://example.com/a1",
        "a2",
        "https://example.com/discuss",
        "a3",
        "https://example.com/own",
        "n1",
      ],
    });
    replyOk((await waitCall(findCalls, 2))!.requestId as string, [item("a4"), item("a5"), item("a6")]);
    await waitFor(() => expect(slot.textContent).toContain("文章 a6"));
    fireEvent.click(within(slot).getByRole("button", { name: findStrings.more }));
    replyOk((await waitCall(findCalls, 3))!.requestId as string, [item("a7"), item("a8"), item("a9"), item("a10")]);
    await waitFor(() => expect(slot.textContent).toContain("文章 a9"));
    expect(slot.textContent).not.toContain("文章 a10");
    expect(within(slot).queryByRole("button", { name: findStrings.more })).toBeNull();
  });

  it("换成论文和书用新的替换旧的，换成好懂的文章换回来，都不要收起", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包")]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.click(toolbarFind(container));
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [item("a1")], { direction: "article" });
    await screen.findByText("文章 a1");
    const slot = findSlot(container)!;
    fireEvent.click(within(slot).getByRole("button", { name: findStrings.toPaper }));
    expect((await waitCall(findCalls, 2))).toMatchObject({ prefer: "paper", exclude: [] });
    replyOk((await waitCall(findCalls, 2))!.requestId as string, [item("p1", { kind: "paper" })], { direction: "paper" });
    await waitFor(() => expect(slot.textContent).toContain("文章 p1"));
    expect(slot.textContent).not.toContain("文章 a1");
    fireEvent.click(within(slot).getByRole("button", { name: findStrings.toArticle }));
    expect((await waitCall(findCalls, 3))).toMatchObject({ prefer: "article", exclude: [] });
    replyOk((await waitCall(findCalls, 3))!.requestId as string, [item("a2")], { direction: "article" });
    await waitFor(() => expect(slot.textContent).toContain("文章 a2"));
    fireEvent.click(within(slot).getByRole("button", { name: findStrings.dismissAll }));
    expect(findSlot(container)).toBeNull();
  });

  it("在找时点停小卡收掉，晚到的结果丢掉", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包")]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.click(toolbarFind(container));
    const requestId = (await waitCall(findCalls, 1))!.requestId as string;
    fireEvent.click(screen.getByRole("button", { name: findStrings.stop }));
    expect(findSlot(container)).toBeNull();
    replyOk(requestId, [item("a1")]);
    await act(async () => {
      await Promise.resolve();
    });
    expect(findSlot(container)).toBeNull();
  });

  it("没找到、没密钥、没接上、失败各有对应文字和按钮", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包"), lessonCard("c2", "第二张", { x: 100 })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const openKeys = vi.fn();
    const { container } = render(
      <ShellNavContext.Provider
        value={{ openSubject: vi.fn(), openChat: vi.fn(), openKeys }}
      >
        <CanvasPage {...canvasProps("a")} />
      </ShellNavContext.Provider>,
    );
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.click(toolbarFind(container));
    replyOk((await waitCall(findCalls, 1))!.requestId as string, []);
    const slot = findSlot(container)!;
    expect(slot.textContent).toContain(findStrings.empty);
    fireEvent.click(within(slot).getByRole("button", { name: findStrings.pasteUrl }));
    expect(await screen.findByRole("dialog", { name: canvasStrings.urlDialogTitle })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.close }));
    fireEvent.click(within(slot).getByRole("button", { name: findStrings.collapse }));
    expect(findSlot(container)).toBeNull();

    fireEvent.click(container.querySelector('[data-node-slot="c2"] .bear-node-head')!);
    fireEvent.click(toolbarFind(container));
    replyFind((await waitCall(findCalls, 2))!.requestId as string, { ok: false, code: "no-key", error: "没有密钥" });
    const noKey = findSlot(container)!;
    expect(noKey.textContent).toContain(findStrings.noKey);
    fireEvent.click(within(noKey).getByRole("button", { name: findStrings.goKeys }));
    expect(openKeys).toHaveBeenCalledTimes(1);
    expect(openKeys).toHaveBeenCalledWith({ kind: "exa" });
    fireEvent.click(within(noKey).getByRole("button", { name: findStrings.collapse }));
    expect(findSlot(container)).toBeNull();

    fireEvent.click(container.querySelector('[data-node-slot="c2"] .bear-node-head')!);
    fireEvent.click(toolbarFind(container));
    replyFind((await waitCall(findCalls, 3))!.requestId as string, { ok: false, code: "not-ready", error: "还没接上" });
    const notReady = findSlot(container)!;
    expect(notReady.textContent).toContain(findStrings.notReady);
    fireEvent.click(within(notReady).getByRole("button", { name: findStrings.collapse }));
    expect(findSlot(container)).toBeNull();

    fireEvent.click(container.querySelector('[data-node-slot="c2"] .bear-node-head')!);
    fireEvent.click(toolbarFind(container));
    replyFind((await waitCall(findCalls, 4))!.requestId as string, { ok: false, code: "failed", error: "搜索坏了" });
    const failed = findSlot(container)!;
    expect(failed.textContent).toContain("搜索坏了");
    fireEvent.click(within(failed).getByRole("button", { name: findStrings.retry }));
    await waitFor(() => expect(findCalls()).toHaveLength(5));
    fireEvent.click(within(findSlot(container)!).getByRole("button", { name: findStrings.stop }));
    expect(findSlot(container)).toBeNull();
  });

  it("从小卡放进来带上查到的标题，占位卡也用这个标题", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包")]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const pending: Array<{ request: Record<string, unknown>; resolve: (value: unknown) => void }> = [];
    addMaterialImpl = vi.fn(
      (request: Record<string, unknown>) =>
        new Promise((resolve) => {
          pending.push({ request, resolve });
        }),
    );
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.click(toolbarFind(container));
    const title = "Attention Is All You Need";
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [
      item("p1", { kind: "paper", title, url: "https://arxiv.org/pdf/1706.03762" }),
    ]);
    await screen.findByText(title, { selector: "a.bear-find-item-title" });
    fireEvent.click(screen.getByRole("button", { name: findStrings.add }));
    await waitFor(() => expect(pending).toHaveLength(1));
    expect(pending[0]?.request).toMatchObject({
      kind: "canvas.addMaterial",
      source: { url: "https://arxiv.org/pdf/1706.03762", title },
    });
    const placeholder = container.querySelector<HTMLElement>(".bear-mat-placeholder")!;
    expect(placeholder.textContent).toContain(title);
    expect(placeholder.textContent).not.toContain("https://arxiv.org");
    docs.set("a", makeDoc("", [
      lessonCard("c1", "闭包"),
      materialNode("m1", { title, url: "https://arxiv.org/pdf/1706.03762" }),
    ]));
    act(() => {
      pending[0]?.resolve({ ok: true, data: { nodeId: "m1", status: "ready", reused: false } });
    });
    await waitFor(() => expect(container.querySelector(".bear-mat-placeholder")).toBeNull());
  });

  it("同一张卡先用输入框找过，再点工具条找资料也只移进可见区，不重找也不换副标题", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包")]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    openAsk(container);
    const area = screen.getByPlaceholderText(canvasStrings.askPlaceholder);
    fireEvent.change(area, { target: { value: "好懂的" } });
    fireEvent.click(askFind(container));
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [item("a1")]);
    await screen.findByText("文章 a1");
    expect(findSlot(container)?.textContent).toContain(findStrings.forText("好懂的"));
    fireEvent.click(toolbarFind(container));
    await waitFor(() => expect(findCalls()).toHaveLength(1));
    expect(container.querySelectorAll("[data-find-card]")).toHaveLength(1);
    expect(findSlot(container)?.textContent).toContain(findStrings.forText("好懂的"));
  });

  it("输入框同一句话有结果只移进可见区，换一句原位换结果，正在找时旧请求作废", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包")]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    openAsk(container);
    const area = screen.getByPlaceholderText(canvasStrings.askPlaceholder);
    fireEvent.change(area, { target: { value: "好懂的" } });
    fireEvent.click(askFind(container));
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [item("a1", { title: "第一篇" })]);
    await screen.findByText("第一篇");
    const slot = findSlot(container)!;
    const key = slot.dataset.findCard!;
    const head = slot.querySelector<HTMLElement>(".bear-find-head")!;
    fireEvent.pointerDown(head, { button: 0, pointerId: 51, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(head, { pointerId: 51, clientX: 50, clientY: 30 });
    fireEvent.pointerUp(head, { pointerId: 51, clientX: 50, clientY: 30 });
    const movedLeft = slot.style.left;
    const movedTop = slot.style.top;
    openAsk(container);
    const area2 = screen.getByPlaceholderText(canvasStrings.askPlaceholder);
    fireEvent.change(area2, { target: { value: "好懂的" } });
    fireEvent.click(askFind(container));
    await waitFor(() => expect(findCalls()).toHaveLength(1));
    expect(findSlot(container)?.dataset.findCard).toBe(key);
    expect(findSlot(container)?.textContent).toContain(findStrings.forText("好懂的"));
    openAsk(container);
    const area3 = screen.getByPlaceholderText(canvasStrings.askPlaceholder);
    fireEvent.change(area3, { target: { value: "换成论文" } });
    fireEvent.click(askFind(container));
    await waitFor(() => expect(findCalls()).toHaveLength(2));
    expect((await waitCall(findCalls, 2))).toMatchObject({ text: "换成论文" });
    const replaced = findSlot(container)!;
    expect(replaced.dataset.findCard).toBe(key);
    expect(replaced.style.left).toBe(movedLeft);
    expect(replaced.style.top).toBe(movedTop);
    expect(replaced.textContent).toContain(findStrings.forText("换成论文"));
    expect(replaced.textContent).toContain(findStrings.searching);
    openAsk(container);
    const area4 = screen.getByPlaceholderText(canvasStrings.askPlaceholder);
    fireEvent.change(area4, { target: { value: "第三句" } });
    fireEvent.click(askFind(container));
    await waitFor(() => expect(findCalls()).toHaveLength(3));
    replyOk((await waitCall(findCalls, 2))!.requestId as string, [item("old", { title: "旧结果" })]);
    await act(async () => {
      await Promise.resolve();
    });
    expect(findSlot(container)?.textContent).toContain(findStrings.searching);
    expect(findSlot(container)?.textContent).not.toContain("旧结果");
    replyOk((await waitCall(findCalls, 3))!.requestId as string, [item("new", { title: "新结果" })]);
    await screen.findByText("新结果");
    expect(findSlot(container)?.textContent).toContain(findStrings.forText("第三句"));
  });

  it("放进来走 canvas.addMaterial，成功后灰字已放进来和去看，连一条 flow 线且不改正在学", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包")]));
    window.localStorage.setItem(learningCardKey("a"), "c1");
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.click(toolbarFind(container));
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [item("a1", { title: "好文章" })]);
    await screen.findByText("好文章");
    fireEvent.click(screen.getByRole("button", { name: findStrings.add }));
    await waitFor(() =>
      expect(
        clientMock.data.mock.calls.some(
          (call) =>
            (call[0] as Record<string, unknown>).kind === "canvas.addMaterial" &&
            ((call[0] as Record<string, unknown>).source as Record<string, unknown>)?.url ===
              "https://example.com/a1",
        ),
      ).toBe(true),
    );
    const addRequest = clientMock.data.mock.calls
      .map((call) => call[0] as Record<string, unknown>)
      .find((request) => request.kind === "canvas.addMaterial")!;
    expect(addRequest.x).toBe(984);
    expect(addRequest.y).toBe(104);
    const added = await screen.findByText(findStrings.added);
    expect(added).toBeTruthy();
    await waitFor(() => expect(docs.get("a")?.edges.some((edge) => edge.xuegen.by === "flow")).toBe(true));
    const edge = docs.get("a")?.edges.find((entry) => entry.xuegen.by === "flow");
    if (edge === undefined) throw new Error("no flow edge");
    expect(edge.fromNode).toBe("c1");
    expect(docs.get("a")?.nodes.some((entry) => entry.id === edge.toNode)).toBe(true);
    expect(window.localStorage.getItem(learningCardKey("a"))).toBe("c1");
    fireEvent.click(screen.getByRole("button", { name: findStrings.goSee }));
    await waitFor(() => expect(container.querySelector(`[data-node-slot="${edge.toNode}"] .bear-node[data-selected]`)).not.toBeNull());
  });

  it("放进来失败写原因和在浏览器里打开，按钮变回放进来；原卡删了不连线", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包")]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.click(toolbarFind(container));
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [item("a1", { title: "要登录的文章" })]);
    await screen.findByText("要登录的文章");
    addMaterialImpl = () => Promise.resolve({ ok: false, code: "invalid-request", error: "这个网页要登录" });
    fireEvent.click(screen.getByRole("button", { name: findStrings.add }));
    expect(await screen.findByText("这个网页要登录")).toBeTruthy();
    const browser = screen.getByRole("link", { name: findStrings.openInBrowser }) as HTMLAnchorElement;
    expect(browser.href).toBe("https://example.com/a1");
    expect(browser.target).toBe("_blank");
    expect(screen.getByRole("button", { name: findStrings.add })).toBeTruthy();

    addMaterialImpl = defaultAddMaterial;
    docs.set("a", makeDoc("", []));
    fireEvent.click(screen.getByRole("button", { name: findStrings.add }));
    await screen.findByText(findStrings.added);
    expect(docs.get("a")?.edges).toHaveLength(0);
  });

  it("拖标题栏只挪小卡位置不写画布，Esc 收起，焦点在小卡里按 Delete 不删选中的卡", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包")]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.click(toolbarFind(container));
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [item("a1")]);
    const slot = findSlot(container)!;
    const before = patchCalls.length;
    const viewBefore = savedView("a");
    const head = slot.querySelector<HTMLElement>(".bear-find-head")!;
    fireEvent.pointerDown(head, { button: 0, pointerId: 41, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(head, { pointerId: 41, clientX: 60, clientY: 40 });
    fireEvent.pointerUp(head, { pointerId: 41, clientX: 60, clientY: 40 });
    expect(slot.style.left).toBe("1034px");
    expect(slot.style.top).toBe("30px");
    expect(patchCalls).toHaveLength(before);
    expect(savedView("a")).toEqual(viewBefore);

    const card = slot.querySelector<HTMLElement>(".bear-find")!;
    card.focus();
    fireEvent.keyDown(card, { key: "Delete" });
    expect(docs.get("a")?.nodes.some((entry) => entry.id === "c1")).toBe(true);
    fireEvent.keyDown(card, { key: "Escape" });
    expect(findSlot(container)).toBeNull();
  });

  it("远看只显示学根找的 N 份，近看内容隐藏", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包", { x: 0, y: 0 })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const first = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(first.container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.click(toolbarFind(first.container));
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [item("a1"), item("a2")]);
    await screen.findByText("文章 a1");
    fireEvent.wheel(first.container.querySelector<HTMLElement>(".bear-canvas")!, {
      deltaY: 100,
      ctrlKey: true,
      clientX: 300,
      clientY: 200,
    });
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 0.3 }));
    first.unmount();
    const second = renderPage("a");
    await screen.findByText("闭包");
    expect(second.container.textContent).toContain(findStrings.far(2));
    expect(second.container.querySelector(".bear-find-far .bear-find-star")?.textContent).toBe("✦");
    expect(second.container.textContent).not.toContain(findStrings.header);
  });

  it("小卡状态变化不让别的卡片重画", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包"), lessonCard("c2", "第二张", { x: 100 })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    cardRenders.byId = {};
    fireEvent.click(toolbarFind(container));
    expect(cardRenders.byId["c1"] ?? 0).toBe(0);
    expect(cardRenders.byId["c2"] ?? 0).toBe(0);
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [item("a1")]);
    await screen.findByText("文章 a1");
    expect(cardRenders.byId["c1"] ?? 0).toBe(0);
    expect(cardRenders.byId["c2"] ?? 0).toBe(0);
  });
  it("放进来先放在小卡正下方、一份接一份往下排，且不移动画面", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包")]));
    setView("a", { x: 0, y: 100, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.click(toolbarFind(container));
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [item("a1"), item("a2"), item("a3")]);
    await screen.findByText("文章 a1");
    const slot = findSlot(container)!;
    const viewBefore = savedView("a");
    const rowA1 = slot.querySelector<HTMLElement>('[data-find-item="a1"]')!;
    fireEvent.click(within(rowA1).getByRole("button", { name: findStrings.add }));
    await waitFor(() => expect(docs.get("a")?.nodes).toHaveLength(2));
    const firstAdd = clientMock.data.mock.calls
      .map((call) => call[0] as Record<string, unknown>)
      .find((request) => request.kind === "canvas.addMaterial")!;
    expect(firstAdd.x).toBe(984);
    expect(firstAdd.y).toBe(80 + 24);
    expect(savedView("a")).toEqual(viewBefore);
    const rowA2 = slot.querySelector<HTMLElement>('[data-find-item="a2"]')!;
    fireEvent.click(within(rowA2).getByRole("button", { name: findStrings.add }));
    await waitFor(() => expect(docs.get("a")?.nodes).toHaveLength(3));
    const addCalls = clientMock.data.mock.calls
      .map((call) => call[0] as Record<string, unknown>)
      .filter((request) => request.kind === "canvas.addMaterial");
    expect(addCalls).toHaveLength(2);
    expect(addCalls[1]?.x).toBe(984);
    expect(addCalls[1]?.y).toBe(104 + 240 + 24);
    expect(savedView("a")).toEqual(viewBefore);
  });

  it("小卡最高不超过可见区并封顶 560，列表里滚轮不缩放也不移动画布", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包")]));
    setView("a", { x: 0, y: 100, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.click(toolbarFind(container));
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [item("a1"), item("a2"), item("a3"), item("a4")]);
    await screen.findByText("文章 a1");
    const slot = findSlot(container)!;
    const card = slot.querySelector<HTMLElement>(".bear-find")!;
    expect(card.style.maxHeight).toBe("512px");
    const list = slot.querySelector<HTMLElement>(".bear-find-list")!;
    list.style.overflowY = "auto";
    Object.defineProperty(list, "scrollHeight", { value: 600, configurable: true });
    Object.defineProperty(list, "clientHeight", { value: 300, configurable: true });
    const before = savedView("a");
    fireEvent.wheel(list, { deltaY: 120 });
    expect(savedView("a")).toEqual(before);
    fireEvent.wheel(list, { deltaY: 120, ctrlKey: true });
    expect(savedView("a")).toEqual(before);
  });

  it("结果出来底部在可见区外就移进来，用户期间动过画布就不移", async () => {
    offsetHeightSpy.mockImplementation(function (this: HTMLElement) {
      if (!this.classList.contains("bear-find")) return 80;
      return this.querySelector(".bear-find-item") === null ? 80 : 700;
    });
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包", { y: 400 })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const first = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(first.container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.click(toolbarFind(first.container));
    expect(savedView("a").y).toBe(-72);
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [item("a1")]);
    await screen.findByText("文章 a1");
    await waitFor(() => expect(savedView("a").y).toBe(-344));
    expect(findSlot(first.container)?.querySelector<HTMLElement>(".bear-find")?.style.maxHeight).toBe("512px");
    first.unmount();

    resetFindStore();
    clientMock.send.mockReset();
    clientMock.listeners.length = 0;
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包", { y: 400 })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const second = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(second.container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.click(toolbarFind(second.container));
    const canvas = second.container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 99, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(canvas, { pointerId: 99, clientX: 100, clientY: 50 });
    fireEvent.pointerUp(canvas, { pointerId: 99, clientX: 100, clientY: 50 });
    const panned = savedView("a");
    expect(panned).not.toEqual({ x: 0, y: 0, scale: 1 });
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [item("a1")]);
    await screen.findByText("文章 a1");
    await act(async () => {
      await Promise.resolve();
    });
    expect(savedView("a")).toEqual(panned);
  });

  it("画布上已有这个网址的资料就直接显示已放进来，删掉后变回放进来", async () => {
    const existing = materialNode("m1", { x: 100, y: 100, url: "https://example.com/a1", title: "早就有" });
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包"), existing]));
    setView("a", { x: 0, y: 100, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.click(toolbarFind(container));
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [item("a1", { title: "早就有" })]);
    await screen.findByText("早就有", { selector: "a.bear-find-item-title" });
    const slot = findSlot(container)!;
    expect(within(slot).getByText(findStrings.added)).toBeTruthy();
    expect(within(slot).queryByRole("button", { name: findStrings.add })).toBeNull();
    fireEvent.click(within(slot).getByRole("button", { name: findStrings.goSee }));
    await waitFor(() =>
      expect(container.querySelector('[data-node-slot="m1"] .bear-node[data-selected]')).not.toBeNull(),
    );
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.keyDown(canvas, { key: "Delete" });
    await waitFor(() => expect(docs.get("a")?.nodes.some((entry) => entry.id === "m1")).toBe(false));
    await waitFor(() => expect(within(slot).getByRole("button", { name: findStrings.add })).toBeTruthy());
  });

  it("正在放时换方向，放成功后照样连 flow 线；换回来仍显示已放进来", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包")]));
    setView("a", { x: 0, y: 100, scale: 1 });
    const release: { run: (() => void) | null } = { run: null };
    addMaterialImpl = (request) => {
      const done = defaultAddMaterial(request);
      return new Promise((resolve) => {
        release.run = () => {
          void done.then(resolve);
        };
      });
    };
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.click(toolbarFind(container));
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [item("a1")], { direction: "article" });
    await screen.findByText("文章 a1");
    fireEvent.click(screen.getByRole("button", { name: findStrings.add }));
    expect(screen.getByRole("button", { name: findStrings.adding })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: findStrings.toPaper }));
    replyOk((await waitCall(findCalls, 2))!.requestId as string, [item("p1", { kind: "paper" })], { direction: "paper" });
    await screen.findByText("文章 p1");
    release.run?.();
    await waitFor(() => expect(docs.get("a")?.edges.some((edge) => edge.xuegen.by === "flow")).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: findStrings.toArticle }));
    replyOk((await waitCall(findCalls, 3))!.requestId as string, [item("a1")], { direction: "article" });
    await screen.findByText("文章 a1");
    expect(await screen.findByText(findStrings.added)).toBeTruthy();
  });

  it("结果刚到就点放进来会显示正在放，书才写看介绍、讨论写打开看", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "闭包")]));
    setView("a", { x: 0, y: 100, scale: 1 });
    const release: { run: (() => void) | null } = { run: null };
    addMaterialImpl = (request) => {
      const done = defaultAddMaterial(request);
      return new Promise((resolve) => {
        release.run = () => {
          void done.then(resolve);
        };
      });
    };
    const { container } = renderPage("a");
    await screen.findByText("闭包");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.click(toolbarFind(container));
    replyOk((await waitCall(findCalls, 1))!.requestId as string, [
      item("a1", { title: "能放的" }),
      item("d1", { kind: "discussion", title: "讨论", canAdd: false, url: "https://example.com/d1" }),
      item("b1", { kind: "book", title: "一本书", canAdd: false, url: "https://example.com/b1" }),
    ]);
    await screen.findByText("能放的");
    const slot = findSlot(container)!;
    expect(within(slot).getByRole("link", { name: findStrings.openLook })).toBeTruthy();
    expect(within(slot).getByRole("link", { name: findStrings.lookIntro })).toBeTruthy();
    fireEvent.click(within(slot).getByRole("button", { name: findStrings.add }));
    expect(await screen.findByRole("button", { name: findStrings.adding })).toBeTruthy();
    release.run?.();
    expect(await screen.findByText(findStrings.added)).toBeTruthy();
  });

});

describe("CanvasPage 工具条跟着卡走", () => {
  function setView(id: string, view: { x: number; y: number; scale: number }): void {
    window.localStorage.setItem(`xuegen.canvas.view.${id}`, JSON.stringify(view));
  }

  function makeRect(left: number, top: number, width: number, height: number): DOMRect {
    return {
      left,
      top,
      right: left + width,
      bottom: top + height,
      width,
      height,
      x: left,
      y: top,
      toJSON: () => ({}),
    } as DOMRect;
  }

  function rectOf(element: HTMLElement, width: number, height: number): DOMRect {
    const left = Number.parseFloat(element.style.left || "0");
    const top = Number.parseFloat(element.style.top || "0");
    return makeRect(left, top, width, height);
  }

  let titleRect = makeRect(20, 12, 280, 28);
  let toolsRect = makeRect(620, 12, 164, 32);
  let nodeToolSize = { w: 260, h: 40 };
  let linkToolSize = { w: 200, h: 36 };

  function installRects(canvasWidth: number, canvasHeight: number): void {
    const original = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ): DOMRect {
      if (this.classList.contains("bear-canvas-page-title")) return titleRect;
      if (this.classList.contains("bear-canvas-tools")) return toolsRect;
      if (this.classList.contains("bear-canvas-node-tool")) {
        return rectOf(this, nodeToolSize.w, nodeToolSize.h);
      }
      if (this.classList.contains("bear-canvas-link-tool")) {
        return rectOf(this, linkToolSize.w, linkToolSize.h);
      }
      if (this.classList.contains("bear-canvas")) return makeRect(0, 0, canvasWidth, canvasHeight);
      return original.call(this);
    });
  }

  function pan(canvas: HTMLElement, pointerId: number, dx: number, dy = 0): void {
    fireEvent.pointerDown(canvas, { button: 0, pointerId, clientX: 100, clientY: 300 });
    fireEvent.pointerMove(canvas, { pointerId, clientX: 100 + dx, clientY: 300 + dy });
    fireEvent.pointerUp(canvas, { pointerId, clientX: 100 + dx, clientY: 300 + dy });
  }

  beforeEach(() => {
    titleRect = makeRect(20, 12, 280, 28);
    toolsRect = makeRect(620, 12, 164, 32);
    nodeToolSize = { w: 260, h: 40 };
    linkToolSize = { w: 200, h: 36 };
  });

  it("卡完全移出画面就收起工具条，移回来再出现，选中不变", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 100, y: 100, width: 340, height: 300, text: "甲" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    installRects(800, 600);
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    fireEvent.click(container.querySelector('[data-node-slot="n1"] .bear-node-head')!);
    await waitFor(() => expect(container.querySelector(".bear-canvas-node-tool")).not.toBeNull());
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    pan(canvas, 71, -900);
    await waitFor(() => expect(container.querySelector(".bear-canvas-node-tool")).toBeNull(), { timeout: 1500 });
    expect(container.querySelector(".bear-node[data-selected]")).not.toBeNull();
    pan(canvas, 72, 900);
    await waitFor(() => expect(container.querySelector(".bear-canvas-node-tool")).not.toBeNull(), { timeout: 1500 });
  });

  it("只露一条边时不显示", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: -250, y: 100, width: 340, height: 300, text: "甲" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    installRects(800, 600);
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    fireEvent.click(container.querySelector('[data-node-slot="n1"] .bear-node-head')!);
    await waitFor(() => expect(container.querySelector(".bear-canvas-node-tool")).toBeNull());
  });

  it("上方被标题挡住就放到卡下面", async () => {
    titleRect = makeRect(0, 12, 800, 32);
    toolsRect = makeRect(700, 12, 100, 32);
    docs.set("a", makeDoc("", [node("n1", { x: 200, y: 80, width: 340, height: 80, text: "甲" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    installRects(800, 600);
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    fireEvent.click(container.querySelector('[data-node-slot="n1"] .bear-node-head')!);
    await waitFor(() => {
      const tool = container.querySelector<HTMLElement>(".bear-canvas-node-tool");
      expect(tool?.style.top).toBe("168px");
      expect(tool?.style.left).toBe("240px");
    });
  });

  it("上下边都看不见时贴在顶部那一行下面", async () => {
    titleRect = makeRect(0, 12, 800, 32);
    toolsRect = makeRect(700, 12, 100, 32);
    offsetHeightSpy.mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("bear-node") ? 900 : 80;
    });
    docs.set("a", makeDoc("", [node("n1", { x: 230, y: -100, width: 340, height: 900, text: "甲" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    installRects(800, 600);
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    fireEvent.click(container.querySelector('[data-node-slot="n1"] .bear-node-head')!);
    await waitFor(() => {
      const tool = container.querySelector<HTMLElement>(".bear-canvas-node-tool");
      expect(tool?.style.top).toBe("52px");
      expect(tool?.style.left).toBe("270px");
    });
  });

  it("窄窗 640 时整条夹在画布里", async () => {
    titleRect = makeRect(0, 12, 300, 32);
    toolsRect = makeRect(500, 12, 132, 32);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(640);
    docs.set("a", makeDoc("", [node("n1", { x: 500, y: 100, width: 340, height: 80, text: "甲" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    installRects(640, 600);
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    fireEvent.click(container.querySelector('[data-node-slot="n1"] .bear-node-head')!);
    await waitFor(() => {
      const tool = container.querySelector<HTMLElement>(".bear-canvas-node-tool");
      expect(tool?.style.left).toBe("372px");
      expect(tool?.style.top).toBe("52px");
    });
  });

  it("窗口 1440 且卡顶边离画布顶 64 时仍在卡上方居中", async () => {
    titleRect = makeRect(20, 12, 280, 28);
    toolsRect = makeRect(1280, 12, 144, 32);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1440);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(900);
    docs.set("a", makeDoc("", [node("n1", { x: 550, y: 64, width: 340, height: 80, text: "甲" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    installRects(1440, 900);
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    fireEvent.click(container.querySelector('[data-node-slot="n1"] .bear-node-head')!);
    await waitFor(() => {
      const tool = container.querySelector<HTMLElement>(".bear-canvas-node-tool");
      expect(tool?.style.left).toBe("590px");
      expect(tool?.style.top).toBe("16px");
    });
  });

  it("线的工具条中点不在可见区就收起，移回来再出现，显示时避开标题", async () => {
    titleRect = makeRect(0, 12, 800, 32);
    toolsRect = makeRect(700, 12, 100, 32);
    docs.set(
      "a",
      makeDoc(
        "",
        [
          node("a1", { x: 100, y: 40, width: 340, height: 80, text: "甲" }),
          node("b1", { x: 500, y: 40, width: 340, height: 80, text: "乙" }),
        ],
        [{ id: "e1", fromNode: "a1", toNode: "b1", xuegen: { by: "user" } }],
      ),
    );
    setView("a", { x: 0, y: 0, scale: 1 });
    installRects(800, 600);
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    fireEvent.click(container.querySelector<SVGPathElement>(".bear-canvas-edge-hit")!);
    await waitFor(() => {
      const tool = container.querySelector<HTMLElement>(".bear-canvas-link-tool");
      expect(tool?.style.top).toBe("77px");
      expect(tool?.style.left).toBe("370px");
    });
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    pan(canvas, 81, -900);
    await waitFor(() => expect(container.querySelector(".bear-canvas-link-tool")).toBeNull(), { timeout: 1500 });
    pan(canvas, 82, 900);
    await waitFor(() => expect(container.querySelector(".bear-canvas-link-tool")).not.toBeNull(), { timeout: 1500 });
  });
});

describe("CanvasPage 画布插件", () => {
  function withPlugins(doc: CanvasDoc, plugins: Record<string, boolean>): CanvasDoc {
    return { ...doc, xuegen: { ...doc.xuegen, plugins } };
  }

  function lessonCard(
    id: string,
    title: string,
    over: { x?: number; y?: number; height?: number; check?: string; tries?: unknown[] } = {},
  ): CanvasDocNode {
    return node(id, {
      x: over.x ?? 480,
      y: over.y ?? 0,
      width: 480,
      height: over.height ?? 120,
      text: `## ${title}`,
      xuegen: {
        kind: "card",
        card: {
          n: 1,
          total: 2,
          title,
          paragraphs: ["正文第一句。"],
          ...(over.check === undefined ? {} : { check: over.check }),
          terms: [],
        },
        summary: "小结",
        source: { material: "m1", section: "s1", title: "Ch1" },
        at: NOW,
        ...(over.tries === undefined ? {} : { tries: over.tries }),
      },
    });
  }

  function teachMaterial(): CanvasDocNode {
    return materialNode("m1", {
      sections: [
        { id: "s1", level: 1, title: "Ch1", from: 1, to: 19 },
        { id: "s2", level: 1, title: "Ch2", from: 20, to: 40 },
      ],
    });
  }

  function view(id: string): { x: number; y: number; scale: number } {
    return JSON.parse(window.localStorage.getItem(`xuegen.canvas.view.${id}`) ?? "null") as {
      x: number;
      y: number;
      scale: number;
    };
  }

  function setView(id: string, next: { x: number; y: number; scale: number }): void {
    window.localStorage.setItem(`xuegen.canvas.view.${id}`, JSON.stringify(next));
  }

  it("右上角浮条在 ＋ 资料 后面、缩小前面有插件按钮，空画布和远看都在", async () => {
    docs.set("a", makeDoc("", []));
    const first = renderPage("a");
    await screen.findByText(canvasStrings.emptyTitle);
    const float = first.container.querySelector<HTMLElement>(".bear-canvas-tools .bear-float")!;
    const labels = [...float.querySelectorAll("button")].map((button) => button.textContent ?? "");
    expect(labels.indexOf(pluginsStrings.button)).toBe(labels.indexOf(canvasStrings.addMaterialMenu) + 1);
    expect(labels.indexOf(pluginsStrings.button)).toBe(labels.indexOf("−") - 1);
    expect(screen.getByRole("button", { name: pluginsStrings.button }).classList.contains("bear-float-btn")).toBe(true);
    first.unmount();

    setView("a", { x: 0, y: 0, scale: 0.3 });
    docs.set("a", makeDoc("", [lessonCard("c1", "远看卡")]));
    renderPage("a");
    await screen.findByText("远看卡");
    expect(screen.getByRole("button", { name: pluginsStrings.button })).toBeTruthy();
  });

  it("面板：标题说明、四行开关、底部两个链接；打开不改画布状态", async () => {
    docs.set("a", withPlugins(makeDoc("", [teachMaterial(), lessonCard("c1", "卡一")]), { teach: false }));
    setView("a", { x: 10, y: 20, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    await waitFor(() => expect(container.querySelector(".bear-node[data-selected]")).not.toBeNull());
    const beforeView = view("a");
    const beforeDoc = JSON.stringify(docs.get("a"));
    const patchesBefore = patchCalls.length;
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    expect(screen.getByText(pluginsStrings.title)).toBeTruthy();
    expect(screen.getByText(pluginsStrings.subtitle)).toBeTruthy();
    expect(screen.getAllByRole("switch").map((item) => item.getAttribute("aria-label"))).toEqual([
      "讲课",
      "提问",
      "自动连线",
      "找资料",
    ]);
    expect(screen.getByRole("switch", { name: "讲课" }).getAttribute("aria-checked")).toBe("false");
    expect(screen.getByRole("button", { name: pluginsStrings.onlyCanvas })).toBeTruthy();
    expect(screen.getByRole("button", { name: pluginsStrings.restoreDefault })).toBeTruthy();
    expect(view("a")).toEqual(beforeView);
    expect(JSON.stringify(docs.get("a"))).toBe(beforeDoc);
    expect(patchCalls).toHaveLength(patchesBefore);
    expect(container.querySelector(".bear-node[data-selected]")).not.toBeNull();
  });

  it("拨开关只写 plugins，面板不关，位置高度缩放选中都不变", async () => {
    docs.set("a", makeDoc("", [teachMaterial(), lessonCard("c1", "卡一", { y: 80 })]));
    setView("a", { x: 5, y: 6, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    await waitFor(() => expect(container.querySelector(".bear-node[data-selected]")).not.toBeNull());
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    const start = patchCalls.length;
    const beforeView = view("a");
    const beforeNodes = docs.get("a")!.nodes.map((item) => ({ id: item.id, x: item.x, y: item.y, height: item.height }));
    await userEvent.click(screen.getByRole("switch", { name: "讲课" }));
    await waitFor(() =>
      expect(patchCalls.slice(start).some((call) => call.patch.plugins?.teach === false)).toBe(true),
    );
    await userEvent.click(screen.getByRole("switch", { name: "提问" }));
    await waitFor(() =>
      expect(patchCalls.slice(start).some((call) => call.patch.plugins?.ask === false)).toBe(true),
    );
    await userEvent.click(screen.getByRole("switch", { name: "自动连线" }));
    await waitFor(() =>
      expect(patchCalls.slice(start).some((call) => call.patch.plugins?.link === false)).toBe(true),
    );
    await userEvent.click(screen.getByRole("switch", { name: "找资料" }));
    await waitFor(() =>
      expect(patchCalls.slice(start).some((call) => call.patch.plugins?.find === false)).toBe(true),
    );
    for (const call of patchCalls.slice(start)) {
      expect(Object.keys(call.patch)).toEqual(["plugins"]);
    }
    expect(screen.getByText(pluginsStrings.title)).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
    expect(view("a")).toEqual(beforeView);
    expect(docs.get("a")!.nodes.map((item) => ({ id: item.id, x: item.x, y: item.y, height: item.height }))).toEqual(
      beforeNodes,
    );
    expect(container.querySelector(".bear-node[data-selected]")).not.toBeNull();
  });

  it("画布页把科目和 home 传给插件：科目的科目画布有课程进度且默认开，自己建的没有", async () => {
    const base = makeDoc("", []);
    docs.set("a", { ...base, xuegen: { ...base.xuegen, subject: "discrete-math", home: true } });
    const first = renderPage("a");
    await screen.findByText(canvasStrings.emptyTitle);
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    expect(screen.getByRole("switch", { name: "课程进度" }).getAttribute("aria-checked")).toBe("true");
    first.unmount();
    docs.set("b", makeDoc("自己建的", []));
    renderPage("b");
    await screen.findByText(canvasStrings.emptyTitle);
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    expect(screen.queryByRole("switch", { name: "课程进度" })).toBeNull();
  });

  it("只用画布五个全关；恢复默认清掉自己的选择；Esc 关面板焦点回按钮不影响选中", async () => {
    docs.set("a", withPlugins(makeDoc("", [lessonCard("c1", "卡一")]), { teach: false }));
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    await waitFor(() => expect(container.querySelector(".bear-node[data-selected]")).not.toBeNull());
    const trigger = screen.getByRole("button", { name: pluginsStrings.button });
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.onlyCanvas }));
    await waitFor(() => expect(docs.get("a")?.xuegen.plugins).toEqual({
      course: false,
      teach: false,
      ask: false,
      link: false,
      find: false,
    }));
    expect((screen.getByRole("button", { name: pluginsStrings.onlyCanvas }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.restoreDefault }));
    await waitFor(() => expect(docs.get("a")?.xuegen.plugins).toBeUndefined());
    expect((screen.getByRole("button", { name: pluginsStrings.restoreDefault }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByText(pluginsStrings.title)).toBeNull());
    expect(document.activeElement).toBe(trigger);
    expect(container.querySelector(".bear-node[data-selected]")).not.toBeNull();
  });

  it("流程与设定里 autoLink 关着时自动连线禁用并改写说明", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "卡一")]));
    render(
      <LearningProvider settings={{ autoLink: false }} update={() => undefined}>
        <CanvasPage {...canvasProps("a")} />
      </LearningProvider>,
    );
    await screen.findByText("卡一");
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    const link = screen.getByRole("switch", { name: "自动连线" }) as HTMLButtonElement;
    expect(link.disabled).toBe(true);
    expect(link.getAttribute("aria-checked")).toBe("false");
    expect(within(link.closest<HTMLElement>(".bear-plugins-row")!).getByText(pluginsStrings.autoLinkLocked)).toBeTruthy();
  });

  it("讲课关：资料和讲解卡没有讲课按钮，讲过/学过/看原书照旧，想一想不出现作答入口", async () => {
    docs.set("a", withPlugins(
      makeDoc("", [teachMaterial(), lessonCard("c1", "卡一", { check: "为什么？" })]),
      { teach: false },
    ));
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    expect(screen.queryByRole("button", { name: canvasStrings.teachSection })).toBeNull();
    expect(screen.queryByRole("button", { name: canvasStrings.teachWhole })).toBeNull();
    expect(screen.queryByRole("button", { name: canvasStrings.teachNext })).toBeNull();
    expect(screen.queryByRole("button", { name: canvasStrings.thinkWriteAnswer })).toBeNull();
    expect(container.querySelector('[data-node-slot="c1"] .bear-lesson-foot .bear-link')?.textContent).toContain("看");
    expect(container.textContent).toContain("为什么？");
    expect(container.querySelectorAll(".bear-mat-range").length).toBeGreaterThan(0);
  });

  it("讲课关时想一想草稿关了又开还在，已有批改照旧显示", async () => {
    docs.set("a", withPlugins(
      makeDoc("", [lessonCard("c1", "卡一", {
        check: "为什么？",
        tries: [{ answer: "旧答案", verdict: "partial", text: "旧的批语", at: NOW }],
      })]),
      { teach: true },
    ));
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    expect(container.querySelector(".bear-grade-verdict")?.textContent).toBe("部分对");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkWriteAnswer }));
    const area = screen.getByPlaceholderText(canvasStrings.thinkAnswerPlaceholder) as HTMLTextAreaElement;
    fireEvent.change(area, { target: { value: "没提交的草稿" } });
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    await userEvent.click(screen.getByRole("switch", { name: "讲课" }));
    await waitFor(() => expect(docs.get("a")?.xuegen.plugins?.teach).toBe(false));
    expect(screen.queryByPlaceholderText(canvasStrings.thinkAnswerPlaceholder)).toBeNull();
    expect(container.querySelector(".bear-grade-verdict")?.textContent).toBe("部分对");
    await userEvent.click(screen.getByRole("switch", { name: "讲课" }));
    await waitFor(() => expect(docs.get("a")?.xuegen.plugins?.teach).toBe(true));
    const again = screen.getByPlaceholderText(canvasStrings.thinkAnswerPlaceholder) as HTMLTextAreaElement;
    expect(again.value).toBe("没提交的草稿");
  });

  it("提问关：输入框不渲染、选区浮条只留记成笔记、草稿还在、回答照常出来", async () => {
    docs.set("a", withPlugins(makeDoc("", [lessonCard("c1", "卡一")]), { ask: true }));
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    openAsk(container);
    const area = screen.getByPlaceholderText(canvasStrings.askPlaceholder) as HTMLTextAreaElement;
    fireEvent.change(area, { target: { value: "草稿还在" } });
    fireEvent.keyDown(area, { key: "Enter" });
    const askRequest = await waitSend("canvas-ask");
    openAsk(container);
    const againArea = screen.getByPlaceholderText(canvasStrings.askPlaceholder) as HTMLTextAreaElement;
    fireEvent.change(againArea, { target: { value: "草稿还在" } });
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    await userEvent.click(screen.getByRole("switch", { name: "提问" }));
    await waitFor(() => expect(docs.get("a")?.xuegen.plugins?.ask).toBe(false));
    expect(container.querySelector(".bear-canvas-ask")).toBeNull();
    expect(container.querySelector(".bear-answer-skeleton, .bear-node[data-kind=\"answer\"]")).not.toBeNull();
    Object.defineProperty(Range.prototype, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ left: 120, top: 80, right: 180, bottom: 100, width: 60, height: 20, x: 120, y: 80, toJSON: () => ({}) }),
    });
    const paragraph = container.querySelector('[data-node-slot="c1"] .bear-lesson-p')!;
    const textNode = paragraph.querySelector("p")?.firstChild ?? paragraph.firstChild!;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 2);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    act(() => {
      document.dispatchEvent(new Event("selectionchange"));
    });
    fireEvent.mouseUp(container.querySelector(".bear-canvas")!);
    await waitFor(() => expect(container.querySelector(".bear-canvas-sel-float")).not.toBeNull());
    expect(within(container.querySelector<HTMLElement>(".bear-canvas-sel-float")!).queryByRole("button", { name: canvasStrings.selectionAsk })).toBeNull();
    expect(within(container.querySelector<HTMLElement>(".bear-canvas-sel-float")!).getByRole("button", { name: canvasStrings.selectionNote })).toBeTruthy();
    expect(window.localStorage.getItem(askDraftKey("a"))).toBe("草稿还在");
    act(() => {
      for (const listener of [...clientMock.listeners]) {
        listener({ type: "canvas-ask-reply", requestId: askRequest.requestId, ok: true, nodeId: "c1" });
      }
    });
    await userEvent.click(screen.getByRole("switch", { name: "提问" }));
    await waitFor(() => expect(docs.get("a")?.xuegen.plugins?.ask).toBe(true));
    expect((screen.getByPlaceholderText(canvasStrings.askPlaceholder) as HTMLTextAreaElement).value).toBe("草稿还在");
  });

  it("自动连线关：界面不再发 canvas-link，已有的线和标签照旧", async () => {
    docs.set("a", withPlugins(
      makeDoc(
        "",
        [lessonCard("c1", "卡一"), lessonCard("c2", "卡二", { y: 240 })],
        [{
          id: "e1",
          fromNode: "c1",
          toNode: "c2",
          color: "6",
          label: "有关",
          xuegen: { by: "ai", why: "理由", at: NOW },
        }],
      ),
      { link: false },
    ));
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    expect(container.querySelector(".bear-canvas-ai-tag")).not.toBeNull();
    expect(container.querySelector(".bear-card-link")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.teachNext }));
    const teachRequest = await waitSend("canvas-teach");
    act(() => {
      for (const listener of [...clientMock.listeners]) {
        listener({ type: "canvas-teach-reply", requestId: teachRequest.requestId, ok: true, nodeId: "c3", done: false });
      }
    });
    await waitFor(() =>
      expect(
        clientMock.send.mock.calls.some(
          (call) =>
            (call[0] as Record<string, unknown>).type === "canvas-teach" &&
            (call[0] as Record<string, unknown>).action === "prepare",
        ),
      ).toBe(true),
    );
    const linkCalls = clientMock.send.mock.calls
      .map((call) => call[0] as Record<string, unknown>)
      .filter((message) => message?.type === "canvas-link");
    expect(linkCalls).toHaveLength(0);
  });

  it("找资料关：工具条和输入框旁没有找资料，小卡收起再开还在原处，资料照旧", async () => {
    docs.set("a", withPlugins(
      makeDoc("", [teachMaterial(), lessonCard("c1", "卡一")]),
      { find: true },
    ));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    await waitFor(() => expect(container.querySelector(".bear-canvas-node-tool")).not.toBeNull());
    const tool = container.querySelector<HTMLElement>(".bear-canvas-node-tool")!;
    fireEvent.click(within(tool).getByRole("button", { name: findStrings.action }));
    const slot = container.querySelector<HTMLElement>("[data-find-card]")!;
    const left = slot.style.left;
    const top = slot.style.top;
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    await userEvent.click(screen.getByRole("switch", { name: "找资料" }));
    await waitFor(() => expect(docs.get("a")?.xuegen.plugins?.find).toBe(false));
    expect(container.querySelector("[data-find-card]")).toBeNull();
    expect(within(container.querySelector<HTMLElement>(".bear-canvas-node-tool")!).queryByRole("button", { name: findStrings.action })).toBeNull();
    expect(within(container.querySelector<HTMLElement>(".bear-canvas-ask")!).queryByRole("button", { name: findStrings.action })).toBeNull();
    await userEvent.click(screen.getByRole("switch", { name: "找资料" }));
    await waitFor(() => expect(docs.get("a")?.xuegen.plugins?.find).toBe(true));
    const again = container.querySelector<HTMLElement>("[data-find-card]")!;
    expect(again.style.left).toBe(left);
    expect(again.style.top).toBe(top);
  });

  it("四个全关：空画布和有内容的画布没有学根按钮，写笔记/放资料/整理/看全部/撤销照旧", async () => {
    const off = { teach: false, ask: false, link: false, find: false };
    docs.set("empty", withPlugins(makeDoc("", []), off));
    const empty = renderPage("empty");
    await screen.findByText(canvasStrings.emptyPlainTitle);
    expect(empty.container.querySelector(".bear-canvas-ask")).toBeNull();
    expect(screen.getByRole("button", { name: pluginsStrings.button })).toBeTruthy();
    expect(screen.getByRole("button", { name: canvasStrings.addMaterialMenu })).toBeTruthy();
    expect(screen.getByRole("button", { name: canvasStrings.fromComputer })).toBeTruthy();
    expect(screen.getByRole("button", { name: canvasStrings.fromShelf })).toBeTruthy();
    expect(screen.getByRole("button", { name: canvasStrings.pasteUrl })).toBeTruthy();
    expect(screen.getByRole("button", { name: canvasStrings.tidy })).toBeTruthy();
    expect(screen.getByRole("button", { name: canvasStrings.fitAll })).toBeTruthy();
    empty.unmount();

    docs.set("a", withPlugins(
      makeDoc("", [teachMaterial(), lessonCard("c1", "卡一", { check: "为什么？" })]),
      off,
    ));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    expect(container.querySelector(".bear-canvas-ask")).toBeNull();
    expect(screen.queryByRole("button", { name: canvasStrings.teachSection })).toBeNull();
    expect(screen.queryByRole("button", { name: canvasStrings.teachWhole })).toBeNull();
    expect(screen.queryByRole("button", { name: canvasStrings.teachNext })).toBeNull();
    expect(screen.queryByRole("button", { name: canvasStrings.thinkWriteAnswer })).toBeNull();
    fireEvent.click(container.querySelector('[data-node-slot="c1"] .bear-node-head')!);
    await waitFor(() => expect(container.querySelector(".bear-canvas-node-tool")).not.toBeNull());
    const tool = container.querySelector<HTMLElement>(".bear-canvas-node-tool")!;
    expect(within(tool).queryByRole("button", { name: findStrings.action })).toBeNull();
    expect(within(tool).getByRole("button", { name: canvasStrings.remove })).toBeTruthy();
    expect(within(tool).getByRole("button", { name: canvasStrings.colorNames["1"] })).toBeTruthy();
    expect(within(tool).getByRole("button", { name: canvasStrings.noColor })).toBeTruthy();

    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.doubleClick(canvas, { clientX: 300, clientY: 200 });
    await waitFor(() => expect(patchCalls.some((call) => (call.patch.addNodes ?? []).length === 1)).toBe(true));
    expect(await screen.findByPlaceholderText(canvasStrings.notePlaceholder)).toBeTruthy();
    const noteTool = container.querySelector<HTMLElement>(".bear-canvas-node-tool")!;
    fireEvent.click(within(noteTool).getByRole("button", { name: canvasStrings.remove }));
    expect(await screen.findByRole("button", { name: canvasStrings.undo })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(patchCalls.some((call) => (call.patch.removeNodes ?? []).length > 0)).toBe(true));
    expect(screen.getByRole("button", { name: canvasStrings.fitAll })).toBeTruthy();
  });
});

describe("CanvasPage 查看模式", () => {
  function setView(id: string, view: { x: number; y: number; scale: number }): void {
    window.localStorage.setItem(`xuegen.canvas.view.${id}`, JSON.stringify(view));
  }

  function savedView(id: string): { x: number; y: number; scale: number } {
    return JSON.parse(window.localStorage.getItem(`xuegen.canvas.view.${id}`) ?? "null") as {
      x: number;
      y: number;
      scale: number;
    };
  }

  function lessonCard(id: string, title: string, over: { x?: number; y?: number; paragraphs?: string[] } = {}): CanvasDocNode {
    return node(id, {
      x: over.x ?? 100,
      y: over.y ?? 100,
      width: 480,
      height: 200,
      text: `## ${title}`,
      xuegen: {
        kind: "card",
        card: {
          n: 1,
          total: 1,
          title,
          paragraphs: over.paragraphs ?? ["正文第一句。"],
          terms: [],
        },
        summary: "小结内容",
        source: { material: "m1", section: "s1", title: "Ch1" },
        at: NOW,
      },
    });
  }

  function askCalls(): Array<Record<string, unknown>> {
    return clientMock.send.mock.calls
      .map((call) => call[0] as Record<string, unknown>)
      .filter((message) => message?.type === "canvas-ask");
  }

  function firstTextNode(root: Node): Text | null {
    if (root.nodeType === Node.TEXT_NODE && (root.textContent ?? "").trim() !== "") return root as Text;
    for (const child of Array.from(root.childNodes)) {
      const found = firstTextNode(child);
      if (found !== null) return found;
    }
    return null;
  }

  function selectText(root: Element, start = 0, end = 2): void {
    const textNode = firstTextNode(root);
    if (textNode === null) throw new Error("no text node");
    const length = textNode.textContent?.length ?? 0;
    const range = document.createRange();
    range.setStart(textNode, Math.min(start, length));
    range.setEnd(textNode, Math.min(end, length));
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function toggleView(): void {
    fireEvent.keyDown(window, { key: "l", metaKey: true });
  }

  it("点查看、按 ⌘L 开关，分键存储；开着时只剩标题、缩放、看全部和查看", async () => {
    docs.set("a", makeDoc("画布标题", [node("n1", { x: 0, y: 0, text: "甲" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const canvas = () => container.querySelector<HTMLElement>(".bear-canvas")!;
    const button = () => screen.getByRole("button", { name: canvasStrings.view });
    expect(button().getAttribute("aria-pressed")).toBe("false");
    expect(button().getAttribute("title")).toBe(canvasStrings.viewTitle);
    const viewBefore = savedView("a");
    fireEvent.click(button());
    expect(canvas().hasAttribute("data-view-only")).toBe(true);
    expect(savedView("a")).toEqual(viewBefore);
    expect(window.localStorage.getItem("xuegen.canvas.viewMode.page")).toBe("1");
    expect(window.localStorage.getItem("xuegen.canvas.viewMode.lesson")).toBeNull();
    expect(button().getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: canvasStrings.zoomOut })).toBeTruthy();
    expect(screen.getByRole("button", { name: canvasStrings.zoomIn })).toBeTruthy();
    expect(screen.getByRole("button", { name: canvasStrings.fitAll })).toBeTruthy();
    expect(screen.getByRole("button", { name: "画布标题" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: canvasStrings.addMaterialMenu })).toBeNull();
    expect(screen.queryByRole("button", { name: pluginsStrings.button })).toBeNull();
    expect(screen.queryByRole("button", { name: canvasStrings.tidy })).toBeNull();
    expect(screen.queryByRole("button", { name: canvasStrings.askXuegen })).toBeNull();
    fireEvent.click(button());
    expect(canvas().hasAttribute("data-view-only")).toBe(false);
    expect(savedView("a")).toEqual(viewBefore);
    expect(window.localStorage.getItem("xuegen.canvas.viewMode.page")).toBe("0");
    toggleView();
    expect(canvas().hasAttribute("data-view-only")).toBe(true);
    toggleView();
    expect(canvas().hasAttribute("data-view-only")).toBe(false);
  });

  it("开着时滚轮只上下走，左右丢掉；捏合不缩放但拦截；列表和输入框不抢，代码块横滑自己滚", async () => {
    docs.set("a", makeDoc("", [
      lessonCard("c1", "卡一", { paragraphs: ["第一句正文，带一点文字。"] }),
      node("n1", { x: 700, y: 0, text: "笔记文字" }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const body = container.querySelector<HTMLElement>('[data-node-slot="c1"] .bear-node-paras')!;
    const list = document.createElement("div");
    list.style.overflowY = "auto";
    Object.defineProperty(list, "scrollHeight", { value: 600, configurable: true });
    Object.defineProperty(list, "clientHeight", { value: 200, configurable: true });
    body.appendChild(list);
    const field = container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-note-md')!;
    const code = document.createElement("pre");
    code.style.overflowX = "auto";
    Object.defineProperty(code, "scrollWidth", { value: 900, configurable: true });
    Object.defineProperty(code, "clientWidth", { value: 300, configurable: true });
    body.appendChild(code);
    toggleView();
    const before = savedView("a");
    const diagonal = wheelOn(world, { deltaX: 60, deltaY: 80, clientX: 200, clientY: 200 }, 1000);
    expect(diagonal.defaultPrevented).toBe(true);
    const after = savedView("a");
    expect(after.x).toBe(before.x);
    expect(after.y).toBeCloseTo(before.y - 80);

    const horizontal = wheelOn(world, { deltaX: 80, deltaY: 5, clientX: 200, clientY: 200 }, 2000);
    expect(horizontal.defaultPrevented).toBe(true);
    expect(savedView("a")).toEqual(after);

    const beforePinch = savedView("a");
    const pinch = wheelOn(world, { deltaY: 20, ctrlKey: true, clientX: 200, clientY: 200 }, 3000);
    expect(pinch.defaultPrevented).toBe(true);
    expect(savedView("a")).toEqual(beforePinch);

    const beforeList = savedView("a");
    const onList = wheelOn(list, { deltaY: 60 }, 4000);
    expect(onList.defaultPrevented).toBe(true);
    expect(savedView("a").y).toBeCloseTo(beforeList.y - 60);

    const beforeField = savedView("a");
    const onField = wheelOn(field, { deltaY: 60 }, 5000);
    expect(onField.defaultPrevented).toBe(true);
    expect(savedView("a").y).toBeCloseTo(beforeField.y - 60);

    const beforeCode = savedView("a");
    const onCode = wheelOn(code, { deltaX: 80, deltaY: 5 }, 6000);
    expect(onCode.defaultPrevented).toBe(false);
    expect(savedView("a")).toEqual(beforeCode);
    const onBlank = wheelOn(world, { deltaX: 80, deltaY: 5 }, 7000);
    expect(onBlank.defaultPrevented).toBe(true);
    expect(savedView("a")).toEqual(beforeCode);
    const vertical = wheelOn(world, { deltaX: 60, deltaY: 80 }, 8000);
    expect(vertical.defaultPrevented).toBe(true);
    expect(savedView("a").x).toBe(beforeCode.x);
    expect(savedView("a").y).toBeCloseTo(beforeCode.y - 80);
  });

  it("开着时滑动归属 160ms 内不换对象：正文到长列表仍归画布，列表到正文画布不动", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, text: "甲" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const list = document.createElement("div");
    list.className = "bear-canvas-outline";
    list.style.overflowY = "auto";
    Object.defineProperty(list, "scrollHeight", { value: 800, configurable: true });
    Object.defineProperty(list, "clientHeight", { value: 300, configurable: true });
    const row = document.createElement("button");
    list.appendChild(row);
    canvas.appendChild(list);
    toggleView();

    const start = savedView("a");
    const fromWorld = wheelOn(world, { deltaY: 60 }, 1000);
    expect(fromWorld.defaultPrevented).toBe(true);
    const afterWorld = savedView("a");
    expect(afterWorld.y).toBeCloseTo(start.y - 60);

    const ontoList = wheelOn(row, { deltaY: 60 }, 1100);
    expect(ontoList.defaultPrevented).toBe(true);
    const afterList = savedView("a");
    expect(afterList.y).toBeCloseTo(afterWorld.y - 60);

    const listAgain = wheelOn(row, { deltaY: 60 }, 1300);
    expect(listAgain.defaultPrevented).toBe(false);
    expect(savedView("a")).toEqual(afterList);

    const ontoWorld = wheelOn(world, { deltaY: 60 }, 1400);
    expect(ontoWorld.defaultPrevented).toBe(false);
    expect(savedView("a")).toEqual(afterList);
  });

  it("开着时不能拖卡、拉线、双击新建、Delete 删除，点卡片和线不选中；空白处仍能四面移动", async () => {
    docs.set("a", makeDoc("", [
      node("a1", { x: 0, y: 0, text: "甲" }),
      node("b1", { x: 500, y: 0, text: "乙" }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const slot = container.querySelector<HTMLElement>('[data-node-slot="a1"]')!;
    const head = slot.querySelector<HTMLElement>(".bear-node-head")!;
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="a1"] .bear-node')!);
    await waitFor(() => expect(container.querySelector(".bear-canvas-node-tool")).not.toBeNull());
    const before = savedView("a");
    toggleView();
    expect(container.querySelector(".bear-canvas-node-tool")).toBeNull();
    expect(savedView("a")).toEqual(before);
    patchCalls.length = 0;

    const left = slot.style.left;
    fireEvent.pointerDown(head, { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(head, { pointerId: 1, clientX: 70, clientY: 50 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 70, clientY: 50 });
    expect(slot.style.left).toBe(left);
    expect(patchCalls).toHaveLength(0);

    const handle = container.querySelector<HTMLElement>('[data-node-slot="a1"] .bear-canvas-handle')!;
    const target = container.querySelector<HTMLElement>('[data-node-slot="b1"] .bear-node')!;
    fireEvent.pointerDown(handle, { button: 0, pointerId: 2, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(window, { pointerId: 2, clientX: 600, clientY: 20 });
    fireEvent.pointerUp(target, { pointerId: 2, clientX: 600, clientY: 20 });
    expect(patchCalls).toHaveLength(0);

    fireEvent.doubleClick(canvas, { clientX: 300, clientY: 200 });
    expect(patchCalls).toHaveLength(0);

    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="a1"] .bear-node')!);
    fireEvent.keyDown(canvas, { key: "Delete" });
    expect(patchCalls).toHaveLength(0);
    expect(container.querySelector('[data-selected]')).toBeNull();

    fireEvent.pointerDown(canvas, { button: 0, pointerId: 3, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(canvas, { pointerId: 3, clientX: 160, clientY: 140 });
    fireEvent.pointerUp(canvas, { pointerId: 3, clientX: 160, clientY: 140 });
    const after = savedView("a");
    expect(after.x).toBeCloseTo(before.x + 60);
    expect(after.y).toBeCloseTo(before.y + 40);
    expect(after.scale).toBe(before.scale);
  });

  it("开着时笔记只读、× 不显示、选中文字不弹浮条，往画布页拖文件不放", async () => {
    docs.set("a", makeDoc("", [
      lessonCard("c1", "卡一", { paragraphs: ["第一句正文。"] }),
      node("n1", { x: 700, y: 0, text: "笔记文字" }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    toggleView();
    const note = container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-note-md')!;
    expect(note.textContent).toContain("笔记文字");
    expect(container.querySelector('[data-node-slot="n1"] textarea')).toBeNull();
    fireEvent.doubleClick(note);
    expect(container.querySelector('[data-node-slot="n1"] textarea')).toBeNull();
    expect(container.querySelector('[data-node-slot="n1"] .bear-node-x')).toBeNull();
    const paragraph = container.querySelector('[data-node-slot="c1"] .bear-lesson-p')!;
    selectText(paragraph, 0, 4);
    act(() => {
      document.dispatchEvent(new Event("selectionchange"));
    });
    expect(container.querySelector(".bear-canvas-sel-float")).toBeNull();
    window.getSelection()?.removeAllRanges();

    patchCalls.length = 0;
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.dragOver(canvas, { dataTransfer: { types: ["Files"], files: [] } });
    fireEvent.drop(canvas, {
      clientX: 200,
      clientY: 200,
      dataTransfer: { types: ["Files"], files: [new File(["x"], "a.pdf", { type: "application/pdf" })] },
    });
    expect(patchCalls).toHaveLength(0);
    expect(container.querySelector(".bear-mat-placeholder")).toBeNull();
  });

  it("开着时问学根收起不显示，⌘J 叫出输入框，发送后又不显示", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, text: "甲" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    toggleView();
    expect(container.querySelector(".bear-canvas-ask")).toBeNull();
    fireEvent.keyDown(window, { key: "j", metaKey: true });
    const area = container.querySelector<HTMLTextAreaElement>(".bear-canvas-ask-input")!;
    expect(area).not.toBeNull();
    fireEvent.change(area, { target: { value: "问一下" } });
    fireEvent.keyDown(area, { key: "Enter" });
    await waitFor(() => expect(askCalls()).toHaveLength(1));
    expect(container.querySelector(".bear-canvas-ask")).toBeNull();
  });

  it("开着时双击卡片仍能放大，点原书页码照常", async () => {
    docs.set("a", makeDoc("", [lessonCard("c1", "卡一")]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    toggleView();
    const card = container.querySelector<HTMLElement>('[data-node-slot="c1"] .bear-node')!;
    fireEvent.doubleClick(card);
    await waitFor(() => expect(savedView("a").scale).toBe(1));
    expect(container.querySelector(".bear-canvas-node-tool")).toBeNull();
  });
});

describe("CanvasPage 笔记排版和改字", () => {
  function noteBody(container: HTMLElement, id: string): HTMLElement | null {
    return container.querySelector<HTMLElement>(`[data-node-slot="${id}"] .bear-note-md`);
  }

  function noteArea(container: HTMLElement, id: string): HTMLTextAreaElement | null {
    return container.querySelector<HTMLTextAreaElement>(`[data-node-slot="${id}"] textarea`);
  }

  async function openNote(container: HTMLElement, id: string): Promise<HTMLTextAreaElement> {
    const body = noteBody(container, id);
    if (body === null) throw new Error(`no note body ${id}`);
    fireEvent.doubleClick(body);
    return waitFor(() => {
      const area = noteArea(container, id);
      if (area === null) throw new Error(`no note textarea ${id}`);
      return area;
    });
  }

  function blurActive(): void {
    act(() => {
      const active = document.activeElement;
      if (active instanceof HTMLElement) active.blur();
    });
  }

  function undoKey(): void {
    fireEvent.keyDown(window, { key: "z", metaKey: true });
  }

  function setView(id: string, view: { x: number; y: number; scale: number }): void {
    window.localStorage.setItem(`xuegen.canvas.view.${id}`, JSON.stringify(view));
  }

  function savedView(id: string): { x: number; y: number; scale: number } {
    return JSON.parse(window.localStorage.getItem(`xuegen.canvas.view.${id}`) ?? "null") as {
      x: number;
      y: number;
      scale: number;
    };
  }

  function noteCard(id: string, x = 0, y = 0): CanvasDocNode {
    return node(id, {
      x,
      y,
      width: 480,
      height: 160,
      text: "## 讲解",
      xuegen: { kind: "card", card: { n: 1, total: 1, title: "讲解", paragraphs: ["正文"], terms: [] }, summary: "小结", source: { material: "m1", section: "s1", title: "Ch1" }, at: NOW },
    });
  }

  it("平时排好，双击改原文，blur 后排回去且文件里是一个字符不差的原文", async () => {
    const raw = "# 标题\n**粗**";
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, text: raw })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await waitFor(() => expect(container.querySelector(".bear-note-md h1")?.textContent).toBe("标题"));
    expect(container.querySelector(".bear-note-md strong")?.textContent).toBe("粗");
    expect(container.querySelectorAll("textarea")).toHaveLength(0);
    const area = await openNote(container, "n1");
    expect(area.value).toBe(raw);
    await waitFor(() => expect(document.activeElement).toBe(area));
    expect(area.selectionStart).toBe(raw.length);
    expect(area.selectionEnd).toBe(raw.length);
    fireEvent.change(area, { target: { value: "# 新标题\n**粗**改" } });
    blurActive();
    await waitFor(() => expect(container.querySelector(".bear-note-md h1")?.textContent).toBe("新标题"));
    expect(container.querySelector(".bear-note-md strong")?.textContent).toBe("粗");
    expect(container.querySelector('[data-node-slot="n1"] textarea')).toBeNull();
    await waitFor(() => expect(docs.get("a")?.nodes[0]?.text).toBe("# 新标题\n**粗**改"));
  });

  it("打开、选中、拖动、双击又不改就离开，不写文字也不多一步撤回", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, text: "甲" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const head = container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-node-head')!;
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.click(head);
    fireEvent.pointerDown(head, { button: 0, pointerId: 71, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(head, { pointerId: 71, clientX: 50, clientY: 20 });
    fireEvent.pointerUp(canvas, { pointerId: 71, clientX: 50, clientY: 20 });
    await waitFor(() => expect(docs.get("a")?.nodes[0]).toMatchObject({ x: 50, y: 20 }));
    const patchesAfterDrag = patchCalls.length;
    const area = await openNote(container, "n1");
    expect(area.value).toBe("甲");
    blurActive();
    await waitFor(() => expect(noteArea(container, "n1")).toBeNull());
    expect(patchCalls).toHaveLength(patchesAfterDrag);
    expect(docs.get("a")?.nodes[0]?.text).toBe("甲");
    undoKey();
    await waitFor(() => expect(docs.get("a")?.nodes[0]).toMatchObject({ x: 0, y: 0 }));
    expect(docs.get("a")?.nodes[0]?.text).toBe("甲");
    expect(screen.getByRole("status").textContent).toBe(canvasStrings.undoDone("移动"));
  });

  it("连打几个字再点别处，⌘Z 一次回到改之前", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, text: "甲" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const area = await openNote(container, "n1");
    fireEvent.change(area, { target: { value: "甲一" } });
    fireEvent.change(area, { target: { value: "甲一二" } });
    fireEvent.change(area, { target: { value: "甲一二三" } });
    blurActive();
    await waitFor(() => expect(noteArea(container, "n1")).toBeNull());
    undoKey();
    await waitFor(() => expect(docs.get("a")?.nodes[0]?.text).toBe("甲"));
    expect(container.querySelector(".bear-note-md")?.textContent).toContain("甲");
    expect(screen.getByRole("status").textContent).toBe(canvasStrings.undoDone("改笔记"));
  });

  it("Esc 和 ⌘回车排回去，卡还选着，再按 Esc 才取消选中；输入法选字时不退出", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, text: "甲" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const head = container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-node-head')!;
    fireEvent.click(head);
    await waitFor(() => expect(container.querySelector(".bear-node[data-selected]")).not.toBeNull());
    let area = await openNote(container, "n1");
    fireEvent.keyDown(area, { key: "Escape" });
    await waitFor(() => expect(noteArea(container, "n1")).toBeNull());
    expect(container.querySelector(".bear-node[data-selected]")).not.toBeNull();
    expect(document.activeElement).toBe(canvas);
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(container.querySelector(".bear-node[data-selected]")).toBeNull();

    fireEvent.click(head);
    area = await openNote(container, "n1");
    fireEvent.keyDown(area, { key: "Enter", metaKey: true });
    await waitFor(() => expect(noteArea(container, "n1")).toBeNull());
    expect(container.querySelector(".bear-node[data-selected]")).not.toBeNull();

    area = await openNote(container, "n1");
    fireEvent.keyDown(area, { key: "Escape", isComposing: true });
    expect(noteArea(container, "n1")).toBe(area);
    fireEvent.keyDown(area, { key: "Escape", keyCode: 229 });
    expect(noteArea(container, "n1")).toBe(area);
  });

  it("改着 A 去双击 B，A 排回去 B 在改；改着删卡和撤销都不留编辑状态", async () => {
    docs.set("a", makeDoc("", [
      node("a", { x: 0, y: 0, text: "甲" }),
      node("b", { x: 400, y: 0, text: "乙" }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await waitFor(() => expect(noteBody(container, "a")).not.toBeNull());
    expect(noteBody(container, "b")).not.toBeNull();
    await openNote(container, "a");
    const areaB = await openNote(container, "b");
    expect(noteArea(container, "a")).toBeNull();
    expect(noteBody(container, "a")?.textContent).toBe("甲");
    expect(areaB.value).toBe("乙");

    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="b"] .bear-node-x')!);
    await waitFor(() => expect(docs.get("a")?.nodes.some((entry) => entry.id === "b")).toBe(false));
    expect(container.querySelector("textarea")).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(docs.get("a")?.nodes.some((entry) => entry.id === "b")).toBe(true));
    await waitFor(() => expect(noteBody(container, "b")?.textContent).toBe("乙"));
    expect(container.querySelector("textarea")).toBeNull();
  });

  it("改着换画布和打开查看都不留编辑状态", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, text: "甲" })]));
    docs.set("b", makeDoc("", [node("n2", { x: 0, y: 0, text: "乙" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    setView("b", { x: 0, y: 0, scale: 1 });
    const { container, rerender } = renderPage("a");
    await screen.findAllByText("甲");
    await openNote(container, "n1");
    rerender(<CanvasPage {...canvasProps("b")} />);
    await waitFor(() => expect(noteBody(container, "n2")?.textContent).toBe("乙"));
    expect(container.querySelector("textarea")).toBeNull();

    const second = renderPage("a");
    await waitFor(() => expect(noteBody(second.container, "n1")?.textContent).toBe("甲"));
    await openNote(second.container, "n1");
    fireEvent.click(screen.getAllByRole("button", { name: canvasStrings.view }).at(-1)!);
    await waitFor(() => expect(noteArea(second.container, "n1")).toBeNull());
    expect(noteBody(second.container, "n1")?.textContent).toBe("甲");
    fireEvent.click(screen.getAllByRole("button", { name: canvasStrings.view }).at(-1)!);
    expect(noteArea(second.container, "n1")).toBeNull();
  });

  it("切窗口时 blur 但 document.activeElement 还是 textarea，不结束改字", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, text: "甲" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const area = await openNote(container, "n1");
    expect(document.activeElement).toBe(area);
    fireEvent.blur(area);
    expect(document.activeElement).toBe(area);
    expect(noteArea(container, "n1")).toBe(area);
    blurActive();
    await waitFor(() => expect(noteArea(container, "n1")).toBeNull());
  });

  it("近看选中笔记按回车改字，远看和讲解卡按回车照旧放大", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 120, y: 200, text: "笔记" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const near = renderPage("a");
    await waitFor(() => expect(noteBody(near.container, "n1")).not.toBeNull());
    const nearCanvas = near.container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.click(near.container.querySelector<HTMLElement>('[data-node-slot="n1"] .bear-node-head')!);
    fireEvent.keyDown(nearCanvas, { key: "Enter" });
    await waitFor(() => expect(noteArea(near.container, "n1")).not.toBeNull());
    near.unmount();

    docs.set("b", makeDoc("", [node("n2", { x: 120, y: 200, text: "笔记" })]));
    setView("b", { x: 0, y: 0, scale: 0.3 });
    const far = renderPage("b");
    await screen.findAllByText("笔记");
    const farCanvas = far.container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.click(far.container.querySelector<HTMLElement>('[data-node-slot="n2"] .bear-node-head')!);
    fireEvent.keyDown(farCanvas, { key: "Enter" });
    await waitFor(() => expect(savedView("b").scale).toBe(1));
    far.unmount();

    docs.set("c", makeDoc("", [noteCard("c1", 120, 200)]));
    setView("c", { x: 0, y: 0, scale: 0.8 });
    const card = renderPage("c");
    await screen.findAllByText("讲解");
    const cardCanvas = card.container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.click(card.container.querySelector<HTMLElement>('[data-node-slot="c1"] .bear-node-head')!);
    fireEvent.keyDown(cardCanvas, { key: "Enter" });
    await waitFor(() => expect(savedView("c").scale).toBe(1));
  });

  it("在正文上按下拖动移动卡片，点链接不拖也不进入改字", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, text: "看 [链接](https://example.com/a) 和正文" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await waitFor(() => expect(container.querySelector(".bear-note-md a")).not.toBeNull());
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const paragraph = container.querySelector<HTMLElement>(".bear-note-md p")!;
    fireEvent.pointerDown(paragraph, { button: 0, pointerId: 72, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(paragraph, { pointerId: 72, clientX: 60, clientY: 30 });
    fireEvent.pointerUp(canvas, { pointerId: 72, clientX: 60, clientY: 30 });
    await waitFor(() => expect(docs.get("a")?.nodes[0]).toMatchObject({ x: 50, y: 20 }));
    const before = patchCalls.length;
    const link = container.querySelector<HTMLElement>(".bear-note-md a")!;
    fireEvent.pointerDown(link, { button: 0, pointerId: 73, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(link, { pointerId: 73, clientX: 80, clientY: 50 });
    fireEvent.pointerUp(canvas, { pointerId: 73, clientX: 80, clientY: 50 });
    expect(docs.get("a")?.nodes[0]).toMatchObject({ x: 50, y: 20 });
    expect(patchCalls).toHaveLength(before);
    fireEvent.doubleClick(link);
    expect(container.querySelector("textarea")).toBeNull();
  });

  it("改一张时别的笔记卡不重渲染", async () => {
    docs.set("a", makeDoc("", [
      node("a", { x: 0, y: 0, text: "甲" }),
      node("b", { x: 400, y: 0, text: "乙" }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await waitFor(() => expect(noteBody(container, "a")).not.toBeNull());
    expect(noteBody(container, "b")).not.toBeNull();
    cardRenders.byId = {};
    const area = await openNote(container, "a");
    expect(cardRenders.byId["b"] ?? 0).toBe(0);
    fireEvent.change(area, { target: { value: "甲改" } });
    expect(cardRenders.byId["b"] ?? 0).toBe(0);
  });

  it("远看显示压平的一行字，不带 # 和 *", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, text: "# 标题\n**粗**" })]));
    setView("a", { x: 0, y: 0, scale: 0.3 });
    const { container } = renderPage("a");
    const farText = await waitFor(() => {
      const element = container.querySelector<HTMLElement>(".bear-note-far-text");
      if (element === null) throw new Error("no far note text");
      return element;
    });
    expect(farText.textContent).toBe("标题 粗");
    expect(farText.textContent).not.toContain("#");
    expect(farText.textContent).not.toContain("*");
  });

  it("查看里笔记排好不能改，空笔记写（空）", async () => {
    docs.set("a", makeDoc("", [
      node("n1", { x: 0, y: 0, text: "# 标题\n**粗**" }),
      node("n2", { x: 400, y: 0, text: "" }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await waitFor(() => expect(container.querySelector(".bear-note-md h1")?.textContent).toBe("标题"));
    expect(container.querySelector(".bear-note-md strong")?.textContent).toBe("粗");
    expect(container.querySelector('[data-node-slot="n2"] .bear-note-md')?.textContent).toBe(canvasStrings.noteEmptyHint);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.view }));
    await waitFor(() => expect(container.querySelector(".bear-canvas")?.hasAttribute("data-view-only")).toBe(true));
    expect(container.querySelector(".bear-note-md h1")?.textContent).toBe("标题");
    expect(container.querySelector(".bear-note-md strong")?.textContent).toBe("粗");
    expect(container.querySelector('[data-node-slot="n2"] .bear-note-md')?.textContent).toBe("（空）");
    expect(container.querySelector("textarea")).toBeNull();
    fireEvent.doubleClick(container.querySelector('[data-node-slot="n1"] .bear-note-md')!);
    expect(container.querySelector("textarea")).toBeNull();
  });

  it("按在卡片上先不抓指针，挪动超过 3px 才抓；空白处按下照旧抓", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, text: "甲" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await waitFor(() => expect(noteBody(container, "n1")).not.toBeNull());
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const capture = vi.fn();
    const release = vi.fn();
    Object.defineProperty(canvas, "setPointerCapture", { value: capture, configurable: true });
    Object.defineProperty(canvas, "releasePointerCapture", { value: release, configurable: true });
    const body = noteBody(container, "n1")!;

    fireEvent.pointerDown(body, { button: 0, pointerId: 301, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(body, { pointerId: 301, clientX: 10, clientY: 10 });
    expect(capture).not.toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();

    fireEvent.pointerDown(body, { button: 0, pointerId: 302, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(body, { pointerId: 302, clientX: 10, clientY: 0 });
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(302);
    fireEvent.pointerUp(canvas, { pointerId: 302, clientX: 10, clientY: 0 });
    await waitFor(() => expect(docs.get("a")?.nodes[0]).toMatchObject({ x: 10, y: 0 }));
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(302);

    capture.mockClear();
    release.mockClear();
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 303, clientX: 200, clientY: 200 });
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(303);
    fireEvent.pointerUp(canvas, { pointerId: 303, clientX: 200, clientY: 200 });
    expect(release).toHaveBeenCalledWith(303);
  });

  it("查看中途打断拖动时，没抓过的不释放，抓过的才释放", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, text: "甲" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await waitFor(() => expect(noteBody(container, "n1")).not.toBeNull());
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const release = vi.fn();
    Object.defineProperty(canvas, "releasePointerCapture", { value: release, configurable: true });
    const body = noteBody(container, "n1")!;

    fireEvent.pointerDown(body, { button: 0, pointerId: 304, clientX: 0, clientY: 0 });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.view }));
    await waitFor(() => expect(canvas.hasAttribute("data-view-only")).toBe(true));
    expect(release).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.view }));
    await waitFor(() => expect(canvas.hasAttribute("data-view-only")).toBe(false));

    fireEvent.pointerDown(body, { button: 0, pointerId: 305, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(body, { pointerId: 305, clientX: 10, clientY: 0 });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.view }));
    await waitFor(() => expect(canvas.hasAttribute("data-view-only")).toBe(true));
    expect(release).toHaveBeenCalledWith(305);
  });

  it("严格模式下双击空白新建，照样直接进去写", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, text: "甲" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = render(
      <StrictMode>
        <CanvasPage {...canvasProps("a")} />
      </StrictMode>,
    );
    await waitFor(() => expect(noteBody(container, "n1")).not.toBeNull());
    fireEvent.doubleClick(container.querySelector<HTMLElement>(".bear-canvas")!, { clientX: 600, clientY: 500 });
    await waitFor(() => expect(container.querySelectorAll(".bear-node textarea")).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.activeElement).toBe(container.querySelector(".bear-node textarea"));
  });

  it("抓了指针浏览器会把 dblclick 算到画布根：双击卡片不抓，只进入改字，不多出卡片", async () => {
    docs.set("a", makeDoc("", [node("n1", { x: 0, y: 0, text: "甲" })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await waitFor(() => expect(noteBody(container, "n1")).not.toBeNull());
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    let captured = false;
    Object.defineProperty(canvas, "setPointerCapture", {
      value: () => {
        captured = true;
      },
      configurable: true,
    });
    const body = noteBody(container, "n1")!;
    fireEvent.pointerDown(body, { button: 0, pointerId: 401, clientX: 20, clientY: 20 });
    fireEvent.pointerUp(body, { pointerId: 401, clientX: 20, clientY: 20 });
    fireEvent.doubleClick(captured ? canvas : body, { clientX: 20, clientY: 20 });
    await waitFor(() => expect(noteArea(container, "n1")).not.toBeNull());
    expect(docs.get("a")?.nodes).toHaveLength(1);
  });
});

describe("CanvasPage 画布组标题胶囊", () => {
  function setView(id: string, view: { x: number; y: number; scale: number }): void {
    window.localStorage.setItem(`xuegen.canvas.view.${id}`, JSON.stringify(view));
  }

  function savedView(id: string): { x: number; y: number; scale: number } {
    return JSON.parse(window.localStorage.getItem(`xuegen.canvas.view.${id}`) ?? "null") as {
      x: number;
      y: number;
      scale: number;
    };
  }

  function pill(id: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
    return node(id, { width: 220, height: 80, text: "# 组标题", xuegen: { kind: "note", shape: "pill" }, ...over });
  }

  function slotOf(container: HTMLElement, id: string): HTMLElement {
    return container.querySelector<HTMLElement>(`[data-node-slot="${id}"]`)!;
  }

  it("胶囊去掉开头 #、空胶囊写双击写字，双击任何地方改字看得到 #，Esc 排回去，title 是全文", async () => {
    docs.set("a", makeDoc("", [
      pill("p1", { x: 0, y: 0, text: "# 组标题" }),
      pill("p2", { x: 0, y: 100, text: "#" }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await waitFor(() =>
      expect(container.querySelector('[data-node-slot="p1"] .bear-note-md')?.textContent).toBe("组标题"),
    );
    const body = container.querySelector<HTMLElement>('[data-node-slot="p1"] .bear-note-md')!;
    expect(body.textContent).not.toContain("#");
    expect(body.getAttribute("title")).toBe("# 组标题");
    expect(container.querySelector('[data-node-slot="p1"] .bear-node')?.getAttribute("title")).toBe("# 组标题");
    expect(container.querySelector('[data-node-slot="p2"] .bear-note-md')?.textContent).toBe(
      canvasStrings.noteEmptyHint,
    );

    fireEvent.doubleClick(slotOf(container, "p1").querySelector<HTMLElement>(".bear-node")!);
    const area = await waitFor(() => {
      const element = container.querySelector<HTMLTextAreaElement>('[data-node-slot="p1"] textarea');
      if (element === null) throw new Error("no pill textarea");
      return element;
    });
    expect(area.value).toBe("# 组标题");
    fireEvent.keyDown(area, { key: "Escape" });
    await waitFor(() => expect(container.querySelector('[data-node-slot="p1"] textarea')).toBeNull());
    expect(container.querySelector('[data-node-slot="p1"] .bear-note-md')?.textContent).toBe("组标题");
  });

  it("胶囊整个都能拖，x 按钮一直在 DOM 里、键盘能按、删除能撤回，查看里没有", async () => {
    docs.set("a", makeDoc("", [pill("p1", { x: 0, y: 0 })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await waitFor(() => expect(container.querySelector('[data-node-slot="p1"] .bear-note-md')).not.toBeNull());
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const nodeElement = slotOf(container, "p1").querySelector<HTMLElement>(".bear-node")!;
    fireEvent.pointerDown(nodeElement, { button: 0, pointerId: 801, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(nodeElement, { pointerId: 801, clientX: 60, clientY: 30 });
    fireEvent.pointerUp(canvas, { pointerId: 801, clientX: 60, clientY: 30 });
    await waitFor(() => expect(docs.get("a")?.nodes[0]).toMatchObject({ x: 50, y: 20 }));

    const x = slotOf(container, "p1").querySelector<HTMLButtonElement>(".bear-node-x")!;
    expect(x).not.toBeNull();
    expect(x.tabIndex).not.toBe(-1);
    x.focus();
    expect(document.activeElement).toBe(x);
    fireEvent.click(x);
    await waitFor(() => expect(docs.get("a")?.nodes).toHaveLength(0));
    fireEvent.keyDown(window, { key: "z", metaKey: true });
    await waitFor(() => expect(docs.get("a")?.nodes).toHaveLength(1));
    await waitFor(() => expect(slotOf(container, "p1").querySelector(".bear-node-x")).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.view }));
    await waitFor(() => expect(canvas.hasAttribute("data-view-only")).toBe(true));
    expect(container.querySelector(".bear-node-x")).toBeNull();
  });

  it("胶囊拖动、上色、改字、改形状都不改文件里的宽高，方框照旧会写", async () => {
    docs.set("a", makeDoc("", [pill("p1", { x: 0, y: 0, width: 220, height: 80 })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await waitFor(() => expect(container.querySelector('[data-node-slot="p1"] .bear-note-md')).not.toBeNull());
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const nodeElement = slotOf(container, "p1").querySelector<HTMLElement>(".bear-node")!;

    fireEvent.click(nodeElement);
    const tool = await waitFor(() => {
      const element = container.querySelector<HTMLElement>(".bear-canvas-node-tool");
      if (element === null) throw new Error("no tool");
      return element;
    });
    fireEvent.click(within(tool).getByRole("button", { name: canvasStrings.colorNames["5"] }));
    await waitFor(() => expect(docs.get("a")?.nodes[0]?.color).toBe("5"));
    expect(docs.get("a")?.nodes[0]).toMatchObject({ width: 220, height: 80 });

    fireEvent.pointerDown(nodeElement, { button: 0, pointerId: 802, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(nodeElement, { pointerId: 802, clientX: 50, clientY: 20 });
    fireEvent.pointerUp(canvas, { pointerId: 802, clientX: 50, clientY: 20 });
    await waitFor(() => expect(docs.get("a")?.nodes[0]).toMatchObject({ x: 40, y: 10 }));
    expect(docs.get("a")?.nodes[0]).toMatchObject({ width: 220, height: 80 });

    fireEvent.doubleClick(nodeElement);
    const area = await waitFor(() => {
      const element = container.querySelector<HTMLTextAreaElement>('[data-node-slot="p1"] textarea');
      if (element === null) throw new Error("no pill textarea");
      return element;
    });
    fireEvent.change(area, { target: { value: "# 新标题" } });
    fireEvent.keyDown(area, { key: "Escape" });
    await waitFor(() => expect(container.querySelector('[data-node-slot="p1"] textarea')).toBeNull());
    await waitFor(() => expect(docs.get("a")?.nodes[0]?.text).toBe("# 新标题"));
    expect(docs.get("a")?.nodes[0]).toMatchObject({ width: 220, height: 80 });

    fireEvent.click(slotOf(container, "p1").querySelector<HTMLElement>(".bear-node")!);
    const toolAgain = await waitFor(() => {
      const element = container.querySelector<HTMLElement>(".bear-canvas-node-tool");
      if (element === null) throw new Error("no tool");
      return element;
    });
    fireEvent.click(within(toolAgain).getByRole("button", { name: canvasStrings.shapeBox }));
    await waitFor(() => expect(docs.get("a")?.nodes[0]?.xuegen.shape).toBe("box"));
    expect(docs.get("a")?.nodes[0]).toMatchObject({ width: 220, height: 80 });
    expect(slotOf(container, "p1").style.width).toBe("220px");
    fireEvent.click(within(toolAgain).getByRole("button", { name: canvasStrings.shapePill }));
    await waitFor(() => expect(docs.get("a")?.nodes[0]?.xuegen.shape).toBe("pill"));
    expect(docs.get("a")?.nodes[0]).toMatchObject({ width: 220, height: 80 });
    expect(slotOf(container, "p1").style.width).toBe("fit-content");
    expect(container.querySelector('[data-node-slot="p1"] .bear-note-md')?.textContent).toBe("新标题");
  });

  it("方框笔记拖动仍会写入量到的宽高，打开带胶囊的画布不写文件", async () => {
    docs.set("a", makeDoc("", [
      node("b1", { x: 0, y: 0, width: 200, height: 80, text: "方框", xuegen: { kind: "note", shape: "box" } }),
    ]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await waitFor(() => expect(container.querySelector('[data-node-slot="b1"] .bear-note-md')).not.toBeNull());
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const body = container.querySelector<HTMLElement>('[data-node-slot="b1"] .bear-note-md')!;
    fireEvent.pointerDown(body, { button: 0, pointerId: 803, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(body, { pointerId: 803, clientX: 50, clientY: 20 });
    fireEvent.pointerUp(canvas, { pointerId: 803, clientX: 50, clientY: 20 });
    await waitFor(() => expect(docs.get("a")?.nodes[0]).toMatchObject({ x: 40, y: 10 }));
    expect(docs.get("a")?.nodes[0]).toMatchObject({ width: 340, height: 80 });
    container.remove();
    patchCalls.length = 0;
    docs.set("b", makeDoc("", [pill("p1", { x: 0, y: 0, width: 220, height: 70 })]));
    renderPage("b");
    await waitFor(() => expect(document.querySelector('[data-node-slot="p1"] .bear-note-md')).not.toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(patchCalls).toHaveLength(0);
    expect(docs.get("b")?.nodes[0]).toMatchObject({ width: 220, height: 70 });
  });

  it("远看放大到胶囊时用量到的宽度居中", async () => {
    offsetWidthSpy.mockImplementation(function (this: HTMLElement) {
      return this.dataset?.shape === "pill" ? 200 : 340;
    });
    docs.set("a", makeDoc("", [pill("p1", { x: 120, y: 200, width: 220, height: 80 })]));
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await waitFor(() => expect(slotOf(container, "p1").style.visibility).not.toBe("hidden"));
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    for (let index = 0; index < 6; index += 1) {
      fireEvent.click(screen.getByRole("button", { name: canvasStrings.zoomOut }));
    }
    await waitFor(() => expect(canvas.hasAttribute("data-far")).toBe(true));
    expect(slotOf(container, "p1").querySelector<HTMLElement>(".bear-node")?.getAttribute("title")).toBe(
      canvasStrings.zoomCardTitle,
    );
    fireEvent.click(slotOf(container, "p1").querySelector<HTMLElement>(".bear-node")!);
    fireEvent.keyDown(canvas, { key: "Enter" });
    await waitFor(() => expect(savedView("a")).toEqual({ x: 400 - (120 + 100), y: 64 - 200, scale: 1 }));
  });
});

describe("发请求前先写完留着的画布改动", () => {
  it("打开后马上点讲这节：请求发出前留着的高度已经写进文件", async () => {
    docs.set("a", makeDoc("", [
      materialNode("m1", {
        sections: [{ id: "s3", level: 1, title: "Ch2", from: 20, to: 40 }],
        teach: {
          s3: { status: "teaching", plan: [{ title: "A" }, { title: "B" }, { title: "C" }], cards: ["c1"] },
        },
      }),
      node("c1", {
        x: 480,
        y: 0,
        width: 480,
        height: 80,
        text: "## 卡1",
        xuegen: {
          kind: "card",
          card: { n: 1, total: 3, title: "卡1", paragraphs: ["正文"], terms: [] },
          summary: "小结",
          source: { material: "m1", section: "s3", title: "Ch2" },
          at: NOW,
        },
      }),
    ]));
    renderPage("a");
    await screen.findByText("卡1");
    expect(patchCalls).toHaveLength(0);
    const seen: CanvasDoc[] = [];
    clientMock.send.mockImplementation((message: Record<string, unknown>) => {
      if (message.type === "canvas-teach") seen.push(JSON.parse(JSON.stringify(docs.get("a"))) as CanvasDoc);
    });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.teachNext }));
    await waitFor(() => expect(screen.queryByRole("button", { name: canvasStrings.teachNext })).toBeNull());
    await waitFor(() => expect(seen).toHaveLength(1));
    expect(seen[0]?.nodes.find((item) => item.id === "m1")?.height).toBe(80);
    expect(patchCalls[0]?.patch).toMatchObject({
      quiet: true,
      setNodes: [{ id: "m1", height: 80 }],
    });
  });

  it("打开后马上提问：请求发出前留着的高度已经写进文件", async () => {
    docs.set("a", makeDoc("", [materialNode("m1")]));
    const { container } = renderPage("a");
    await screen.findByText("CTM 第 4 章");
    expect(patchCalls).toHaveLength(0);
    const seen: CanvasDoc[] = [];
    clientMock.send.mockImplementation((message: Record<string, unknown>) => {
      if (message.type === "canvas-ask") seen.push(JSON.parse(JSON.stringify(docs.get("a"))) as CanvasDoc);
    });
    openAsk(container);
    const area = screen.getByPlaceholderText(canvasStrings.askPlaceholder);
    fireEvent.change(area, { target: { value: "问一句" } });
    fireEvent.keyDown(area, { key: "Enter" });
    await waitFor(() => expect(seen).toHaveLength(1));
    expect(seen[0]?.nodes.find((item) => item.id === "m1")?.height).toBe(80);
    expect(patchCalls[0]?.patch).toMatchObject({
      quiet: true,
      setNodes: [{ id: "m1", height: 80 }],
    });
  });
});
