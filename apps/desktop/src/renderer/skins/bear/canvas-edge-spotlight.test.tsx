import { useRef, type ComponentType } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  emptyRest,
  type CanvasDoc,
  type CanvasDocEdge,
  type CanvasDocNode,
  type CanvasListItem,
} from "@shared/canvas-doc.js";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasEdgeView } from "../../core/lesson-canvas/graph.js";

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
  subscribe: vi.fn(() => () => undefined),
}));
vi.mock("../../core/client.js", () => ({
  data: clientMock.data,
  pathForFile: clientMock.pathForFile,
  send: clientMock.send,
  subscribe: clientMock.subscribe,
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
import { CanvasPage } from "./canvas-page.js";
import { CanvasEdgeSpotlight } from "./canvas-edge-spotlight.js";
import { CanvasEdges } from "./canvas-edges.js";

let docs: Map<string, CanvasDoc>;
let listItems: CanvasListItem[];
let patchCalls: Array<Record<string, unknown>>;

function noteNode(id: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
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

function lessonCard(id: string, title: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
  return noteNode(id, {
    x: over.x ?? 0,
    y: over.y ?? 0,
    width: over.width ?? 480,
    height: over.height ?? 200,
    text: `## ${title}`,
    xuegen: {
      kind: "card",
      card: { n: 1, total: 1, title, covers: [], paragraphs: ["正文"], terms: [] },
      summary: "小结",
      source: { material: "m1", section: "s1", title: "Ch1" },
      at: NOW,
    },
    ...over,
  });
}

function userEdge(id: string, fromNode: string, toNode: string, label = ""): CanvasDocEdge {
  return { id, fromNode, toNode, label, xuegen: { by: "user" } };
}

function aiEdge(id: string, fromNode: string, toNode: string, label = "学根线"): CanvasDocEdge {
  return {
    id,
    fromNode,
    toNode,
    label,
    color: "6",
    xuegen: { by: "ai", why: "理由", at: "2026-12-22T10:00:00.000Z" },
  };
}

function flowEdge(id: string, fromNode: string, toNode: string): CanvasDocEdge {
  return { id, fromNode, toNode, label: "", xuegen: { by: "flow" } };
}

function makeDoc(title: string, nodes: CanvasDocNode[], edges: CanvasDocEdge[] = []): CanvasDoc {
  const doc = emptyCanvasDoc({ title, subject: null, now: NOW });
  return { ...doc, nodes, edges, rest: emptyRest() };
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
  patchCalls = [];
  cardRenders.byId = {};
  window.localStorage.clear();
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    const kind = request.kind as string;
    if (kind === "canvas.list") return Promise.resolve({ ok: true, data: listItems });
    if (kind === "canvas.read") {
      const doc = docs.get(request.id as string);
      if (doc === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      return Promise.resolve({ ok: true, data: doc });
    }
    if (kind === "canvas.patch") {
      const id = request.id as string;
      const patch = request.patch as Parameters<typeof applyCanvasPatch>[1];
      const current = docs.get(id);
      if (current === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      patchCalls.push(request);
      const result = applyCanvasPatch(current, patch, NOW);
      if (!result.ok) return Promise.resolve({ ok: false, code: "invalid-request", error: result.reason });
      docs.set(id, result.doc);
      return Promise.resolve({ ok: true, data: { doc: result.doc, changed: result.changed } });
    }
    if (kind === "material.choices") return Promise.resolve({ ok: true, data: [] });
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

function setView(id: string): void {
  window.localStorage.setItem(`xuegen.canvas.view.${id}`, JSON.stringify({ x: 0, y: 0, scale: 1 }));
}

function renderPage(id: string) {
  return render(
    <CanvasPage
      canvasId={id}
      items={listItems}
      create={vi.fn(async () => null)}
      rename={vi.fn(async () => true)}
      onOpen={vi.fn()}
    />,
  );
}

function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

function spotOf(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>(".bear-canvas-spot");
}

describe("CanvasEdgeSpotlight", () => {
  it("悬停线、字、小标都能进入，两头标记和方向对，离开恢复干净", async () => {
    docs.set(
      "a",
      makeDoc(
        "",
        [lessonCard("c1", "旧卡"), lessonCard("c2", "新卡", { x: 600 })],
        [userEdge("e1", "c1", "c2", "我的线"), aiEdge("e2", "c2", "c1", "学根线")],
      ),
    );
    setView("a");
    const { container } = renderPage("a");
    await screen.findByText("旧卡");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    vi.useFakeTimers();

    const hit = container.querySelector<SVGPathElement>('.bear-canvas-edge-hit[data-link-id="e1"]')!;
    fireEvent.pointerOver(hit, { buttons: 0 });
    advance(150);
    expect(canvas.hasAttribute("data-edge-focus")).toBe(true);
    expect(container.querySelector<HTMLElement>('[data-node-slot="c1"]')?.dataset.edgeEnd).toBe("from");
    expect(container.querySelector<HTMLElement>('[data-node-slot="c2"]')?.dataset.edgeEnd).toBe("to");
    expect(container.querySelector<HTMLElement>(".bear-canvas-edge-label")?.hasAttribute("data-edge-on")).toBe(true);
    const spot = spotOf(container);
    expect(spot?.hasAttribute("data-pinned")).toBe(false);
    expect(spot?.querySelector(".bear-canvas-spot-line")).not.toBeNull();
    expect(spot?.querySelector(".bear-canvas-spot-dot")).toBeNull();
    expect(spot?.querySelector('.bear-canvas-edge-hit[data-link-id="e1"]')).not.toBeNull();
    expect(spot?.querySelector(".bear-canvas-spot-line")?.getAttribute("d")).toBeTruthy();

    fireEvent.pointerOut(hit);
    advance(120);
    expect(canvas.hasAttribute("data-edge-focus")).toBe(false);
    expect(container.querySelector("[data-edge-end]")).toBeNull();
    expect(container.querySelector("[data-edge-on]")).toBeNull();
    expect(spotOf(container)).toBeNull();

    const tag = container.querySelector<HTMLElement>(".bear-canvas-edge-label")!;
    fireEvent.pointerOver(tag, { buttons: 0 });
    advance(150);
    expect(container.querySelector<HTMLElement>(".bear-canvas-edge-label")?.hasAttribute("data-edge-on")).toBe(true);
    fireEvent.pointerOut(tag);
    advance(120);
    expect(canvas.hasAttribute("data-edge-focus")).toBe(false);

    const badge = container.querySelector<HTMLElement>('[data-node-slot="c1"] .bear-card-link')!;
    fireEvent.pointerOver(badge, { buttons: 0 });
    advance(150);
    expect(container.querySelector<HTMLElement>('[data-node-slot="c2"]')?.dataset.edgeEnd).toBe("from");
    expect(container.querySelector<HTMLElement>('[data-node-slot="c1"]')?.dataset.edgeEnd).toBe("to");
    fireEvent.pointerOut(badge);
    advance(120);
    expect(canvas.hasAttribute("data-edge-focus")).toBe(false);
  });

  it("键盘焦点落在标签或小标上也算悬停", async () => {
    docs.set(
      "a",
      makeDoc(
        "",
        [lessonCard("c1", "旧卡"), lessonCard("c2", "新卡", { x: 600 })],
        [aiEdge("e1", "c1", "c2", "学根线")],
      ),
    );
    setView("a");
    const { container } = renderPage("a");
    await screen.findByText("旧卡");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    vi.useFakeTimers();
    const tag = container.querySelector<HTMLElement>(".bear-canvas-ai-tag")!;
    act(() => {
      tag.focus();
    });
    advance(150);
    expect(canvas.hasAttribute("data-edge-focus")).toBe(true);
    expect(container.querySelector<HTMLElement>('[data-node-slot="c1"]')?.dataset.edgeEnd).toBe("from");
    act(() => {
      tag.blur();
    });
    advance(120);
    expect(canvas.hasAttribute("data-edge-focus")).toBe(false);
    const badge = container.querySelector<HTMLElement>('[data-node-slot="c2"] .bear-card-link')!;
    act(() => {
      badge.focus();
    });
    advance(150);
    expect(canvas.hasAttribute("data-edge-focus")).toBe(true);
  });

  it("离开 120ms 内回到同一条线不恢复，直接换线中间不恢复", async () => {
    docs.set(
      "a",
      makeDoc(
        "",
        [noteNode("a"), noteNode("b", { x: 400 }), noteNode("c", { x: 800 })],
        [userEdge("e1", "a", "b"), userEdge("e2", "b", "c")],
      ),
    );
    setView("a");
    const { container } = renderPage("a");
    await screen.findByDisplayValue("a");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    vi.useFakeTimers();
    const hit1 = container.querySelector<SVGPathElement>('.bear-canvas-edge-hit[data-link-id="e1"]')!;
    const hit2 = container.querySelector<SVGPathElement>('.bear-canvas-edge-hit[data-link-id="e2"]')!;
    fireEvent.pointerOver(hit1, { buttons: 0 });
    advance(150);
    expect(container.querySelector<HTMLElement>('[data-node-slot="a"]')?.dataset.edgeEnd).toBe("from");
    fireEvent.pointerOut(hit1);
    advance(100);
    fireEvent.pointerOver(hit1, { buttons: 0 });
    advance(200);
    expect(canvas.hasAttribute("data-edge-focus")).toBe(true);
    expect(container.querySelector<HTMLElement>('[data-node-slot="a"]')?.dataset.edgeEnd).toBe("from");

    fireEvent.pointerOut(hit1, { relatedTarget: hit2 });
    fireEvent.pointerOver(hit2, { buttons: 0 });
    advance(149);
    expect(container.querySelector<HTMLElement>('[data-node-slot="a"]')?.dataset.edgeEnd).toBe("from");
    expect(canvas.hasAttribute("data-edge-focus")).toBe(true);
    advance(1);
    expect(container.querySelector<HTMLElement>('[data-node-slot="a"]')?.dataset.edgeEnd).toBeUndefined();
    expect(container.querySelector<HTMLElement>('[data-node-slot="c"]')?.dataset.edgeEnd).toBe("to");
  });

  it("固定优先于悬停，Esc、点空白、点卡取消固定，从手柄开始拖线也清固定", async () => {
    docs.set(
      "a",
      makeDoc(
        "",
        [noteNode("a"), noteNode("b", { x: 400 }), noteNode("c", { x: 800 })],
        [userEdge("e1", "a", "b"), userEdge("e2", "b", "c")],
      ),
    );
    setView("a");
    const { container } = renderPage("a");
    await screen.findByDisplayValue("a");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const hit1 = container.querySelector<SVGPathElement>('.bear-canvas-edge-hit[data-link-id="e1"]')!;
    const hit2 = container.querySelector<SVGPathElement>('.bear-canvas-edge-hit[data-link-id="e2"]')!;
    fireEvent.click(hit1);
    await waitFor(() => expect(spotOf(container)?.hasAttribute("data-pinned")).toBe(true));
    expect(spotOf(container)?.querySelector(".bear-canvas-spot-dot")).not.toBeNull();
    fireEvent.pointerOver(hit2, { buttons: 0 });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(container.querySelector<HTMLElement>('[data-node-slot="a"]')?.dataset.edgeEnd).toBe("from");
    expect(container.querySelector<HTMLElement>('[data-node-slot="c"]')?.dataset.edgeEnd).toBeUndefined();

    fireEvent.keyDown(canvas, { key: "Escape" });
    await waitFor(() => expect(canvas.hasAttribute("data-edge-focus")).toBe(false));

    fireEvent.click(container.querySelector<SVGPathElement>('.bear-canvas-edge-hit[data-link-id="e1"]')!);
    await waitFor(() => expect(spotOf(container)?.hasAttribute("data-pinned")).toBe(true));
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 11, clientX: 500, clientY: 400 });
    fireEvent.pointerUp(canvas, { pointerId: 11, clientX: 500, clientY: 400 });
    await waitFor(() => expect(canvas.hasAttribute("data-edge-focus")).toBe(false));

    fireEvent.click(container.querySelector<SVGPathElement>('.bear-canvas-edge-hit[data-link-id="e1"]')!);
    await waitFor(() => expect(spotOf(container)?.hasAttribute("data-pinned")).toBe(true));
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="b"] .bear-node-head')!);
    await waitFor(() => expect(canvas.hasAttribute("data-edge-focus")).toBe(false));

    fireEvent.click(container.querySelector<SVGPathElement>('.bear-canvas-edge-hit[data-link-id="e1"]')!);
    await waitFor(() => expect(spotOf(container)?.hasAttribute("data-pinned")).toBe(true));
    fireEvent.pointerDown(container.querySelector<HTMLElement>('[data-node-slot="a"] .bear-canvas-handle')!, {
      button: 0,
      pointerId: 12,
      clientX: 20,
      clientY: 20,
    });
    await waitFor(() => expect(canvas.hasAttribute("data-edge-focus")).toBe(false));
  });

  it("flow 线能固定，没有工具条和理由小卡，Delete 和 Backspace 不删也不清选中", async () => {
    docs.set(
      "a",
      makeDoc("", [noteNode("a"), noteNode("b", { x: 400 })], [flowEdge("f1", "a", "b")]),
    );
    setView("a");
    const { container } = renderPage("a");
    await screen.findByDisplayValue("a");
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const hit = container.querySelector<SVGPathElement>('.bear-canvas-edge-hit[data-link-id="f1"]')!;
    expect(hit).not.toBeNull();
    fireEvent.click(hit);
    await waitFor(() => expect(spotOf(container)?.hasAttribute("data-pinned")).toBe(true));
    expect(container.querySelector(".bear-canvas-link-tool")).toBeNull();
    expect(container.querySelector(".bear-canvas-why")).toBeNull();
    expect(container.querySelector('.bear-canvas-edge[data-kind="flow"]')?.hasAttribute("data-selected")).toBe(true);
    fireEvent.keyDown(canvas, { key: "Delete" });
    fireEvent.keyDown(canvas, { key: "Backspace" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(docs.get("a")?.edges).toHaveLength(1);
    expect(patchCalls.some((call) => "unlink" in (call.patch as Record<string, unknown>))).toBe(false);
    expect(spotOf(container)?.hasAttribute("data-pinned")).toBe(true);
  });

  it("悬停不让卡片重画", async () => {
    docs.set(
      "a",
      makeDoc("", [noteNode("a"), noteNode("b", { x: 400 })], [userEdge("e1", "a", "b")]),
    );
    setView("a");
    const { container } = renderPage("a");
    await screen.findByDisplayValue("a");
    cardRenders.byId = {};
    vi.useFakeTimers();
    const hit = container.querySelector<SVGPathElement>('.bear-canvas-edge-hit[data-link-id="e1"]')!;
    fireEvent.pointerOver(hit, { buttons: 0 });
    advance(150);
    expect(spotOf(container)).not.toBeNull();
    expect(cardRenders.byId["a"] ?? 0).toBe(0);
    expect(cardRenders.byId["b"] ?? 0).toBe(0);
  });

  it("从悬停变成固定同一条线不重放画线动画", async () => {
    docs.set(
      "a",
      makeDoc("", [noteNode("a"), noteNode("b", { x: 400 })], [userEdge("e1", "a", "b")]),
    );
    setView("a");
    const { container } = renderPage("a");
    await screen.findByDisplayValue("a");
    vi.useFakeTimers();
    const hit = container.querySelector<SVGPathElement>('.bear-canvas-edge-hit[data-link-id="e1"]')!;
    fireEvent.pointerOver(hit, { buttons: 0 });
    advance(150);
    const line = spotOf(container)?.querySelector(".bear-canvas-spot-line");
    fireEvent.click(hit);
    expect(spotOf(container)?.hasAttribute("data-pinned")).toBe(true);
    expect(spotOf(container)?.querySelector(".bear-canvas-spot-line")).toBe(line);
  });

  it("边被删、一头的卡没量到尺寸时自动恢复", async () => {
    const positions = new Map<string, CanvasPoint>([
      ["a", { x: 0, y: 0 }],
      ["b", { x: 400, y: 0 }],
    ]);
    const edge: CanvasEdgeView = {
      id: "link:e1",
      from: "a",
      to: "b",
      kind: "link",
      paragraph: null,
      color: null,
      label: "",
      ai: false,
    };
    const sizes = new Map<string, CanvasSize>([
      ["a", { w: 340, h: 80 }],
      ["b", { w: 340, h: 80 }],
    ]);
    function Harness({
      edges,
      edgeSizes,
    }: {
      edges: readonly CanvasEdgeView[];
      edgeSizes: ReadonlyMap<string, CanvasSize>;
    }) {
      const ref = useRef<HTMLDivElement | null>(null);
      return (
        <div className="bear-canvas" data-canvas-mode="page" ref={ref}>
          <div className="bear-canvas-world">
            <div className="bear-canvas-slot" data-node-slot="a" />
            <div className="bear-canvas-slot" data-node-slot="b" />
            <button type="button" className="bear-canvas-edge-tag" data-edge-id="link:e1" />
            <CanvasEdgeSpotlight
              viewportRef={ref}
              edges={edges}
              pointOf={(id) => positions.get(id)}
              sizes={edgeSizes}
              selectedLink={null}
              onClearPin={vi.fn()}
            />
          </div>
        </div>
      );
    }
    const { container, rerender } = render(<Harness edges={[edge]} edgeSizes={sizes} />);
    const root = container.querySelector<HTMLElement>(".bear-canvas")!;
    const target = container.querySelector<HTMLElement>(".bear-canvas-edge-tag")!;
    vi.useFakeTimers();
    fireEvent.pointerOver(target, { buttons: 0 });
    advance(150);
    expect(root.hasAttribute("data-edge-focus")).toBe(true);
    expect(spotOf(container)).not.toBeNull();
    rerender(<Harness edges={[]} edgeSizes={sizes} />);
    expect(root.hasAttribute("data-edge-focus")).toBe(false);
    expect(container.querySelector("[data-edge-end]")).toBeNull();
    expect(spotOf(container)).toBeNull();

    rerender(<Harness edges={[edge]} edgeSizes={sizes} />);
    fireEvent.pointerOver(target, { buttons: 0 });
    advance(150);
    expect(root.hasAttribute("data-edge-focus")).toBe(true);
    rerender(
      <Harness
        edges={[edge]}
        edgeSizes={new Map<string, CanvasSize>([["a", { w: 340, h: 80 }]])}
      />,
    );
    expect(root.hasAttribute("data-edge-focus")).toBe(false);
    expect(spotOf(container)).toBeNull();
  });

  it("上课画布默认不画 flow 命中线，画布页传 flowHits 才画", () => {
    const flow: CanvasEdgeView = {
      id: "f1",
      from: "a",
      to: "b",
      kind: "flow",
      paragraph: null,
      color: null,
      label: "",
      ai: false,
    };
    const pointOf = (id: string): CanvasPoint | undefined =>
      id === "a" ? { x: 0, y: 0 } : id === "b" ? { x: 400, y: 0 } : undefined;
    const sizes = new Map<string, CanvasSize>([
      ["a", { w: 340, h: 80 }],
      ["b", { w: 340, h: 80 }],
    ]);
    const lesson = render(
      <CanvasEdges
        edges={[flow]}
        pointOf={pointOf}
        sizes={sizes}
        paragraphTops={new Map()}
        selectedLink={null}
      />,
    );
    expect(lesson.container.querySelector(".bear-canvas-edge-hit")).toBeNull();
    expect(lesson.container.querySelector(".bear-canvas-spot")).toBeNull();
    lesson.unmount();
    const page = render(
      <CanvasEdges
        edges={[flow]}
        pointOf={pointOf}
        sizes={sizes}
        paragraphTops={new Map()}
        selectedLink={null}
        flowHits
      />,
    );
    expect(page.container.querySelector('.bear-canvas-edge-hit[data-link-id="f1"]')).not.toBeNull();
  });
});
