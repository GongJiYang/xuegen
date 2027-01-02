import { VIEW_SETTLE_MS } from "../../core/lesson-canvas/use-live-view.js";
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
import { resetFindStore } from "../../core/canvas/find-store.js";
import { resetFinishStore } from "../../core/canvas/finish-store.js";
import { resetGradeStore } from "../../core/canvas/grade-store.js";
import { resetLinkStore } from "../../core/canvas/link-store.js";
import { resetReviewStore } from "../../core/canvas/review-store.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { resetTeachStore } from "../../core/canvas/teach-store.js";
import { clearUndoStore } from "../../core/canvas/undo-store.js";
import { writeViewMode } from "../../core/canvas/view-mode.js";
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

function pill(id: string, x = 0, y = 0): CanvasDocNode {
  return node(id, {
    x,
    y,
    width: 220,
    height: 80,
    text: "# 组标题",
    xuegen: { kind: "note", shape: "pill" },
  });
}

function foldCard(id: string, x = 0, y = 0): CanvasDocNode {
  return buildFoldNode({ id, lesson: LESSON_KEY, topic: "课二", open: false, at: NOW, x, y });
}

function edge(id: string, fromNode: string, toNode: string, label = ""): CanvasDocEdge {
  return {
    id,
    fromNode,
    toNode,
    ...(label === "" ? {} : { label }),
    xuegen: { by: "user" },
  };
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

function cmdA(target: EventTarget): KeyboardEvent {
  return keyDown(target, { key: "a", metaKey: true });
}

function undo(): void {
  keyDown(window, { key: "z", metaKey: true });
}

function redo(): void {
  keyDown(window, { key: "z", metaKey: true, shiftKey: true });
}

function slotOf(container: HTMLElement, id: string): HTMLElement {
  const slot = container.querySelector<HTMLElement>(`[data-node-slot="${id}"]`);
  if (slot === null) throw new Error(`no slot ${id}`);
  return slot;
}

function targetOf(container: HTMLElement, id: string): HTMLElement {
  const slot = slotOf(container, id);
  return slot.querySelector<HTMLElement>(".bear-node-head") ?? slot.querySelector<HTMLElement>(".bear-node") ?? slot;
}

function selectedCount(container: HTMLElement): number {
  return container.querySelectorAll(".bear-node[data-selected]").length;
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

function clickCard(target: Element): void {
  fireEvent.pointerDown(target, { button: 0, pointerId: 3, clientX: 10, clientY: 10 });
  fireEvent.pointerUp(target, { button: 0, pointerId: 3, clientX: 10, clientY: 10 });
  fireEvent.click(target);
}

async function selectCards(container: HTMLElement, ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    shiftClick(targetOf(container, id));
  }
  await waitFor(() => expect(selectedCount(container)).toBe(ids.length));
}

function pointerDown(target: Element, pointerId: number, x = 0, y = 0): void {
  fireEvent.pointerDown(target, { button: 0, pointerId, clientX: x, clientY: y });
}

function pointerMove(target: Element, pointerId: number, x: number, y: number): void {
  fireEvent.pointerMove(target, { pointerId, clientX: x, clientY: y });
}

function pointerUp(target: Element, pointerId: number, x: number, y: number): void {
  fireEvent.pointerUp(target, { pointerId, clientX: x, clientY: y });
}

function dragCard(
  container: HTMLElement,
  id: string,
  dx: number,
  dy: number,
  pointerId = 40,
): void {
  const target = targetOf(container, id);
  const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
  pointerDown(target, pointerId, 0, 0);
  pointerMove(target, pointerId, dx, dy);
  pointerUp(canvas, pointerId, dx, dy);
}

async function flushFrame(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

async function waitSlots(container: HTMLElement, count: number): Promise<void> {
  await waitFor(() => {
    const slots = [...container.querySelectorAll<HTMLElement>("[data-node-slot]")];
    expect(slots).toHaveLength(count);
    expect(slots.every((slot) => slot.style.visibility !== "hidden")).toBe(true);
  });
}

function coordinates(doc: CanvasDoc | undefined, id: string): { x: number; y: number } | null {
  const found = doc?.nodes.find((item) => item.id === id);
  return found === undefined ? null : { x: found.x, y: found.y };
}

function treeDoc(): CanvasDoc {
  return makeDoc([
    node("n1", { x: 0, y: 0, text: "笔记一" }),
    lessonCard("c1", 400, 0),
    pill("p1", 900, 0),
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
  docs = new Map();
  patchCalls = [];
  cardRenders.byId = {};
  clientMock.data.mockReset();
  clientMock.pathForFile.mockReset();
  clientMock.send.mockReset();
  clientMock.listeners.length = 0;
  window.localStorage.clear();
  writeViewMode("page", false);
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

describe("CanvasPage 一起拖", () => {
  it("选中三张拖其中一张：三张一起走，选中不变，只多一步撤回；⌘Z 全回原位，重做再过去", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 3);
    await selectCards(container, ["n1", "c1", "p1"]);
    patchCalls.length = 0;
    dragCard(container, "n1", 30, 20);
    await waitFor(() => expect(coordinates(docs.get("a"), "p1")).toEqual({ x: 930, y: 20 }));
    expect(coordinates(docs.get("a"), "n1")).toEqual({ x: 30, y: 20 });
    expect(coordinates(docs.get("a"), "c1")).toEqual({ x: 430, y: 20 });
    expect(docs.get("a")?.nodes.find((item) => item.id === "c1")?.xuegen.moved).toBe(true);
    expect(selectedCount(container)).toBe(3);
    const movePatches = patchCalls.filter((call) => (call.patch.setNodes ?? []).some((item) => item.id === "p1"));
    expect(movePatches).toHaveLength(1);
    expect(movePatches[0]?.patch.setNodes).toHaveLength(3);

    undo();
    await waitFor(() => expect(coordinates(docs.get("a"), "p1")).toEqual({ x: 900, y: 0 }));
    expect(coordinates(docs.get("a"), "n1")).toEqual({ x: 0, y: 0 });
    expect(coordinates(docs.get("a"), "c1")).toEqual({ x: 400, y: 0 });
    expect(coordinates(docs.get("a"), "p1")).toEqual({ x: 900, y: 0 });
    expect(docs.get("a")?.nodes.find((item) => item.id === "c1")?.xuegen.moved).toBeUndefined();

    redo();
    await waitFor(() => expect(coordinates(docs.get("a"), "p1")).toEqual({ x: 930, y: 20 }));
    expect(coordinates(docs.get("a"), "n1")).toEqual({ x: 30, y: 20 });
    expect(coordinates(docs.get("a"), "c1")).toEqual({ x: 430, y: 20 });
    expect(docs.get("a")?.nodes.find((item) => item.id === "c1")?.xuegen.moved).toBe(true);
  });

  it("缩放 50% 时屏幕上拖 30px，画布里挪 60", async () => {
    docs.set("a", treeDoc());
    setView("a", { x: 0, y: 0, scale: 0.5 });
    const { container } = renderPage("a");
    await waitSlots(container, 3);
    await selectCards(container, ["n1", "c1", "p1"]);
    dragCard(container, "n1", 30, 20);
    await waitFor(() => expect(coordinates(docs.get("a"), "p1")).toEqual({ x: 960, y: 40 }));
    expect(coordinates(docs.get("a"), "n1")).toEqual({ x: 60, y: 40 });
    expect(coordinates(docs.get("a"), "c1")).toEqual({ x: 460, y: 40 });
  });

  it("坐标带小数的卡一起拖，相对位置不变", async () => {
    docs.set(
      "a",
      makeDoc([
        node("n1", { x: 10.4, y: 20.6, text: "甲" }),
        lessonCard("c1", 70.7, 130.2),
        pill("p1", 900.4, 0.6),
      ]),
    );
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 3);
    await selectCards(container, ["n1", "c1", "p1"]);
    dragCard(container, "n1", 30.6, 20.4);
    await waitFor(() => expect(coordinates(docs.get("a"), "n1")).toEqual({ x: 41.4, y: 40.6 }));
    expect(coordinates(docs.get("a"), "c1")).toEqual({ x: 101.7, y: 150.2 });
    expect(coordinates(docs.get("a"), "p1")).toEqual({ x: 931.4, y: 20.6 });
  });

  it("选中三张按一张没挪动就松手只剩它；拖没选中的第四张只动它并变成只选它", async () => {
    docs.set(
      "a",
      makeDoc([
        node("n1", { x: 0, y: 0, text: "甲" }),
        lessonCard("c1", 400, 0),
        pill("p1", 900, 0),
        node("n2", { x: 0, y: 400, text: "丁" }),
      ]),
    );
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 4);
    await selectCards(container, ["n1", "c1", "p1"]);
    patchCalls.length = 0;
    clickCard(targetOf(container, "c1"));
    await waitFor(() => expect(selectedCount(container)).toBe(1));
    expect(slotOf(container, "c1").querySelector(".bear-node[data-selected]")).not.toBeNull();
    expect(patchCalls.filter((call) => call.patch.setNodes !== undefined)).toHaveLength(0);

    shiftClick(targetOf(container, "n1"));
    shiftClick(targetOf(container, "p1"));
    await waitFor(() => expect(selectedCount(container)).toBe(3));
    dragCard(container, "n2", 25, 15);
    await waitFor(() => expect(coordinates(docs.get("a"), "n2")).toEqual({ x: 25, y: 415 }));
    await waitFor(() => expect(selectedCount(container)).toBe(1));
    expect(slotOf(container, "n2").querySelector(".bear-node[data-selected]")).not.toBeNull();
    expect(coordinates(docs.get("a"), "n1")).toEqual({ x: 0, y: 0 });
    expect(coordinates(docs.get("a"), "c1")).toEqual({ x: 400, y: 0 });
    expect(coordinates(docs.get("a"), "p1")).toEqual({ x: 900, y: 0 });
  });

  it("选中几张后，点讲解卡不能拖的正文，也只剩它", async () => {
    docs.set("a", makeDoc([node("n1"), lessonCard("c1", 400, 0)]));
    setView("a");
    const { container } = renderPage("a");
    await waitFor(() => expect(slotOf(container, "c1")).not.toBeNull());
    shiftClick(targetOf(container, "n1"));
    shiftClick(targetOf(container, "c1"));
    await waitFor(() => expect(selectedCount(container)).toBe(2));
    clickCard(slotOf(container, "c1").querySelector(".bear-lesson-p")!);
    await waitFor(() => expect(selectedCount(container)).toBe(1));
    expect(slotOf(container, "c1").hasAttribute("data-selected")).toBe(true);
  });

  it("拖着停住不松手，画布一直算在动，工具条不在老位置冒出来；松手后才停", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitFor(() => expect(slotOf(container, "n1")).not.toBeNull());
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const target = targetOf(container, "n1");
    pointerDown(target, 71);
    pointerMove(target, 71, 30, 20);
    await new Promise((resolve) => setTimeout(resolve, VIEW_SETTLE_MS + 60));
    expect(canvas.hasAttribute("data-moving")).toBe(true);
    pointerUp(canvas, 71, 30, 20);
    await waitFor(() => expect(canvas.hasAttribute("data-moving")).toBe(false));
  });

  it("缩小看时：选中的能一起拖，没选中的按着拖不动", async () => {
    docs.set("a", treeDoc());
    setView("a", { x: 0, y: 0, scale: 0.25 });
    const { container } = renderPage("a");
    await waitFor(() => expect(slotOf(container, "n1")).not.toBeNull());
    const dragFar = (id: string, pointerId: number): void => {
      const card = slotOf(container, id).querySelector(".bear-node")!;
      pointerDown(card, pointerId, 0, 0);
      pointerMove(card, pointerId, 30, 20);
      pointerUp(container.querySelector(".bear-canvas")!, pointerId, 30, 20);
    };
    dragFar("c1", 81);
    dragFar("p1", 82);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(coordinates(docs.get("a"), "c1")).toEqual({ x: 400, y: 0 });
    cmdA(container.querySelector(".bear-canvas")!);
    await waitFor(() => expect(selectedCount(container)).toBe(3));
    dragFar("c1", 83);
    await waitFor(() => expect(coordinates(docs.get("a"), "c1")).toEqual({ x: 520, y: 80 }));
    expect(coordinates(docs.get("a"), "n1")).toEqual({ x: 120, y: 80 });
    expect(coordinates(docs.get("a"), "p1")).toEqual({ x: 1020, y: 80 });
  });

  it("照浏览器真实顺序发事件，挪动后 click 落画布根，选中不变回一张", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 3);
    await selectCards(container, ["n1", "c1", "p1"]);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const body = slotOf(container, "n1").querySelector<HTMLElement>(".bear-note-md")!;
    pointerDown(body, 71, 0, 0);
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 });
    act(() => {
      body.dispatchEvent(down);
    });
    act(() => {
      body.focus();
    });
    expect(document.activeElement).toBe(body);
    expect(selectedCount(container)).toBe(3);
    pointerMove(body, 71, 30, 20);
    await waitFor(() => expect(slotOf(container, "n1").style.transform).toContain("30px"));
    pointerUp(canvas, 71, 30, 20);
    await waitFor(() => expect(coordinates(docs.get("a"), "n1")).toEqual({ x: 30, y: 20 }));
    fireEvent.click(canvas);
    expect(selectedCount(container)).toBe(3);
  });

  it("线：两头都选中整条平移 d 不变，松手后 d 是新的、没残留 transform；一头选中 d 每帧变；都没选中不碰；线上的字同样", async () => {
    docs.set(
      "a",
      makeDoc(
        [
          node("n1", { x: 0, y: 0, text: "甲" }),
          lessonCard("c1", 400, 0),
          pill("p1", 900, 0),
          materialCard("m1", 0, 400),
          node("m2", { x: 500, y: 400, text: "丁" }),
        ],
        [
          edge("e-in", "n1", "c1", "内"),
          edge("e-out", "c1", "m1", "出"),
          edge("e-none", "m1", "m2", "外"),
        ],
      ),
    );
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 5);
    const pathIn = container.querySelector<SVGPathElement>('.bear-canvas-edge[data-edge-id="link:e-in"]')!;
    const hitIn = container.querySelector<SVGPathElement>('.bear-canvas-edge-hit[data-edge-id="link:e-in"]')!;
    const pathOut = container.querySelector<SVGPathElement>('.bear-canvas-edge[data-edge-id="link:e-out"]')!;
    const pathNone = container.querySelector<SVGPathElement>('.bear-canvas-edge[data-edge-id="link:e-none"]')!;
    const tagIn = container.querySelector<HTMLElement>('.bear-canvas-edge-tag[data-edge-id="link:e-in"]')!;
    const tagOut = container.querySelector<HTMLElement>('.bear-canvas-edge-tag[data-edge-id="link:e-out"]')!;
    const tagNone = container.querySelector<HTMLElement>('.bear-canvas-edge-tag[data-edge-id="link:e-none"]')!;
    const dIn = pathIn.getAttribute("d");
    const dOut = pathOut.getAttribute("d");
    const dNone = pathNone.getAttribute("d");
    const tagOutLeft = tagOut.style.left;
    const tagNoneLeft = tagNone.style.left;
    await selectCards(container, ["n1", "c1", "p1"]);
    const head = targetOf(container, "n1");
    pointerDown(head, 81, 0, 0);
    pointerMove(head, 81, 10, 10);
    await waitFor(() => expect(pathIn.style.transform).toContain("10px"));
    expect(pathIn.getAttribute("d")).toBe(dIn);
    expect(hitIn.getAttribute("d")).toBe(dIn);
    expect(hitIn.style.transform).toContain("10px");
    expect(tagIn.style.transform).toContain("10px");
    await waitFor(() => expect(pathOut.getAttribute("d")).not.toBe(dOut));
    const dOutAfterFirst = pathOut.getAttribute("d");
    expect(tagOut.style.left).not.toBe(tagOutLeft);
    expect(pathNone.getAttribute("d")).toBe(dNone);
    expect(tagNone.style.left).toBe(tagNoneLeft);
    pointerMove(head, 81, 30, 20);
    await waitFor(() => expect(pathOut.getAttribute("d")).not.toBe(dOutAfterFirst));
    await waitFor(() => expect(pathIn.style.transform).toContain("30px"));
    expect(pathIn.getAttribute("d")).toBe(dIn);
    expect(pathNone.getAttribute("d")).toBe(dNone);
    expect(tagNone.style.left).toBe(tagNoneLeft);

    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    pointerUp(canvas, 81, 30, 20);
    await waitFor(() => expect(coordinates(docs.get("a"), "n1")).toEqual({ x: 30, y: 20 }));
    await waitFor(() => expect(pathIn.getAttribute("d")).not.toBe(dIn));
    expect(pathIn.style.transform).toBe("");
    expect(hitIn.style.transform).toBe("");
    expect(tagIn.style.transform).toBe("");
    expect(tagIn.style.left).not.toBe("15px");
    expect(pathNone.getAttribute("d")).toBe(dNone);
    expect(tagNone.style.left).toBe(tagNoneLeft);
    expect(slotOf(container, "n1").style.transform).toBe("");
    expect(slotOf(container, "c1").style.transform).toBe("");
    expect(slotOf(container, "p1").style.transform).toBe("");
  });

  it("拖到一半打开查看、pointercancel、卸载：全回起点，不写文件，不留 transform", async () => {
    for (const mode of ["view", "cancel", "blur", "unmount"] as const) {
      cleanup();
      clearUndoStore();
      writeViewMode("page", false);
      const id = `ab-${mode}`;
      docs.set(id, treeDoc());
      setView(id);
      const view = renderPage(id);
      await waitSlots(view.container, 3);
      await selectCards(view.container, ["n1", "c1", "p1"]);
      patchCalls.length = 0;
      const canvas = view.container.querySelector<HTMLElement>(".bear-canvas")!;
      const head = targetOf(view.container, "n1");
      const slotN1 = slotOf(view.container, "n1");
      const slotC1 = slotOf(view.container, "c1");
      pointerDown(head, 91, 0, 0);
      pointerMove(head, 91, 30, 20);
      await waitFor(() => expect(slotN1.style.transform).toContain("30px"));
      expect(slotC1.style.transform).toContain("30px");
      if (mode === "view") {
        fireEvent.click(screen.getByRole("button", { name: canvasStrings.view }));
        await waitFor(() => expect(canvas.hasAttribute("data-view-only")).toBe(true));
      } else if (mode === "cancel") {
        fireEvent.pointerCancel(canvas, { pointerId: 91 });
      } else if (mode === "blur") {
        act(() => {
          window.dispatchEvent(new Event("blur"));
        });
      } else {
        view.unmount();
      }
      expect(slotN1.style.transform).toBe("");
      expect(slotC1.style.transform).toBe("");
      expect(slotN1.style.left).toBe("0px");
      expect(slotC1.style.left).toBe("400px");
      expect(patchCalls).toHaveLength(0);
      expect(coordinates(docs.get(id), "n1")).toEqual({ x: 0, y: 0 });
      expect(coordinates(docs.get(id), "c1")).toEqual({ x: 400, y: 0 });
      if (mode !== "unmount") view.unmount();
    }
  });

  it("拖到一半组里一张被后台删掉：不报错，其余到位，不给删掉的写位置", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 3);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    cmdA(canvas);
    await waitFor(() => expect(selectedCount(container)).toBe(3));
    const head = targetOf(container, "n1");
    pointerDown(head, 95, 0, 0);
    pointerMove(head, 95, 20, 10);
    await waitFor(() => expect(slotOf(container, "n1").style.transform).toContain("20px"));
    patchCalls.length = 0;

    const current = docs.get("a")!;
    docs.set("a", {
      ...current,
      nodes: current.nodes.filter((item) => item.id !== "p1"),
      xuegen: { ...current.xuegen, updated: "u-bg-delete" },
    });
    fireEvent.click(container.querySelector<HTMLElement>(".reload-vault")!);
    await waitFor(() => expect(container.querySelectorAll(".bear-node")).toHaveLength(2));
    await waitFor(() => expect(selectedCount(container)).toBe(2));
    pointerMove(head, 95, 40, 25);
    await flushFrame();
    pointerUp(canvas, 95, 40, 25);
    await waitFor(() => expect(coordinates(docs.get("a"), "n1")).toEqual({ x: 40, y: 25 }));
    expect(coordinates(docs.get("a"), "c1")).toEqual({ x: 440, y: 25 });
    expect(docs.get("a")?.nodes.some((item) => item.id === "p1")).toBe(false);
    const moved = patchCalls.filter((call) => (call.patch.setNodes?.length ?? 0) > 1);
    expect(moved).toHaveLength(1);
    expect(moved[0]?.patch.setNodes?.map((item) => item.id).sort()).toEqual(["c1", "n1"]);
    expect(slotOf(container, "n1").style.transform).toBe("");
    expect(slotOf(container, "c1").style.transform).toBe("");
  });

  it("⌘A 后拖：全走，收起来的折叠卡也走", async () => {
    docs.set(
      "a",
      makeDoc(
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
      ),
    );
    setView("a");
    const { container } = renderPage("a");
    await waitSlots(container, 4);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    cmdA(canvas);
    await waitFor(() => expect(selectedCount(container)).toBe(4));
    dragCard(container, "n1", 30, 20);
    await waitFor(() => expect(coordinates(docs.get("a"), "f1")).toEqual({ x: 530, y: 320 }));
    expect(coordinates(docs.get("a"), "n1")).toEqual({ x: 30, y: 20 });
    expect(coordinates(docs.get("a"), "c1")).toEqual({ x: 430, y: 20 });
    expect(coordinates(docs.get("a"), "m1")).toEqual({ x: 930, y: 20 });
    expect(coordinates(docs.get("a"), "h1")).toEqual({ x: 40, y: 300 });
    undo();
    await waitFor(() => expect(coordinates(docs.get("a"), "f1")).toEqual({ x: 500, y: 300 }));
    expect(coordinates(docs.get("a"), "n1")).toEqual({ x: 0, y: 0 });
  });

  it("StrictMode 里走一遍全选、一起拖、撤回", async () => {
    docs.set("a", treeDoc());
    setView("a");
    const { container } = render(
      <StrictMode>
        <CanvasPage {...canvasProps("a")} />
      </StrictMode>,
    );
    await waitSlots(container, 3);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    cmdA(canvas);
    await waitFor(() => expect(selectedCount(container)).toBe(3));
    dragCard(container, "c1", 30, 20);
    await waitFor(() => expect(coordinates(docs.get("a"), "p1")).toEqual({ x: 930, y: 20 }));
    expect(coordinates(docs.get("a"), "n1")).toEqual({ x: 30, y: 20 });
    expect(coordinates(docs.get("a"), "c1")).toEqual({ x: 430, y: 20 });
    undo();
    await waitFor(() => expect(coordinates(docs.get("a"), "p1")).toEqual({ x: 900, y: 0 }));
    expect(coordinates(docs.get("a"), "n1")).toEqual({ x: 0, y: 0 });
    expect(coordinates(docs.get("a"), "c1")).toEqual({ x: 400, y: 0 });
  });

  it("插件全关、没有科目时也能全选、一起拖、撤回", async () => {
    docs.set(
      "base-drag",
      { ...makeDoc([node("n1", { x: 0, y: 0, text: "甲" }), lessonCard("c1", 400, 0), pill("p1", 900, 0)]), xuegen: { ...makeDoc().xuegen, plugins: allCanvasPluginsOff() } },
    );
    setView("base-drag");
    const { container } = renderPage("base-drag", { agentReady: false });
    await waitSlots(container, 3);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    cmdA(canvas);
    await waitFor(() => expect(selectedCount(container)).toBe(3));
    dragCard(container, "n1", 30, 20);
    await waitFor(() => expect(coordinates(docs.get("base-drag"), "p1")).toEqual({ x: 930, y: 20 }));
    expect(clientMock.send).not.toHaveBeenCalled();
    undo();
    await waitFor(() => expect(coordinates(docs.get("base-drag"), "p1")).toEqual({ x: 900, y: 0 }));
  });
});
