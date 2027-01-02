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
import { allCanvasPluginsOff } from "@shared/plugins.js";
import { VaultReloadProvider, useVaultReloadAll } from "../../core/board/reload-registry.js";
import { resetAskStore } from "../../core/canvas/ask-store.js";
import { readBoxHint } from "../../core/canvas/box-hint.js";
import { resetFindStore } from "../../core/canvas/find-store.js";
import { resetFinishStore } from "../../core/canvas/finish-store.js";
import { resetGradeStore } from "../../core/canvas/grade-store.js";
import { resetLinkStore } from "../../core/canvas/link-store.js";
import { resetReviewStore } from "../../core/canvas/review-store.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { resetTeachStore } from "../../core/canvas/teach-store.js";
import { clearUndoStore } from "../../core/canvas/undo-store.js";
import { resetFoldRecords } from "../../core/canvas/use-fold-record.js";
import { writeViewMode } from "../../core/canvas/view-mode.js";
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
import type * as CanvasLinkDrag from "./canvas-link-drag.js";

const selectionCalls = vi.hoisted(() => ({ calls: [] as string[][] }));

vi.mock("./canvas-link-drag.js", async (importOriginal) => {
  const actual = await importOriginal<typeof CanvasLinkDrag>();
  const React = await import("react");
  return {
    ...actual,
    useCanvasSelection: () => {
      const result = actual.useCanvasSelection();
      const innerSetSelectedIds = result.setSelectedIds;
      const setSelectedIds = React.useCallback(
        (ids: readonly string[]) => {
          selectionCalls.calls.push([...ids]);
          innerSetSelectedIds(ids);
        },
        [innerSetSelectedIds],
      );
      return { ...result, setSelectedIds };
    },
  };
});

const NOW = "2026-12-22T09:00:00.000Z";
const LESSON_KEY = "demo/D2";
let docs: Map<string, CanvasDoc>;
let patchCalls: Array<{ id: string; patch: CanvasPatch }>;
let rectCalls = 0;

function rectOf(left: number, top: number, width: number, height: number): DOMRect {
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

function worldOf(element: Element | null): { x: number; y: number; scale: number } {
  const world = element?.closest<HTMLElement>(".bear-canvas-world");
  const transform = world?.style.transform ?? "";
  const match = transform.match(/translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([-\d.]+)\)/);
  if (match === null) return { x: 0, y: 0, scale: 1 };
  return { x: Number(match[1]), y: Number(match[2]), scale: Number(match[3]) };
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

function lessonCard(id: string, x = 0, y = 0, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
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
    },
    ...over,
  });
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

function savedView(id: string): { x: number; y: number; scale: number } {
  return JSON.parse(window.localStorage.getItem(`xuegen.canvas.view.${id}`) ?? "null") as {
    x: number;
    y: number;
    scale: number;
  };
}

function canvasProps(id: string, extra: Partial<CanvasPageProps> = {}): CanvasPageProps {
  return {
    canvasId: id,
    items: [],
    create: vi.fn(async () => "new-1"),
    rename: vi.fn(async () => true),
    onOpen: vi.fn(),
    ...extra,
  };
}

function ReloadButton(): JSX.Element {
  const reload = useVaultReloadAll();
  return (
    <button type="button" className="reload-vault" onClick={() => reload()}>
      reload
    </button>
  );
}

function renderPage(id: string, extra: Partial<CanvasPageProps> = {}, strict = false) {
  const page = (
    <VaultReloadProvider>
      <ReloadButton />
      <CanvasPage {...canvasProps(id, extra)} />
    </VaultReloadProvider>
  );
  return render(strict ? <StrictMode>{page}</StrictMode> : page);
}

function slotOf(container: HTMLElement, id: string): HTMLElement {
  const slot = container.querySelector<HTMLElement>(`[data-node-slot="${id}"]`);
  if (slot === null) throw new Error(`no slot ${id}`);
  return slot;
}

function nodeOf(container: HTMLElement, id: string): HTMLElement {
  const element = slotOf(container, id).querySelector<HTMLElement>(".bear-node");
  if (element === null) throw new Error(`no node ${id}`);
  return element;
}

function targetOf(container: HTMLElement, id: string): HTMLElement {
  return slotOf(container, id).querySelector<HTMLElement>(".bear-node-head") ?? slotOf(container, id);
}

function selectedCount(container: HTMLElement): number {
  return container.querySelectorAll(".bear-node[data-selected]").length;
}

function selectedIds(container: HTMLElement): string[] {
  return [...container.querySelectorAll<HTMLElement>("[data-node-slot][data-selected]")].map(
    (slot) => slot.dataset.nodeSlot ?? "",
  );
}

function boxElement(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>(".bear-canvas-box");
}

async function flushFrame(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

async function waitSlots(container: HTMLElement, count: number): Promise<void> {
  await waitFor(
    () => {
      const slots = [...container.querySelectorAll<HTMLElement>("[data-node-slot]")];
      expect(slots).toHaveLength(count);
      expect(slots.every((slot) => slot.style.visibility !== "hidden")).toBe(true);
    },
    { timeout: count > 100 ? 15000 : 3000 },
  );
  await flushFrame();
}

function shiftClick(target: Element): void {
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
}

function boxDown(
  canvas: HTMLElement,
  x: number,
  y: number,
  options: { target?: Element | undefined; pointerId?: number; shiftKey?: boolean } = {},
): Element {
  const target = options.target ?? canvas;
  const pointerId = options.pointerId ?? 60;
  const shiftKey = options.shiftKey ?? true;
  fireEvent.pointerDown(target, { button: 0, pointerId, clientX: x, clientY: y, shiftKey });
  const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, shiftKey });
  act(() => {
    target.dispatchEvent(down);
  });
  return target;
}

function boxMove(canvas: HTMLElement, x: number, y: number, pointerId = 60, shiftKey = true): void {
  fireEvent.pointerMove(canvas, { pointerId, clientX: x, clientY: y, shiftKey });
}

function boxUp(canvas: HTMLElement, x: number, y: number, pointerId = 60, shiftKey = true): void {
  fireEvent.pointerUp(canvas, { pointerId, clientX: x, clientY: y, shiftKey });
}

function boxDrag(
  container: HTMLElement,
  from: { x: number; y: number },
  to: { x: number; y: number },
  options: { target?: Element | undefined; pointerId?: number } = {},
): void {
  const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
  const pointerId = options.pointerId ?? 60;
  boxDown(canvas, from.x, from.y, { target: options.target, pointerId });
  boxMove(canvas, to.x, to.y, pointerId);
  boxUp(canvas, to.x, to.y, pointerId);
}

function panCanvas(
  canvas: HTMLElement,
  from: { x: number; y: number },
  to: { x: number; y: number },
  pointerId = 80,
): void {
  fireEvent.pointerDown(canvas, { button: 0, pointerId, clientX: from.x, clientY: from.y });
  fireEvent.pointerMove(canvas, { pointerId, clientX: to.x, clientY: to.y });
  fireEvent.pointerUp(canvas, { pointerId, clientX: to.x, clientY: to.y });
}

function treeDoc(): CanvasDoc {
  return makeDoc([
    node("n1", { x: 0, y: 0, width: 200, text: "笔记一" }),
    lessonCard("c1", 300, 0, { width: 250 }),
  ]);
}

function threeDoc(): CanvasDoc {
  return makeDoc([
    node("n1", { x: 0, y: 0, width: 200, text: "笔记一" }),
    lessonCard("c1", 300, 0, { width: 250 }),
    node("m1", { x: 600, y: 0, width: 180, text: "笔记三" }),
  ]);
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
  writeViewMode("page", false);
  docs = new Map();
  patchCalls = [];
  cardRenders.byId = {};
  selectionCalls.calls = [];
  rectCalls = 0;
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
  const originalRect = HTMLElement.prototype.getBoundingClientRect;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement): DOMRect {
    rectCalls += 1;
    if (this.classList.contains("bear-canvas")) return rectOf(0, 0, 800, 600);
    const slot = this.closest<HTMLElement>("[data-node-slot]");
    if (slot !== null && this.classList.contains("bear-node")) {
      const left = Number.parseFloat(slot.style.left) || 0;
      const top = Number.parseFloat(slot.style.top) || 0;
      const parsedWidth = Number.parseFloat(slot.style.width);
      const width = Number.isFinite(parsedWidth) && parsedWidth > 0 ? parsedWidth : 340;
      const height = this.offsetHeight > 0 ? this.offsetHeight : 80;
      const view = worldOf(slot);
      return rectOf(
        view.x + left * view.scale,
        view.y + top * view.scale,
        width * view.scale,
        height * view.scale,
      );
    }
    return originalRect.call(this);
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  writeViewMode("page", false);
});

describe("CanvasPage 框选", () => {
  it("按住 Shift 从空白拖过笔记和讲解卡：选中两张、出小标签、画布没动、没写文件、没多撤回步", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 2);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const before = savedView("a");
    patchCalls.length = 0;
    selectionCalls.calls = [];
    boxDrag(container, { x: 10, y: 300 }, { x: 350, y: 20 });
    await waitFor(() => expect(selectedCount(container)).toBe(2));
    expect(screen.getByRole("button", { name: canvasStrings.multiSelectedMore(2) })).toBeTruthy();
    expect(savedView("a")).toEqual(before);
    expect(patchCalls).toHaveLength(0);
    expect(canvas.hasAttribute("data-moving")).toBe(false);
    expect(canvas.hasAttribute("data-panning")).toBe(false);
    expect(selectionCalls.calls[selectionCalls.calls.length - 1]).toEqual(["n1", "c1"]);
    fireEvent.keyDown(window, { key: "z", metaKey: true });
    await flushFrame();
    expect(patchCalls).toHaveLength(0);
  });

  it("先选一张再框两张是两张加新的；再框已选的不去掉；没碰到或不到 3px 都不变", async () => {
    docs.set("a", threeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 3);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.click(targetOf(container, "n1"));
    await waitFor(() => expect(selectedCount(container)).toBe(1));
    expect(selectedIds(container)).toEqual(["n1"]);

    boxDrag(container, { x: 280, y: 300 }, { x: 620, y: 20 });
    await waitFor(() => expect(selectedCount(container)).toBe(3));
    expect(selectedIds(container)).toEqual(["n1", "c1", "m1"]);

    boxDrag(container, { x: 280, y: 300 }, { x: 580, y: 20 });
    await flushFrame();
    expect(selectedIds(container)).toEqual(["n1", "c1", "m1"]);

    boxDrag(container, { x: 10, y: 400 }, { x: 100, y: 500 });
    await flushFrame();
    expect(selectedIds(container)).toEqual(["n1", "c1", "m1"]);

    boxDown(canvas, 10, 400);
    boxMove(canvas, 12, 400);
    boxUp(canvas, 12, 400);
    await flushFrame();
    expect(selectedIds(container)).toEqual(["n1", "c1", "m1"]);
    expect(boxElement(container)).toBeNull();
    expect(container.querySelector("[data-box-hit]")).toBeNull();
  });

  it("不按 Shift 拖空白照旧移画布，选中不丢", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 2);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.click(targetOf(container, "n1"));
    await waitFor(() => expect(selectedCount(container)).toBe(1));
    panCanvas(canvas, { x: 100, y: 100 }, { x: 160, y: 140 });
    await waitFor(() => expect(savedView("a")).toEqual({ x: 60, y: 40, scale: 1 }));
    expect(selectedIds(container)).toEqual(["n1"]);
    expect(boxElement(container)).toBeNull();
  });

  it("被碰到的卡马上有选中样子，挪开就没有；框时藏起工具条，松手后出现", async () => {
    docs.set("a", threeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 3);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.click(targetOf(container, "n1"));
    await waitFor(() => expect(selectedCount(container)).toBe(1));
    shiftClick(targetOf(container, "c1"));
    await waitFor(() => expect(selectedCount(container)).toBe(2));
    expect(container.querySelector(".bear-canvas-multi")).not.toBeNull();
    boxDown(canvas, 580, 300);
    boxMove(canvas, 650, 20);
    await flushFrame();
    expect(canvas.hasAttribute("data-moving")).toBe(true);
    expect(nodeOf(container, "m1").hasAttribute("data-box-hit")).toBe(true);
    expect(nodeOf(container, "n1").hasAttribute("data-box-hit")).toBe(false);
    boxMove(canvas, 50, 500);
    await flushFrame();
    expect(nodeOf(container, "m1").hasAttribute("data-box-hit")).toBe(false);
    boxMove(canvas, 650, 20);
    await flushFrame();
    expect(nodeOf(container, "m1").hasAttribute("data-box-hit")).toBe(true);
    boxUp(canvas, 650, 20);
    await waitFor(() => expect(canvas.hasAttribute("data-moving")).toBe(false));
    await waitFor(() => expect(nodeOf(container, "m1").hasAttribute("data-selected")).toBe(true));
    expect(selectedCount(container)).toBe(3);
    expect(container.querySelector("[data-box-hit]")).toBeNull();
    expect(boxElement(container)).toBeNull();
    expect(container.querySelector(".bear-canvas-multi")).not.toBeNull();
  });

  it("中途松开 Shift 照样完成；Esc、pointercancel、失焦、打开查看、卸载都不留框和临时属性", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const first = renderPage("a");
    await waitSlots(first.container, 2);
    let canvas = first.container.querySelector<HTMLElement>(".bear-canvas")!;
    boxDown(canvas, 10, 300);
    boxMove(canvas, 150, 200);
    await flushFrame();
    fireEvent.keyUp(window, { key: "Shift" });
    boxMove(canvas, 350, 20, 60, false);
    boxUp(canvas, 350, 20, 60, false);
    await waitFor(() => expect(selectedCount(first.container)).toBe(2));
    first.unmount();
    cleanup();

    for (const action of ["escape", "pointercancel", "blur"] as const) {
      docs.set("a", treeDoc());
      setView("a");
      const view = renderPage("a");
      await waitSlots(view.container, 2);
      canvas = view.container.querySelector<HTMLElement>(".bear-canvas")!;
      if (action === "escape") {
        shiftClick(targetOf(view.container, "n1"));
        shiftClick(targetOf(view.container, "c1"));
        await waitFor(() => expect(selectedCount(view.container)).toBe(2));
      } else {
        fireEvent.click(targetOf(view.container, "n1"));
        await waitFor(() => expect(selectedCount(view.container)).toBe(1));
      }
      boxDown(canvas, 10, 300, { pointerId: 61 });
      boxMove(canvas, 350, 20, 61);
      await flushFrame();
      expect(boxElement(view.container)).not.toBeNull();
      expect(view.container.querySelector("[data-box-hit]")).not.toBeNull();
      if (action === "escape") {
        fireEvent.keyDown(window, { key: "Escape" });
      } else if (action === "pointercancel") {
        fireEvent.pointerCancel(canvas, { pointerId: 61 });
      } else {
        act(() => {
          window.dispatchEvent(new Event("blur"));
        });
      }
      await waitFor(() => {
        expect(boxElement(view.container)).toBeNull();
        expect(view.container.querySelector("[data-box-hit]")).toBeNull();
      });
      const expectedIds = action === "escape" ? ["n1", "c1"] : ["n1"];
      expect(selectedIds(view.container)).toEqual(expectedIds);
      expect(canvas.hasAttribute("data-moving")).toBe(false);
      view.unmount();
      cleanup();
    }

    docs.set("a", treeDoc());
    setView("a");
    const viewMode = renderPage("a");
    await waitSlots(viewMode.container, 2);
    canvas = viewMode.container.querySelector<HTMLElement>(".bear-canvas")!;
    boxDown(canvas, 10, 300, { pointerId: 62 });
    boxMove(canvas, 350, 20, 62);
    await flushFrame();
    expect(boxElement(viewMode.container)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.view }));
    await waitFor(() => expect(canvas.hasAttribute("data-view-only")).toBe(true));
    await waitFor(() => {
      expect(boxElement(viewMode.container)).toBeNull();
      expect(viewMode.container.querySelector("[data-box-hit]")).toBeNull();
    });
    expect(selectedCount(viewMode.container)).toBe(0);
    expect(canvas.hasAttribute("data-moving")).toBe(false);
    viewMode.unmount();
    cleanup();
    writeViewMode("page", false);

    docs.set("a", treeDoc());
    setView("a");
    const unmounting = renderPage("a");
    await waitSlots(unmounting.container, 2);
    canvas = unmounting.container.querySelector<HTMLElement>(".bear-canvas")!;
    boxDown(canvas, 10, 300, { pointerId: 63 });
    boxMove(canvas, 350, 20, 63);
    await flushFrame();
    expect(unmounting.container.querySelector("[data-box-hit]")).not.toBeNull();
    unmounting.unmount();
    expect(document.querySelector(".bear-canvas-box")).toBeNull();
    expect(document.querySelector("[data-box-hit]")).toBeNull();
  });

  it("拖的过程中不调 setSelectedIds、卡片不重渲染，松手时只调一次", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 2);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    selectionCalls.calls = [];
    cardRenders.byId = {};
    boxDown(canvas, 10, 300);
    boxMove(canvas, 350, 20);
    await flushFrame();
    expect(selectionCalls.calls).toHaveLength(0);
    expect(cardRenders.byId["n1"] ?? 0).toBe(0);
    expect(cardRenders.byId["c1"] ?? 0).toBe(0);
    expect(nodeOf(container, "n1").hasAttribute("data-box-hit")).toBe(true);
    boxUp(canvas, 350, 20);
    await waitFor(() => expect(selectedCount(container)).toBe(2));
    expect(selectionCalls.calls).toHaveLength(1);
    expect(selectionCalls.calls[0]).toEqual(["n1", "c1"]);
  });

  it("400 张卡开始时只读一次布局，之后挪动不再读", async () => {
    const nodes: CanvasDocNode[] = [];
    for (let index = 0; index < 400; index += 1) {
      nodes.push(
        node(`n${index}`, {
          x: (index % 20) * 200,
          y: Math.floor(index / 20) * 120,
          width: 160,
          text: `卡${index}`,
        }),
      );
    }
    docs.set("a", makeDoc(nodes));
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 400);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    rectCalls = 0;
    boxDown(canvas, -10, -10);
    const afterDown = rectCalls;
    boxMove(canvas, 350, 120);
    await flushFrame();
    const afterStart = rectCalls;
    expect(afterStart - afterDown).toBe(400);
    expect(container.querySelectorAll("[data-box-hit]").length).toBeGreaterThan(0);
    boxMove(canvas, 400, 140);
    await flushFrame();
    boxMove(canvas, 450, 160);
    await flushFrame();
    expect(rectCalls).toBe(afterStart);
    boxUp(canvas, 450, 160);
  });

  it("收起来的折叠卡算一张，藏在里面的不算", async () => {
    const hidden = lessonCard("h1", 40, 300, { width: 250 });
    hidden.xuegen = { ...hidden.xuegen, lesson: LESSON_KEY };
    docs.set("a", makeDoc(
      [
        node("n1", { x: 0, y: 0, width: 200, text: "笔记一" }),
        hidden,
        buildFoldNode({ id: "f1", lesson: LESSON_KEY, topic: "课二", open: false, at: NOW, x: 0, y: 300 }),
      ],
      [],
      {
        lessons: {
          [LESSON_KEY]: { course: "demo", lesson: "D2", topic: "课二", sections: [], missing: [], at: NOW },
        },
      },
    ));
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 2);
    expect(container.querySelector('[data-node-slot="h1"]')).toBeNull();
    boxDrag(container, { x: 10, y: 250 }, { x: 450, y: 350 }, { pointerId: 69 });
    await waitFor(() => expect(selectedCount(container)).toBe(1));
    expect(selectedIds(container)).toEqual(["f1"]);
  });

  it("从线上开始框能框，线没被选中；不到 3px 点线也不选线", async () => {
    docs.set("a", makeDoc(
      [
        node("n1", { x: 0, y: 0, width: 200, text: "笔记一" }),
        lessonCard("c1", 300, 0, { width: 250 }),
      ],
      [edge("e1", "n1", "c1")],
    ));
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 2);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const hit = container.querySelector<SVGPathElement>(".bear-canvas-edge-hit")!;
    expect(hit).not.toBeNull();
    boxDown(canvas, 10, 300, { target: hit, pointerId: 64 });
    boxUp(canvas, 10, 300, 64);
    fireEvent.click(hit);
    await flushFrame();
    expect(boxElement(container)).toBeNull();
    expect(container.querySelector(".bear-canvas-edges [data-selected]")).toBeNull();
    expect(selectedCount(container)).toBe(0);

    boxDrag(container, { x: 10, y: 300 }, { x: 350, y: 20 }, { target: hit, pointerId: 65 });
    fireEvent.click(hit);
    await waitFor(() => expect(selectedCount(container)).toBe(2));
    expect(container.querySelector(".bear-canvas-edges [data-selected]")).toBeNull();
    expect(container.querySelector(".bear-canvas-link-tool")).toBeNull();
  });

  it("从小标签、工具条、标题、提问框上开始不框", async () => {
    docs.set("a", threeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 3);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.click(targetOf(container, "n1"));
    fireEvent.click(targetOf(container, "c1"));
    await waitFor(() => expect(selectedCount(container)).toBe(1));
    fireEvent.keyDown(canvas, { key: "a", metaKey: true });
    await waitFor(() => expect(selectedCount(container)).toBe(3));
    expect(container.querySelector(".bear-canvas-multi")).not.toBeNull();
    for (const selector of [".bear-canvas-multi", ".bear-canvas-tools", ".bear-canvas-page-title", ".bear-canvas-ask"]) {
      const target = container.querySelector<HTMLElement>(selector);
      if (target === null) throw new Error(`missing ${selector}`);
      boxDown(canvas, 10, 300, { target, pointerId: 66 });
      boxMove(canvas, 350, 20, 66);
      await flushFrame();
      expect(boxElement(container)).toBeNull();
      boxUp(canvas, 350, 20, 66);
      expect(selectedCount(container)).toBe(3);
    }
  });

  it("拖着时滚轮平移，框的起点还钉在画布原来的地方", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 2);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    boxDown(canvas, 10, 300);
    boxMove(canvas, 100, 200);
    await flushFrame();
    await waitFor(() => expect(boxElement(container)?.style.left).toBe("10px"));
    expect(boxElement(container)?.style.top).toBe("200px");
    fireEvent.wheel(canvas, { deltaX: 50, deltaY: 0, clientX: 200, clientY: 200 });
    await waitFor(() => expect(boxElement(container)?.style.left).toBe("-40px"));
    expect(Number.parseFloat(boxElement(container)?.style.width ?? "0")).toBe(140);
    boxUp(canvas, 100, 200);
  });

  it("正在改笔记时框，先排回去，字还在", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 2);
    const noteBody = slotOf(container, "n1").querySelector<HTMLElement>(".bear-note-md")!;
    fireEvent.doubleClick(noteBody);
    const area = await waitFor(() => {
      const element = container.querySelector<HTMLTextAreaElement>('[data-node-slot="n1"] textarea');
      if (element === null) throw new Error("no note textarea");
      return element;
    });
    fireEvent.change(area, { target: { value: "甲改" } });
    boxDrag(container, { x: 10, y: 300 }, { x: 350, y: 20 }, { pointerId: 67 });
    await waitFor(() => expect(container.querySelector('[data-node-slot="n1"] textarea')).toBeNull());
    expect(slotOf(container, "n1").querySelector(".bear-note-md")?.textContent).toContain("甲改");
    await waitFor(() => expect(selectedCount(container)).toBe(2));
  });
});

describe("CanvasPage 框选提示", () => {
  it("拖空白三次各出一次，第四次不出；重新打开还记得", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const first = renderPage("a");
    await waitSlots(first.container, 2);
    const canvas = first.container.querySelector<HTMLElement>(".bear-canvas")!;
    for (let index = 1; index <= 3; index += 1) {
      panCanvas(canvas, { x: 100, y: 100 }, { x: 150, y: 120 }, 81 + index);
      await screen.findByText(canvasStrings.boxSelectHint);
      expect(readBoxHint().count).toBe(index);
    }
    first.unmount();
    cleanup();

    const second = renderPage("a");
    await waitSlots(second.container, 2);
    const canvas2 = second.container.querySelector<HTMLElement>(".bear-canvas")!;
    panCanvas(canvas2, { x: 100, y: 100 }, { x: 150, y: 120 }, 85);
    await flushFrame();
    expect(readBoxHint().count).toBe(3);
    expect(screen.queryByText(canvasStrings.boxSelectHint)).toBeNull();
  });

  it("框选成功过一次就不再出", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 2);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    boxDrag(container, { x: 10, y: 300 }, { x: 350, y: 20 }, { pointerId: 68 });
    await waitFor(() => expect(selectedCount(container)).toBe(2));
    expect(readBoxHint().boxed).toBe(true);
    panCanvas(canvas, { x: 100, y: 100 }, { x: 150, y: 120 }, 86);
    await flushFrame();
    expect(screen.queryByText(canvasStrings.boxSelectHint)).toBeNull();
    expect(readBoxHint().count).toBe(0);
  });

  it("localStorage 读写抛错时不崩", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 2);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    panCanvas(canvas, { x: 100, y: 100 }, { x: 150, y: 120 }, 87);
    await screen.findByText(canvasStrings.boxSelectHint);
    expect(selectedCount(container)).toBe(0);
  });

  it("底部有带撤销的提示时不顶掉也不计次", async () => {
    docs.set("a", threeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 3);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.click(targetOf(container, "n1"));
    await waitFor(() => expect(selectedCount(container)).toBe(1));
    fireEvent.keyDown(canvas, { key: "Delete" });
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain(canvasStrings.deletedNote));
    expect(screen.getByRole("button", { name: canvasStrings.undo })).toBeTruthy();
    panCanvas(canvas, { x: 100, y: 100 }, { x: 150, y: 120 }, 88);
    await flushFrame();
    expect(screen.getByRole("status").textContent).toContain(canvasStrings.deletedNote);
    expect(screen.queryByText(canvasStrings.boxSelectHint)).toBeNull();
    expect(readBoxHint().count).toBe(0);
  });

  it("不到 3px、只有一张卡、滚轮移画布都不出也不计次", async () => {
    docs.set("a", makeDoc([node("n1", { x: 0, y: 0, width: 200, text: "唯一" })]));
    setView("a");
    const one = renderPage("a");
    await waitSlots(one.container, 1);
    const oneCanvas = one.container.querySelector<HTMLElement>(".bear-canvas")!;
    panCanvas(oneCanvas, { x: 100, y: 100 }, { x: 150, y: 120 }, 89);
    await flushFrame();
    expect(screen.queryByText(canvasStrings.boxSelectHint)).toBeNull();
    expect(readBoxHint().count).toBe(0);
    one.unmount();
    cleanup();

    docs.set("a", treeDoc());
    setView("a");
    const two = renderPage("a");
    await waitSlots(two.container, 2);
    const twoCanvas = two.container.querySelector<HTMLElement>(".bear-canvas")!;
    panCanvas(twoCanvas, { x: 100, y: 100 }, { x: 102, y: 100 }, 90);
    await flushFrame();
    expect(screen.queryByText(canvasStrings.boxSelectHint)).toBeNull();
    expect(readBoxHint().count).toBe(0);
    fireEvent.wheel(twoCanvas, { deltaY: 100, clientX: 200, clientY: 200 });
    await waitFor(() => expect(savedView("a").y).toBe(-100));
    await flushFrame();
    expect(screen.queryByText(canvasStrings.boxSelectHint)).toBeNull();
    expect(readBoxHint().count).toBe(0);
  });

  it("按住 Shift 时画布根有标记；松开、失焦、在输入框里按都没有", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 2);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    expect(canvas.hasAttribute("data-box-mode")).toBe(false);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true }));
    });
    expect(canvas.hasAttribute("data-box-mode")).toBe(true);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keyup", { key: "Shift", bubbles: true }));
    });
    expect(canvas.hasAttribute("data-box-mode")).toBe(false);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true }));
    });
    expect(canvas.hasAttribute("data-box-mode")).toBe(true);
    act(() => {
      window.dispatchEvent(new Event("blur"));
    });
    expect(canvas.hasAttribute("data-box-mode")).toBe(false);
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true }));
    });
    expect(canvas.hasAttribute("data-box-mode")).toBe(false);
    input.remove();
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true }));
    });
    expect(canvas.hasAttribute("data-box-mode")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.view }));
    await waitFor(() => expect(canvas.hasAttribute("data-view-only")).toBe(true));
    expect(canvas.hasAttribute("data-box-mode")).toBe(false);
  });

  it("空画布：插件全关时有那一行，讲课开着时没有", async () => {
    docs.set("a", makeDoc([], [], { plugins: allCanvasPluginsOff() }));
    setView("a");
    const off = renderPage("a");
    expect(await screen.findByText(canvasStrings.emptyPlainTitle)).toBeTruthy();
    expect(screen.getByText(canvasStrings.emptyPlainLine)).toBeTruthy();
    const hint = screen.getByText(canvasStrings.boxSelectEmptyHint);
    expect(hint.className).toContain("bear-canvas-empty-hint");
    expect(screen.queryByText(canvasStrings.emptyDoubleClick)).toBeNull();
    off.unmount();
    cleanup();

    docs.set("b", makeDoc([], [], { plugins: { ...allCanvasPluginsOff(), teach: true } }));
    setView("b");
    renderPage("b");
    expect(await screen.findByText(canvasStrings.emptyTitle)).toBeTruthy();
    expect(screen.getByText(canvasStrings.emptyDoubleClick)).toBeTruthy();
    expect(screen.queryByText(canvasStrings.boxSelectEmptyHint)).toBeNull();
  });

  it("StrictMode 里走一遍框选和提示，提示只计一次", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a", {}, true);
    await waitSlots(container, 2);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    panCanvas(canvas, { x: 100, y: 100 }, { x: 150, y: 120 }, 91);
    await screen.findByText(canvasStrings.boxSelectHint);
    expect(readBoxHint().count).toBe(1);
    boxDrag(container, { x: 10, y: 300 }, { x: 350, y: 20 }, { pointerId: 92 });
    await waitFor(() => expect(selectedCount(container)).toBe(2));
  });
});
