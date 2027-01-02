import { StrictMode, type ComponentType, type JSX } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
import { buildFoldNode } from "@shared/canvas-fold.js";
import { VaultReloadProvider, useVaultReloadAll } from "../../core/board/reload-registry.js";
import { resetAskStore } from "../../core/canvas/ask-store.js";
import { resetFindStore } from "../../core/canvas/find-store.js";
import { resetFinishStore } from "../../core/canvas/finish-store.js";
import { resetGradeStore } from "../../core/canvas/grade-store.js";
import { resetLinkStore } from "../../core/canvas/link-store.js";
import { resetReviewStore } from "../../core/canvas/review-store.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { resetTeachStore } from "../../core/canvas/teach-store.js";
import { clearUndoStore } from "../../core/canvas/undo-store.js";
import { resetFoldRecords } from "../../core/canvas/use-fold-record.js";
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

class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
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

const NOW = "2026-12-22T09:00:00.000Z";
const LESSON_KEY = "demo/D2";
const MULTI_MORE_3 = "已选 3 张 ⋯";
const MULTI_TEXT_3 = "已选 3 张";
const MULTI_MORE_2 = "已选 2 张 ⋯";

let docs: Map<string, CanvasDoc>;
let patchCalls: Array<{ id: string; patch: CanvasPatch }>;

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

function lessonCard(
  id: string,
  x = 0,
  y = 0,
  over: Partial<CanvasDocNode> = {},
  extraXuegen: Record<string, unknown> = {},
): CanvasDocNode {
  return node(id, {
    x,
    y,
    width: 480,
    height: 160,
    text: "## 讲解",
    xuegen: {
      kind: "card",
      card: { n: 1, total: 1, title: "讲解", paragraphs: ["正文。"], terms: [] },
      summary: "小结",
      source: { material: "m1", section: "s3", title: "Ch2" },
      at: NOW,
      ...extraXuegen,
    },
    ...over,
  });
}

function materialCard(id: string, x = 0, y = 0): CanvasDocNode {
  return node(id, {
    x,
    y,
    width: 320,
    height: 240,
    text: "# 资料",
    xuegen: {
      kind: "material",
      format: "pdf",
      title: `资料 ${id}`,
      file: "raw/books/ctm.pdf",
      pages: 40,
      status: "ready",
      sections: [
        { id: "s1", level: 1, title: "Ch1", from: 1, to: 19 },
        { id: "s3", level: 1, title: "Ch2", from: 20, to: 40 },
      ],
    },
  });
}

function foldCard(id: string, x = 0, y = 0): CanvasDocNode {
  return buildFoldNode({ id, lesson: LESSON_KEY, topic: "课二", open: false, at: NOW, x, y });
}

function edge(id: string, fromNode: string, toNode: string): CanvasDocEdge {
  return { id, fromNode, toNode, xuegen: { by: "user" } };
}

function makeDoc(
  nodes: CanvasDocNode[] = [],
  edges: CanvasDocEdge[] = [],
  over: Partial<CanvasDoc["xuegen"]> = {},
): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "", subject: null, now: NOW });
  return { ...doc, nodes, edges, rest: emptyRest(), xuegen: { ...doc.xuegen, ...over } };
}

function setView(id: string, view: { x: number; y: number; scale: number } = { x: 0, y: 0, scale: 1 }): void {
  window.localStorage.setItem(`xuegen.canvas.view.${id}`, JSON.stringify(view));
}

function canvasProps(id: string | null, extra: Partial<CanvasPageProps> = {}): CanvasPageProps {
  const create = vi.fn(async () => "new-1");
  const rename = vi.fn(async () => true);
  const onOpen = vi.fn();
  return { canvasId: id, items: [], create, rename, onOpen, ...extra };
}

function ReloadButton(): JSX.Element {
  const reload = useVaultReloadAll();
  return (
    <button type="button" className="reload-vault" onClick={() => reload()}>
      reload
    </button>
  );
}

function renderPage(id: string, extra: Partial<CanvasPageProps> = {}) {
  return render(
    <VaultReloadProvider>
      <ReloadButton />
      <CanvasPage {...canvasProps(id, extra)} />
    </VaultReloadProvider>,
  );
}

function keyDown(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function cmdA(target: EventTarget = window): KeyboardEvent {
  return keyDown(target, { key: "a", metaKey: true });
}

function shiftClick(target: Element): MouseEvent {
  fireEvent.pointerDown(target, { button: 0, pointerId: 7, clientX: 10, clientY: 10, shiftKey: true });
  const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, shiftKey: true });
  act(() => {
    target.dispatchEvent(down);
  });
  fireEvent.pointerUp(target, { button: 0, pointerId: 7, clientX: 10, clientY: 10, shiftKey: true });
  const up = new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0, shiftKey: true });
  act(() => {
    target.dispatchEvent(up);
  });
  fireEvent.click(target, { button: 0, shiftKey: true });
  return down;
}

function clickCard(target: Element): void {
  fireEvent.pointerDown(target, { button: 0, pointerId: 3, clientX: 10, clientY: 10 });
  fireEvent.pointerUp(target, { button: 0, pointerId: 3, clientX: 10, clientY: 10 });
  fireEvent.click(target);
}

function clickBlank(canvas: HTMLElement): void {
  fireEvent.pointerDown(canvas, { button: 0, pointerId: 4, clientX: 200, clientY: 200 });
  fireEvent.pointerUp(canvas, { button: 0, pointerId: 4, clientX: 200, clientY: 200 });
}

function slotOf(container: HTMLElement, id: string): HTMLElement {
  const slot = container.querySelector<HTMLElement>(`[data-node-slot="${id}"]`);
  if (slot === null) throw new Error(`no slot ${id}`);
  return slot;
}

function targetOf(container: HTMLElement, id: string): HTMLElement {
  return slotOf(container, id).querySelector<HTMLElement>(".bear-node-head") ?? slotOf(container, id);
}

function selectedCount(container: HTMLElement): number {
  return container.querySelectorAll(".bear-node[data-selected]").length;
}

function multiTag(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>(".bear-canvas-multi");
}

function multiToggle(container: HTMLElement): HTMLButtonElement {
  const tag = multiTag(container);
  if (tag === null) throw new Error("no multi tag");
  const button = tag.querySelector<HTMLButtonElement>("button[aria-expanded]");
  if (button === null) throw new Error("no multi toggle");
  return button;
}

async function waitSlots(container: HTMLElement, count: number): Promise<void> {
  await waitFor(() => {
    const slots = [...container.querySelectorAll<HTMLElement>("[data-node-slot]")];
    expect(slots).toHaveLength(count);
    expect(slots.every((slot) => slot.style.visibility !== "hidden")).toBe(true);
  });
}

function treeDoc(): CanvasDoc {
  return makeDoc([
    node("n1", { x: 0, y: 0, text: "笔记一" }),
    lessonCard("c1", 400, 0),
    materialCard("m1", 900, 0),
  ]);
}

function statusText(): string {
  return screen.getByRole("status").textContent ?? "";
}

beforeEach(() => {
  resetTeachStore();
  resetAskStore();
  resetGradeStore();
  resetLinkStore();
  resetFindStore();
  resetFinishStore();
  resetReviewStore();
  resetFoldRecords();
  clearUndoStore();
  docs = new Map();
  patchCalls = [];
  cardRenders.byId = {};
  clientMock.data.mockReset();
  clientMock.pathForFile.mockReset();
  clientMock.send.mockReset();
  clientMock.listeners.length = 0;
  window.localStorage.clear();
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

describe("CanvasPage 多选", () => {
  it("Shift 点三张、减一张、剩一张变普通单选", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 3);

    shiftClick(targetOf(container, "n1"));
    shiftClick(targetOf(container, "c1"));
    shiftClick(targetOf(container, "m1"));
    expect(selectedCount(container)).toBe(3);
    expect(multiToggle(container).textContent).toBe(MULTI_MORE_3);
    expect(multiToggle(container).getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".bear-canvas-node-tool")).toBeNull();

    shiftClick(targetOf(container, "c1"));
    expect(selectedCount(container)).toBe(2);
    expect(multiToggle(container).textContent).toBe(MULTI_MORE_2);

    shiftClick(targetOf(container, "m1"));
    await waitFor(() => expect(selectedCount(container)).toBe(1));
    expect(multiTag(container)).toBeNull();
    expect(slotOf(container, "n1").querySelector(".bear-node[data-selected]")).not.toBeNull();
    await waitFor(() => expect(container.querySelector(".bear-canvas-node-tool")).not.toBeNull());
  });

  it("完整浏览器事件顺序：mousedown 被拦、焦点在画布根、选中不变回一张；Shift 移动不拖卡不抓指针", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 3);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const capture = vi.fn();
    Object.defineProperty(canvas, "setPointerCapture", { value: capture, configurable: true });
    fireEvent.click(targetOf(container, "n1"));
    await waitFor(() => expect(selectedCount(container)).toBe(1));

    const body = slotOf(container, "c1").querySelector<HTMLElement>(".bear-node")!;
    fireEvent.pointerDown(body, { button: 0, pointerId: 12, clientX: 120, clientY: 30, shiftKey: true });
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, shiftKey: true });
    act(() => {
      body.dispatchEvent(down);
    });
    expect(down.defaultPrevented).toBe(true);
    body.focus();
    expect(document.activeElement).toBe(canvas);
    fireEvent.pointerUp(body, { button: 0, pointerId: 12, clientX: 120, clientY: 30, shiftKey: true });
    const up = new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0, shiftKey: true });
    act(() => {
      body.dispatchEvent(up);
    });
    fireEvent.click(body, { button: 0, shiftKey: true });
    expect(selectedCount(container)).toBe(2);

    const head = targetOf(container, "m1");
    const before = slotOf(container, "m1").style.left;
    patchCalls.length = 0;
    fireEvent.pointerDown(head, { button: 0, pointerId: 13, clientX: 10, clientY: 10, shiftKey: true });
    fireEvent.pointerMove(head, { button: 0, pointerId: 13, clientX: 20, clientY: 10, shiftKey: true });
    fireEvent.pointerUp(head, { button: 0, pointerId: 13, clientX: 20, clientY: 10, shiftKey: true });
    expect(slotOf(container, "m1").style.left).toBe(before);
    expect(capture).not.toHaveBeenCalled();
    expect(patchCalls).toHaveLength(0);
  });

  it("改着一条笔记 Shift 点另一张，改的那张先排回去", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 3);
    const body = slotOf(container, "n1").querySelector<HTMLElement>(".bear-note-md")!;
    fireEvent.doubleClick(body);
    const area = await waitFor(() => {
      const element = container.querySelector<HTMLTextAreaElement>('[data-node-slot="n1"] textarea');
      if (element === null) throw new Error("no note textarea");
      return element;
    });
    fireEvent.change(area, { target: { value: "甲改" } });
    shiftClick(targetOf(container, "c1"));
    await waitFor(() => expect(container.querySelector('[data-node-slot="n1"] textarea')).toBeNull());
    expect(slotOf(container, "n1").querySelector(".bear-note-md")?.textContent).toContain("甲改");
    expect(selectedCount(container)).toBe(2);
    expect(multiToggle(container).textContent).toBe(MULTI_MORE_2);
  });

  it("Shift 双击不改字、不放大、不新建卡", async () => {
    docs.set("a", makeDoc([node("n1", { x: 0, y: 0, text: "笔记" }), lessonCard("c1", 400, 0)]));
    setView("a", { x: 10, y: 20, scale: 1 });
    const { container } = renderPage("a");
    await waitSlots(container, 2);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const note = slotOf(container, "n1").querySelector<HTMLElement>(".bear-note-md")!;
    for (let index = 0; index < 2; index += 1) {
      shiftClick(note);
    }
    fireEvent.doubleClick(note, { shiftKey: true, clientX: 30, clientY: 30 });
    expect(container.querySelector("textarea")).toBeNull();

    const card = slotOf(container, "c1").querySelector<HTMLElement>(".bear-node")!;
    for (let index = 0; index < 2; index += 1) {
      shiftClick(card);
    }
    fireEvent.doubleClick(card, { shiftKey: true, clientX: 420, clientY: 30 });
    const saved = JSON.parse(window.localStorage.getItem("xuegen.canvas.view.a") ?? "null") as {
      x: number;
      y: number;
      scale: number;
    };
    expect(saved).toEqual({ x: 10, y: 20, scale: 1 });

    for (let index = 0; index < 2; index += 1) {
      shiftClick(canvas);
    }
    fireEvent.doubleClick(canvas, { shiftKey: true, clientX: 300, clientY: 300 });
    expect(docs.get("a")?.nodes).toHaveLength(2);
    expect(container.querySelectorAll(".bear-node")).toHaveLength(2);
  });

  it("⌘A：全选、收起的折叠卡算一张、藏在里面的不算；输入框、弹框、查看不抢", async () => {
    const doc = makeDoc(
      [
        node("n1", { x: 0, y: 0, text: "笔记" }),
        lessonCard("c1", 400, 0),
        materialCard("m1", 900, 0),
        lessonCard("h1", 40, 300, {}, { lesson: LESSON_KEY }),
        foldCard("f1", 500, 300),
      ],
      [],
      {
        lessons: {
          [LESSON_KEY]: {
            course: "demo",
            lesson: "D2",
            topic: "课二",
            sections: [],
            missing: [],
            at: NOW,
          },
        },
      },
    );
    docs.set("a", doc);
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 4);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const event = cmdA(canvas);
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => expect(selectedCount(container)).toBe(4));
    expect(slotOf(container, "f1").querySelector(".bear-node[data-selected]")).not.toBeNull();
    expect(container.querySelector('[data-node-slot="h1"]')).toBeNull();
    expect(multiToggle(container).textContent).toBe("已选 4 张 ⋯");

    clickBlank(canvas);
    expect(selectedCount(container)).toBe(0);

    const body = slotOf(container, "n1").querySelector<HTMLElement>(".bear-note-md")!;
    fireEvent.doubleClick(body);
    const area = await waitFor(() => {
      const element = container.querySelector<HTMLTextAreaElement>('[data-node-slot="n1"] textarea');
      if (element === null) throw new Error("no note textarea");
      return element;
    });
    area.focus();
    const beforeNote = selectedCount(container);
    const inNote = cmdA(area);
    expect(inNote.defaultPrevented).toBe(false);
    expect(selectedCount(container)).toBe(beforeNote);
    expect(multiTag(container)).toBeNull();

    const askBox = container.querySelector<HTMLElement>(".bear-canvas-ask");
    if (askBox === null) throw new Error("no ask box");
    if (askBox.hasAttribute("data-folded")) {
      fireEvent.click(askBox.querySelector<HTMLButtonElement>("button")!);
    }
    const askArea = await waitFor(() => {
      const element = container.querySelector<HTMLTextAreaElement>(".bear-canvas-ask-input");
      if (element === null) throw new Error("no ask input");
      return element;
    });
    askArea.focus();
    const beforeAsk = selectedCount(container);
    const inAsk = cmdA(askArea);
    expect(inAsk.defaultPrevented).toBe(false);
    expect(selectedCount(container)).toBe(beforeAsk);
    expect(multiTag(container)).toBeNull();

    const sidebarSearch = document.createElement("input");
    sidebarSearch.type = "search";
    document.body.appendChild(sidebarSearch);
    sidebarSearch.focus();
    const beforeSidebar = selectedCount(container);
    const inSidebar = cmdA(sidebarSearch);
    expect(inSidebar.defaultPrevented).toBe(false);
    expect(selectedCount(container)).toBe(beforeSidebar);
    expect(multiTag(container)).toBeNull();
    sidebarSearch.remove();

    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.appendChild(dialog);
    canvas.focus();
    const beforeDialog = selectedCount(container);
    const inDialog = cmdA(canvas);
    expect(inDialog.defaultPrevented).toBe(false);
    expect(selectedCount(container)).toBe(beforeDialog);
    expect(multiTag(container)).toBeNull();
    dialog.remove();

    fireEvent.click(screen.getByRole("button", { name: canvasStrings.view }));
    await waitFor(() => expect(canvas.hasAttribute("data-view-only")).toBe(true));
    canvas.focus();
    const inView = cmdA(canvas);
    expect(inView.defaultPrevented).toBe(false);
    expect(selectedCount(container)).toBe(0);
    expect(multiTag(container)).toBeNull();
  });

  it("Delete 一起删卡和线，一次撤回；提示「删了 3 张」和撤销按钮都能全回来", async () => {
    docs.set("a", makeDoc(
      [
        node("n1", { x: 0, y: 0, text: "一" }),
        lessonCard("c1", 400, 0),
        materialCard("m1", 900, 0),
      ],
      [edge("e1", "n1", "c1"), edge("e2", "c1", "m1")],
    ));
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 3);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    shiftClick(targetOf(container, "n1"));
    shiftClick(targetOf(container, "c1"));
    shiftClick(targetOf(container, "m1"));
    expect(selectedCount(container)).toBe(3);
    patchCalls.length = 0;
    fireEvent.keyDown(canvas, { key: "Delete" });
    await waitFor(() => expect(docs.get("a")?.nodes).toHaveLength(0));
    expect(docs.get("a")?.edges).toHaveLength(0);
    expect(statusText()).toContain("删了 3 张");
    expect(screen.getByRole("button", { name: canvasStrings.undo })).toBeTruthy();
    expect(patchCalls.filter((call) => call.patch.removeNodes !== undefined)).toHaveLength(1);

    const undoEvent = keyDown(window, { key: "z", metaKey: true });
    expect(undoEvent.defaultPrevented).toBe(true);
    await waitFor(() => expect(docs.get("a")?.nodes).toHaveLength(3));
    expect(docs.get("a")?.edges).toHaveLength(2);

    cmdA(canvas);
    await waitFor(() => expect(selectedCount(container)).toBe(3));
    fireEvent.keyDown(canvas, { key: "Backspace" });
    await waitFor(() => expect(docs.get("a")?.nodes).toHaveLength(0));
    expect(statusText()).toContain("删了 3 张");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(docs.get("a")?.nodes).toHaveLength(3));
    expect(docs.get("a")?.edges).toHaveLength(2);
  });

  it("一起换色一步撤回，颜色混着时没有圆点按下", async () => {
    docs.set("a", makeDoc([
      node("n1", { x: 0, y: 0, text: "一", color: "1" }),
      node("c1", { x: 400, y: 0, text: "二", color: "2" }),
      node("m1", { x: 800, y: 0, text: "三" }),
    ]));
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 3);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    cmdA(canvas);
    await waitFor(() => expect(selectedCount(container)).toBe(3));
    fireEvent.click(multiToggle(container));
    expect(multiToggle(container).getAttribute("aria-expanded")).toBe("true");
    expect(multiToggle(container).textContent).toBe(MULTI_TEXT_3);
    const tag = multiTag(container)!;
    expect(tag.querySelectorAll(".bear-canvas-sw")).toHaveLength(7);
    expect(tag.querySelectorAll('.bear-canvas-sw[aria-pressed="true"]')).toHaveLength(0);

    fireEvent.click(tag.querySelector<HTMLButtonElement>(`[aria-label="${canvasStrings.colorNames["3"]}"]`)!);
    await waitFor(() => expect(docs.get("a")?.nodes.every((item) => item.color === "3")).toBe(true));
    expect(patchCalls).toHaveLength(1);
    expect(multiToggle(container).getAttribute("aria-expanded")).toBe("true");
    expect(selectedCount(container)).toBe(3);
    expect(
      tag.querySelector<HTMLButtonElement>(`[aria-label="${canvasStrings.colorNames["3"]}"]`)?.getAttribute("aria-pressed"),
    ).toBe("true");

    const undoEvent = keyDown(window, { key: "z", metaKey: true });
    expect(undoEvent.defaultPrevented).toBe(true);
    await waitFor(() => {
      const nodes = docs.get("a")?.nodes ?? [];
      expect(nodes.find((item) => item.id === "n1")?.color).toBe("1");
      expect(nodes.find((item) => item.id === "c1")?.color).toBe("2");
      expect(nodes.find((item) => item.id === "m1")?.color).toBeUndefined();
    });
    expect(multiTag(container)?.querySelectorAll('.bear-canvas-sw[aria-pressed="true"]')).toHaveLength(0);
  });

  it("Esc 先收标签再取消；点空白取消；不按 Shift 点选中的一张只剩它", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 3);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    cmdA(canvas);
    await waitFor(() => expect(selectedCount(container)).toBe(3));
    fireEvent.click(multiToggle(container));
    expect(multiToggle(container).getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(multiToggle(container).getAttribute("aria-expanded")).toBe("false");
    expect(selectedCount(container)).toBe(3);
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(selectedCount(container)).toBe(0);
    expect(multiTag(container)).toBeNull();

    cmdA(canvas);
    await waitFor(() => expect(selectedCount(container)).toBe(3));
    clickBlank(canvas);
    expect(selectedCount(container)).toBe(0);

    cmdA(canvas);
    await waitFor(() => expect(selectedCount(container)).toBe(3));
    clickCard(targetOf(container, "c1"));
    await waitFor(() => expect(selectedCount(container)).toBe(1));
    expect(slotOf(container, "c1").querySelector(".bear-node[data-selected]")).not.toBeNull();
    expect(multiTag(container)).toBeNull();
  });

  it("选中三张时后台删掉一张剩两张，标签写 2", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 3);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    cmdA(canvas);
    await waitFor(() => expect(selectedCount(container)).toBe(3));

    const current = docs.get("a")!;
    docs.set("a", {
      ...current,
      nodes: current.nodes.filter((item) => item.id !== "m1"),
      xuegen: { ...current.xuegen, updated: "u-bg" },
    });
    fireEvent.click(container.querySelector<HTMLElement>(".reload-vault")!);
    await waitFor(() => expect(container.querySelectorAll(".bear-node")).toHaveLength(2));
    await waitFor(() => expect(selectedCount(container)).toBe(2));
    expect(multiToggle(container).textContent).toBe(MULTI_MORE_2);
  });

  it("远看时标签在；全部卡移出屏幕时标签也在", async () => {
    docs.set("a", treeDoc());
    setView("a", { x: 0, y: 0, scale: 0.3 });
    const far = renderPage("a");
    await waitSlots(far.container, 3);
    expect(far.container.querySelector(".bear-canvas")?.hasAttribute("data-far")).toBe(true);
    const farCanvas = far.container.querySelector<HTMLElement>(".bear-canvas")!;
    cmdA(farCanvas);
    await waitFor(() => expect(selectedCount(far.container)).toBe(3));
    await waitFor(() => expect(multiTag(far.container)).not.toBeNull());
    expect(multiToggle(far.container).textContent).toBe(MULTI_MORE_3);
    expect(multiTag(far.container)?.style.visibility).not.toBe("hidden");
    far.unmount();

    docs.set("b", treeDoc());
    setView("b", { x: -5000, y: -5000, scale: 1 });
    const off = renderPage("b");
    await waitSlots(off.container, 3);
    const offCanvas = off.container.querySelector<HTMLElement>(".bear-canvas")!;
    cmdA(offCanvas);
    await waitFor(() => expect(selectedCount(off.container)).toBe(3));
    await waitFor(() => expect(multiTag(off.container)).not.toBeNull());
    const tag = multiTag(off.container)!;
    expect(tag.style.visibility).not.toBe("hidden");
    expect(Number.isFinite(Number.parseFloat(tag.style.left))).toBe(true);
    expect(Number.isFinite(Number.parseFloat(tag.style.top))).toBe(true);
    expect(tag.textContent).toContain(MULTI_MORE_3);
  });

  it("选中变化时没变的卡不重渲染", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 3);
    fireEvent.click(targetOf(container, "n1"));
    await waitFor(() => expect(selectedCount(container)).toBe(1));
    cardRenders.byId = {};

    shiftClick(targetOf(container, "c1"));
    await waitFor(() => expect(selectedCount(container)).toBe(2));
    expect(cardRenders.byId["n1"] ?? 0).toBe(0);
    expect(cardRenders.byId["m1"] ?? 0).toBe(0);
    expect(cardRenders.byId["c1"] ?? 0).toBe(1);

    cardRenders.byId = {};
    shiftClick(targetOf(container, "m1"));
    await waitFor(() => expect(selectedCount(container)).toBe(3));
    expect(cardRenders.byId["n1"] ?? 0).toBe(0);
    expect(cardRenders.byId["c1"] ?? 0).toBe(0);
    expect(cardRenders.byId["m1"] ?? 0).toBe(1);
  });

  it("多选里有胶囊时小标签、一起换色、一起删照旧，换色不改文件里的宽高", async () => {
    docs.set("a", makeDoc([
      node("p1", { x: 0, y: 0, width: 220, height: 80, text: "# 组标题", xuegen: { kind: "note", shape: "pill" } }),
      node("n1", { x: 400, y: 0, text: "笔记", width: 340, height: 80 }),
    ]));
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 2);
    shiftClick(targetOf(container, "p1"));
    shiftClick(targetOf(container, "n1"));
    expect(selectedCount(container)).toBe(2);
    expect(multiToggle(container).textContent).toBe(MULTI_MORE_2);
    fireEvent.click(multiToggle(container));
    const tag = multiTag(container)!;
    fireEvent.click(tag.querySelector<HTMLButtonElement>(`[aria-label="${canvasStrings.colorNames["3"]}"]`)!);
    await waitFor(() =>
      expect(docs.get("a")?.nodes.every((item) => item.color === "3")).toBe(true),
    );
    const colored = docs.get("a")?.nodes.find((item) => item.id === "p1");
    expect(colored).toMatchObject({ width: 220, height: 80 });
    fireEvent.click(tag.querySelector<HTMLButtonElement>(".bear-canvas-multi-del")!);
    await waitFor(() => expect(docs.get("a")?.nodes).toHaveLength(0));
    expect(statusText()).toContain(canvasStrings.multiRemoved(2));
  });

  it("StrictMode 里 Shift 点和 ⌘A 都正常", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = render(
      <StrictMode>
        <CanvasPage {...canvasProps("a")} />
      </StrictMode>,
    );
    await waitSlots(container, 3);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    shiftClick(targetOf(container, "n1"));
    shiftClick(targetOf(container, "c1"));
    expect(selectedCount(container)).toBe(2);
    expect(multiToggle(container).textContent).toBe(MULTI_MORE_2);
    cmdA(canvas);
    await waitFor(() => expect(selectedCount(container)).toBe(3));
    expect(multiToggle(container).textContent).toBe(MULTI_MORE_3);
  });
});
