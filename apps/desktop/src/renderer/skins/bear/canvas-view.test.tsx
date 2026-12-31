import { createRef, useEffect, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import { emptyCanvasState, type CanvasState } from "@shared/lesson-canvas.js";
import { articleView, type ArticleCard } from "../../core/lesson-article/cards.js";
import { articleLayout, type ArticleLayout } from "../../core/lesson-article/layout.js";
import type { ParagraphAsk } from "../../core/lesson-article/use-lesson-asks.js";
import type { LessonAsks } from "../../core/lesson-article/use-lesson-asks.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import { useArticle } from "../../core/lesson-article/use-article.js";
import { canvasReduce, type CanvasAction } from "../../core/lesson-canvas/state.js";
import type * as CanvasViewParts from "./canvas-view-parts.js";
import type { CardChecks } from "../../core/lesson-article/use-card-checks.js";
import type { Reviews, ReviewState } from "../../core/lesson-article/use-reviews.js";
import { LessonViewContext, type LessonViewControl } from "../../core/lesson-views/context.js";
import { lessonCanvasEntry, readLessonViewPrefs } from "../../core/lesson-views/registry.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import { clearComposerNote, publishComposerNote, useComposerNote } from "../../core/lesson-canvas/composer-note.js";
import { useCanvasBar } from "../../core/lesson-canvas/canvas-bar.js";
import { AskContext, type AskScopeValue } from "../../core/chat/ask-context.js";
import { strings } from "../../core/strings.js";
import { composerStrings } from "../../core/chat/composer-strings.js";
import { Composer } from "./composer.js";
import { TermIndexContext } from "../../core/terms/context.js";
import type { TermIndex } from "../../core/terms/term-index.js";
import { TermPopover } from "./term-popover.js";
import type { ComposerProps } from "../contract.js";

const h = vi.hoisted(() => ({
  dispatch: vi.fn(),
  error: null as string | null,
  state: { version: 1, positions: {}, colors: {}, notes: [], links: [] } as CanvasState,
  nodeRenders: 0,
  nodeRendersById: {} as Record<string, number>,
  version: 0,
  listeners: new Set<() => void>(),
  storeArgs: null as { sessionKey: string | null; enabled: boolean; sessionId: string | null } | null,
}));

vi.mock("../../core/lesson-canvas/use-canvas-state.js", async () => {
  const React = await import("react");
  const subscribe = (listener: () => void) => {
    h.listeners.add(listener);
    return () => {
      h.listeners.delete(listener);
    };
  };
  const snapshot = () => h.version;
  return {
    useCanvasState: (sessionKey: string | null, enabled: boolean, sessionId: string | null) => {
      React.useSyncExternalStore(subscribe, snapshot);
      h.storeArgs = { sessionKey, enabled, sessionId };
      return {
        state: h.state,
        ready: true,
        dispatch: h.dispatch,
        saving: false,
        error: h.error,
      };
    },
  };
});

vi.mock("./canvas-view-parts.js", async (importOriginal) => {
  const actual = await importOriginal<typeof CanvasViewParts>();
  const React = await import("react");
  const Actual = actual.CanvasNodeContent;
  const Mocked = React.memo(function MockedCanvasNodeContent(
    props: React.ComponentProps<typeof Actual>,
  ) {
    h.nodeRenders += 1;
    h.nodeRendersById[props.node.id] = (h.nodeRendersById[props.node.id] ?? 0) + 1;
    return React.createElement(Actual, props);
  });
  return { ...actual, CanvasNodeContent: Mocked };
});

vi.mock("../../core/lesson-article/request.js", () => ({
  requestLessonCall: () => new Promise(() => undefined),
}));

import { CanvasView } from "./canvas-view.js";
import { Thread } from "./slots.js";

class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;

  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  targets: Element[] = [];

  constructor(private readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.targets.push(target);
  }

  unobserve(target: Element): void {
    this.targets = this.targets.filter((entry) => entry !== target);
  }

  disconnect(): void {
    this.targets = [];
  }

  takeRecords(): ResizeObserverEntry[] {
    return [];
  }

  fire(): void {
    const entries = this.targets.map((target) => ({ target }) as ResizeObserverEntry);
    this.callback(entries, this as unknown as ResizeObserver);
  }
}

function measure(
  sizes: Record<string, { w: number; h: number }>,
  tops: Record<string, number[]> = {},
  heights: Record<string, number[]> = {},
): void {
  for (const observer of FakeResizeObserver.instances) {
    if (observer.targets.length === 0) continue;
    for (const target of observer.targets) {
      if (!(target instanceof HTMLElement)) continue;
      const slot = target.closest<HTMLElement>(".bear-canvas-slot");
      const id = slot?.dataset.nodeSlot;
      if (slot === null || slot === undefined || id === undefined) continue;
      const size = sizes[id];
      if (size === undefined) continue;
      Object.defineProperty(slot, "offsetWidth", { value: size.w, configurable: true });
      Object.defineProperty(slot, "offsetHeight", { value: size.h, configurable: true });
      const node = slot.querySelector<HTMLElement>(".bear-node");
      if (node !== null) {
        Object.defineProperty(node, "offsetWidth", { value: size.w, configurable: true });
        Object.defineProperty(node, "offsetHeight", { value: size.h, configurable: true });
      }
      const paraTops = tops[id];
      const paraHeights = heights[id];
      if (paraTops !== undefined || paraHeights !== undefined) {
        slot.querySelectorAll<HTMLElement>("[data-para]").forEach((para, index) => {
          Object.defineProperty(para, "offsetTop", { value: paraTops?.[index] ?? 0, configurable: true });
          Object.defineProperty(para, "offsetHeight", {
            value: paraHeights?.[index] ?? 0,
            configurable: true,
          });
        });
      }
    }
    act(() => observer.fire());
  }
}

function cardView(n: number, overrides: Partial<LessonCardView> = {}): LessonCardView {
  return {
    n,
    title: `第 ${n} 张的标题`,
    covers: [],
    paragraphs: [`第 ${n} 段的正文`],
    terms: [],
    ...overrides,
  };
}

function cardEntry(n: number, overrides: Partial<LessonCardView> = {}): ArticleCard {
  return {
    toolCallId: `t${n}`,
    messageId: "a1",
    status: "success",
    card: cardView(n, overrides),
  };
}

function checksOf(): CardChecks {
  return {
    get: (n, question) => ({
      n,
      question,
      draft: "",
      answer: null,
      status: "idle",
      feedback: null,
      hints: [],
      hinting: false,
      reported: false,
    }),
    setDraft: vi.fn(),
    submit: vi.fn(),
    hint: vi.fn(),
    skip: vi.fn(),
    takeReport: vi.fn(() => null),
  };
}

function asksOf(notes: ParagraphAsk[] = []): LessonAsks {
  return { notesOf: vi.fn(() => notes), ask: vi.fn(), busy: vi.fn(() => false) };
}

function asksByCard(notes: Record<number, ParagraphAsk[]>): LessonAsks {
  return {
    notesOf: vi.fn((card: ArticleCard) => notes[card.card.n] ?? []),
    ask: vi.fn(),
    busy: vi.fn(() => false),
  };
}

function worldView(container: HTMLElement): { x: number; y: number; scale: number } {
  const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
  const match = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([-\d.]+)\)/.exec(world.style.transform);
  if (match === null) throw new Error(`bad transform: ${world.style.transform}`);
  return { x: Number(match[1]), y: Number(match[2]), scale: Number(match[3]) };
}

function setCanvasViewport(container: HTMLElement, width: number, height: number): HTMLElement {
  const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
  Object.defineProperty(canvas, "clientWidth", { value: width, configurable: true });
  Object.defineProperty(canvas, "clientHeight", { value: height, configurable: true });
  act(() => {
    for (const observer of FakeResizeObserver.instances) observer.fire();
  });
  return canvas;
}

function reviewsOf(): Reviews {
  return {
    stateOf: (entry): ReviewState =>
      entry.card.review === undefined
        ? { status: "none" }
        : { status: "done", review: entry.card.review },
    dismissed: () => false,
    dismiss: vi.fn(),
    fix: vi.fn(),
    fixedCount: () => 0,
  };
}

function articleOf(
  ns: number[],
  current: number,
  overrides: Partial<ArticleState> = {},
): ArticleState {
  const cards = ns.map((n) => cardEntry(n));
  return {
    view: articleView(cards, current),
    layout: { opening: [], notes: [], failure: null, ending: null },
    writing: false,
    checks: checksOf(),
    asks: asksOf(),
    reviews: reviewsOf(),
    stack: { panes: [], open: vi.fn(), close: vi.fn(), closeAll: vi.fn(), activeLinks: new Set() },
    next: vi.fn(),
    show: vi.fn(),
    focusN: null,
    focus: vi.fn(),
    ...overrides,
  };
}

function BarProbe(): ReactNode {
  const bar = useCanvasBar();
  if (bar === null) return null;
  const count = bar.total === null ? `${bar.shown}` : `${bar.shown} / ${bar.total}`;
  return (
    <div className="test-bar">
      <button type="button" aria-label={canvasStrings.showOutline} aria-expanded={bar.outlineOpen} onClick={bar.toggleOutline}>
        {`${canvasStrings.outline} ${count}${bar.total === null ? "" : " ›"}`}
      </button>
      <button type="button" disabled={!bar.canGenerate} onClick={bar.next}>
        {bar.writing ? canvasStrings.writing : canvasStrings.generate}
      </button>
      <button type="button" aria-label={canvasStrings.zoomOut} onClick={bar.zoomOut}>−</button>
      <button type="button" aria-label={canvasStrings.zoomIn} onClick={bar.zoomIn}>＋</button>
      <button type="button" onClick={bar.fitAll}>{canvasStrings.fitAll}</button>
    </div>
  );
}

function renderCanvas(
  article: ArticleState,
  renderMessage: (message: ChatMessage, streaming: boolean) => ReactNode = () => null,
) {
  return render(
    <>
      <BarProbe />
      <CanvasView article={article} renderMessage={renderMessage} />
    </>,
  );
}

function openOutline(): void {
  fireEvent.click(screen.getByRole("button", { name: canvasStrings.showOutline }));
}

function wheelOn(target: Element, init: WheelEventInit = {}, timeStamp?: number): WheelEvent {
  const event = new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init });
  if (timeStamp !== undefined) Object.defineProperty(event, "timeStamp", { value: timeStamp });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

async function flushPaint(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

const TERM_INDEX: TermIndex = {
  byKey: new Map([
    [
      "全称例示",
      {
        key: "全称例示",
        term: "全称例示",
        en: null,
        definition: "从全称命题推出一个实例。",
        page: "全称例示",
        path: "/wiki/discrete/全称例示.md",
        subjectId: "discrete",
        subjectTitle: "离散数学",
        lesson: "D5",
        date: "2026-11-17",
      },
    ],
  ]),
  keys: ["全称例示"],
};

function composerProps(overrides: Partial<ComposerProps> = {}): ComposerProps {
  return {
    streaming: false,
    disabled: false,
    onSend: vi.fn(),
    onStop: vi.fn(() => null),
    onRetract: vi.fn(() => null),
    restoreDraft: null,
    onRestoreDraftTaken: vi.fn(),
    commandsOpen: false,
    commandGroups: [],
    commands: [],
    selectedCommand: 0,
    onSelectCommand: vi.fn(),
    onRunCommand: vi.fn(),
    onCloseCommands: vi.fn(),
    onInput: vi.fn(),
    focusRequest: 0,
    lessonActions: [],
    ...overrides,
  };
}

async function sleep(ms: number): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

function renderCanvasWithTerm(article: ArticleState) {
  const pane = createRef<HTMLDivElement>();
  return render(
    <TermIndexContext.Provider value={TERM_INDEX}>
      <div className="bear-column">
        <div className="bear-pane" ref={pane}>
          <CanvasView article={article} renderMessage={() => null} />
          <TermPopover pane={pane} />
        </div>
        <Composer {...composerProps()} />
      </div>
    </TermIndexContext.Provider>,
  );
}

function appendTerm(container: HTMLElement): HTMLElement {
  const body = container.querySelector<HTMLElement>('[data-node-slot="card:1"] .bear-node-body')!;
  const term = document.createElement("span");
  term.className = "xg-term";
  term.dataset.term = "全称例示";
  term.tabIndex = 0;
  term.textContent = "全称例示";
  body.appendChild(term);
  return term;
}

function failureMessage(): ChatMessage {
  return {
    id: "a9",
    role: "assistant",
    markdown: "",
    streaming: false,
    toolCalls: [],
    errorMessage: "terminated",
  };
}

beforeEach(() => {
  lessonCanvasEntry.on = true;
  window.localStorage.clear();
  h.dispatch.mockReset();
  h.dispatch.mockImplementation((action: CanvasAction) => {
    const next = canvasReduce(h.state, action);
    if (next === h.state) return;
    h.state = next;
    h.version += 1;
    for (const listener of h.listeners) listener();
  });
  h.error = null;
  h.state = emptyCanvasState();
  h.nodeRenders = 0;
  h.nodeRendersById = {};
  h.listeners.clear();
  FakeResizeObserver.instances = [];
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.stubGlobal("PointerEvent", TestPointerEvent);
});

afterEach(() => {
  lessonCanvasEntry.on = false;
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function stubReducedMotion(matches: boolean): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("prefers-reduced-motion") ? matches : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe("CanvasView", () => {
  it("只显示到当前这节，预先写好的下一张不显示", () => {
    const { container } = renderCanvas(articleOf([1, 2, 3], 2));
    expect(container.querySelector('[data-node-slot="card:1"]')).not.toBeNull();
    expect(container.querySelector('[data-node-slot="card:2"]')).not.toBeNull();
    expect(container.querySelector('[data-node-slot="card:3"]')).toBeNull();
  });

  it("点生成下一节调 article.next", () => {
    const article = articleOf([1, 2], 2);
    renderCanvas(article);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.generate }));
    expect(article.next).toHaveBeenCalledTimes(1);
  });

  it("writing 时有占位卡且按钮禁用", () => {
    const article = articleOf([1, 2], 2, { writing: true });
    const { container } = renderCanvas(article);
    expect(container.querySelector("[data-writing]")).not.toBeNull();
    const button = screen.getByRole<HTMLButtonElement>("button", { name: canvasStrings.writing });
    expect(button.disabled).toBe(true);
  });

  it("点卡里的问出现空 ask 节点，关掉后消失", () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    expect(container.querySelector('[data-node-slot="ask:1:0"]')).toBeNull();
    fireEvent.click(container.querySelector<HTMLElement>(".bear-node-p-ask")!);
    expect(container.querySelector('[data-node-slot="ask:1:0"]')).not.toBeNull();
    expect(container.querySelector('[data-node-slot="ask:1:0"] textarea')).not.toBeNull();
    expect(container.querySelector('[data-node-slot="ask:1:0"] .bear-article-ask-item')).toBeNull();
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="ask:1:0"] .bear-node-x')!);
    expect(container.querySelector('[data-node-slot="ask:1:0"]')).toBeNull();
  });

  it("拖节点头松手 dispatch move", () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    const header = container.querySelector<HTMLElement>('[data-node-slot="card:1"] .bear-node-head')!;
    fireEvent.pointerDown(header, { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(header, { pointerId: 1, clientX: 50, clientY: 30 });
    fireEvent.pointerUp(header, { pointerId: 1, clientX: 50, clientY: 30 });
    expect(h.dispatch).toHaveBeenCalledWith({ type: "move", id: "card:1", to: { x: 100, y: 44 } });
  });

  it("点节点正文选中，点空白取消选中", () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    const title = container.querySelector<HTMLElement>('[data-node-slot="card:1"] .bear-node-title')!;
    fireEvent.click(title);
    expect(container.querySelector('[data-node-slot="card:1"] .bear-node')?.hasAttribute("data-selected")).toBe(true);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: 5, clientY: 5 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 5, clientY: 5 });
    expect(container.querySelector('[data-node-slot="card:1"] .bear-node')?.hasAttribute("data-selected")).toBe(false);
  });

  it("Escape 取消选中", () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    const title = container.querySelector<HTMLElement>('[data-node-slot="card:1"] .bear-node-title')!;
    fireEvent.click(title);
    expect(container.querySelector('[data-selected]')).not.toBeNull();
    fireEvent.keyDown(container.querySelector(".bear-canvas")!, { key: "Escape" });
    expect(container.querySelector("[data-selected]")).toBeNull();
  });

  it("叠放列开着时 Escape 先关最右一列", () => {
    const article = articleOf([1], 1);
    const close = vi.fn();
    const withStack: ArticleState = {
      ...article,
      stack: {
        panes: [
          { key: "card:1", target: { kind: "card", n: 1 }, from: null },
          { key: "card:2", target: { kind: "card", n: 2 }, from: "0:card:2" },
        ],
        open: vi.fn(),
        close,
        closeAll: vi.fn(),
        activeLinks: new Set(),
      },
    };
    const { container } = renderCanvas(withStack);
    fireEvent.keyDown(container.querySelector(".bear-canvas")!, { key: "Escape" });
    expect(close).toHaveBeenCalledWith(1);
  });

  it("有 failure 与 ending 时只在画布画下课，failure 交给输入框那条提示", () => {
    const failure = failureMessage();
    const ending: ChatMessage = {
      id: "u9",
      role: "user",
      markdown: "下课了",
      streaming: false,
      toolCalls: [],
    };
    const layout: ArticleLayout = { opening: [], notes: [], failure, ending };
    const renderMessage = vi.fn((message: ChatMessage) => <p>{message.id}</p>);
    const { container } = renderCanvas(articleOf([1], 1, { layout }), renderMessage);
    expect(renderMessage).toHaveBeenCalledWith(ending, false);
    expect(renderMessage).not.toHaveBeenCalledWith(failure, false);
    expect(container.querySelector(".bear-canvas-failure")).toBeNull();
    expect(container.textContent).toContain("u9");
  });

  it("ask 连线有 data-kind=ask，卷轴布局不画 seq", () => {
    const ask: ParagraphAsk = { paragraph: 0, question: "为什么", answer: "因为", error: null, at: "t" };
    const article = articleOf([1, 2], 2, { asks: asksOf([ask]) });
    const { container } = renderCanvas(article);
    measure({
      "card:1": { w: 640, h: 300 },
      "card:2": { w: 640, h: 300 },
      "ask:1:0": { w: 340, h: 200 },
    });
    expect(container.querySelector('.bear-canvas-edge[data-kind="ask"]')).toBeNull();
    fireEvent.click(container.querySelector<HTMLElement>(".bear-node-p-mark")!);
    measure({ "ask:1:0": { w: 340, h: 200 } });
    const askEdge = container.querySelector('.bear-canvas-edge[data-kind="ask"]');
    expect(askEdge).not.toBeNull();
    expect(container.querySelector('.bear-canvas-edge[data-kind="seq"]')).toBeNull();
  });

  it("点目录项后选中节点并把画布平移到它", () => {
    stubReducedMotion(true);
    const article = articleOf([1, 2], 2);
    const { container } = renderCanvas(article);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    Object.defineProperty(canvas, "clientWidth", { value: 1200, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 800, configurable: true });
    measure({
      "card:1": { w: 640, h: 400 },
      "card:2": { w: 640, h: 400 },
    });
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const before = world.style.transform;
    openOutline();
    fireEvent.click(container.querySelectorAll<HTMLElement>(".bear-canvas-ol-card")[0]!);
    expect(container.querySelector('[data-node-slot="card:1"] .bear-node')?.hasAttribute("data-selected")).toBe(true);
    expect(world.style.transform).not.toBe(before);
  });

  it("指针进来或窗口重新可见时预热画布合成层，离开或失焦后去掉", () => {
    const { container } = renderCanvas(articleOf([1], 1));
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    expect(canvas.hasAttribute("data-warm")).toBe(false);
    act(() => {
      canvas.dispatchEvent(new Event("pointerenter"));
    });
    expect(canvas.hasAttribute("data-warm")).toBe(true);
    act(() => {
      canvas.dispatchEvent(new Event("pointerleave"));
    });
    expect(canvas.hasAttribute("data-warm")).toBe(false);
    act(() => {
      canvas.dispatchEvent(new Event("pointerenter"));
      canvas.dataset.moving = "";
      canvas.dispatchEvent(new Event("pointerleave"));
    });
    expect(canvas.hasAttribute("data-warm")).toBe(true);
    delete canvas.dataset.moving;
    act(() => {
      window.dispatchEvent(new Event("blur"));
    });
    expect(canvas.hasAttribute("data-warm")).toBe(false);
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(canvas.hasAttribute("data-warm")).toBe(true);
    delete (document as unknown as { visibilityState?: string }).visibilityState;
  });

  it("点目录跳转时只有新旧选中节点的内容重画", () => {
    stubReducedMotion(true);
    const article = articleOf([1, 2, 3], 3);
    const { container } = renderCanvas(article);
    measure({
      "card:1": { w: 640, h: 300 },
      "card:2": { w: 640, h: 300 },
      "card:3": { w: 640, h: 300 },
    });
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="card:3"] .bear-node-title')!);
    h.nodeRendersById = {};
    openOutline();
    fireEvent.click(container.querySelectorAll<HTMLElement>(".bear-canvas-ol-card")[0]!);
    expect(h.nodeRendersById["card:1"]).toBe(1);
    expect(h.nodeRendersById["card:3"]).toBe(1);
    expect(h.nodeRendersById["card:2"] ?? 0).toBe(0);
  });

  it("用真实 useArticle 时点目录只有新旧选中节点的内容重画", () => {
    stubReducedMotion(true);
    const messages = messagesOf(cardView(1), cardView(2), cardView(3));
    function LiveCanvas(): ReactNode {
      const article = useArticle(messages, { prefetch: false });
      return (
        <>
          <BarProbe />
          <CanvasView article={article} renderMessage={() => null} />
        </>
      );
    }
    const { container } = render(<LiveCanvas />);
    measure({
      "card:1": { w: 640, h: 300 },
      "card:2": { w: 640, h: 300 },
      "card:3": { w: 640, h: 300 },
    });
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="card:3"] .bear-node-title')!);
    h.nodeRendersById = {};
    openOutline();
    fireEvent.click(container.querySelectorAll<HTMLElement>(".bear-canvas-ol-card")[0]!);
    expect(h.nodeRendersById["card:1"]).toBe(1);
    expect(h.nodeRendersById["card:3"]).toBe(1);
    expect(h.nodeRendersById["card:2"] ?? 0).toBe(0);
    h.nodeRendersById = {};
    openOutline();
    fireEvent.click(container.querySelectorAll<HTMLElement>(".bear-canvas-ol-card")[2]!);
    expect(h.nodeRendersById["card:3"]).toBe(1);
    expect(h.nodeRendersById["card:1"]).toBe(1);
    expect(h.nodeRendersById["card:2"] ?? 0).toBe(0);
  });

  it("一条提问到达时只有挂它的那张卡重画", () => {
    const messages = messagesOf(cardView(1), cardView(2), cardView(3));
    const captured: { article: ArticleState | null } = { article: null };
    function LiveCanvas(): ReactNode {
      const article = useArticle(messages, { prefetch: false });
      useEffect(() => {
        captured.article = article;
      }, [article]);
      return <CanvasView article={article} renderMessage={() => null} />;
    }
    const { container } = render(<LiveCanvas />);
    measure({
      "card:1": { w: 640, h: 300 },
      "card:2": { w: 640, h: 300 },
      "card:3": { w: 640, h: 300 },
    });
    expect(container.querySelector('[data-node-slot="card:1"]')).not.toBeNull();
    h.nodeRendersById = {};
    const current = captured.article;
    const entry = current?.view?.cards[0];
    if (current === null || entry === undefined) throw new Error("no card");
    act(() => current.asks.ask(entry, 0, "为什么"));
    expect(h.nodeRendersById["card:1"]).toBeGreaterThan(0);
    expect(h.nodeRendersById["card:2"] ?? 0).toBe(0);
    expect(h.nodeRendersById["card:3"] ?? 0).toBe(0);
  });

  it("点目录跳转时动画期间标 data-moving，闪光等动画结束才出现", () => {
    stubReducedMotion(false);
    vi.useFakeTimers();
    const frames: { id: number; callback: FrameRequestCallback }[] = [];
    let nextId = 1;
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      const id = nextId++;
      frames.push({ id, callback });
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => {
      const index = frames.findIndex((frame) => frame.id === id);
      if (index >= 0) frames.splice(index, 1);
    });
    const article = articleOf([1, 2], 2);
    const { container } = renderCanvas(article);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    Object.defineProperty(canvas, "clientWidth", { value: 1200, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 800, configurable: true });
    measure({ "card:1": { w: 640, h: 400 }, "card:2": { w: 640, h: 400 } });
    const slot = () => container.querySelector<HTMLElement>('[data-node-slot="card:1"]')!;
    openOutline();
    fireEvent.click(container.querySelectorAll<HTMLElement>(".bear-canvas-ol-card")[0]!);
    expect(canvas.hasAttribute("data-moving")).toBe(true);
    expect(slot().hasAttribute("data-flash")).toBe(false);
    const flush = (time: number): void => {
      const due = frames.splice(0, frames.length);
      now = time;
      act(() => {
        for (const frame of due) frame.callback(time);
      });
    };
    flush(160);
    expect(canvas.hasAttribute("data-moving")).toBe(true);
    expect(slot().hasAttribute("data-flash")).toBe(false);
    flush(400);
    expect(slot().hasAttribute("data-flash")).toBe(true);
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(canvas.hasAttribute("data-moving")).toBe(false);
    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(slot().hasAttribute("data-flash")).toBe(false);
  });

  it("选中 ask 节点调 article.focus(卡号)", async () => {
    const ask: ParagraphAsk = { paragraph: 0, question: "为什么", answer: "因为", error: null, at: "t" };
    const focus = vi.fn();
    const article = articleOf([1, 2], 2, { asks: asksOf([ask]), focus });
    const { container } = renderCanvas(article);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    Object.defineProperty(canvas, "clientWidth", { value: 1200, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 600, configurable: true });
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    measure({
      "card:1": { w: 640, h: 400 },
      "card:2": { w: 640, h: 400 },
      "ask:1:0": { w: 340, h: 200 },
      "ask:2:0": { w: 340, h: 200 },
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 160));
    });
    focus.mockClear();
    fireEvent.click(container.querySelector<HTMLElement>(".bear-node-p-mark")!);
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="ask:1:0"] .bear-node')!);
    expect(focus).toHaveBeenCalledWith(1);
  });

  it("画布有下课卡时把下课卡标志一起发布，卸载后清掉", () => {
    const ending: ChatMessage = {
      id: "u9",
      role: "user",
      markdown: "下课了",
      streaming: false,
      toolCalls: [],
    };
    const article = articleOf([1], 1, {
      layout: { opening: [], notes: [], failure: null, ending },
    });
    const note = renderHook(() => useComposerNote());
    const view = renderCanvas(article);
    expect(note.result.current).toEqual({ hint: canvasStrings.notePin(1), endCard: true });
    view.unmount();
    expect(note.result.current).toBeNull();
  });

  it("画布把提示发布给输入框：平时写第几节，回答中换一句，等确认时写答学根的问题，卸载后 queueHint 回来", () => {
    const article = articleOf([1, 2, 3], 3);
    const cardMessages: ChatMessage[] = [messagesOf(cardView(1))[0]!];
    const askMessages: ChatMessage[] = [
      ...cardMessages,
      {
        id: "a2",
        role: "assistant",
        markdown: "",
        streaming: false,
        toolCalls: [
          {
            toolCallId: "t-ask",
            toolName: "ask_user",
            argsSummary: "",
            status: "success",
            ask: { question: "要写库吗？", options: [{ label: "写" }] },
          },
        ],
      },
    ];
    const props = (streaming: boolean): ComposerProps => ({
      streaming,
      disabled: false,
      onSend: vi.fn(),
      onStop: vi.fn(),
      onRetract: vi.fn(() => null),
      restoreDraft: null,
      onRestoreDraftTaken: vi.fn(),
      commandsOpen: false,
      commandGroups: [],
      commands: [],
      selectedCommand: 0,
      onSelectCommand: vi.fn(),
      onRunCommand: vi.fn(),
      onCloseCommands: vi.fn(),
      onInput: vi.fn(),
      focusRequest: 0,
      lessonActions: [],
    });
    const view = (articleValue: ArticleState, messages: ChatMessage[], streaming: boolean, showCanvas: boolean) => (
      <AskContext.Provider value={{ messages, answer: vi.fn(), send: vi.fn(), streaming }}>
        {showCanvas && <CanvasView article={articleValue} renderMessage={() => null} />}
        <Composer {...props(streaming)} />
      </AskContext.Provider>
    );
    const { container, rerender } = render(view(article, cardMessages, false, true));
    fireEvent.click(container.querySelector<HTMLButtonElement>(".bear-fold-btn")!);
    expect(container.querySelector(".bear-cnote")?.textContent).toBe(canvasStrings.notePin(3));
    rerender(view({ ...article, focusN: 1 }, cardMessages, false, true));
    expect(container.querySelector(".bear-cnote")?.textContent).toBe(canvasStrings.notePin(1));
    rerender(view(article, cardMessages, true, true));
    expect(container.querySelector(".bear-cnote")?.textContent).toBe(canvasStrings.noteAnswering);
    expect(container.querySelector(".bear-cstatus")).toBeNull();
    rerender(view(article, askMessages, false, true));
    expect(container.querySelector(".bear-cnote")?.textContent).toBe(canvasStrings.noteAsk);
    rerender(view(article, cardMessages, true, false));
    expect(container.querySelector(".bear-cnote")).toBeNull();
    expect(container.querySelector(".bear-cstatus")?.textContent).toBe(strings.input.queueHint);
  });

  it("连续滚轮与平移拖动不增加节点内容渲染次数", async () => {
    const article = articleOf([1, 2], 2);
    const { container } = renderCanvas(article);
    measure({ "card:1": { w: 640, h: 300 }, "card:2": { w: 640, h: 300 } });
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const before = h.nodeRenders;
    const beforeTransform = world.style.transform;
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    for (let index = 0; index < 5; index += 1) {
      fireEvent.wheel(canvas, { deltaX: 10, deltaY: 12, clientX: 100, clientY: 100 });
    }
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 2, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 120, clientY: 110 });
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 140, clientY: 130 });
    fireEvent.pointerUp(canvas, { pointerId: 2, clientX: 140, clientY: 130 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 220));
    });
    expect(h.nodeRenders).toBe(before);
    expect(world.style.transform).not.toBe(beforeTransform);
  });

  it("拖节点过程中和松手后都不重画节点内容", () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    measure({ "card:1": { w: 640, h: 300 } });
    const before = h.nodeRenders;
    const slot = container.querySelector<HTMLElement>('[data-node-slot="card:1"]')!;
    const header = slot.querySelector<HTMLElement>(".bear-node-head")!;
    fireEvent.pointerDown(header, { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(header, { pointerId: 1, clientX: 50, clientY: 30 });
    fireEvent.pointerMove(header, { pointerId: 1, clientX: 90, clientY: 50 });
    expect(h.nodeRenders).toBe(before);
    expect(slot.style.left).toBe("140px");
    expect(slot.style.top).toBe("64px");
    fireEvent.pointerUp(header, { pointerId: 1, clientX: 90, clientY: 50 });
    expect(h.dispatch).toHaveBeenCalledWith({ type: "move", id: "card:1", to: { x: 140, y: 64 } });
    expect(h.nodeRenders).toBe(before);
  });

  it("选中节点后四条边各出一个连线手柄", () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    const slot = container.querySelector<HTMLElement>('[data-node-slot="card:1"]')!;
    fireEvent.click(slot.querySelector<HTMLElement>(".bear-node-title")!);
    expect(slot.hasAttribute("data-selected")).toBe(true);
    const handles = [...slot.querySelectorAll<HTMLElement>(".bear-canvas-handle")];
    expect(handles.map((handle) => handle.dataset.side)).toEqual(["top", "right", "bottom", "left"]);
    expect(handles.every((handle) => handle.getAttribute("aria-label") === canvasStrings.linkHandle)).toBe(true);
  });

  it("从手柄拖到另一节点松手 dispatch link 并选中这条线", () => {
    const article = articleOf([1, 2], 2);
    const { container } = renderCanvas(article);
    measure({ "card:1": { w: 640, h: 300 }, "card:2": { w: 640, h: 300 } });
    const slot1 = container.querySelector<HTMLElement>('[data-node-slot="card:1"]')!;
    const handle = slot1.querySelector<HTMLElement>('.bear-canvas-handle[data-side="bottom"]')!;
    const target = container.querySelector<HTMLElement>('[data-node-slot="card:2"] .bear-node-title')!;
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(target, { pointerId: 1, clientX: 120, clientY: 500 });
    fireEvent.pointerUp(target, { pointerId: 1, clientX: 120, clientY: 500 });
    expect(h.dispatch).toHaveBeenCalledWith({
      type: "link",
      link: { id: "link:n1", from: "card:1", to: "card:2", color: null, label: "" },
    });
    const linkPath = container.querySelector<SVGPathElement>('.bear-canvas-edge[data-kind="link"]');
    expect(linkPath?.hasAttribute("data-selected")).toBe(true);
  });

  it("手柄拖到空白处或自己身上松手不建连线", () => {
    const article = articleOf([1, 2], 2);
    const { container } = renderCanvas(article);
    measure({ "card:1": { w: 640, h: 300 }, "card:2": { w: 640, h: 300 } });
    const slot1 = container.querySelector<HTMLElement>('[data-node-slot="card:1"]')!;
    const handle = slot1.querySelector<HTMLElement>('.bear-canvas-handle[data-side="right"]')!;
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 900, clientY: 900 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 900, clientY: 900 });
    fireEvent.pointerDown(handle, { button: 0, pointerId: 2, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(slot1.querySelector<HTMLElement>(".bear-node-title")!, { pointerId: 2, clientX: 120, clientY: 120 });
    fireEvent.pointerUp(slot1.querySelector<HTMLElement>(".bear-node-title")!, { pointerId: 2, clientX: 120, clientY: 120 });
    expect(h.dispatch).not.toHaveBeenCalled();
  });

  it("拖连线过程中节点内容不重画，预览线只改 d", () => {
    const article = articleOf([1, 2], 2);
    const { container } = renderCanvas(article);
    measure({ "card:1": { w: 640, h: 300 }, "card:2": { w: 640, h: 300 } });
    const before = h.nodeRenders;
    const slot1 = container.querySelector<HTMLElement>('[data-node-slot="card:1"]')!;
    const handle = slot1.querySelector<HTMLElement>('.bear-canvas-handle[data-side="right"]')!;
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 260, clientY: 140 });
    const preview = container.querySelector<SVGPathElement>('.bear-canvas-edge[data-kind="preview"]');
    expect(preview?.getAttribute("d")).not.toBe("");
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 320, clientY: 180 });
    expect(preview?.getAttribute("d")).toContain("320");
    expect(h.nodeRenders).toBe(before);
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 320, clientY: 180 });
  });

  it("点线的点击路径选中线出线工具条，再点节点工具条消失", () => {
    h.state = {
      ...emptyCanvasState(),
      links: [{ id: "link:n1", from: "card:1", to: "card:2", color: null, label: "" }],
    };
    const article = articleOf([1, 2], 2);
    const { container } = renderCanvas(article);
    measure({ "card:1": { w: 640, h: 300 }, "card:2": { w: 640, h: 300 } });
    expect(container.querySelector(".bear-canvas-link-tool")).toBeNull();
    const hit = container.querySelector<SVGPathElement>('.bear-canvas-edge-hit[data-link-id="link:n1"]')!;
    expect(hit).not.toBeNull();
    fireEvent.click(hit);
    expect(container.querySelector(".bear-canvas-link-tool")).not.toBeNull();
    expect(container.querySelector('.bear-canvas-edge[data-kind="link"]')?.hasAttribute("data-selected")).toBe(true);
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="card:1"] .bear-node-title')!);
    expect(container.querySelector(".bear-canvas-link-tool")).toBeNull();
    expect(container.querySelector('.bear-canvas-edge[data-kind="link"]')?.hasAttribute("data-selected")).toBe(false);
  });

  it("选中线按 Delete 或 Backspace dispatch unlink", () => {
    h.state = {
      ...emptyCanvasState(),
      links: [{ id: "link:n1", from: "card:1", to: "card:2", color: null, label: "" }],
    };
    const article = articleOf([1, 2], 2);
    const { container } = renderCanvas(article);
    measure({ "card:1": { w: 640, h: 300 }, "card:2": { w: 640, h: 300 } });
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.click(container.querySelector<SVGPathElement>(".bear-canvas-edge-hit")!);
    fireEvent.keyDown(canvas, { key: "Delete" });
    expect(h.dispatch).toHaveBeenCalledWith({ type: "unlink", id: "link:n1" });
    expect(container.querySelector(".bear-canvas-link-tool")).toBeNull();
    h.dispatch.mockClear();
    act(() => {
      h.state = {
        ...emptyCanvasState(),
        links: [{ id: "link:n1", from: "card:1", to: "card:2", color: null, label: "" }],
      };
      h.version += 1;
      for (const listener of h.listeners) listener();
    });
    fireEvent.click(container.querySelector<SVGPathElement>(".bear-canvas-edge-hit")!);
    fireEvent.keyDown(canvas, { key: "Backspace" });
    expect(h.dispatch).toHaveBeenCalledWith({ type: "unlink", id: "link:n1" });
  });

  it("手柄拖动按 Esc 取消，不建连线且清掉预览", () => {
    const article = articleOf([1, 2], 2);
    const { container } = renderCanvas(article);
    measure({ "card:1": { w: 640, h: 300 }, "card:2": { w: 640, h: 300 } });
    const slot1 = container.querySelector<HTMLElement>('[data-node-slot="card:1"]')!;
    const handle = slot1.querySelector<HTMLElement>('.bear-canvas-handle[data-side="bottom"]')!;
    const target = container.querySelector<HTMLElement>('[data-node-slot="card:2"] .bear-node-title')!;
    const preview = container.querySelector<SVGPathElement>('.bear-canvas-edge[data-kind="preview"]')!;
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(target, { pointerId: 1, clientX: 120, clientY: 500 });
    expect(preview.getAttribute("d")).not.toBe("");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(preview.getAttribute("d")).toBe("");
    fireEvent.pointerUp(target, { pointerId: 1, clientX: 120, clientY: 500 });
    expect(h.dispatch).not.toHaveBeenCalled();
  });

  it("已有的同向连线再拖一次不重复 dispatch", () => {
    h.state = {
      ...emptyCanvasState(),
      links: [{ id: "link:n1", from: "card:1", to: "card:2", color: null, label: "" }],
    };
    const article = articleOf([1, 2], 2);
    const { container } = renderCanvas(article);
    measure({ "card:1": { w: 640, h: 300 }, "card:2": { w: 640, h: 300 } });
    const slot1 = container.querySelector<HTMLElement>('[data-node-slot="card:1"]')!;
    const handle = slot1.querySelector<HTMLElement>('.bear-canvas-handle[data-side="bottom"]')!;
    const target = container.querySelector<HTMLElement>('[data-node-slot="card:2"] .bear-node-title')!;
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(target, { pointerId: 1, clientX: 120, clientY: 500 });
    fireEvent.pointerUp(target, { pointerId: 1, clientX: 120, clientY: 500 });
    expect(h.dispatch).not.toHaveBeenCalled();
  });

  it("拖节点过程中相连的手动连线 d 跟着变", () => {
    h.state = {
      ...emptyCanvasState(),
      links: [{ id: "link:n1", from: "card:1", to: "card:2", color: "2", label: "相关" }],
    };
    const article = articleOf([1, 2], 2);
    const { container } = renderCanvas(article);
    measure({ "card:1": { w: 640, h: 300 }, "card:2": { w: 640, h: 300 } });
    const path = container.querySelector<SVGPathElement>('.bear-canvas-edge[data-kind="link"]')!;
    const before = path.getAttribute("d");
    const header = container.querySelector<HTMLElement>('[data-node-slot="card:1"] .bear-node-head')!;
    fireEvent.pointerDown(header, { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(header, { pointerId: 1, clientX: 50, clientY: 30 });
    expect(path.getAttribute("d")).not.toBe(before);
    expect(container.querySelector(".bear-canvas-edge-tag")?.textContent).toBe("相关");
    fireEvent.pointerUp(header, { pointerId: 1, clientX: 50, clientY: 30 });
  });

  it("保存出错时显示错误", () => {
    h.error = "没存上";
    const { container } = renderCanvas(articleOf([1], 1));
    expect(container.querySelector(".bear-canvas-error")?.textContent).toBe("没存上");
  });

  it("选中节点出节点工具条，点空白收起", () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    expect(container.querySelector(".bear-canvas-float")).toBeNull();
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="card:1"] .bear-node-title')!);
    expect(container.querySelector(".bear-canvas-float")).not.toBeNull();
    expect(screen.getByRole("button", { name: canvasStrings.addChild })).not.toBeNull();
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: 5, clientY: 5 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 5, clientY: 5 });
    expect(container.querySelector(".bear-canvas-float")).toBeNull();
  });

  it("节点工具条点色块 dispatch color", () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="card:1"] .bear-node-title')!);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.colorNames["1"] }));
    expect(h.dispatch).toHaveBeenCalledWith({ type: "color", id: "card:1", color: "1" });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.noColor }));
    expect(h.dispatch).toHaveBeenCalledWith({ type: "color", id: "card:1", color: null });
  });

  it("学习卡点由这节新建节点，继承颜色并选中聚焦", async () => {
    h.state = { ...emptyCanvasState(), colors: { "card:1": "3" } };
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="card:1"] .bear-node-title')!);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.addChild }));
    expect(h.dispatch).toHaveBeenNthCalledWith(1, {
      type: "add-note",
      at: null,
      note: {
        id: "note:n1",
        parent: "card:1",
        paragraph: null,
        quote: null,
        text: "",
        shape: "box",
      },
    });
    expect(h.dispatch).toHaveBeenNthCalledWith(2, {
      type: "color",
      id: "note:n1",
      color: "3",
    });
    expect(container.querySelector('[data-node-slot="note:n1"] .bear-node')?.hasAttribute("data-selected")).toBe(true);
    measure({ "note:n1": { w: 340, h: 120 } });
    await waitFor(() => {
      expect(document.activeElement).toBe(container.querySelector('[data-node-slot="note:n1"] textarea'));
    });
  });

  it("笔记工具条改形状、放回自动排、删除", () => {
    h.state = {
      ...emptyCanvasState(),
      notes: [
        { id: "note:n1", parent: "card:1", paragraph: null, quote: null, text: "", shape: "box" },
      ],
      positions: { "note:n1": { x: 500, y: 300 } },
    };
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="note:n1"] .bear-node')!);
    expect(container.querySelector('[data-node-slot="note:n1"] .bear-node')).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.shapePill }));
    expect(h.dispatch).toHaveBeenCalledWith({ type: "shape", id: "note:n1", shape: "pill" });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.unpin }));
    expect(h.dispatch).toHaveBeenCalledWith({ type: "unpin", id: "note:n1" });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.remove }));
    expect(h.dispatch).toHaveBeenCalledWith({ type: "remove", id: "note:n1" });
    expect(container.querySelector('[data-node-slot="note:n1"]')).toBeNull();
    expect(container.querySelector(".bear-canvas-float")).toBeNull();
  });

  it("双击空白 dispatch add-note，at 按当前平移换算", () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    Object.defineProperty(canvas, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, width: 1200, height: 800, right: 1200, bottom: 800 }),
      configurable: true,
    });
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: 5, clientY: 5 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 105, clientY: 55 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 105, clientY: 55 });
    fireEvent.doubleClick(canvas, { clientX: 500, clientY: 300 });
    expect(h.dispatch).toHaveBeenCalledWith({
      type: "add-note",
      at: { x: 300, y: 230 },
      note: {
        id: "note:n1",
        parent: null,
        paragraph: null,
        quote: null,
        text: "",
        shape: "box",
      },
    });
  });

  it("在节点内双击不建节点", () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    fireEvent.doubleClick(container.querySelector<HTMLElement>('[data-node-slot="card:1"] .bear-node-title')!);
    expect(h.dispatch).not.toHaveBeenCalled();
  });

  it("在卡段落选中文字后出浮条，点新建节点 dispatch add-note", async () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    const para = container.querySelector<HTMLElement>('[data-node-slot="card:1"] [data-para="0"]')!;
    const walker = document.createTreeWalker(para, NodeFilter.SHOW_TEXT);
    const textNode = walker.nextNode();
    if (!(textNode instanceof Text)) throw new Error("no text");
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 3);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.mouseUp(canvas);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.selNote }));
    expect(h.dispatch).toHaveBeenCalledWith({
      type: "add-note",
      at: null,
      note: {
        id: "note:n1",
        parent: "card:1",
        paragraph: 0,
        quote: "第 1",
        text: "",
        shape: "box",
      },
    });
    selection.removeAllRanges();
  });

  it("选中非学习卡节点按 Delete 删除，输入框里按不删", () => {
    h.state = {
      ...emptyCanvasState(),
      notes: [
        { id: "note:n1", parent: "card:1", paragraph: null, quote: null, text: "", shape: "box" },
      ],
    };
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="note:n1"] .bear-node')!);
    const textarea = container.querySelector<HTMLTextAreaElement>('[data-node-slot="note:n1"] textarea')!;
    textarea.focus();
    fireEvent.keyDown(textarea, { key: "Delete" });
    expect(h.dispatch).not.toHaveBeenCalled();
    fireEvent.keyDown(canvas, { key: "Delete" });
    expect(h.dispatch).toHaveBeenCalledWith({ type: "remove", id: "note:n1" });
    expect(container.querySelector('[data-node-slot="note:n1"]')).toBeNull();
  });

  it("新节点量好尺寸前不聚焦，量好后 textarea 得到焦点", async () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="card:1"] .bear-node-title')!);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.addChild }));
    const textarea = container.querySelector<HTMLTextAreaElement>('[data-node-slot="note:n1"] textarea')!;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(document.activeElement).not.toBe(textarea);
    measure({ "note:n1": { w: 340, h: 120 } });
    await waitFor(() => expect(document.activeElement).toBe(textarea));
  });

  it("选中文字新建的节点量好后聚焦输入框", async () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    const para = container.querySelector<HTMLElement>('[data-node-slot="card:1"] [data-para="0"]')!;
    const walker = document.createTreeWalker(para, NodeFilter.SHOW_TEXT);
    const textNode = walker.nextNode();
    if (!(textNode instanceof Text)) throw new Error("no text");
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 3);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.mouseUp(canvas);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.selNote }));
    selection.removeAllRanges();
    measure({ "note:n1": { w: 340, h: 120 } });
    await waitFor(() => {
      expect(document.activeElement).toBe(container.querySelector('[data-node-slot="note:n1"] textarea'));
    });
  });

  it("双击空白新建的节点量好后聚焦输入框", async () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.doubleClick(canvas, { clientX: 500, clientY: 300 });
    measure({ "note:n1": { w: 340, h: 120 } });
    await waitFor(() => {
      expect(document.activeElement).toBe(container.querySelector('[data-node-slot="note:n1"] textarea'));
    });
  });

  it("新节点被底部挡住时画布移进可见区", async () => {
    stubReducedMotion(true);
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    Object.defineProperty(canvas, "clientWidth", { value: 1200, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 800, configurable: true });
    Object.defineProperty(canvas, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, width: 1200, height: 800, right: 1200, bottom: 800 }),
      configurable: true,
    });
    measure({ "card:1": { w: 640, h: 300 } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const before = world.style.transform;
    fireEvent.doubleClick(canvas, { clientX: 500, clientY: 750 });
    measure({ "note:n1": { w: 340, h: 120 } });
    expect(world.style.transform).not.toBe(before);
  });

  it("新节点已在可见区内时画布不动", async () => {
    stubReducedMotion(true);
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    Object.defineProperty(canvas, "clientWidth", { value: 1200, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 800, configurable: true });
    Object.defineProperty(canvas, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, width: 1200, height: 800, right: 1200, bottom: 800 }),
      configurable: true,
    });
    measure({ "card:1": { w: 640, h: 300 } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const before = world.style.transform;
    fireEvent.doubleClick(canvas, { clientX: 500, clientY: 200 });
    measure({ "note:n1": { w: 340, h: 120 } });
    expect(world.style.transform).toBe(before);
  });

  it("1200 宽打开一节课目录是按钮，点开选一条跳过去并收起，旧 localStorage 不读写", () => {
    stubReducedMotion(true);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("bear-column") || this.classList.contains("bear-canvas") ? 1200 : 0;
    });
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("bear-canvas") ? 600 : 0;
    });
    window.localStorage.setItem("xuegen.canvas.outline", "1");
    const article = articleOf([1, 2], 2);
    article.view = articleView([cardEntry(1, { total: 5 }), cardEntry(2, { total: 5 })], 2);
    const { container } = render(
      <div className="bear-column">
        <BarProbe />
        <CanvasView article={article} renderMessage={() => null} />
      </div>,
    );
    expect(container.querySelector(".bear-canvas-outline")).toBeNull();
    const button = screen.getByRole("button", { name: canvasStrings.showOutline });
    expect(button.textContent).toBe(`${canvasStrings.outline} 2 / 5 ›`);
    expect(window.localStorage.getItem("xuegen.canvas.outline")).toBe("1");
    fireEvent.click(button);
    expect(container.querySelector(".bear-canvas-outline")?.hasAttribute("data-open")).toBe(true);
    expect(container.querySelectorAll(".bear-canvas-ol-card")).toHaveLength(2);
    fireEvent.click(container.querySelectorAll<HTMLElement>(".bear-canvas-ol-card")[0]!);
    expect(container.querySelector('[data-node-slot="card:1"] .bear-node')?.hasAttribute("data-selected")).toBe(true);
    expect(container.querySelector(".bear-canvas-outline")).toBeNull();
    expect(container.querySelector(".bear-canvas-ol-btn")).toBeNull();
    expect(screen.getByRole("button", { name: canvasStrings.showOutline })).toBeTruthy();
    expect(window.localStorage.getItem("xuegen.canvas.outline")).toBe("1");
  });

  it("目录临时展开后按 Esc 或点画布空白都收回", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("bear-column") || this.classList.contains("bear-canvas") ? 1200 : 0;
    });
    const { container } = render(
      <div className="bear-column">
        <BarProbe />
        <CanvasView article={articleOf([1], 1)} renderMessage={() => null} />
      </div>,
    );
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const open = () => {
      fireEvent.click(screen.getByRole("button", { name: canvasStrings.showOutline }));
      expect(container.querySelector(".bear-canvas-outline")).not.toBeNull();
    };
    open();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(container.querySelector(".bear-canvas-outline")).toBeNull();
    open();
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: 5, clientY: 5 });
    expect(container.querySelector(".bear-canvas-outline")).toBeNull();
  });

  it("换一节课再回来目录仍是按钮，不写 localStorage", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("bear-column") || this.classList.contains("bear-canvas") ? 1200 : 0;
    });
    window.localStorage.setItem("xuegen.canvas.outline", "1");
    const view = (sessionId: string, article: ArticleState) => (
      <div className="bear-column">
        <AskContext.Provider value={{ messages: [], answer: vi.fn(), send: vi.fn(), streaming: false, sessionId }}>
          <BarProbe />
          <CanvasView article={article} renderMessage={() => null} />
        </AskContext.Provider>
      </div>
    );
    const { container, rerender } = render(view("s1", articleOf([1], 1)));
    expect(container.querySelector(".bear-canvas-outline")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.showOutline }));
    expect(container.querySelector(".bear-canvas-outline")?.hasAttribute("data-open")).toBe(true);
    rerender(view("s2", articleOf([2], 2)));
    expect(container.querySelector(".bear-canvas-outline")).toBeNull();
    expect(screen.getByRole("button", { name: canvasStrings.showOutline })).toBeTruthy();
    rerender(view("s1", articleOf([1], 1)));
    expect(container.querySelector(".bear-canvas-outline")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.showOutline }));
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.hideOutline }));
    expect(container.querySelector(".bear-canvas-outline")).toBeNull();
    expect(window.localStorage.getItem("xuegen.canvas.outline")).toBe("1");
  });

  it("1200 宽首次打开第 1 张卡在整个画布里左右居中，正文 100%", async () => {
    stubReducedMotion(true);
    const width = { value: 1200 };
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("bear-column") || this.classList.contains("bear-canvas") ? width.value : 0;
    });
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("bear-canvas") ? 600 : 0;
    });
    const { container } = render(
      <div className="bear-column">
        <CanvasView article={articleOf([1], 1)} renderMessage={() => null} />
      </div>,
    );
    measure({ "card:1": { w: 640, h: 300 } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const match = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([-\d.]+)\)/.exec(world.style.transform);
    if (match === null) throw new Error(`bad transform: ${world.style.transform}`);
    const view = { x: Number(match[1]), y: Number(match[2]), scale: Number(match[3]) };
    expect(view.scale).toBe(1);
    expect((60 + 320) * view.scale + view.x).toBeCloseTo(600);
    expect(24 * view.scale + view.y).toBeCloseTo(24);
  });

  it("首次打开后中间变窄变宽，视野横着跟着整个画布中心挪，缩放和上下不变", async () => {
    stubReducedMotion(true);
    const width = { value: 1200 };
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("bear-column") || this.classList.contains("bear-canvas") ? width.value : 0;
    });
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("bear-canvas") ? 600 : 0;
    });
    const { container } = render(
      <div className="bear-column">
        <CanvasView article={articleOf([1], 1)} renderMessage={() => null} />
      </div>,
    );
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    expect(canvas.hasAttribute("data-narrow")).toBe(false);
    measure({ "card:1": { w: 640, h: 300 } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const parse = () => {
      const match = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([-\d.]+)\)/.exec(world.style.transform);
      if (match === null) throw new Error(`bad transform: ${world.style.transform}`);
      return { x: Number(match[1]), y: Number(match[2]), scale: Number(match[3]) };
    };
    const before = parse();
    const cardCenter = (view: { x: number; scale: number }) =>
      (60 + 320) * view.scale + view.x;
    expect(cardCenter(before)).toBeCloseTo(1200 / 2);
    width.value = 852;
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    const narrow = parse();
    expect(narrow.scale).toBe(before.scale);
    expect(narrow.y).toBe(before.y);
    expect(cardCenter(narrow)).toBeCloseTo(852 / 2);
    width.value = 1200;
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    const back = parse();
    expect(back.x).toBeCloseTo(before.x);
    expect(back.y).toBeCloseTo(before.y);
    expect(back.scale).toBeCloseTo(before.scale);
  });
});

describe("CanvasView 正在看第几节跟着画面走 (#619)", () => {
  function Hint(): ReactNode {
    const note = useComposerNote();
    return <span data-hint={note?.hint ?? ""} />;
  }

  function setCanvasSize(container: HTMLElement, width: number, height: number): void {
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    Object.defineProperty(canvas, "clientWidth", { value: width, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: height, configurable: true });
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
  }

  function makeLive(send: ReturnType<typeof vi.fn>, onArticle: (article: ArticleState) => void) {
    function Inner({ messages }: { messages: ChatMessage[] }): ReactNode {
      const article = useArticle(messages, { prefetch: false });
      onArticle(article);
      return (
        <>
          <CanvasView article={article} renderMessage={() => null} />
          <Hint />
        </>
      );
    }
    return function Live({ messages }: { messages: ChatMessage[] }): ReactNode {
      return (
        <AskContext.Provider value={{ messages, answer: vi.fn(), send, streaming: false }}>
          <Inner messages={messages} />
        </AskContext.Provider>
      );
    };
  }

  it("打开讲了三节的课，输入框贴在第 1 节，这时发问贴到第 1 节", async () => {
    const messages = messagesOf(cardView(1), cardView(2), cardView(3));
    let latest: ArticleState | null = null;
    const Live = makeLive(vi.fn(), (article) => {
      latest = article;
    });
    const { container, rerender } = render(<Live messages={messages} />);
    setCanvasSize(container, 1200, 600);
    measure({
      "card:1": { w: 640, h: 400 },
      "card:2": { w: 640, h: 400 },
      "card:3": { w: 640, h: 400 },
    });
    await waitFor(() => expect(latest?.focusN).toBe(1));
    expect(container.querySelector("[data-hint]")?.getAttribute("data-hint")).toBe(canvasStrings.notePin(1));
    const asked: ChatMessage[] = [
      ...messages,
      { id: "u1", role: "user", markdown: "这里没懂", streaming: false, toolCalls: [], askedCardN: 1 },
    ];
    rerender(<Live messages={asked} />);
    expect((latest as ArticleState | null)?.layout.notes[0]?.cardN).toBe(1);
    expect(container.querySelector('[data-node-slot="q:u1"]')).not.toBeNull();
  });

  it("新的一节写好、画面自动过去后贴在第 4 节", async () => {
    stubReducedMotion(true);
    const messages = messagesOf(cardView(1), cardView(2), cardView(3));
    let latest: ArticleState | null = null;
    const Live = makeLive(vi.fn(), (article) => {
      latest = article;
    });
    const { container, rerender } = render(<Live messages={messages} />);
    setCanvasSize(container, 1200, 600);
    measure({
      "card:1": { w: 640, h: 400 },
      "card:2": { w: 640, h: 400 },
      "card:3": { w: 640, h: 400 },
    });
    await waitFor(() => expect(latest?.focusN).toBe(1));
    act(() => latest?.next());
    rerender(<Live messages={messagesOf(cardView(1), cardView(2), cardView(3), cardView(4))} />);
    measure({ "card:4": { w: 640, h: 400 } });
    await waitFor(() => expect(latest?.focusN).toBe(4));
    expect(container.querySelector("[data-hint]")?.getAttribute("data-hint")).toBe(canvasStrings.notePin(4));
  });

  it("只有一节、节号不是从 1 开始也对", async () => {
    const messages = messagesOf(cardView(5));
    let latest: ArticleState | null = null;
    const Live = makeLive(vi.fn(), (article) => {
      latest = article;
    });
    const { container, rerender } = render(<Live messages={messages} />);
    setCanvasSize(container, 1200, 600);
    measure({ "card:5": { w: 640, h: 400 } });
    await waitFor(() => expect(latest?.focusN).toBe(5));
    expect(container.querySelector("[data-hint]")?.getAttribute("data-hint")).toBe(canvasStrings.notePin(5));
    const asked: ChatMessage[] = [
      ...messages,
      { id: "u1", role: "user", markdown: "这里没懂", streaming: false, toolCalls: [] },
    ];
    rerender(<Live messages={asked} />);
    expect((latest as ArticleState | null)?.layout.notes[0]?.cardN).toBe(5);
    expect(container.querySelector('[data-node-slot="q:u1"]')).not.toBeNull();
  });

  it("移动途中不算，停下来才换到正在看的那节；移到空白处不变", async () => {
    const article = articleOf([1, 2, 3], 3, { focusN: 1 });
    const { container } = renderCanvas(article);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    Object.defineProperty(canvas, "clientWidth", { value: 1200, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 600, configurable: true });
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    measure({
      "card:1": { w: 640, h: 400 },
      "card:2": { w: 640, h: 400 },
      "card:3": { w: 640, h: 400 },
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 160));
    });
    expect(article.focus).not.toHaveBeenCalled();
    fireEvent.wheel(canvas, { deltaX: 0, deltaY: 900, clientX: 100, clientY: 100 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(article.focus).not.toHaveBeenCalled();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(article.focus).toHaveBeenCalledWith(3);
    (article.focus as ReturnType<typeof vi.fn>).mockClear();
    fireEvent.wheel(canvas, { deltaX: 0, deltaY: 3000, clientX: 100, clientY: 100 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 160));
    });
    expect(article.focus).not.toHaveBeenCalled();
  });

  it("点全部缩小后几节都完整露着，保持原来那节", async () => {
    stubReducedMotion(true);
    const article = articleOf([1, 2, 3], 3, { focusN: 2 });
    const { container } = renderCanvas(article);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    Object.defineProperty(canvas, "clientWidth", { value: 1200, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 800, configurable: true });
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    measure({
      "card:1": { w: 640, h: 300 },
      "card:2": { w: 640, h: 300 },
      "card:3": { w: 640, h: 300 },
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 160));
    });
    expect(article.focus).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.fitAll }));
    expect(article.focus).not.toHaveBeenCalled();
  });
});

describe("CanvasView 滚轮归属", () => {
  it("上课画布：目录行、段落的问、链接和 label 上滚轮都移动画布", async () => {
    const article = articleOf([1], 1);
    article.view = articleView([cardEntry(1, { paragraphs: ["看 [链接](https://example.com)"] })], 1);
    const { container } = renderCanvas(article);
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const body = container.querySelector<HTMLElement>('[data-node-slot="card:1"] .bear-node-body')!;
    const link = body.querySelector<HTMLAnchorElement>("a")!;
    expect(link).not.toBeNull();
    const label = document.createElement("label");
    label.textContent = "标签";
    body.appendChild(label);
    openOutline();
    const targets = [
      container.querySelector<HTMLElement>(".bear-canvas-ol-card")!,
      container.querySelector<HTMLElement>(".bear-node-p-ask")!,
      link,
      label,
    ];
    for (const target of targets) {
      const before = world.style.transform;
      const event = wheelOn(target, { deltaX: 0, deltaY: 60, clientX: 200, clientY: 200 }, 1000);
      await flushPaint();
      expect(event.defaultPrevented).toBe(true);
      expect(world.style.transform).not.toBe(before);
    }
  });

  it("上课画布：长目录归目录，滚到头再滚也不动画布；短目录归画布", async () => {
    const article = articleOf([1, 2], 2);
    const { container } = renderCanvas(article);
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    openOutline();
    const outline = container.querySelector<HTMLElement>(".bear-canvas-outline")!;
    const row = outline.querySelector<HTMLElement>(".bear-canvas-ol-card")!;
    outline.style.overflowY = "auto";
    Object.defineProperty(outline, "scrollHeight", { value: 800, configurable: true });
    Object.defineProperty(outline, "clientHeight", { value: 300, configurable: true });
    const before = world.style.transform;
    const first = wheelOn(row, { deltaX: 0, deltaY: 120 }, 2000);
    await flushPaint();
    expect(first.defaultPrevented).toBe(false);
    expect(world.style.transform).toBe(before);
    outline.scrollTop = 500;
    const atEnd = wheelOn(row, { deltaX: 0, deltaY: 120 }, 2500);
    await flushPaint();
    expect(atEnd.defaultPrevented).toBe(false);
    expect(world.style.transform).toBe(before);
    Object.defineProperty(outline, "scrollHeight", { value: 200, configurable: true });
    const short = wheelOn(row, { deltaX: 0, deltaY: 120 }, 3000);
    await flushPaint();
    expect(short.defaultPrevented).toBe(true);
    expect(world.style.transform).not.toBe(before);
  });

  it("上课画布：纵向列表横滑归画布，横向代码块横滑归代码块、竖滑归画布", async () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const body = container.querySelector<HTMLElement>('[data-node-slot="card:1"] .bear-node-body')!;
    const vertical = document.createElement("div");
    vertical.style.overflowY = "auto";
    Object.defineProperty(vertical, "scrollHeight", { value: 600, configurable: true });
    Object.defineProperty(vertical, "clientHeight", { value: 200, configurable: true });
    body.appendChild(vertical);
    const before = world.style.transform;
    const horizontalOnVertical = wheelOn(vertical, { deltaX: 80, deltaY: 0 }, 4000);
    await flushPaint();
    expect(horizontalOnVertical.defaultPrevented).toBe(true);
    expect(world.style.transform).not.toBe(before);
    const beforeCode = world.style.transform;
    const code = document.createElement("pre");
    code.style.overflowX = "auto";
    Object.defineProperty(code, "scrollWidth", { value: 900, configurable: true });
    Object.defineProperty(code, "clientWidth", { value: 300, configurable: true });
    body.appendChild(code);
    const horizontalOnCode = wheelOn(code, { deltaX: 80, deltaY: 0 }, 4500);
    await flushPaint();
    expect(horizontalOnCode.defaultPrevented).toBe(false);
    expect(world.style.transform).toBe(beforeCode);
    const verticalOnCode = wheelOn(code, { deltaX: 0, deltaY: 80 }, 5000);
    await flushPaint();
    expect(verticalOnCode.defaultPrevented).toBe(true);
    expect(world.style.transform).not.toBe(beforeCode);
  });

  it("上课画布：一次滑动归谁不变，停 160ms 以上重新找，记着的列表被移除后重新找", async () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const body = container.querySelector<HTMLElement>('[data-node-slot="card:1"] .bear-node-body')!;
    const list = document.createElement("div");
    list.style.overflowY = "auto";
    Object.defineProperty(list, "scrollHeight", { value: 600, configurable: true });
    Object.defineProperty(list, "clientHeight", { value: 200, configurable: true });
    body.appendChild(list);
    let before = world.style.transform;
    const fromCanvas = wheelOn(canvas, { deltaY: 60 }, 1000);
    await flushPaint();
    expect(fromCanvas.defaultPrevented).toBe(true);
    expect(world.style.transform).not.toBe(before);
    before = world.style.transform;
    const onListInWindow = wheelOn(list, { deltaY: 60 }, 1100);
    await flushPaint();
    expect(onListInWindow.defaultPrevented).toBe(true);
    expect(world.style.transform).not.toBe(before);
    before = world.style.transform;
    const onListAfterPause = wheelOn(list, { deltaY: 60 }, 1300);
    await flushPaint();
    expect(onListAfterPause.defaultPrevented).toBe(false);
    expect(world.style.transform).toBe(before);
    const fromList = wheelOn(list, { deltaY: 60 }, 2000);
    await flushPaint();
    expect(fromList.defaultPrevented).toBe(false);
    before = world.style.transform;
    const toCanvas = wheelOn(canvas, { deltaY: 60 }, 2100);
    await flushPaint();
    expect(toCanvas.defaultPrevented).toBe(false);
    expect(world.style.transform).toBe(before);
    const onListAgain = wheelOn(list, { deltaY: 60 }, 2200);
    await flushPaint();
    expect(onListAgain.defaultPrevented).toBe(false);
    list.remove();
    before = world.style.transform;
    const afterRemove = wheelOn(canvas, { deltaY: 60 }, 2300);
    await flushPaint();
    expect(afterRemove.defaultPrevented).toBe(true);
    expect(world.style.transform).not.toBe(before);
  });

  it("上课画布：按钮上 ⌘ + 滚轮缩放，能滚的列表上 ⌘ + 滚轮不缩放", async () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvas(article);
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const ask = container.querySelector<HTMLElement>(".bear-node-p-ask")!;
    const beforeZoom = world.style.transform;
    const zoom = wheelOn(ask, { deltaY: 20, metaKey: true, clientX: 100, clientY: 100 }, 3000);
    await flushPaint();
    expect(zoom.defaultPrevented).toBe(true);
    expect(world.style.transform).not.toBe(beforeZoom);
    openOutline();
    const outline = container.querySelector<HTMLElement>(".bear-canvas-outline")!;
    const row = outline.querySelector<HTMLElement>(".bear-canvas-ol-card")!;
    outline.style.overflowY = "auto";
    Object.defineProperty(outline, "scrollHeight", { value: 800, configurable: true });
    Object.defineProperty(outline, "clientHeight", { value: 300, configurable: true });
    const beforeListZoom = world.style.transform;
    const listZoom = wheelOn(row, { deltaY: 20, metaKey: true, clientX: 100, clientY: 100 }, 3500);
    await flushPaint();
    expect(listZoom.defaultPrevented).toBe(true);
    expect(world.style.transform).toBe(beforeListZoom);
  });

  it("上课画布：输入框的按钮和空白处滚动画布，字多时输入框自己滚，/ 菜单能滚时滚菜单", async () => {
    const article = articleOf([1], 1);
    const props: ComposerProps = {
      streaming: false,
      disabled: false,
      onSend: vi.fn(),
      onStop: vi.fn(() => null),
      onRetract: vi.fn(() => null),
      restoreDraft: null,
      onRestoreDraftTaken: vi.fn(),
      commandsOpen: false,
      commandGroups: [],
      commands: [],
      selectedCommand: 0,
      onSelectCommand: vi.fn(),
      onRunCommand: vi.fn(),
      onCloseCommands: vi.fn(),
      onInput: vi.fn(),
      focusRequest: 0,
      lessonActions: [],
    };
    const view = render(
      <div className="bear-column">
        <CanvasView article={article} renderMessage={() => null} />
        <Composer {...props} />
      </div>,
    );
    const { container } = view;
    fireEvent.click(container.querySelector<HTMLButtonElement>(".bear-fold-btn")!);
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const composer = container.querySelector<HTMLElement>(".bear-composer")!;
    const plus = container.querySelector<HTMLElement>(".bear-cplus")!;
    const field = container.querySelector<HTMLTextAreaElement>(".bear-cinput")!;
    let before = world.style.transform;
    const onButton = wheelOn(plus, { deltaY: 60 }, 1000);
    await flushPaint();
    expect(onButton.defaultPrevented).toBe(true);
    expect(world.style.transform).not.toBe(before);
    before = world.style.transform;
    const onBlank = wheelOn(composer, { deltaY: 60 }, 1200);
    await flushPaint();
    expect(onBlank.defaultPrevented).toBe(true);
    expect(world.style.transform).not.toBe(before);
    field.style.overflowY = "auto";
    Object.defineProperty(field, "scrollHeight", { value: 400, configurable: true });
    Object.defineProperty(field, "clientHeight", { value: 120, configurable: true });
    before = world.style.transform;
    const inField = wheelOn(field, { deltaY: 60 }, 1400);
    await flushPaint();
    expect(inField.defaultPrevented).toBe(false);
    expect(world.style.transform).toBe(before);
    view.unmount();

    const command = { command: "/制卡", group: "上课" as const, description: "起草卡片" };
    const withMenu = render(
      <div className="bear-column">
        <CanvasView article={article} renderMessage={() => null} />
        <Composer
          {...props}
          commandsOpen
          commands={[command]}
          commandGroups={[{ group: "上课", commands: [command] }]}
        />
      </div>,
    );
    const menuWorld = withMenu.container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const menu = withMenu.container.querySelector<HTMLElement>(".bear-slash")!;
    menu.style.overflowY = "auto";
    Object.defineProperty(menu, "scrollHeight", { value: 500, configurable: true });
    Object.defineProperty(menu, "clientHeight", { value: 200, configurable: true });
    const row = menu.querySelector<HTMLElement>('[role="option"]')!;
    const menuBefore = menuWorld.style.transform;
    const menuWheel = wheelOn(row, { deltaY: 60 }, 2000);
    await flushPaint();
    expect(menuWheel.defaultPrevented).toBe(false);
    expect(menuWorld.style.transform).toBe(menuBefore);
  });

  it("上课画布：输入框整个换掉重建后再滚，画布仍动", async () => {
    const article = articleOf([1], 1);
    const view = render(
      <div className="bear-column">
        <CanvasView article={article} renderMessage={() => null} />
        <Composer key="first" {...composerProps()} />
      </div>,
    );
    const world = view.container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const oldComposer = view.container.querySelector<HTMLElement>(".bear-composer")!;
    view.rerender(
      <div className="bear-column">
        <CanvasView article={article} renderMessage={() => null} />
        <Composer key="second" {...composerProps()} />
      </div>,
    );
    const newComposer = view.container.querySelector<HTMLElement>(".bear-composer")!;
    expect(newComposer).not.toBe(oldComposer);
    const before = world.style.transform;
    const event = wheelOn(newComposer, { deltaY: 60 }, 1000);
    await flushPaint();
    expect(event.defaultPrevented).toBe(true);
    expect(world.style.transform).not.toBe(before);
  });

  it("上课画布卸载后再滚不报错也不拦截", () => {
    const article = articleOf([1], 1);
    const props: ComposerProps = {
      streaming: false,
      disabled: false,
      onSend: vi.fn(),
      onStop: vi.fn(() => null),
      onRetract: vi.fn(() => null),
      restoreDraft: null,
      onRestoreDraftTaken: vi.fn(),
      commandsOpen: false,
      commandGroups: [],
      commands: [],
      selectedCommand: 0,
      onSelectCommand: vi.fn(),
      onRunCommand: vi.fn(),
      onCloseCommands: vi.fn(),
      onInput: vi.fn(),
      focusRequest: 0,
      lessonActions: [],
    };
    const view = render(
      <div className="bear-column">
        <CanvasView article={article} renderMessage={() => null} />
        <Composer {...props} />
      </div>,
    );
    const canvas = view.container.querySelector<HTMLElement>(".bear-canvas")!;
    const composer = view.container.querySelector<HTMLElement>(".bear-composer")!;
    view.unmount();
    const onCanvas = wheelOn(canvas, { deltaY: 60 });
    const onComposer = wheelOn(composer, { deltaY: 60 });
    expect(onCanvas.defaultPrevented).toBe(false);
    expect(onComposer.defaultPrevented).toBe(false);
  });
});

describe("CanvasView 术语小卡滚轮", () => {
  it("鼠标落在 .bear-term-pop 里滚 → 画布动，小卡收起", async () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvasWithTerm(article);
    const term = appendTerm(container);
    fireEvent.mouseOver(term);
    await sleep(310);
    const pop = container.querySelector<HTMLElement>(".bear-term-pop")!;
    expect(pop).not.toBeNull();
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const before = world.style.transform;
    const event = wheelOn(pop, { deltaY: 60, clientX: 200, clientY: 200 }, 1000);
    await flushPaint();
    expect(event.defaultPrevented).toBe(true);
    expect(world.style.transform).not.toBe(before);
    expect(container.querySelector(".bear-term-pop")).toBeNull();
  });

  it("小卡点开固定后，在画布正文上滚 → 小卡收起", async () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvasWithTerm(article);
    const term = appendTerm(container);
    fireEvent.click(term);
    expect(container.querySelector(".bear-term-pop")).not.toBeNull();
    const body = container.querySelector<HTMLElement>('[data-node-slot="card:1"] .bear-node-body')!;
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const before = world.style.transform;
    const event = wheelOn(body, { deltaY: 60 }, 2000);
    await flushPaint();
    expect(event.defaultPrevented).toBe(true);
    expect(world.style.transform).not.toBe(before);
    expect(container.querySelector(".bear-term-pop")).toBeNull();
  });

  it("鼠标刚到术语上、还没弹出就滚 → 300ms 后也不弹", async () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvasWithTerm(article);
    const term = appendTerm(container);
    fireEvent.mouseOver(term);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const event = wheelOn(canvas, { deltaY: 60 }, 3000);
    expect(event.defaultPrevented).toBe(true);
    await sleep(350);
    expect(container.querySelector(".bear-term-pop")).toBeNull();
  });

  it("小卡内容能滚 → 滚小卡，画布不动，小卡不收", async () => {
    const article = articleOf([1], 1);
    const { container } = renderCanvasWithTerm(article);
    const term = appendTerm(container);
    fireEvent.click(term);
    const pop = container.querySelector<HTMLElement>(".bear-term-pop")!;
    pop.style.overflowY = "auto";
    Object.defineProperty(pop, "scrollHeight", { value: 600, configurable: true });
    Object.defineProperty(pop, "clientHeight", { value: 200, configurable: true });
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const before = world.style.transform;
    const event = wheelOn(pop, { deltaY: 60 }, 4000);
    await flushPaint();
    expect(event.defaultPrevented).toBe(false);
    expect(world.style.transform).toBe(before);
    expect(container.querySelector(".bear-term-pop")).not.toBeNull();
  });
});

function messagesOf(...entries: LessonCardView[]): ChatMessage[] {
  const toolCalls: ToolCallView[] = entries.map((entry) => ({
    toolCallId: `t${entry.n}`,
    toolName: "lesson_card",
    argsSummary: "",
    status: "success",
    card: entry,
  }));
  return [{ id: "a1", role: "assistant", markdown: "", streaming: false, toolCalls }];
}

function renderThread(prefs: Record<string, string>): ReturnType<typeof render> {
  const control: LessonViewControl = {
    prefs: readLessonViewPrefs(prefs),
    setView: vi.fn(),
    setLayout: vi.fn(),
    setEnabled: vi.fn(),
  };
  return render(
    <LessonViewContext.Provider value={control}>
      <Thread
        termReader={null}
        header={null}
        older={null}
        messages={messagesOf(cardView(1))}
        thinking={false}
        noModels={false}
        modelsReason={null}
        intro={null}
        systemNotes={[]}
        activity={null}
        pin={null}
        renderMessage={() => null}
      />
    </LessonViewContext.Provider>,
  );
}


describe("CanvasView 查看模式", () => {
  function viewOfWorld(container: HTMLElement): { x: number; y: number; scale: number } {
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const match = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([-\d.]+)\)/.exec(world.style.transform);
    if (match === null) throw new Error(`bad transform: ${world.style.transform}`);
    return { x: Number(match[1]), y: Number(match[2]), scale: Number(match[3]) };
  }

  function toggleView(): void {
    fireEvent.keyDown(window, { key: "l", metaKey: true });
  }

  function askWaiting(): AskScopeValue {
    const message: ChatMessage = {
      id: "a-ask",
      role: "assistant",
      markdown: "",
      streaming: false,
      toolCalls: [
        {
          toolCallId: "t-ask",
          toolName: "ask_user",
          argsSummary: "",
          status: "success",
          ask: { question: "先补单点还是往下讲？", options: [{ label: "先补单点" }, { label: "往下讲" }] },
        },
      ],
    };
    return { messages: [message], answer: vi.fn(), send: vi.fn(), streaming: false, sessionId: "s1" };
  }

  it("⌘L 开关查看，写入 lesson 键，不影响画布页；换一节课仍开着", () => {
    const article = articleOf([1], 1);
    const first = renderCanvas(article);
    const canvas = () => first.container.querySelector<HTMLElement>(".bear-canvas")!;
    expect(canvas().hasAttribute("data-view-only")).toBe(false);
    toggleView();
    expect(canvas().hasAttribute("data-view-only")).toBe(true);
    expect(window.localStorage.getItem("xuegen.canvas.viewMode.lesson")).toBe("1");
    expect(window.localStorage.getItem("xuegen.canvas.viewMode.page")).toBeNull();
    act(() => {
      first.rerender(
        <>
          <BarProbe />
          <CanvasView article={articleOf([2], 2)} renderMessage={() => null} />
        </>,
      );
    });
    expect(first.container.querySelector<HTMLElement>(".bear-canvas")!.hasAttribute("data-view-only")).toBe(true);
    toggleView();
    expect(first.container.querySelector<HTMLElement>(".bear-canvas")!.hasAttribute("data-view-only")).toBe(false);
  });

  it("上课画布开着不影响画布页；localStorage 读写抛错也能开关", () => {
    window.localStorage.setItem("xuegen.canvas.viewMode.page", "1");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    const { container } = renderCanvas(articleOf([1], 1));
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    expect(canvas.hasAttribute("data-view-only")).toBe(false);
    toggleView();
    expect(canvas.hasAttribute("data-view-only")).toBe(true);
    toggleView();
    expect(canvas.hasAttribute("data-view-only")).toBe(false);
  });

  it("开着时竖的大只上下走，横的大空白不动；捏合不缩放但要 preventDefault", async () => {
    const { container } = renderCanvas(articleOf([1], 1));
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    toggleView();
    const before = viewOfWorld(container);
    const diagonal = wheelOn(world, { deltaX: 60, deltaY: 80, clientX: 200, clientY: 200 }, 1000);
    await flushPaint();
    expect(diagonal.defaultPrevented).toBe(true);
    const after = viewOfWorld(container);
    expect(after.x).toBe(before.x);
    expect(after.y).toBeCloseTo(before.y - 80);
    expect(after.scale).toBe(before.scale);

    const horizontal = wheelOn(world, { deltaX: 80, deltaY: 5, clientX: 200, clientY: 200 }, 2000);
    await flushPaint();
    expect(horizontal.defaultPrevented).toBe(true);
    expect(viewOfWorld(container)).toEqual(after);

    wheelOn(world, { deltaX: 60, deltaY: 50, clientX: 200, clientY: 200 }, 2500);
    await flushPaint();
    const slanted = viewOfWorld(container);
    expect(slanted.x).toBe(after.x);
    expect(slanted.y).toBeCloseTo(after.y - 50);

    const beforeZoom = viewOfWorld(container);
    const pinch = wheelOn(world, { deltaX: 0, deltaY: 20, metaKey: true, clientX: 200, clientY: 200 }, 3000);
    await flushPaint();
    expect(pinch.defaultPrevented).toBe(true);
    expect(viewOfWorld(container)).toEqual(beforeZoom);
  });

  it("开着时世界里的竖滚列表和输入框不抢，横滚代码块自己滚，空白横滑什么都不动", async () => {
    const { container } = renderCanvas(articleOf([1], 1));
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const body = container.querySelector<HTMLElement>('[data-node-slot="card:1"] .bear-node-body')!;
    const list = document.createElement("div");
    list.style.overflowY = "auto";
    Object.defineProperty(list, "scrollHeight", { value: 600, configurable: true });
    Object.defineProperty(list, "clientHeight", { value: 200, configurable: true });
    body.appendChild(list);
    const field = document.createElement("textarea");
    body.appendChild(field);
    const code = document.createElement("pre");
    code.style.overflowX = "auto";
    Object.defineProperty(code, "scrollWidth", { value: 900, configurable: true });
    Object.defineProperty(code, "clientWidth", { value: 300, configurable: true });
    body.appendChild(code);
    toggleView();

    const before = viewOfWorld(container);
    const onList = wheelOn(list, { deltaX: 0, deltaY: 60 }, 1000);
    await flushPaint();
    expect(onList.defaultPrevented).toBe(true);
    expect(viewOfWorld(container).y).toBeCloseTo(before.y - 60);

    const beforeField = viewOfWorld(container);
    const onField = wheelOn(field, { deltaX: 0, deltaY: 60 }, 2000);
    await flushPaint();
    expect(onField.defaultPrevented).toBe(true);
    expect(viewOfWorld(container).y).toBeCloseTo(beforeField.y - 60);

    const beforeCode = viewOfWorld(container);
    const onCode = wheelOn(code, { deltaX: 80, deltaY: 5 }, 3000);
    await flushPaint();
    expect(onCode.defaultPrevented).toBe(false);
    expect(viewOfWorld(container)).toEqual(beforeCode);

    const onBlank = wheelOn(world, { deltaX: 80, deltaY: 5 }, 4000);
    await flushPaint();
    expect(onBlank.defaultPrevented).toBe(true);
    expect(viewOfWorld(container)).toEqual(beforeCode);

    const beforeVertical = viewOfWorld(container);
    const vertical = wheelOn(world, { deltaX: 60, deltaY: 80 }, 5000);
    await flushPaint();
    expect(vertical.defaultPrevented).toBe(true);
    expect(viewOfWorld(container).x).toBe(beforeVertical.x);
    expect(viewOfWorld(container).y).toBeCloseTo(beforeVertical.y - 80);
  });

  it("开着时长目录浮层照旧滚自己，滚到头也不带动画布", async () => {
    const { container } = renderCanvas(articleOf([1], 1));
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const outline = document.createElement("div");
    outline.className = "bear-canvas-outline";
    outline.style.overflowY = "auto";
    Object.defineProperty(outline, "scrollHeight", { value: 800, configurable: true });
    Object.defineProperty(outline, "clientHeight", { value: 300, configurable: true });
    const row = document.createElement("button");
    outline.appendChild(row);
    canvas.appendChild(outline);
    toggleView();
    const before = viewOfWorld(container);
    const first = wheelOn(row, { deltaX: 0, deltaY: 120 }, 1000);
    await flushPaint();
    expect(first.defaultPrevented).toBe(false);
    expect(viewOfWorld(container)).toEqual(before);
    outline.scrollTop = 500;
    const atEnd = wheelOn(row, { deltaX: 0, deltaY: 120 }, 2000);
    await flushPaint();
    expect(atEnd.defaultPrevented).toBe(false);
    expect(viewOfWorld(container)).toEqual(before);
  });

  it("开着时滑动归属 160ms 内不换对象：正文到长目录仍归画布，目录到正文画布不动", async () => {
    const { container } = renderCanvas(articleOf([1], 1));
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const outline = document.createElement("div");
    outline.className = "bear-canvas-outline";
    outline.style.overflowY = "auto";
    Object.defineProperty(outline, "scrollHeight", { value: 800, configurable: true });
    Object.defineProperty(outline, "clientHeight", { value: 300, configurable: true });
    const row = document.createElement("button");
    outline.appendChild(row);
    canvas.appendChild(outline);
    toggleView();

    const start = viewOfWorld(container);
    const fromWorld = wheelOn(world, { deltaY: 60 }, 1000);
    await flushPaint();
    expect(fromWorld.defaultPrevented).toBe(true);
    const afterWorld = viewOfWorld(container);
    expect(afterWorld.y).toBeCloseTo(start.y - 60);

    const ontoList = wheelOn(row, { deltaY: 60 }, 1100);
    await flushPaint();
    expect(ontoList.defaultPrevented).toBe(true);
    const afterList = viewOfWorld(container);
    expect(afterList.y).toBeCloseTo(afterWorld.y - 60);

    const listAgain = wheelOn(row, { deltaY: 60 }, 1300);
    await flushPaint();
    expect(listAgain.defaultPrevented).toBe(false);
    expect(viewOfWorld(container)).toEqual(afterList);

    const ontoWorld = wheelOn(world, { deltaY: 60 }, 1400);
    await flushPaint();
    expect(ontoWorld.defaultPrevented).toBe(false);
    expect(viewOfWorld(container)).toEqual(afterList);

    const worldAgain = wheelOn(world, { deltaY: 60 }, 1600);
    await flushPaint();
    expect(worldAgain.defaultPrevented).toBe(true);
    expect(viewOfWorld(container).y).toBeCloseTo(afterList.y - 60);
  });

  it("已下课的课：开查看去掉 data-end-bar，第 1 张卡屏幕位置不变；关掉也不变", async () => {
    const ending: ChatMessage = { id: "u9", role: "user", markdown: "下课了", streaming: false, toolCalls: [] };
    const article = articleOf([1], 1, {
      layout: { opening: [], notes: [], failure: null, ending },
    });
    const { container } = renderCanvas(article);
    measure({ "card:1": { w: 640, h: 300 } });
    await flushPaint();
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const cardTop = (): number => {
      const view = viewOfWorld(container);
      const slot = container.querySelector<HTMLElement>('[data-node-slot="card:1"]')!;
      const top = canvas.hasAttribute("data-end-bar") ? 40 : 0;
      return top + view.y + Number.parseFloat(slot.style.top) * view.scale;
    };
    expect(canvas.hasAttribute("data-end-bar")).toBe(true);
    const before = cardTop();
    toggleView();
    await flushPaint();
    expect(canvas.hasAttribute("data-end-bar")).toBe(false);
    expect(cardTop()).toBeCloseTo(before);
    toggleView();
    await flushPaint();
    expect(canvas.hasAttribute("data-end-bar")).toBe(true);
    expect(cardTop()).toBeCloseTo(before);
  });

  it("没下课的课开关查看，视野数值不变", async () => {
    const { container } = renderCanvas(articleOf([1], 1));
    measure({ "card:1": { w: 640, h: 300 } });
    await flushPaint();
    const before = viewOfWorld(container);
    toggleView();
    await flushPaint();
    expect(viewOfWorld(container)).toEqual(before);
    toggleView();
    await flushPaint();
    expect(viewOfWorld(container)).toEqual(before);
  });

  it("开着时不能拖卡、拉线、双击新建、Delete 删除；空白处仍能四面移动", async () => {
    h.state = {
      ...emptyCanvasState(),
      notes: [{ id: "note:n1", parent: "card:1", paragraph: null, quote: null, text: "甲", shape: "box" }],
    };
    const { container } = renderCanvas(articleOf([1, 2], 2));
    measure({
      "card:1": { w: 640, h: 300 },
      "card:2": { w: 640, h: 300 },
      "note:n1": { w: 340, h: 80 },
    });
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const slot = container.querySelector<HTMLElement>('[data-node-slot="card:1"]')!;
    const head = slot.querySelector<HTMLElement>(".bear-node-head")!;
    const before = viewOfWorld(container);
    toggleView();
    h.dispatch.mockClear();

    const left = slot.style.left;
    fireEvent.pointerDown(head, { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(head, { pointerId: 1, clientX: 80, clientY: 60 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 80, clientY: 60 });
    expect(slot.style.left).toBe(left);
    expect(h.dispatch).not.toHaveBeenCalled();

    const handle = slot.querySelector<HTMLElement>(".bear-canvas-handle")!;
    const target = container.querySelector<HTMLElement>('[data-node-slot="card:2"] .bear-node')!;
    fireEvent.pointerDown(handle, { button: 0, pointerId: 2, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(window, { pointerId: 2, clientX: 700, clientY: 20 });
    fireEvent.pointerUp(target, { pointerId: 2, clientX: 700, clientY: 20 });
    expect(h.dispatch).not.toHaveBeenCalled();

    fireEvent.doubleClick(canvas, { clientX: 500, clientY: 300 });
    expect(h.dispatch).not.toHaveBeenCalled();

    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="note:n1"] .bear-node')!);
    fireEvent.keyDown(canvas, { key: "Delete" });
    expect(h.dispatch).not.toHaveBeenCalled();

    fireEvent.pointerDown(canvas, { button: 0, pointerId: 3, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(canvas, { pointerId: 3, clientX: 160, clientY: 140 });
    fireEvent.pointerUp(canvas, { pointerId: 3, clientX: 160, clientY: 140 });
    await flushPaint();
    const after = viewOfWorld(container);
    expect(after.x).toBeCloseTo(before.x + 60);
    expect(after.y).toBeCloseTo(before.y + 40);
    expect(after.scale).toBe(before.scale);
  });

  it("开着时笔记只读、× 不显示、选中文字不弹浮条", async () => {
    h.state = {
      ...emptyCanvasState(),
      notes: [{ id: "note:n1", parent: "card:1", paragraph: null, quote: null, text: "甲", shape: "box" }],
    };
    const { container } = renderCanvas(articleOf([1], 1));
    measure({ "card:1": { w: 640, h: 300 }, "note:n1": { w: 340, h: 80 } });
    toggleView();
    const area = container.querySelector<HTMLTextAreaElement>('[data-node-slot="note:n1"] textarea')!;
    expect(area.readOnly).toBe(true);
    expect(container.querySelector('[data-node-slot="note:n1"] .bear-node-x')).toBeNull();
    const para = container.querySelector<HTMLElement>('[data-node-slot="card:1"] [data-para="0"]')!;
    const walker = document.createTreeWalker(para, NodeFilter.SHOW_TEXT);
    const textNode = walker.nextNode();
    if (!(textNode instanceof Text)) throw new Error("no text");
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 2);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    fireEvent.mouseUp(container.querySelector<HTMLElement>(".bear-canvas")!);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    expect(container.querySelector(".bear-canvas-sel-tool")).toBeNull();
    selection.removeAllRanges();
  });

  it("选中一张卡后打开查看：工具条消失，视野不变", () => {
    const { container } = renderCanvas(articleOf([1], 1));
    measure({ "card:1": { w: 640, h: 300 } });
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="card:1"] .bear-node-title')!);
    expect(container.querySelector(".bear-canvas-node-tool")).not.toBeNull();
    const before = viewOfWorld(container);
    toggleView();
    expect(container.querySelector(".bear-canvas-node-tool")).toBeNull();
    expect(viewOfWorld(container)).toEqual(before);
  });

  it("开着时没有目录按钮、下课一行和问学根；回答中有回答中，⌘J 叫出输入框，发送后又不显示", async () => {
    const ending: ChatMessage = { id: "u9", role: "user", markdown: "下课了", streaming: false, toolCalls: [] };
    const article = articleOf([1], 1, {
      layout: { opening: [], notes: [], failure: null, ending },
    });
    const view = renderCanvasWithTerm(article);
    toggleView();
    expect(screen.queryByRole("button", { name: canvasStrings.showOutline })).toBeNull();
    expect(view.container.querySelector(".bear-canvas-outline")).toBeNull();
    expect(screen.queryByRole("button", { name: composerStrings.ask })).toBeNull();
    expect(view.container.querySelector(".bear-end-bar")).toBeNull();
    expect(view.container.querySelector(".bear-cinput")).toBeNull();
    fireEvent.keyDown(window, { key: "j", metaKey: true });
    expect(view.container.querySelector<HTMLTextAreaElement>(".bear-cinput")).not.toBeNull();
    fireEvent.change(view.container.querySelector<HTMLTextAreaElement>(".bear-cinput")!, { target: { value: "问一下" } });
    fireEvent.keyDown(view.container.querySelector<HTMLTextAreaElement>(".bear-cinput")!, { key: "Enter" });
    expect(view.container.querySelector(".bear-cinput")).toBeNull();
  });

  it("开着时学根在回答显示回答中，学根问话时确认框和输入框都在", () => {
    const ask = askWaiting();
    const streaming = render(
      <>
        <CanvasView article={articleOf([1], 1)} renderMessage={() => null} />
        <Composer {...composerProps({ streaming: true })} />
      </>,
    );
    fireEvent.keyDown(window, { key: "l", metaKey: true });
    expect(screen.getByRole("button", { name: composerStrings.answering })).toBeTruthy();
    streaming.unmount();
    const waiting = render(
      <AskContext.Provider value={ask}>
        <CanvasView article={articleOf([1], 1)} renderMessage={() => null} />
        <Composer {...composerProps()} />
      </AskContext.Provider>,
    );
    fireEvent.keyDown(window, { key: "l", metaKey: true });
    expect(waiting.container.querySelector(".bear-cinput")).not.toBeNull();
    expect(waiting.container.querySelector(".bear-canvas-ask")).not.toBeNull();
  });
});

describe("Thread 画布模式", () => {
  it("画布模式渲染 .bear-canvas，不渲染对话流", () => {
    const { container } = renderThread({});
    expect(container.querySelector(".bear-canvas")).not.toBeNull();
    expect(container.querySelector(".bear-turn-part")).toBeNull();
  });

  it("画布模式也渲染右边学习栏", () => {
    const control: LessonViewControl = {
      prefs: readLessonViewPrefs({}),
      setView: vi.fn(),
      setLayout: vi.fn(),
      setEnabled: vi.fn(),
    };
    const { container } = render(
      <LessonViewContext.Provider value={control}>
        <Thread
          termReader={null}
          header={null}
          older={null}
          messages={messagesOf(cardView(1))}
          thinking={false}
          noModels={false}
          modelsReason={null}
          intro={null}
          systemNotes={[]}
          activity={null}
          pin={null}
          book={{ slug: "s", short: "S", head: "S · 自己读", groups: [], digests: [] }}
          renderMessage={() => null}
        />
      </LessonViewContext.Provider>,
    );
    expect(container.querySelector(".bear-canvas")).not.toBeNull();
    expect(container.querySelector(".bear-thread-wrap.has-study")).not.toBeNull();
    expect(container.querySelector(".bear-study")).not.toBeNull();
  });

  it("对话式不渲染 .bear-canvas", () => {
    const { container } = renderThread({ lessonView: "chat" });
    expect(container.querySelector(".bear-canvas")).toBeNull();
    expect(container.querySelector(".bear-turn-part")).not.toBeNull();
  });
});

describe("CanvasView 提问收成小标记 (#636)", () => {
  function question(key: string, cardN: number, text = "问", answer = "答") {
    return { key, cardN, question: text, answer, streaming: false };
  }

  function twoCardArticle() {
    const asks: ParagraphAsk[] = [
      { paragraph: 1, question: "第二段问", answer: "答", error: null, at: "t1" },
    ];
    const article = articleOf([1, 2], 2, {
      asks: asksByCard({ 2: asks }),
      layout: {
        opening: [],
        notes: [question("u1", 1, "第一节问一"), question("u2", 1, "第一节问二")],
        failure: null,
        ending: null,
      },
    });
    article.view = articleView(
      [
        cardEntry(1, { paragraphs: ["一", "二"], pages: { from: 1, to: 2 } }),
        cardEntry(2, { paragraphs: ["甲", "乙"] }),
      ],
      2,
    );
    return article;
  }

  it("两节两段只有第 2 段问过 1 次、第 1 节贴了 2 条：画布上只有讲课卡，标记写对", () => {
    const article = twoCardArticle();
    const { container } = renderCanvas(article);
    measure({
      "card:1": { w: 640, h: 300 },
      "card:2": { w: 640, h: 300 },
    });
    expect(container.querySelector('[data-node-slot^="ask:"]')).toBeNull();
    expect(container.querySelector('[data-node-slot^="q:"]')).toBeNull();
    expect(container.querySelectorAll('[data-node-slot^="card:"]')).toHaveLength(2);
    const paraMark = container.querySelector<HTMLButtonElement>(
      '[data-node-slot="card:2"] [data-para="1"] .bear-node-p-mark',
    );
    expect(paraMark?.textContent).toBe(canvasStrings.asked(1));
    expect(paraMark?.getAttribute("aria-label")).toBe(canvasStrings.askParaCount(1, 1));
    expect(paraMark?.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector('[data-node-slot="card:2"] [data-para="0"] .bear-node-p-mark')).toBeNull();
    const sectionMark = container.querySelector<HTMLButtonElement>(
      '[data-node-slot="card:1"] .bear-node-h-mark',
    );
    expect(sectionMark?.textContent).toBe(canvasStrings.asked(2));
    expect(sectionMark?.getAttribute("aria-label")).toBe(canvasStrings.askSectionCount(1, 2));
    expect(sectionMark?.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector<HTMLElement>('[data-node-slot="card:2"]')?.style.top).toBe("388px");
  });

  it("点段落标记出现那段提问，点节标记换过去，再点、Esc、点空白都收起", () => {
    const article = twoCardArticle();
    const { container } = renderCanvas(article);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const paraMark = () =>
      container.querySelector<HTMLButtonElement>(
        '[data-node-slot="card:2"] [data-para="1"] .bear-node-p-mark',
      )!;
    const sectionMark = () =>
      container.querySelector<HTMLButtonElement>(
        '[data-node-slot="card:1"] .bear-node-h-mark',
      )!;
    fireEvent.click(paraMark());
    expect(container.querySelector('[data-node-slot="ask:2:1"]')).not.toBeNull();
    expect(paraMark().getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(sectionMark());
    expect(container.querySelector('[data-node-slot="ask:2:1"]')).toBeNull();
    expect(container.querySelector('[data-node-slot="q:u1"]')).not.toBeNull();
    expect(container.querySelector('[data-node-slot="q:u2"]')).not.toBeNull();
    expect(sectionMark().getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(sectionMark());
    expect(container.querySelector('[data-node-slot="q:u1"]')).toBeNull();
    fireEvent.click(paraMark());
    expect(container.querySelector('[data-node-slot="ask:2:1"]')).not.toBeNull();
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(container.querySelector('[data-node-slot="ask:2:1"]')).toBeNull();
    fireEvent.click(paraMark());
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: 5, clientY: 5 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 5, clientY: 5 });
    expect(container.querySelector('[data-node-slot="ask:2:1"]')).toBeNull();
  });

  it("拖过、上过色、连过线、挂着笔记的提问一直画着，不计数", () => {
    h.state = {
      ...emptyCanvasState(),
      positions: { "ask:1:0": { x: 900, y: 100 } },
      colors: { "ask:1:1": "2" },
      links: [{ id: "l1", from: "q:u1", to: "card:1", color: null, label: "" }],
      notes: [
        { id: "note:n1", parent: "q:u2", paragraph: null, quote: null, text: "笔记", shape: "box" },
      ],
    };
    const asks: ParagraphAsk[] = [
      { paragraph: 0, question: "拖过", answer: "答", error: null, at: "t1" },
      { paragraph: 1, question: "上色", answer: "答", error: null, at: "t2" },
    ];
    const article = articleOf([1], 1, {
      asks: asksByCard({ 1: asks }),
      layout: {
        opening: [],
        notes: [question("u1", 1), question("u2", 1)],
        failure: null,
        ending: null,
      },
    });
    const { container } = renderCanvas(article);
    expect(container.querySelector('[data-node-slot="ask:1:0"]')).not.toBeNull();
    expect(container.querySelector('[data-node-slot="ask:1:1"]')).not.toBeNull();
    expect(container.querySelector('[data-node-slot="q:u1"]')).not.toBeNull();
    expect(container.querySelector('[data-node-slot="q:u2"]')).not.toBeNull();
    expect(container.querySelector(".bear-node-p-mark")).toBeNull();
    expect(container.querySelector(".bear-node-h-mark")).toBeNull();
  });

  it("追问框里有字时点空白、按 Esc 都不收，字还在", () => {
    const ask: ParagraphAsk = { paragraph: 0, question: "为什么", answer: "因为", error: null, at: "t" };
    const article = articleOf([1], 1, { asks: asksByCard({ 1: [ask] }) });
    const { container } = renderCanvas(article);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.click(container.querySelector<HTMLElement>(".bear-node-p-mark")!);
    const area = container.querySelector<HTMLTextAreaElement>(
      '[data-node-slot="ask:1:0"] .bear-article-ask-input',
    )!;
    fireEvent.change(area, { target: { value: "还没发" } });
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: 5, clientY: 5 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 5, clientY: 5 });
    expect(container.querySelector('[data-node-slot="ask:1:0"]')).not.toBeNull();
    expect(
      container.querySelector<HTMLTextAreaElement>(
        '[data-node-slot="ask:1:0"] .bear-article-ask-input',
      )?.value,
    ).toBe("还没发");
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(container.querySelector('[data-node-slot="ask:1:0"]')).not.toBeNull();
  });

  it("1200 宽展开在右边两张都看得全，收起还原；中间平移过就不还原", async () => {
    stubReducedMotion(true);
    const ask: ParagraphAsk = { paragraph: 0, question: "为什么", answer: "因为", error: null, at: "t" };
    const article = articleOf([1], 1, { asks: asksByCard({ 1: [ask] }) });
    const { container } = renderCanvas(article);
    setCanvasViewport(container, 1200, 600);
    measure(
      { "card:1": { w: 640, h: 300 } },
      { "card:1": [10, 100] },
      { "card:1": [40, 40] },
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    const before = worldView(container);
    fireEvent.click(container.querySelector<HTMLElement>(".bear-node-p-mark")!);
    measure({ "ask:1:0": { w: 340, h: 200 } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    const expanded = worldView(container);
    expect(expanded.x).toBeLessThan(before.x);
    const askSlot = container.querySelector<HTMLElement>('[data-node-slot="ask:1:0"]')!;
    expect(askSlot.hasAttribute("data-overlay")).toBe(false);
    const askLeft = Number.parseFloat(askSlot.style.left);
    const askTop = Number.parseFloat(askSlot.style.top);
    expect(askLeft).toBe(60 + 640 + 64);
    expect(askTop).toBe(24 + 10);
    const cardLeft = 60 * expanded.scale + expanded.x;
    const cardRight = 700 * expanded.scale + expanded.x;
    const askScreenLeft = askLeft * expanded.scale + expanded.x;
    const askScreenRight = (askLeft + 340) * expanded.scale + expanded.x;
    expect(cardLeft).toBeGreaterThanOrEqual(24 - 0.5);
    expect(cardRight).toBeLessThanOrEqual(1200 - 24 + 0.5);
    expect(askScreenLeft).toBeGreaterThanOrEqual(24 - 0.5);
    expect(askScreenRight).toBeLessThanOrEqual(1200 - 24 + 0.5);
    fireEvent.click(container.querySelector<HTMLElement>(".bear-node-p-mark")!);
    expect(worldView(container).x).toBeCloseTo(before.x, 1);
    fireEvent.click(container.querySelector<HTMLElement>(".bear-node-p-mark")!);
    measure({ "ask:1:0": { w: 340, h: 200 } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 2, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 50, clientY: 10 });
    fireEvent.pointerUp(canvas, { pointerId: 2, clientX: 50, clientY: 10 });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    const panned = worldView(container);
    fireEvent.click(container.querySelector<HTMLElement>(".bear-node-p-mark")!);
    expect(worldView(container).x).toBeCloseTo(panned.x, 1);
  });

  it("852 宽展开浮在段落下面，画布不动，没有连线，下一节不被推下去", async () => {
    stubReducedMotion(true);
    const asks: ParagraphAsk[] = [
      { paragraph: 1, question: "第二段问", answer: "答", error: null, at: "t1" },
    ];
    const article = articleOf([1, 2], 2, { asks: asksByCard({ 1: asks }) });
    article.view = articleView(
      [cardEntry(1, { paragraphs: ["一", "二"] }), cardEntry(2, { paragraphs: ["甲"] })],
      2,
    );
    const { container } = renderCanvas(article);
    setCanvasViewport(container, 852, 600);
    measure(
      {
        "card:1": { w: 640, h: 300 },
        "card:2": { w: 640, h: 300 },
      },
      { "card:1": [10, 100] },
      { "card:1": [40, 60] },
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    const before = worldView(container);
    fireEvent.click(
      container.querySelector<HTMLElement>('[data-node-slot="card:1"] [data-para="1"] .bear-node-p-mark')!,
    );
    measure({ "ask:1:1": { w: 340, h: 200 } });
    const slot = container.querySelector<HTMLElement>('[data-node-slot="ask:1:1"]')!;
    expect(slot.hasAttribute("data-overlay")).toBe(true);
    expect(slot.style.left).toBe("320px");
    expect(slot.style.top).toBe("188px");
    expect(container.querySelector('.bear-canvas-edge[data-kind="ask"]')).toBeNull();
    expect(worldView(container)).toEqual(before);
    expect(container.querySelector<HTMLElement>('[data-node-slot="card:2"]')?.style.top).toBe("388px");
  });

  it("最后一段、只有一段的卡浮层位置都对", async () => {
    stubReducedMotion(true);
    const asks: ParagraphAsk[] = [
      { paragraph: 0, question: "只有一段", answer: "答", error: null, at: "t1" },
    ];
    const article = articleOf([1], 1, {
      asks: asksByCard({ 1: asks }),
      layout: {
        opening: [],
        notes: [question("u1", 1)],
        failure: null,
        ending: null,
      },
    });
    article.view = articleView([cardEntry(1, { paragraphs: ["只有一段"] })], 1);
    const { container } = renderCanvas(article);
    setCanvasViewport(container, 852, 600);
    measure(
      { "card:1": { w: 640, h: 200 } },
      { "card:1": [50] },
      { "card:1": [40] },
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    fireEvent.click(container.querySelector<HTMLElement>(".bear-node-p-mark")!);
    measure({ "ask:1:0": { w: 340, h: 100 } });
    const askSlot = container.querySelector<HTMLElement>('[data-node-slot="ask:1:0"]')!;
    expect(askSlot.style.left).toBe("320px");
    expect(askSlot.style.top).toBe("118px");
    fireEvent.click(container.querySelector<HTMLElement>(".bear-node-h-mark")!);
    measure({ "q:u1": { w: 340, h: 100 } });
    const qSlot = container.querySelector<HTMLElement>('[data-node-slot="q:u1"]')!;
    expect(qSlot.style.left).toBe("320px");
    expect(qSlot.style.top).toBe("74px");
  });

  it("新发出提问自动展开那一处，重新打开是收着的", async () => {
    stubReducedMotion(true);
    const article = articleOf([1], 1);
    const view = renderCanvas(article);
    setCanvasViewport(view.container, 1200, 600);
    measure({ "card:1": { w: 640, h: 300 } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    const next: ArticleState = {
      ...article,
      layout: {
        opening: [],
        notes: [question("u1", 1, "这里没懂", "")],
        failure: null,
        ending: null,
      },
    };
    view.rerender(
      <>
        <BarProbe />
        <CanvasView article={next} renderMessage={() => null} />
      </>,
    );
    expect(view.container.querySelector('[data-node-slot="q:u1"]')).not.toBeNull();
    view.unmount();
    const reopened = renderCanvas(next);
    expect(reopened.container.querySelector('[data-node-slot="q:u1"]')).toBeNull();
    expect(reopened.container.querySelector(".bear-node-h-mark")?.textContent).toBe(
      canvasStrings.asked(1),
    );
  });

  it("自动展开后按 Esc 收起，回答写好仍收着，同一段再问一句一样的又展开", () => {
    const article = articleOf([1], 1);
    const view = renderCanvas(article);
    const canvas = view.container.querySelector<HTMLElement>(".bear-canvas")!;
    const rerender = (next: ArticleState): void => {
      view.rerender(
        <>
          <BarProbe />
          <CanvasView article={next} renderMessage={() => null} />
        </>,
      );
    };
    const withAsks = (asks: ParagraphAsk[]): ArticleState => ({
      ...article,
      asks: asksByCard({ 1: asks }),
    });
    rerender(withAsks([{ paragraph: 0, question: "为什么", answer: null, error: null, at: "t1" }]));
    expect(view.container.querySelector('[data-node-slot="ask:1:0"]')).not.toBeNull();
    expect(view.container.querySelector(".bear-node-p-mark")?.textContent).toBe(
      canvasStrings.asked(1),
    );
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(view.container.querySelector('[data-node-slot="ask:1:0"]')).toBeNull();
    rerender(withAsks([{ paragraph: 0, question: "为什么", answer: "因为", error: null, at: "t2" }]));
    expect(view.container.querySelector('[data-node-slot="ask:1:0"]')).toBeNull();
    expect(view.container.querySelector(".bear-node-p-mark")?.textContent).toBe(
      canvasStrings.asked(1),
    );
    rerender(
      withAsks([
        { paragraph: 0, question: "为什么", answer: "因为", error: null, at: "t2" },
        { paragraph: 0, question: "为什么", answer: null, error: null, at: "t3" },
      ]),
    );
    expect(view.container.querySelector('[data-node-slot="ask:1:0"]')).not.toBeNull();
    expect(view.container.querySelector(".bear-node-p-mark")?.textContent).toBe(
      canvasStrings.asked(2),
    );
  });

  it("贴这一节的提问回答写好也不弹开，再来一条才自动展开", () => {
    const article = articleOf([1], 1);
    const view = renderCanvas(article);
    const canvas = view.container.querySelector<HTMLElement>(".bear-canvas")!;
    const rerender = (notes: ArticleState["layout"]["notes"]): void => {
      const next: ArticleState = {
        ...article,
        layout: { opening: [], notes, failure: null, ending: null },
      };
      view.rerender(
        <>
          <BarProbe />
          <CanvasView article={next} renderMessage={() => null} />
        </>,
      );
    };
    rerender([question("u1", 1, "这里没懂", "")]);
    expect(view.container.querySelector('[data-node-slot="q:u1"]')).not.toBeNull();
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(view.container.querySelector('[data-node-slot="q:u1"]')).toBeNull();
    rerender([question("u1", 1, "这里没懂", "答了")]);
    expect(view.container.querySelector('[data-node-slot="q:u1"]')).toBeNull();
    expect(view.container.querySelector(".bear-node-h-mark")?.textContent).toBe(
      canvasStrings.asked(1),
    );
    rerender([question("u1", 1, "这里没懂", "答了"), question("u2", 1, "再问一条", "")]);
    expect(view.container.querySelector('[data-node-slot="q:u1"]')).not.toBeNull();
    expect(view.container.querySelector('[data-node-slot="q:u2"]')).not.toBeNull();
    expect(view.container.querySelector(".bear-node-h-mark")?.textContent).toBe(
      canvasStrings.asked(2),
    );
  });

  it("画布宽 1212 自动展开左右挪到都看得全、上下不变，Esc 后还原；852 不动", async () => {
    stubReducedMotion(true);
    const article = articleOf([1], 1);
    const view = renderCanvas(article);
    setCanvasViewport(view.container, 1212, 600);
    measure({ "card:1": { w: 640, h: 300 } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    const before = worldView(view.container);
    const next: ArticleState = {
      ...article,
      layout: {
        opening: [],
        notes: [question("u1", 1, "这里没懂", "")],
        failure: null,
        ending: null,
      },
    };
    view.rerender(
      <>
        <BarProbe />
        <CanvasView article={next} renderMessage={() => null} />
      </>,
    );
    expect(view.container.querySelector('[data-node-slot="q:u1"]')).not.toBeNull();
    measure({ "q:u1": { w: 340, h: 200 } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    const expanded = worldView(view.container);
    expect(expanded.x).toBeLessThan(before.x);
    expect(expanded.y).toBeCloseTo(before.y, 1);
    const askSlot = view.container.querySelector<HTMLElement>('[data-node-slot="q:u1"]')!;
    const askLeft = Number.parseFloat(askSlot.style.left);
    const cardLeft = 60 * expanded.scale + expanded.x;
    const askRight = (askLeft + 340) * expanded.scale + expanded.x;
    expect(cardLeft).toBeGreaterThanOrEqual(24 - 0.5);
    expect(askRight).toBeLessThanOrEqual(1212 - 24 + 0.5);
    fireEvent.keyDown(view.container.querySelector<HTMLElement>(".bear-canvas")!, {
      key: "Escape",
    });
    expect(worldView(view.container).x).toBeCloseTo(before.x, 1);
    expect(worldView(view.container).y).toBeCloseTo(before.y, 1);
    view.unmount();

    const narrowArticle = articleOf([1], 1);
    const narrow = renderCanvas(narrowArticle);
    setCanvasViewport(narrow.container, 852, 600);
    measure(
      { "card:1": { w: 640, h: 300 } },
      { "card:1": [10] },
      { "card:1": [20] },
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    const narrowBefore = worldView(narrow.container);
    const narrowNext: ArticleState = {
      ...narrowArticle,
      layout: {
        opening: [],
        notes: [question("u1", 1, "这里没懂", "")],
        failure: null,
        ending: null,
      },
    };
    narrow.rerender(
      <>
        <BarProbe />
        <CanvasView article={narrowNext} renderMessage={() => null} />
      </>,
    );
    measure({ "q:u1": { w: 340, h: 200 } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(
      narrow.container.querySelector<HTMLElement>('[data-node-slot="q:u1"]')?.hasAttribute("data-overlay"),
    ).toBe(true);
    expect(worldView(narrow.container)).toEqual(narrowBefore);
  });

  it("目录里点收着的提问先展开再过去", async () => {
    stubReducedMotion(true);
    const ask: ParagraphAsk = { paragraph: 0, question: "为什么", answer: "因为", error: null, at: "t" };
    const article = articleOf([1], 1, { asks: asksByCard({ 1: [ask] }) });
    const { container } = renderCanvas(article);
    setCanvasViewport(container, 1200, 600);
    measure({ "card:1": { w: 640, h: 300 } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    const before = worldView(container);
    openOutline();
    const kid = container.querySelector<HTMLElement>(".bear-canvas-ol-kid")!;
    expect(kid.textContent).toContain("为什么");
    fireEvent.click(kid);
    expect(container.querySelector('[data-node-slot="ask:1:0"]')).not.toBeNull();
    measure({ "ask:1:0": { w: 340, h: 200 } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(
      container.querySelector('[data-node-slot="ask:1:0"] .bear-node')?.hasAttribute("data-selected"),
    ).toBe(true);
    expect(worldView(container)).not.toEqual(before);
    expect(container.querySelector(".bear-canvas-outline")).toBeNull();
  });

  it("看全部只算画出来的节点，不为收着的提问留地方", async () => {
    stubReducedMotion(true);
    const ask: ParagraphAsk = { paragraph: 0, question: "为什么", answer: "因为", error: null, at: "t" };
    const article = articleOf([1, 2], 2, { asks: asksByCard({ 1: [ask] }) });
    const { container } = renderCanvas(article);
    setCanvasViewport(container, 1200, 800);
    measure({
      "card:1": { w: 640, h: 300 },
      "card:2": { w: 640, h: 300 },
      "ask:1:0": { w: 340, h: 2000 },
    });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.fitAll }));
    const fitted = worldView(container);
    expect(fitted.scale).toBeCloseTo(1, 2);
    expect(fitted.x).toBeCloseTo(220, 1);
    expect(fitted.y).toBeCloseTo(16, 1);
  });

  it("查看模式收起展开的提问，动过的提问照旧在；关掉后小标记回来", () => {
    stubReducedMotion(true);
    h.state = {
      ...emptyCanvasState(),
      colors: { "q:u1": "2" },
    };
    const ask: ParagraphAsk = { paragraph: 0, question: "为什么", answer: "因为", error: null, at: "t" };
    const article = articleOf([1], 1, {
      asks: asksByCard({ 1: [ask] }),
      layout: {
        opening: [],
        notes: [question("u1", 1), question("u2", 1)],
        failure: null,
        ending: null,
      },
    });
    const { container } = renderCanvas(article);
    expect(container.querySelector('[data-node-slot="q:u1"]')).not.toBeNull();
    expect(container.querySelector('[data-node-slot="q:u2"]')).toBeNull();
    fireEvent.click(container.querySelector<HTMLElement>(".bear-node-p-mark")!);
    expect(container.querySelector('[data-node-slot="ask:1:0"]')).not.toBeNull();
    fireEvent.keyDown(window, { key: "l", metaKey: true });
    expect(container.querySelector<HTMLElement>(".bear-canvas")?.hasAttribute("data-view-only")).toBe(true);
    expect(container.querySelector('[data-node-slot="ask:1:0"]')).toBeNull();
    expect(container.querySelector('[data-node-slot="q:u1"]')).not.toBeNull();
    expect(container.querySelector('[data-node-slot="q:u2"]')).toBeNull();
    expect(container.querySelector(".bear-node-p-acts")).not.toBeNull();
    expect(container.querySelector(".bear-node-h-mark")).not.toBeNull();
    fireEvent.keyDown(window, { key: "l", metaKey: true });
    expect(container.querySelector('[data-node-slot="ask:1:0"]')).toBeNull();
    fireEvent.click(container.querySelector<HTMLElement>(".bear-node-p-mark")!);
    expect(container.querySelector('[data-node-slot="ask:1:0"]')).not.toBeNull();
  });

  it("没有任何提问的课和现在一样：没有小标记也没有提问节点", () => {
    const article = articleOf([1, 2], 2);
    const { container } = renderCanvas(article);
    measure({ "card:1": { w: 640, h: 300 }, "card:2": { w: 640, h: 300 } });
    expect(container.querySelector(".bear-node-p-mark")).toBeNull();
    expect(container.querySelector(".bear-node-h-mark")).toBeNull();
    expect(container.querySelector('[data-node-slot^="ask:"]')).toBeNull();
    expect(container.querySelector('[data-node-slot^="q:"]')).toBeNull();
    expect(container.querySelector<HTMLElement>('[data-node-slot="card:2"]')?.style.top).toBe("388px");
  });
});

describe("CanvasView 回答时按 Esc 撤回 (#647)", () => {
  let published: ReturnType<typeof publishComposerNote> | null = null;

  afterEach(() => {
    if (published !== null) {
      const note = published;
      act(() => {
        clearComposerNote(note);
      });
      published = null;
    }
  });

  function publishCanvasNote(): void {
    published = publishComposerNote("贴在第 1 节旁", false);
  }

  function sceneView(article: ArticleState, props: Partial<ComposerProps>) {
    return (
      <div className="bear-column">
        <CanvasView article={article} renderMessage={() => null} />
        <Composer {...composerProps(props)} />
      </div>
    );
  }

  function askArticle(): ArticleState {
    const ask: ParagraphAsk = { paragraph: 0, question: "为什么", answer: "因为", error: null, at: "t" };
    return articleOf([1], 1, { asks: asksByCard({ 1: [ask] }) });
  }

  it("用户点开的提问小卡挡第一下 Esc，它关掉后第二下才撤回", () => {
    publishCanvasNote();
    const onRetract = vi.fn(() => null);
    const { container } = render(sceneView(askArticle(), { streaming: true, onRetract }));
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    expect(canvas.hasAttribute("data-asks-open")).toBe(false);
    fireEvent.click(container.querySelector<HTMLElement>(".bear-node-p-mark")!);
    expect(canvas.getAttribute("data-asks-open")).toBe("user");
    expect(container.querySelector('[data-node-slot="ask:1:0"]')).not.toBeNull();
    canvas.focus();
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(onRetract).not.toHaveBeenCalled();
    expect(container.querySelector('[data-node-slot="ask:1:0"]')).toBeNull();
    expect(canvas.hasAttribute("data-asks-open")).toBe(false);
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(onRetract).toHaveBeenCalledTimes(1);
  });

  it("开着选中文字的浮条时第一下 Esc 先关浮条，第二下才撤回", async () => {
    publishCanvasNote();
    const onRetract = vi.fn(() => null);
    const { container } = render(sceneView(articleOf([1], 1), { streaming: true, onRetract }));
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const paragraph = container.querySelector<HTMLElement>('.bear-node[data-kind="card"] [data-para="0"]')!;
    window.getSelection()!.selectAllChildren(paragraph);
    fireEvent.mouseUp(paragraph);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(container.querySelector(".bear-canvas-sel-tool")).not.toBeNull();
    canvas.focus();
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(container.querySelector(".bear-canvas-sel-tool")).toBeNull();
    expect(onRetract).not.toHaveBeenCalled();
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(onRetract).toHaveBeenCalledTimes(1);
  });

  it("新发出的提问自动展开为 auto，第一下 Esc 就撤回", () => {
    publishCanvasNote();
    const onRetract = vi.fn(() => null);
    const base = articleOf([1], 1);
    const scene = render(sceneView(base, { streaming: true, onRetract }));
    const canvas = scene.container.querySelector<HTMLElement>(".bear-canvas")!;
    const next: ArticleState = {
      ...base,
      asks: asksByCard({
        1: [{ paragraph: 0, question: "为什么", answer: null, error: null, at: "t1" }],
      }),
    };
    scene.rerender(sceneView(next, { streaming: true, onRetract }));
    expect(canvas.getAttribute("data-asks-open")).toBe("auto");
    expect(scene.container.querySelector('[data-node-slot="ask:1:0"]')).not.toBeNull();
    canvas.focus();
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(onRetract).toHaveBeenCalledTimes(1);
  });

  it("焦点在段落的提问框里时按 Esc 不撤回", () => {
    publishCanvasNote();
    const onRetract = vi.fn(() => null);
    const base = articleOf([1], 1);
    const scene = render(sceneView(base, { streaming: true, onRetract }));
    const next: ArticleState = {
      ...base,
      asks: asksByCard({
        1: [{ paragraph: 0, question: "为什么", answer: null, error: null, at: "t1" }],
      }),
    };
    scene.rerender(sceneView(next, { streaming: true, onRetract }));
    const area = scene.container.querySelector<HTMLTextAreaElement>(
      '[data-node-slot="ask:1:0"] textarea',
    )!;
    area.focus();
    fireEvent.keyDown(area, { key: "Escape" });
    expect(onRetract).not.toHaveBeenCalled();
  });
});

describe("CanvasView 会话键先看会话编号 (#647)", () => {
  it("同一会话编号下消息编号换新时键不变；没有编号时按第一条消息编号", () => {
    const storeKey = (): string | null =>
      (h.storeArgs as { sessionKey: string | null } | null)?.sessionKey ?? null;
    const askView = (messages: ChatMessage[], sessionId: string | null) => (
      <AskContext.Provider value={{ messages, answer: vi.fn(), send: vi.fn(), sessionId }}>
        <CanvasView article={articleOf([1], 1)} renderMessage={() => null} />
      </AskContext.Provider>
    );
    const first = messagesOf(cardView(1));
    const { rerender } = render(askView(first, "S1"));
    expect(storeKey()).toBe("S1");
    rerender(askView(first.map((message) => ({ ...message, id: "a1-rebuilt" })), "S1"));
    expect(storeKey()).toBe("S1");
    rerender(askView(first, null));
    expect(storeKey()).toBe(first[0]?.id ?? null);
    rerender(askView(first.map((message) => ({ ...message, id: "a1-next" })), null));
    expect(storeKey()).toBe("a1-next");
  });
});

describe("CanvasView 出错提示与提问卡 (#658)", () => {
  function failureScene(
    messages: ChatMessage[],
    layout: ArticleLayout,
    props: Partial<ComposerProps> = {},
  ) {
    const article = articleOf([1], 1, { layout });
    return (
      <AskContext.Provider value={{ messages, answer: vi.fn(), send: vi.fn() }}>
        <div className="bear-column">
          <CanvasView article={article} renderMessage={() => null} />
          <Composer {...composerProps(props)} />
        </div>
      </AskContext.Provider>
    );
  }

  function questionMessages(errorMessage: string, extra: Partial<ChatMessage> = {}) {
    const failure: ChatMessage = {
      id: "a9",
      role: "assistant",
      markdown: "",
      streaming: false,
      toolCalls: [],
      errorMessage,
      ...extra,
    };
    const messages: ChatMessage[] = [
      ...messagesOf(cardView(1)),
      { id: "u1", role: "user", markdown: "为什么要分层？", streaming: false, toolCalls: [] },
      failure,
    ];
    return { messages, layout: articleLayout(messages, articleStrings.nextPrompt) };
  }

  it("提问失败：全画布只有一条提示，写「…」没答出来加摘要，提问卡写「还没有回答」，左下角没有旧的框", async () => {
    const { messages, layout } = questionMessages("fetch failed");
    const { container } = render(failureScene(messages, layout));
    expect(await screen.findByText("「为什么要分层？」没答出来：和模型的连接断了")).toBeTruthy();
    expect(container.querySelectorAll(".bear-canvas-notice")).toHaveLength(1);
    expect(container.querySelector(".bear-canvas-failure")).toBeNull();
    fireEvent.click(container.querySelector<HTMLButtonElement>(".bear-node-h-mark")!);
    expect(container.querySelector(".bear-article-note-wait")?.textContent).toBe("还没有回答");
  });

  it("自动重试中：提问卡仍写「在回答…」", async () => {
    const { messages, layout } = questionMessages("terminated", {
      retry: { attempt: 1, maxAttempts: 3 },
    });
    const { container } = render(failureScene(messages, layout));
    fireEvent.click(container.querySelector<HTMLButtonElement>(".bear-node-h-mark")!);
    expect(container.querySelector(".bear-article-note-wait")?.textContent).toBe("在回答…");
    expect(await screen.findByText(strings.chat.retrying(1, 3))).toBeTruthy();
  });
});
