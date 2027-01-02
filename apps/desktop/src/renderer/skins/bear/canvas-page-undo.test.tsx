import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  emptyRest,
  type CanvasDoc,
  type CanvasDocEdge,
  type CanvasDocNode,
  type CanvasPatch,
} from "@shared/canvas-doc.js";
import { VaultReloadProvider, useVaultReloadAll } from "../../core/board/reload-registry.js";
import { resetAskStore } from "../../core/canvas/ask-store.js";
import { resetFindStore } from "../../core/canvas/find-store.js";
import { resetGradeStore } from "../../core/canvas/grade-store.js";
import { resetLinkStore } from "../../core/canvas/link-store.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { resetTeachStore } from "../../core/canvas/teach-store.js";
import { clearUndoStore } from "../../core/canvas/undo-store.js";
import { CanvasPage, type CanvasPageProps } from "./canvas-page.js";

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

let docs: Map<string, CanvasDoc>;
let patchCalls: Array<{ id: string; patch: CanvasPatch }>;
let addMaterialImpl: (request: Record<string, unknown>) => Promise<unknown>;
let nextMaterial: number;

function ReloadButton() {
  const reload = useVaultReloadAll();
  return (
    <button type="button" className="reload-vault" onClick={() => reload()}>
      reload
    </button>
  );
}

class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}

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

function edge(id: string, fromNode: string, toNode: string, by: "flow" | "ai" | "user" = "user"): CanvasDocEdge {
  return { id, fromNode, toNode, xuegen: { by } };
}

function makeDoc(
  title = "画布",
  nodes: CanvasDocNode[] = [],
  edges: CanvasDocEdge[] = [],
  subject: string | null = null,
  updated = NOW,
): CanvasDoc {
  const doc = emptyCanvasDoc({ title, subject, now: NOW });
  return { ...doc, nodes, edges, rest: emptyRest(), xuegen: { ...doc.xuegen, updated } };
}

function materialNode(id: string, over: Record<string, unknown> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 320,
    height: 240,
    text: "# 资料",
    xuegen: {
      kind: "material",
      format: "md",
      title: "资料",
      file: "raw/articles/a.md",
      status: "ready",
      sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 1 }],
      ...over,
    },
  };
}

function lessonCard(id: string, title: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
  return node(id, {
    x: 480,
    y: 0,
    width: 480,
    height: 200,
    text: `## ${title}`,
    xuegen: {
      kind: "card",
      card: { n: 1, total: 1, title, paragraphs: ["正文第一句。"], terms: [] },
      summary: "小结内容",
      source: { material: "m1", section: "s3", title: "Ch2" },
      at: NOW,
    },
    ...over,
  });
}

async function defaultAddMaterial(request: Record<string, unknown>): Promise<unknown> {
  const id = request.id as string;
  const doc = docs.get(id);
  if (doc === undefined) return { ok: false, code: "invalid-request", error: "找不到画布。" };
  const source = request.source as Record<string, string>;
  const file = source.path !== undefined ? `raw/articles/${source.path.split("/").pop() ?? "file"}` : (source.url ?? "raw/articles/web.md");
  const title = source.path !== undefined ? (source.path.split("/").pop() ?? "file") : (source.url ?? file);
  const nodeId = `mat-${nextMaterial++}`;
  const added = materialNode(nodeId, { title, file, format: file.endsWith(".pdf") ? "pdf" : "md" });
  added.x = request.x as number;
  added.y = request.y as number;
  docs.set(id, { ...doc, nodes: [...doc.nodes, added], xuegen: { ...doc.xuegen, updated: `u-mat-${nextMaterial}` } });
  return { ok: true, data: { nodeId, status: "ready", reused: false } };
}

beforeEach(() => {
  resetTeachStore();
  resetAskStore();
  resetGradeStore();
  resetLinkStore();
  resetFindStore();
  clearUndoStore();
  docs = new Map();
  patchCalls = [];
  nextMaterial = 1;
  addMaterialImpl = defaultAddMaterial;
  clientMock.pathForFile.mockReset();
  clientMock.send.mockReset();
  clientMock.listeners.length = 0;
  window.localStorage.clear();
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    const kind = request.kind as string;
    if (kind === "canvas.read") {
      const id = request.id as string;
      const doc = docs.get(id);
      if (doc === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      return Promise.resolve({ ok: true, data: doc });
    }
    if (kind === "canvas.patch") {
      const id = request.id as string;
      const patch = request.patch as CanvasPatch;
      const current = docs.get(id);
      if (current === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      patchCalls.push({ id, patch });
      const result = applyCanvasPatch(current, patch, NOW);
      if (!result.ok) return Promise.resolve({ ok: false, code: "invalid-request", error: result.reason });
      const next = { ...result.doc, xuegen: { ...result.doc.xuegen, updated: `u-${Date.now()}-${Math.random()}` } };
      docs.set(id, next);
      return Promise.resolve({ ok: true, data: { doc: next, changed: result.changed } });
    }
    if (kind === "canvas.addMaterial") return addMaterialImpl(request);
    if (kind === "material.choices") return Promise.resolve({ ok: true, data: [] });
    if (kind === "material.open") return Promise.resolve({ ok: true, data: { file: request.file } });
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
  const create = vi.fn(async () => "new-1");
  const rename = vi.fn(async () => true);
  const onOpen = vi.fn();
  return { canvasId: id, items: [], create, rename, onOpen, ...extra };
}

function renderPage(id: string | null, extra: Partial<CanvasPageProps> = {}) {
  return render(
    <VaultReloadProvider>
      <ReloadButton />
      <CanvasPage {...canvasProps(id, extra)} />
    </VaultReloadProvider>,
  );
}

function keyDownOn(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function undoKey(): KeyboardEvent {
  return keyDownOn(window, { key: "z", metaKey: true });
}

function redoKey(): KeyboardEvent {
  return keyDownOn(window, { key: "z", metaKey: true, shiftKey: true });
}

function blurActive(): void {
  const active = document.activeElement;
  if (active instanceof HTMLElement) active.blur();
}

function dragNode(container: HTMLElement, id: string, toX: number, toY: number): void {
  const head = container.querySelector<HTMLElement>(`[data-node-slot="${id}"] .bear-node-head`);
  if (head === null) throw new Error(`no head ${id}`);
  const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
  fireEvent.pointerDown(head, { button: 0, pointerId: 21, clientX: 0, clientY: 0 });
  fireEvent.pointerMove(head, { pointerId: 21, clientX: toX, clientY: toY });
  fireEvent.pointerUp(canvas, { pointerId: 21, clientX: toX, clientY: toY });
}

function selectNode(container: HTMLElement, id: string): void {
  const head = container.querySelector<HTMLElement>(`[data-node-slot="${id}"] .bear-node-head`);
  if (head === null) throw new Error(`no head ${id}`);
  fireEvent.click(head);
}

function linkNodes(container: HTMLElement, fromId: string, toId: string): void {
  const handle = container.querySelector<HTMLElement>(`[data-node-slot="${fromId}"] .bear-canvas-handle`);
  const target = container.querySelector<HTMLElement>(`[data-node-slot="${toId}"] .bear-node`);
  if (handle === null || target === null) throw new Error("no link handle or target");
  fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 20, clientY: 20 });
  fireEvent.pointerMove(window, { pointerId: 1, clientX: 550, clientY: 20 });
  fireEvent.pointerUp(target, { pointerId: 1, clientX: 550, clientY: 20 });
}

function openAsk(container: HTMLElement): HTMLElement {
  const box = container.querySelector<HTMLElement>(".bear-canvas-ask");
  if (box === null) throw new Error("no ask box");
  if (box.hasAttribute("data-folded")) {
    fireEvent.click(box.querySelector<HTMLButtonElement>("button")!);
  }
  return box;
}

function toastText(): string {
  return screen.getByRole("status").textContent ?? "";
}

function docShape(doc: CanvasDoc): { nodes: CanvasDocNode[]; edges: CanvasDocEdge[] } {
  const compare = (left: { id: string }, right: { id: string }): number =>
    left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
  return {
    nodes: [...doc.nodes].sort(compare),
    edges: [...doc.edges].sort(compare),
  };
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

function realClick(element: Element): void {
  fireEvent.pointerDown(element, { button: 0, pointerId: 91, clientX: 20, clientY: 20 });
  fireEvent.pointerUp(element, { button: 0, pointerId: 91, clientX: 20, clientY: 20 });
  fireEvent.click(element);
}

async function settleMicrotasks(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("CanvasPage 撤回重做快捷键", () => {
  it("拖动、上色、连线、双击新建笔记、整理、删除各做一次，⌘Z 连按退回原样，⇧⌘Z 连按放回来", async () => {
    docs.set("a", makeDoc("画布", [
      node("a", { x: 0, y: 0, text: "甲" }),
      node("b", { x: 100, y: 0, text: "乙" }),
      node("c", { x: 500, y: 0, text: "丙" }),
    ]));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;

    dragNode(container, "a", 20, 20);
    await waitFor(() => expect(docs.get("a")?.nodes.find((item) => item.id === "a")).toMatchObject({ x: 20, y: 20 }));

    selectNode(container, "b");
    const red = await waitFor(() => {
      const button = container.querySelector<HTMLButtonElement>('.bear-canvas-node-tool [aria-label="红"]');
      if (button === null) throw new Error("no red button");
      return button;
    });
    fireEvent.click(red);
    await waitFor(() => expect(docs.get("a")?.nodes.find((item) => item.id === "b")?.color).toBe("1"));

    await settleMicrotasks();
    linkNodes(container, "a", "c");
    await waitFor(() => expect(docs.get("a")?.edges).toHaveLength(1));

    fireEvent.doubleClick(canvas, { clientX: 300, clientY: 200 });
    await waitFor(() => expect(docs.get("a")?.nodes).toHaveLength(4));
    const noteArea = await waitFor(() => {
      const area = container.querySelector<HTMLTextAreaElement>(".bear-node[data-selected] textarea");
      if (area === null) throw new Error("no new note textarea");
      return area;
    });
    await waitFor(() => expect(document.activeElement).toBe(noteArea));
    act(() => noteArea.blur());
    await settleMicrotasks();

    const beforeTidy = docs.get("a")!;
    fireEvent.click(await screen.findByRole("button", { name: canvasStrings.tidy }));
    await waitFor(() => {
      const after = docs.get("a")!;
      const moved = after.nodes.some((item) => {
        const old = beforeTidy.nodes.find((entry) => entry.id === item.id);
        return old !== undefined && (old.x !== item.x || old.y !== item.y);
      });
      expect(moved).toBe(true);
    });
    await settleMicrotasks();

    selectNode(container, "c");
    fireEvent.keyDown(canvas, { key: "Delete" });
    await waitFor(() => {
      expect(docs.get("a")?.nodes.some((item) => item.id === "c")).toBe(false);
      expect(docs.get("a")?.edges).toHaveLength(0);
    });
    const finalDoc = docs.get("a")!;
    blurActive();

    for (const name of ["删除", "整理", "新建笔记", "连线", "上色", "移动"]) {
      const event = undoKey();
      expect(event.defaultPrevented).toBe(true);
      expect(toastText()).toBe(canvasStrings.undoDone(name));
    }
    await waitFor(() => {
      const doc = docs.get("a")!;
      expect(doc.nodes.map((item) => item.id).sort()).toEqual(["a", "b", "c"]);
      expect(doc.nodes.find((item) => item.id === "a")).toMatchObject({ x: 0, y: 0 });
      expect(doc.nodes.find((item) => item.id === "b")).toMatchObject({ x: 100, y: 0 });
      expect(doc.nodes.find((item) => item.id === "c")).toMatchObject({ x: 500, y: 0 });
      expect(doc.nodes.find((item) => item.id === "b")?.color).toBeUndefined();
      expect(doc.edges).toHaveLength(0);
    });

    for (const name of ["移动", "上色", "连线", "新建笔记", "整理", "删除"]) {
      const event = redoKey();
      expect(event.defaultPrevented).toBe(true);
      expect(toastText()).toBe(canvasStrings.redoDone(name));
    }
    await waitFor(() => expect(docShape(docs.get("a")!)).toEqual(docShape(finalDoc)));
    expect(JSON.parse(window.localStorage.getItem("xuegen.canvas.view.a") ?? "null")).toEqual({
      x: 0,
      y: 0,
      scale: 1,
    });
  });

  it("焦点在笔记、问学根输入框、标题里时按 ⌘Z 画布不变，也不拦默认行为", async () => {
    docs.set("a", makeDoc("画布", [node("a", { x: 0, y: 0, text: "甲" })]));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    dragNode(container, "a", 100, 0);
    await waitFor(() => expect(docs.get("a")?.nodes[0]?.x).toBe(100));
    const callsBefore = patchCalls.length;

    fireEvent.doubleClick(container.querySelector<HTMLElement>('[data-node-slot="a"] .bear-note-md')!);
    const noteArea = container.querySelector<HTMLTextAreaElement>('[data-node-slot="a"] textarea')!;
    act(() => noteArea.focus());
    const noteEvent = keyDownOn(noteArea, { key: "z", metaKey: true });
    expect(noteEvent.defaultPrevented).toBe(false);

    openAsk(container);
    const askArea = container.querySelector<HTMLTextAreaElement>(".bear-canvas-ask-input")!;
    act(() => askArea.focus());
    const askEvent = keyDownOn(window, { key: "z", metaKey: true });
    expect(askEvent.defaultPrevented).toBe(false);

    fireEvent.click(container.querySelector<HTMLElement>(".bear-canvas-title-btn")!);
    const titleInput = container.querySelector<HTMLInputElement>(".bear-canvas-page-title input")!;
    act(() => titleInput.focus());
    const titleEvent = keyDownOn(window, { key: "z", metaKey: true });
    expect(titleEvent.defaultPrevented).toBe(false);

    expect(docs.get("a")?.nodes[0]?.x).toBe(100);
    expect(patchCalls).toHaveLength(callsBefore);
  });

  it("没有步骤时按 ⌘Z 拦住默认行为，不出提示", async () => {
    docs.set("a", makeDoc("画布", [node("a", { x: 0, y: 0, text: "甲" })]));
    renderPage("a");
    await screen.findAllByText("甲");
    const event = undoKey();
    expect(event.defaultPrevented).toBe(true);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("查看模式、开着弹框、画布 hidden 时不管", async () => {
    docs.set("a", makeDoc("画布", [node("a", { x: 0, y: 0, text: "甲" })]));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    dragNode(container, "a", 50, 0);
    await waitFor(() => expect(docs.get("a")?.nodes[0]?.x).toBe(50));
    blurActive();

    fireEvent.click(screen.getByRole("button", { name: canvasStrings.view }));
    const viewEvent = undoKey();
    expect(viewEvent.defaultPrevented).toBe(false);
    expect(docs.get("a")?.nodes[0]?.x).toBe(50);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.view }));

    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.appendChild(dialog);
    const dialogEvent = undoKey();
    expect(dialogEvent.defaultPrevented).toBe(false);
    expect(docs.get("a")?.nodes[0]?.x).toBe(50);
    dialog.remove();

    canvas.setAttribute("hidden", "");
    const hiddenEvent = undoKey();
    expect(hiddenEvent.defaultPrevented).toBe(false);
    expect(docs.get("a")?.nodes[0]?.x).toBe(50);
    canvas.removeAttribute("hidden");

    const event = undoKey();
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => expect(docs.get("a")?.nodes[0]?.x).toBe(0));
    expect(toastText()).toBe(canvasStrings.undoDone("移动"));
  });

  it("删掉一张卡按 ⌘Z 放回后，底部不再出现第二个撤销按钮", async () => {
    docs.set("a", makeDoc("画布", [node("a", { x: 0, y: 0, text: "甲" })]));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    selectNode(container, "a");
    fireEvent.keyDown(canvas, { key: "Delete" });
    await waitFor(() => expect(docs.get("a")?.nodes).toHaveLength(0));
    expect(toastText()).toContain(canvasStrings.deletedNote);
    expect(screen.getByRole("button", { name: canvasStrings.undo })).toBeTruthy();

    const event = undoKey();
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => expect(docs.get("a")?.nodes).toHaveLength(1));
    expect(toastText()).toBe(canvasStrings.undoDone("删除"));
    expect(screen.queryByRole("button", { name: canvasStrings.undo })).toBeNull();
  });

  it("点底部撤销按钮后再按 ⌘Z，退的是更早的一步", async () => {
    docs.set("a", makeDoc("画布", [
      node("a", { x: 0, y: 0, text: "甲" }),
      node("b", { x: 400, y: 0, text: "乙" }),
    ]));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;

    selectNode(container, "a");
    const red = await waitFor(() => {
      const button = container.querySelector<HTMLButtonElement>('.bear-canvas-node-tool [aria-label="红"]');
      if (button === null) throw new Error("no red button");
      return button;
    });
    fireEvent.click(red);
    await waitFor(() => expect(docs.get("a")?.nodes.find((item) => item.id === "a")?.color).toBe("1"));

    selectNode(container, "b");
    fireEvent.keyDown(canvas, { key: "Delete" });
    await waitFor(() => expect(docs.get("a")?.nodes.some((item) => item.id === "b")).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(docs.get("a")?.nodes.some((item) => item.id === "b")).toBe(true));
    expect(screen.queryByRole("status")).toBeNull();

    const event = undoKey();
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => expect(docs.get("a")?.nodes.find((item) => item.id === "a")?.color).toBeUndefined());
    expect(docs.get("a")?.nodes.some((item) => item.id === "b")).toBe(true);
    expect(toastText()).toBe(canvasStrings.undoDone("上色"));
  });

  it("学根写出新卡重读回来后再按 ⌘Z，退的是用户上一步，新卡还在", async () => {
    docs.set("a", makeDoc("画布", [
      node("a", { x: 0, y: 0, text: "甲" }),
      node("b", { x: 400, y: 0, text: "乙" }),
    ]));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    dragNode(container, "a", 50, 0);
    await waitFor(() => expect(docs.get("a")?.nodes.find((item) => item.id === "a")).toMatchObject({ x: 50 }));
    blurActive();

    docs.set("a", makeDoc("画布", [
      node("a", { x: 50, y: 0, text: "甲" }),
      node("b", { x: 400, y: 0, text: "乙" }),
      node("ai", { x: 800, y: 0, text: "学根写的" }),
    ], [], null, "u-ai"));
    fireEvent.click(container.querySelector<HTMLElement>(".reload-vault")!);
    await screen.findAllByText("学根写的");

    const event = undoKey();
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => expect(docs.get("a")?.nodes.find((item) => item.id === "a")).toMatchObject({ x: 0 }));
    expect(docs.get("a")?.nodes.some((item) => item.id === "ai")).toBe(true);
    expect(screen.getAllByText("学根写的").length).toBeGreaterThan(0);
    expect(toastText()).toBe(canvasStrings.undoDone("移动"));
  });

  it("打字、点空白、再打字是两步；换到另一条笔记也会封住上一步", async () => {
    docs.set("a", makeDoc("画布", [
      node("a", { x: 0, y: 0, text: "甲" }),
      node("b", { x: 400, y: 0, text: "乙" }),
    ]));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const openNote = (id: string): HTMLTextAreaElement => {
      const note = container.querySelector<HTMLElement>(`[data-node-slot="${id}"] .bear-note-md`);
      if (note === null) throw new Error(`no note ${id}`);
      fireEvent.doubleClick(note);
      const area = container.querySelector<HTMLTextAreaElement>(`[data-node-slot="${id}"] textarea`);
      if (area === null) throw new Error(`no textarea ${id}`);
      return area;
    };
    const closeNote = (): void => {
      act(() => {
        const active = document.activeElement;
        if (active instanceof HTMLElement) active.blur();
      });
    };

    fireEvent.change(openNote("a"), { target: { value: "甲一" } });
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: 300, clientY: 300 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 300, clientY: 300 });
    closeNote();
    fireEvent.change(openNote("a"), { target: { value: "甲一二" } });
    closeNote();

    expect(undoKey().defaultPrevented).toBe(true);
    await waitFor(() => expect(openNote("a").value).toBe("甲一"));
    closeNote();
    expect(toastText()).toBe(canvasStrings.undoDone("改笔记"));
    expect(undoKey().defaultPrevented).toBe(true);
    await waitFor(() => expect(openNote("a").value).toBe("甲"));
    closeNote();
    expect(toastText()).toBe(canvasStrings.undoDone("改笔记"));

    fireEvent.change(openNote("a"), { target: { value: "甲一" } });
    openNote("b");
    fireEvent.change(openNote("a"), { target: { value: "甲一二" } });
    closeNote();
    expect(undoKey().defaultPrevented).toBe(true);
    await waitFor(() => expect(openNote("a").value).toBe("甲一"));
    closeNote();
    expect(undoKey().defaultPrevented).toBe(true);
    await waitFor(() => expect(openNote("a").value).toBe("甲"));
  });

  it("双击新建的笔记选中后撤回，选中一起取消", async () => {
    docs.set("a", makeDoc("画布", [node("a", { x: 0, y: 0, text: "甲" })]));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.doubleClick(canvas, { clientX: 300, clientY: 200 });
    const noteArea = await waitFor(() => {
      const area = container.querySelector<HTMLTextAreaElement>(".bear-node[data-selected] textarea");
      if (area === null) throw new Error("no new note textarea");
      return area;
    });
    act(() => noteArea.blur());
    expect(undoKey().defaultPrevented).toBe(true);
    await waitFor(() => expect(docs.get("a")?.nodes).toHaveLength(1));
    expect(container.querySelector(".bear-node[data-selected]")).toBeNull();
  });

  it("换一科、中文画布名也能撤回和重做", async () => {
    docs.set("a", makeDoc("物理笔记", [node("a", { x: 0, y: 0, text: "甲" })], [], "physics"));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    dragNode(container, "a", 50, 0);
    await waitFor(() => expect(docs.get("a")?.nodes[0]).toMatchObject({ x: 50 }));
    blurActive();
    expect(undoKey().defaultPrevented).toBe(true);
    await waitFor(() => expect(docs.get("a")?.nodes[0]).toMatchObject({ x: 0 }));
    expect(toastText()).toBe(canvasStrings.undoDone("移动"));
    expect(redoKey().defaultPrevented).toBe(true);
    await waitFor(() => expect(docs.get("a")?.nodes[0]).toMatchObject({ x: 50 }));
    expect(toastText()).toBe(canvasStrings.redoDone("移动"));
    expect(docs.get("a")?.xuegen.title).toBe("物理笔记");
    expect(docs.get("a")?.xuegen.subject).toBe("physics");
  });

  it("放一份资料后 ⌘Z 拿掉、⇧⌘Z 放回，canvas.addMaterial 只调过一次", async () => {
    docs.set("a", makeDoc("", []));
    let addCalls = 0;
    addMaterialImpl = vi.fn(async (request: Record<string, unknown>) => {
      addCalls += 1;
      return defaultAddMaterial(request);
    });
    renderPage("a");
    await screen.findByText(canvasStrings.emptyTitle);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.pasteUrl }));
    const input = await screen.findByPlaceholderText(canvasStrings.urlPlaceholder);
    await userEvent.type(input, "https://example.com/a{Enter}");
    await waitFor(() => expect(screen.queryByPlaceholderText(canvasStrings.urlPlaceholder)).toBeNull());
    await screen.findByText("https://example.com/a");
    await settleMicrotasks();
    blurActive();

    expect(undoKey().defaultPrevented).toBe(true);
    expect(toastText()).toBe(canvasStrings.undoDone("放资料"));
    await waitFor(() => expect(docs.get("a")?.nodes).toHaveLength(0));
    expect(addCalls).toBe(1);

    expect(redoKey().defaultPrevented).toBe(true);
    expect(toastText()).toBe(canvasStrings.redoDone("放资料"));
    await waitFor(() => expect(docs.get("a")?.nodes).toHaveLength(1));
    expect(docs.get("a")?.nodes[0]).toMatchObject({ xuegen: { kind: "material" } });
    expect(addCalls).toBe(1);
  });

  it("reused: true 的资料不成一步，⌘Z 退的是更早的一步", async () => {
    docs.set("a", makeDoc("画布", [
      node("a", { x: 0, y: 0, text: "甲" }),
      materialNode("m1", { title: "CTM 第 4 章" }),
    ]));
    const { container } = renderPage("a");
    await screen.findAllByText("甲");
    await screen.findByText("CTM 第 4 章");
    dragNode(container, "a", 50, 0);
    await waitFor(() => expect(docs.get("a")?.nodes.find((item) => item.id === "a")).toMatchObject({ x: 50 }));
    blurActive();
    addMaterialImpl = vi.fn(async () => ({ ok: true, data: { nodeId: "m1", status: "ready", reused: true } }));
    clientMock.pathForFile.mockReturnValue("/tmp/reused.md");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const drop = new MouseEvent("drop", { bubbles: true, cancelable: true, clientX: 200, clientY: 120 });
    Object.defineProperty(drop, "dataTransfer", {
      value: { types: ["Files"], files: [new File(["x"], "reused.md")] },
    });
    act(() => {
      canvas.dispatchEvent(drop);
    });
    await waitFor(() => expect(addMaterialImpl).toHaveBeenCalledTimes(1));
    await settleMicrotasks();
    blurActive();

    expect(undoKey().defaultPrevented).toBe(true);
    expect(toastText()).toBe(canvasStrings.undoDone("移动"));
    await waitFor(() => expect(docs.get("a")?.nodes.find((item) => item.id === "a")).toMatchObject({ x: 0 }));
    expect(docs.get("a")?.nodes.some((item) => item.id === "m1")).toBe(true);
  });

  it("资料已经讲出卡片时 ⌘Z 不拿掉，显示没撤回那句", async () => {
    docs.set("a", makeDoc("", []));
    addMaterialImpl = vi.fn(async (request: Record<string, unknown>) => {
      const doc = docs.get("a")!;
      const added = materialNode("m1", {
        title: "讲过的资料",
        teach: { s1: { status: "teaching", plan: [{ title: "一" }], cards: ["c1"] } },
      });
      added.x = request.x as number;
      added.y = request.y as number;
      docs.set("a", { ...doc, nodes: [...doc.nodes, added], xuegen: { ...doc.xuegen, updated: "u-taught" } });
      return { ok: true, data: { nodeId: "m1", status: "ready", reused: false } };
    });
    renderPage("a");
    await screen.findByText(canvasStrings.emptyTitle);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.pasteUrl }));
    const input = await screen.findByPlaceholderText(canvasStrings.urlPlaceholder);
    await userEvent.type(input, "https://example.com/taught{Enter}");
    await screen.findByText("讲过的资料");
    await settleMicrotasks();
    blurActive();

    expect(undoKey().defaultPrevented).toBe(true);
    expect(toastText()).toBe(canvasStrings.undoBlocked("放资料"));
    expect(docs.get("a")?.nodes.some((item) => item.id === "m1")).toBe(true);
    expect(screen.getByText("讲过的资料")).toBeTruthy();
  });

  it("记成笔记后学根在下面回答，点撤销显示没撤回那句，笔记还在", async () => {
    docs.set("a", makeDoc("画布", [lessonCard("c1", "卡一")]));
    const { container } = renderPage("a");
    await screen.findByText("卡一");
    mockRangeRect({ left: 120, top: 80, width: 60, height: 20 });
    const paragraph = container.querySelector('[data-node-slot="c1"] .bear-lesson-p')!;
    selectText(paragraph, 0, 4);
    dispatchSelectionChange();
    realClick(screen.getByRole("button", { name: canvasStrings.selectionNote }));
    await waitFor(() => expect(docs.get("a")?.nodes).toHaveLength(2));
    await screen.findByText(canvasStrings.noteAdded);
    const note = docs.get("a")?.nodes.find((item) => item.id.startsWith("note:"));
    if (note === undefined) throw new Error("no note");
    const answer = node("ans1", {
      x: note.x + 400,
      y: note.y,
      text: "## 学根回答",
      xuegen: {
        kind: "answer",
        answer: { question: "问", title: "学根回答", paragraphs: ["答"] },
        summary: "答",
        source: { node: note.id },
        at: NOW,
      },
    });
    const current = docs.get("a")!;
    docs.set("a", {
      ...current,
      nodes: [...current.nodes, answer],
      edges: [...current.edges, edge("ef1", note.id, "ans1", "flow")],
      xuegen: { ...current.xuegen, updated: "u-answer" },
    });
    fireEvent.click(container.querySelector<HTMLElement>(".reload-vault")!);
    await screen.findByText("学根回答");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    expect(toastText()).toBe(canvasStrings.undoBlocked("新建笔记"));
    expect(docs.get("a")?.nodes.some((item) => item.id === note.id)).toBe(true);
  });
});
