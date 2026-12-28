import { Profiler, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import { articleView, type ArticleCard } from "../../core/lesson-article/cards.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import { AskContext, type AskScopeValue } from "../../core/chat/ask-context.js";
import { contextUsageView } from "../../core/chat/context-usage.js";
import { useCanvasBar } from "../../core/lesson-canvas/canvas-bar.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { strings } from "../../core/strings.js";
import { SAMPLE_PANELS } from "../../test-fixtures/panel-samples.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";
import type { ShellProps, ToolDescriptor } from "../contract.js";
import { CanvasView } from "./canvas-view.js";
import { NavSectionContext, type NavSection } from "./nav-section.js";
import { Shell } from "./shell.js";

vi.mock("../../core/lesson-article/request.js", () => ({
  requestLessonCall: () => new Promise(() => undefined),
}));

if (typeof Element.prototype.animate !== "function") {
  Element.prototype.animate = vi.fn(() => ({
    cancel: vi.fn(),
    finish: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    finished: Promise.resolve(),
  })) as unknown as Element["animate"];
  Element.prototype.getAnimations = vi.fn(() => []) as unknown as Element["getAnimations"];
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
    const entries = this.targets.map((target) => {
      const element = target as HTMLElement;
      return {
        target,
        contentRect: {
          width: element.clientWidth,
          height: element.clientHeight,
        },
      } as unknown as ResizeObserverEntry;
    });
    this.callback(entries, this as unknown as ResizeObserver);
  }
}

const TOOLS: ToolDescriptor[] = [
  { id: "progress", name: strings.tools.progress, shortcut: "1" },
  { id: "reading", name: strings.tools.reading, shortcut: "2" },
  { id: "cards", name: strings.tools.cards, shortcut: "3" },
  { id: "calendar", name: strings.tools.calendar, shortcut: "4" },
  { id: "skills", name: strings.tools.skills, shortcut: "5" },
];

const widthState = { bar: 1100 };

function stubReducedMotion(): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

function cardView(n: number, total?: number): LessonCardView {
  return {
    n,
    title: `第 ${n} 张的标题`,
    covers: [],
    paragraphs: [`第 ${n} 段的正文`],
    terms: [],
    ...(total === undefined ? {} : { total }),
  };
}

function cardEntry(n: number, total?: number): ArticleCard {
  return {
    toolCallId: `t${n}`,
    messageId: "a1",
    status: "success",
    card: cardView(n, total),
  };
}

function articleOf(
  ns: number[],
  current: number,
  options: { total?: number; overrides?: Partial<ArticleState> } = {},
): ArticleState {
  const cards = ns.map((n) => cardEntry(n, options.total));
  return {
    view: articleView(cards, current),
    layout: { opening: [], notes: [], failure: null, ending: null },
    writing: false,
    checks: {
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
    },
    asks: { notesOf: vi.fn(() => []), ask: vi.fn(), busy: vi.fn(() => false) },
    reviews: {
      stateOf: (entry) =>
        entry.card.review === undefined ? { status: "none" } : { status: "done", review: entry.card.review },
      dismissed: () => false,
      dismiss: vi.fn(),
      fix: vi.fn(),
      fixedCount: () => 0,
    },
    stack: { panes: [], open: vi.fn(), close: vi.fn(), closeAll: vi.fn(), activeLinks: new Set() },
    next: vi.fn(),
    show: vi.fn(),
    focusN: null,
    focus: vi.fn(),
    ...options.overrides,
  };
}

function askMessage(): ChatMessage {
  return {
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
        ask: { question: "要收课写库吗？", options: [{ label: "全部写入" }, { label: "这次不写" }] },
      },
    ],
  };
}

function baseProps(overrides: Partial<ShellProps> = {}): ShellProps {
  return {
    children: null,
    tabs: null,
    sessionTitle: "离散数学",
    control: null,
    contextUsage: contextUsageView({ tokens: 52_000, contextWindow: 128_000, percent: 40.6 }, false, vi.fn()),
    skins: [{ id: "bear", name: "Bear" }],
    activeSkin: "bear",
    onSelectSkin: vi.fn(),
    bodyFont: "hei",
    onBodyFont: vi.fn(),
    bodyScale: 1,
    onBodyScale: vi.fn(),
    skinOptions: {},
    onSkinOption: vi.fn(),
    onWindowBackground: vi.fn(),
    models: SAMPLE_MODELS,
    currentModel: SAMPLE_MODELS[0] ?? null,
    onSelectModel: vi.fn(),
    thinkingLevel: "medium",
    thinkingLevels: ["low", "medium", "high"],
    onSelectThinking: vi.fn(),
    onNewSession: vi.fn(),
    onOpenSessions: vi.fn(),
    sessions: {
      open: false,
      onOpenChange: vi.fn(),
      status: "ready",
      groups: [],
      onPick: vi.fn(),
      onNew: vi.fn(),
    },
    agentStatus: "ready",
    notices: [],
    onDismissNotice: vi.fn(),
    tools: TOOLS,
    activeTool: null,
    onOpenTool: vi.fn(),
    focusMode: false,
    onToggleFocus: vi.fn(),
    onPrompt: vi.fn(),
    panels: SAMPLE_PANELS,
    planbook: null,
    chatOpen: false,
    onToggleChat: vi.fn(),
    ...overrides,
  };
}

function Scene({
  article,
  showCanvas = true,
  section = "all",
  focusMode = false,
  ask = null,
  contextUsage,
  hideContext = false,
}: {
  article: ArticleState;
  showCanvas?: boolean;
  section?: NavSection;
  focusMode?: boolean;
  ask?: AskScopeValue | null;
  contextUsage?: ShellProps["contextUsage"];
  hideContext?: boolean;
}): ReactNode {
  const shellProps = baseProps({
    focusMode,
    hideContext,
    ...(contextUsage === undefined ? {} : { contextUsage }),
    children: (
      <div className="bear-column">
        {showCanvas && <CanvasView article={article} renderMessage={() => null} />}
      </div>
    ),
  });
  return (
    <NavSectionContext.Provider value={section}>
      <AskContext.Provider value={ask}>
        <Shell {...shellProps} />
      </AskContext.Provider>
    </NavSectionContext.Provider>
  );
}

function barOf(container: HTMLElement): HTMLElement {
  const bar = container.querySelector<HTMLElement>(".bear-bar");
  if (bar === null) throw new Error("no title bar");
  return bar;
}

function viewOf(container: HTMLElement): { x: number; y: number; scale: number } {
  const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
  const match = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([-\d.]+)\)/.exec(world.style.transform);
  if (match === null) throw new Error(`bad transform: ${world.style.transform}`);
  return { x: Number(match[1]), y: Number(match[2]), scale: Number(match[3]) };
}

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

beforeEach(() => {
  widthState.bar = 1100;
  FakeResizeObserver.instances = [];
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  stubReducedMotion();
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains("bear-bar")) return widthState.bar;
    if (this.classList.contains("bear-canvas")) return 1200;
    return 0;
  });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("bear-canvas") ? 600 : 0;
  });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("bear-node") ? 640 : 0;
  });
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("bear-node") ? 300 : 0;
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("上课画布标题栏", () => {
  it("标题栏里有目录、生成下一节和缩放，画布里没有工具条和目录按钮", async () => {
    const article = articleOf([1, 2], 2, { total: 5 });
    const { container } = render(<Scene article={article} />);
    await settle();
    expect(container.querySelector(".bear-canvas .bear-canvas-tools")).toBeNull();
    expect(container.querySelector(".bear-canvas .bear-canvas-ol-btn")).toBeNull();
    const bar = barOf(container);
    const directory = within(bar).getByRole("button", { name: canvasStrings.showOutline });
    expect(directory.textContent).toBe(`${canvasStrings.outline} 2 / 5 ›`);
    expect(directory.getAttribute("aria-expanded")).toBe("false");
    expect(within(bar).getByRole("button", { name: canvasStrings.generate })).toBeTruthy();
    expect(within(bar).getByRole("button", { name: canvasStrings.zoomOut })).toBeTruthy();
    expect(within(bar).getByRole("button", { name: canvasStrings.zoomIn })).toBeTruthy();
    expect(within(bar).getByRole("button", { name: canvasStrings.fitAll })).toBeTruthy();
  });

  it("点标题栏的目录按钮能开也能关，打开的目录里没有生成下一节", async () => {
    const article = articleOf([1, 2], 2, { total: 5 });
    const { container } = render(<Scene article={article} />);
    const bar = barOf(container);
    const directory = within(bar).getByRole("button", { name: canvasStrings.showOutline });
    await userEvent.click(directory);
    const outline = container.querySelector<HTMLElement>(".bear-canvas-outline")!;
    expect(outline).not.toBeNull();
    expect(within(bar).getByRole("button", { name: canvasStrings.showOutline }).getAttribute("aria-expanded")).toBe("true");
    expect(within(outline).queryByRole("button", { name: canvasStrings.generate })).toBeNull();
    expect(within(outline).queryByRole("button", { name: canvasStrings.writing })).toBeNull();
    expect(outline.textContent).toContain(canvasStrings.left(3));
    await userEvent.click(within(bar).getByRole("button", { name: canvasStrings.showOutline }));
    expect(container.querySelector(".bear-canvas-outline")).toBeNull();
    expect(within(bar).getByRole("button", { name: canvasStrings.showOutline }).getAttribute("aria-expanded")).toBe("false");
  });

  it("点生成下一节调一次 article.next", async () => {
    const article = articleOf([1, 2], 2);
    const { container } = render(<Scene article={article} />);
    const next = article.next as ReturnType<typeof vi.fn>;
    await userEvent.click(within(barOf(container)).getByRole("button", { name: canvasStrings.generate }));
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("标题栏的放大缩小改变画布，看全部让所有卡都在画布里", async () => {
    const article = articleOf([1, 2], 2);
    const { container } = render(<Scene article={article} />);
    await settle();
    const bar = barOf(container);
    await userEvent.click(within(bar).getByRole("button", { name: canvasStrings.zoomIn }));
    await settle();
    expect(viewOf(container).scale).toBeCloseTo(1.2);
    await userEvent.click(within(bar).getByRole("button", { name: canvasStrings.zoomOut }));
    await settle();
    expect(viewOf(container).scale).toBeCloseTo(1);
    await userEvent.click(within(bar).getByRole("button", { name: canvasStrings.zoomIn }));
    await settle();
    await userEvent.click(within(bar).getByRole("button", { name: canvasStrings.fitAll }));
    await settle();
    const view = viewOf(container);
    const slots = [...container.querySelectorAll<HTMLElement>(".bear-canvas-slot")];
    expect(slots).toHaveLength(2);
    for (const slot of slots) {
      const left = Number.parseFloat(slot.style.left);
      const top = Number.parseFloat(slot.style.top);
      const width = Number.parseFloat(slot.style.width);
      expect(left * view.scale + view.x).toBeGreaterThanOrEqual(0);
      expect((left + width) * view.scale + view.x).toBeLessThanOrEqual(1200);
      expect(top * view.scale + view.y).toBeGreaterThanOrEqual(0);
      expect((top + 300) * view.scale + view.y).toBeLessThanOrEqual(600);
    }
  });

  it("写、等你点头、回答且下课时生成按钮的文字和禁用和原来一致", () => {
    const writing = render(<Scene article={articleOf([1], 1, { overrides: { writing: true } })} />);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: canvasStrings.writing }).disabled).toBe(true);
    writing.unmount();

    const waiting = render(
      <Scene
        article={articleOf([1], 1)}
        ask={{ messages: [askMessage()], answer: vi.fn(), send: vi.fn(), streaming: false }}
      />,
    );
    expect(screen.getByRole<HTMLButtonElement>("button", { name: canvasStrings.generate }).disabled).toBe(true);
    waiting.unmount();

    const ending: ChatMessage = { id: "u9", role: "user", markdown: "下课了", streaming: false, toolCalls: [] };
    const answering = render(
      <Scene
        article={articleOf([1], 1, {
          overrides: { layout: { opening: [], notes: [], failure: null, ending } },
        })}
        ask={{ messages: [], answer: vi.fn(), send: vi.fn(), streaming: true }}
      />,
    );
    expect(screen.getByRole<HTMLButtonElement>("button", { name: canvasStrings.generate }).disabled).toBe(true);
    answering.unmount();

    render(<Scene article={articleOf([1], 1)} />);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: canvasStrings.generate }).disabled).toBe(false);
  });

  it("问不了时生成下一节点不了不发，恢复后能点", async () => {
    const blocked = articleOf([1], 1, { overrides: { canAsk: false } });
    const { container, rerender } = render(<Scene article={blocked} />);
    const button = () => within(barOf(container)).getByRole<HTMLButtonElement>("button", { name: canvasStrings.generate });
    expect(button().disabled).toBe(true);
    await userEvent.click(button());
    expect(blocked.next).not.toHaveBeenCalled();
    const ready = articleOf([1], 1, { overrides: { canAsk: true } });
    rerender(<Scene article={ready} />);
    await settle();
    expect(button().disabled).toBe(false);
    await userEvent.click(button());
    expect(ready.next).toHaveBeenCalledTimes(1);
  });

  it("不知道一共几节时目录写目录 1", async () => {
    const article = articleOf([1], 1);
    const { container } = render(<Scene article={article} />);
    const directory = within(barOf(container)).getByRole("button", { name: canvasStrings.showOutline });
    expect(directory.textContent).toBe(`${canvasStrings.outline} 1`);
  });

  it("专注模式下目录、生成和缩放仍要有", async () => {
    const article = articleOf([1, 2], 2);
    const { container } = render(<Scene article={article} focusMode />);
    const bar = barOf(container);
    expect(within(bar).getByRole("button", { name: canvasStrings.showOutline })).toBeTruthy();
    expect(within(bar).getByRole("button", { name: canvasStrings.generate })).toBeTruthy();
    expect(within(bar).getByRole("button", { name: canvasStrings.zoomIn })).toBeTruthy();
    expect(within(bar).getByRole("button", { name: canvasStrings.zoomOut })).toBeTruthy();
  });
});

describe("标题栏宽窄", () => {
  it("宽 1100 时缩放和上下文在栏里，菜单里没有", async () => {
    const article = articleOf([1], 1);
    const contextUsage = contextUsageView({ tokens: 52_000, contextWindow: 128_000, percent: 40.6 }, false, vi.fn());
    const { container } = render(<Scene article={article} contextUsage={contextUsage} />);
    const bar = barOf(container);
    expect(within(bar).getByRole("button", { name: canvasStrings.zoomIn })).toBeTruthy();
    expect(within(bar).getByRole("button", { name: contextUsage.label })).toBeTruthy();
    await userEvent.click(within(bar).getByRole("button", { name: "⋯" }));
    await screen.findByRole("menuitem", { name: new RegExp(strings.topBar.newSession) });
    expect(screen.queryByRole("menuitem", { name: canvasStrings.zoomIn })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: canvasStrings.zoomOut })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: new RegExp(canvasStrings.fitAllMenu) })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: new RegExp(contextUsage.label) })).toBeNull();
  });

  it("宽 800 时缩放和上下文收进菜单最上面，每一项都能用", async () => {
    widthState.bar = 800;
    const onCompact = vi.fn();
    const contextUsage = contextUsageView({ tokens: 52_000, contextWindow: 128_000, percent: 40.6 }, false, onCompact);
    const article = articleOf([1, 2], 2);
    const { container } = render(<Scene article={article} contextUsage={contextUsage} />);
    const bar = barOf(container);
    expect(within(bar).queryByRole("button", { name: canvasStrings.zoomIn })).toBeNull();
    expect(within(bar).queryByRole("button", { name: contextUsage.label })).toBeNull();
    expect(within(bar).getByRole("button", { name: canvasStrings.showOutline })).toBeTruthy();
    expect(within(bar).getByRole("button", { name: canvasStrings.generate })).toBeTruthy();

    await userEvent.click(within(bar).getByRole("button", { name: "⋯" }));
    const menuItems = await screen.findAllByRole("menuitem");
    expect(menuItems[0]?.textContent).toContain(canvasStrings.zoomIn);
    expect(menuItems[1]?.textContent).toContain(canvasStrings.zoomOut);
    expect(menuItems[2]?.textContent).toContain(`${canvasStrings.fitAllMenu} · 100%`);
    expect(menuItems[3]?.textContent).toContain(contextUsage.label);

    await userEvent.click(screen.getByRole("menuitem", { name: canvasStrings.zoomIn }));
    await settle();
    expect(viewOf(container).scale).toBeCloseTo(1.2);
    await userEvent.click(within(bar).getByRole("button", { name: "⋯" }));
    await screen.findByRole("menuitem", { name: canvasStrings.zoomOut });
    await userEvent.click(screen.getByRole("menuitem", { name: canvasStrings.zoomOut }));
    await settle();
    expect(viewOf(container).scale).toBeCloseTo(1);

    await userEvent.click(within(bar).getByRole("button", { name: "⋯" }));
    await screen.findByRole("menuitem", { name: canvasStrings.zoomIn });
    await userEvent.click(screen.getByRole("menuitem", { name: new RegExp(canvasStrings.fitAllMenu) }));
    await settle();
    expect(viewOf(container).scale).toBeLessThanOrEqual(1);

    await userEvent.click(within(bar).getByRole("button", { name: "⋯" }));
    const contextItem = await screen.findByRole("menuitem", { name: new RegExp(contextUsage.label) });
    await userEvent.click(contextItem);
    expect(await screen.findByText(contextUsage.detail)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: strings.chat.compactNow }));
    expect(onCompact).toHaveBeenCalledTimes(1);
  });

  it("隐藏上下文时栏里和菜单里都没有，别的按钮照旧", async () => {
    widthState.bar = 800;
    const contextUsage = contextUsageView({ tokens: 52_000, contextWindow: 128_000, percent: 40.6 }, false, vi.fn());
    const { container } = render(
      <Scene article={articleOf([1], 1)} contextUsage={contextUsage} hideContext />,
    );
    const bar = barOf(container);
    expect(within(bar).queryByRole("button", { name: /上下文/ })).toBeNull();
    await userEvent.click(within(bar).getByRole("button", { name: "⋯" }));
    await screen.findByRole("menuitem", { name: canvasStrings.zoomIn });
    expect(screen.queryByRole("menuitem", { name: /上下文/ })).toBeNull();
  });

  it("标题栏变窄再变宽，缩放和上下文跟着在栏里和菜单里换", async () => {
    const contextUsage = contextUsageView({ tokens: 52_000, contextWindow: 128_000, percent: 40.6 }, false, vi.fn());
    const { container } = render(<Scene article={articleOf([1], 1)} contextUsage={contextUsage} />);
    const bar = barOf(container);
    expect(within(bar).getByRole("button", { name: canvasStrings.zoomIn })).toBeTruthy();
    const resize = (width: number): void => {
      widthState.bar = width;
      act(() => {
        for (const observer of FakeResizeObserver.instances) {
          if (observer.targets.includes(bar)) observer.fire();
        }
      });
    };
    resize(800);
    expect(within(bar).queryByRole("button", { name: canvasStrings.zoomIn })).toBeNull();
    expect(within(bar).queryByRole("button", { name: contextUsage.label })).toBeNull();
    resize(1100);
    expect(within(bar).getByRole("button", { name: canvasStrings.zoomIn })).toBeTruthy();
    expect(within(bar).getByRole("button", { name: contextUsage.label })).toBeTruthy();
  });

  it("换到对话式、总控、画布页时没有这些，回到上课画布又有这节课的数字", async () => {
    const article = articleOf([1, 2], 2, { total: 5 });
    const { container, rerender } = render(<Scene article={article} />);
    expect(within(barOf(container)).getByRole("button", { name: canvasStrings.showOutline }).textContent).toBe(
      `${canvasStrings.outline} 2 / 5 ›`,
    );

    rerender(<Scene article={article} showCanvas={false} />);
    expect(screen.queryByRole("button", { name: canvasStrings.showOutline })).toBeNull();
    expect(screen.queryByRole("button", { name: canvasStrings.generate })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "⋯" }));
    await screen.findByRole("menuitem", { name: new RegExp(strings.topBar.newSession) });
    expect(screen.queryByRole("menuitem", { name: canvasStrings.zoomIn })).toBeNull();
    await userEvent.keyboard("{Escape}");

    rerender(<Scene article={article} section="today" />);
    expect(screen.queryByRole("button", { name: canvasStrings.showOutline })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "⋯" }));
    await screen.findByRole("menuitem", { name: new RegExp(strings.topBar.newSession) });
    expect(screen.queryByRole("menuitem", { name: canvasStrings.zoomIn })).toBeNull();
    await userEvent.keyboard("{Escape}");

    rerender(<Scene article={article} section="canvas" />);
    expect(screen.queryByRole("button", { name: canvasStrings.showOutline })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "⋯" }));
    await screen.findByRole("menuitem", { name: new RegExp(strings.topBar.newSession) });
    expect(screen.queryByRole("menuitem", { name: canvasStrings.zoomIn })).toBeNull();
    await userEvent.keyboard("{Escape}");

    rerender(<Scene article={articleOf([1, 2, 3], 3, { total: 7 })} />);
    expect(within(barOf(container)).getByRole("button", { name: canvasStrings.showOutline }).textContent).toBe(
      `${canvasStrings.outline} 3 / 7 ›`,
    );
    expect(within(barOf(container)).getByRole("button", { name: canvasStrings.generate })).toBeTruthy();
  });
});

describe("标题栏重画", () => {
  it("连续平移画布时标题栏不重画", async () => {
    function BarProbe(): ReactNode {
      const bar = useCanvasBar();
      return <span data-bar-scale={bar?.scale} />;
    }
    const onBarRender = vi.fn();
    const article = articleOf([1, 2], 2);
    const { container } = render(
      <>
        <Profiler id="bar" onRender={onBarRender}>
          <BarProbe />
        </Profiler>
        <CanvasView article={article} renderMessage={() => null} />
      </>,
    );
    await settle();
    onBarRender.mockClear();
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
    expect(onBarRender).not.toHaveBeenCalled();
  });
});

describe("上课画布查看模式", () => {
  it("标题栏缩放右边有查看，点一下开着，目录按钮收起；再点关掉", async () => {
    const article = articleOf([1, 2], 2);
    const { container } = render(<Scene article={article} />);
    const bar = barOf(container);
    const view = within(bar).getByRole("button", { name: canvasStrings.view });
    expect(view.getAttribute("aria-pressed")).toBe("false");
    expect(view.getAttribute("title")).toBe(canvasStrings.viewTitle);
    expect(within(bar).getByRole("button", { name: canvasStrings.showOutline })).toBeTruthy();
    await userEvent.click(within(bar).getByRole("button", { name: canvasStrings.showOutline }));
    expect(container.querySelector(".bear-canvas-outline")).not.toBeNull();
    await userEvent.click(view);
    expect(view.getAttribute("aria-pressed")).toBe("true");
    expect(within(bar).queryByRole("button", { name: canvasStrings.showOutline })).toBeNull();
    expect(container.querySelector(".bear-canvas-outline")).toBeNull();
    expect(container.querySelector(".bear-canvas")?.hasAttribute("data-view-only")).toBe(true);
    expect(window.localStorage.getItem("xuegen.canvas.viewMode.lesson")).toBe("1");
    await userEvent.click(view);
    expect(view.getAttribute("aria-pressed")).toBe("false");
    expect(within(bar).getByRole("button", { name: canvasStrings.showOutline })).toBeTruthy();
  });

  it("标题栏宽 852、780 时查看都在栏上，窄时缩放进菜单、查看不换行不溢出", async () => {
    for (const width of [852, 780]) {
      widthState.bar = width;
      const { container } = render(<Scene article={articleOf([1], 1)} />);
      await settle();
      const bar = barOf(container);
      const view = within(bar).getByRole("button", { name: canvasStrings.view });
      expect(view).toBeTruthy();
      expect(view.className).toContain("bear-view-btn");
      if (width === 780) {
        expect(within(bar).queryByRole("button", { name: canvasStrings.zoomIn })).toBeNull();
      }
      expect(within(bar).getByRole("button", { name: canvasStrings.generate })).toBeTruthy();
      cleanup();
    }
  });

  it("对话式、总控按 ⌘L 不拦截、没反应", () => {
    const before = window.localStorage.getItem("xuegen.canvas.viewMode.lesson");
    render(<Scene article={articleOf([1], 1)} showCanvas={false} />);
    const event = new KeyboardEvent("keydown", { key: "l", metaKey: true, bubbles: true, cancelable: true });
    act(() => {
      window.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
    expect(window.localStorage.getItem("xuegen.canvas.viewMode.lesson")).toBe(before);
  });
});
