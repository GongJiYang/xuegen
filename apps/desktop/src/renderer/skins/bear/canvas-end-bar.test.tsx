import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setTodayOverride } from "../../core/today.js";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import type { CourseEndResult } from "@shared/course-end.js";
import { articleView, type ArticleCard } from "../../core/lesson-article/cards.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { CardChecks } from "../../core/lesson-article/use-card-checks.js";
import type { LessonAsks } from "../../core/lesson-article/use-lesson-asks.js";
import type { Reviews, ReviewState } from "../../core/lesson-article/use-reviews.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { withActionMarker } from "../../core/chat/action-marker.js";
import { endPromptFields, endStrings } from "../../core/chat/end-strings.js";
import { endSeenKey } from "../../core/chat/end-seen.js";
import { endingMaxHeight } from "../../core/lesson-canvas/ending-height.js";
import { forgetEnds, rememberEnd } from "../../core/chat/end-results.js";
import { NextLessonContext, type NextLesson } from "../../core/course-compact/next-lesson-context.js";
import { compactStrings } from "../../core/course-compact/strings.js";
import * as client from "../../core/client.js";
import { EndCard } from "./end-card.js";
import { CanvasView } from "./canvas-view.js";
import { Composer } from "./composer.js";
import { clearComposerNote, publishComposerNote } from "../../core/lesson-canvas/composer-note.js";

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

class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}

function cardView(n: number): LessonCardView {
  return { n, title: `第 ${n} 张的标题`, covers: [], paragraphs: [`第 ${n} 段的正文`], terms: [] };
}

function cardEntry(n: number): ArticleCard {
  return { toolCallId: `t${n}`, messageId: "a1", status: "success", card: cardView(n) };
}

function cardMessage(): ChatMessage {
  const toolCalls: ToolCallView[] = [
    { toolCallId: "t1", toolName: "lesson_card", argsSummary: "", status: "success", card: cardView(1) },
  ];
  return { id: "a1", role: "assistant", markdown: "", streaming: false, toolCalls };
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

function asksOf(): LessonAsks {
  return { notesOf: vi.fn(() => []), ask: vi.fn(), busy: vi.fn(() => false) };
}

function reviewsOf(): Reviews {
  return {
    stateOf: (entry): ReviewState =>
      entry.card.review === undefined ? { status: "none" } : { status: "done", review: entry.card.review },
    dismissed: () => false,
    dismiss: vi.fn(),
    fix: vi.fn(),
    fixedCount: () => 0,
  };
}

function articleOf(ending: ChatMessage): ArticleState {
  return {
    view: articleView([cardEntry(1)], 1),
    layout: { opening: [], notes: [], failure: null, ending },
    writing: false,
    checks: checksOf(),
    asks: asksOf(),
    reviews: reviewsOf(),
    stack: { panes: [], open: vi.fn(), close: vi.fn(), closeAll: vi.fn(), activeLinks: new Set() },
    next: vi.fn(),
    show: vi.fn(),
    focusN: null,
    focus: vi.fn(),
  };
}

function endingOf(lesson = "D5", id = "u-close"): { message: ChatMessage; body: string; heading: string; result: CourseEndResult } {
  const heading = `2026-12-14-01（下课：${lesson} · 小结待写）`;
  const body = endStrings.prompt(lesson, heading);
  const message: ChatMessage = {
    id,
    role: "user",
    markdown: withActionMarker(body, "close-finish", { slug: "ctm", title: "离散" }),
    streaming: false,
    toolCalls: [],
  };
  const result: CourseEndResult = {
    slug: "ctm",
    lesson: { id: lesson, content: lesson },
    heading,
    next: { id: "D6", date: "2026-12-16" },
  };
  return { message, body, heading, result };
}

function askWaitingMessage(id = "t-end", markdown = ""): ChatMessage {
  return {
    id: `a-${id}`,
    role: "assistant",
    markdown,
    streaming: false,
    toolCalls: [
      {
        toolCallId: id,
        toolName: "ask_user",
        argsSummary: "",
        status: "success",
        ask: {
          question: "要收课写库吗？",
          why: "收课时翻了原书，写之前要你点头。",
          options: [
            { label: "全部写入", detail: "打勾、学习记录、概念页一起写", recommended: true },
            { label: "这次不写" },
          ],
        },
      },
    ],
  };
}

type Phase = "working" | "waiting" | "failed" | "done";

function messagesOf(ending: ChatMessage, phase: Phase, report = "D5 打了勾，新建概念页 2 个。"): ChatMessage[] {
  const base = [cardMessage(), ending];
  if (phase === "working") return base;
  if (phase === "waiting") return [...base, askWaitingMessage()];
  if (phase === "failed") {
    return [...base, { id: "a-fail", role: "assistant", markdown: "", streaming: false, toolCalls: [], errorMessage: "连接断了" }];
  }
  return [...base, { id: "a-done", role: "assistant", markdown: report, streaming: false, toolCalls: [] }];
}

function stubWidth(width: number): void {
  vi.restoreAllMocks();
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("bear-column") || this.classList.contains("bear-canvas") ? width : 0;
  });
}

function setBox(element: HTMLElement, box: { left: number; top: number; width: number; height: number }): void {
  Object.defineProperty(element, "offsetWidth", { value: box.width, configurable: true });
  Object.defineProperty(element, "offsetHeight", { value: box.height, configurable: true });
  element.getBoundingClientRect = () =>
    ({
      left: box.left,
      top: box.top,
      right: box.left + box.width,
      bottom: box.top + box.height,
      width: box.width,
      height: box.height,
      x: box.left,
      y: box.top,
      toJSON: () => ({}),
    }) as DOMRect;
}

function renderScene({
  ending,
  body,
  phase,
  report,
  nextLesson = { id: "D6", date: "2026-12-16" },
  withComposer = false,
  send = vi.fn(),
  remember = true,
  sessionId = "s1",
  messages,
}: {
  ending: ChatMessage;
  body: string;
  phase: Phase;
  report?: string;
  nextLesson?: NextLesson | null;
  withComposer?: boolean;
  send?: ReturnType<typeof vi.fn>;
  remember?: boolean;
  sessionId?: string | null;
  messages?: ChatMessage[];
}) {
  if (remember) {
    const match = /（下课：.*?· 小结待写）/.exec(body);
    const lesson = match?.[0] ?? "D5";
    rememberEnd(lesson, { slug: "ctm", lesson: { id: "D5", content: "D5" }, heading: lesson, next: { id: "D6", date: "2026-12-16" } }, "09:05");
  }
  const article = articleOf(ending);
  const renderMessage = (message: ChatMessage): ReactNode =>
    message.id === ending.id ? <EndCard message={message} body={body} /> : <div data-report>{message.markdown}</div>;
  const view = (messages: ChatMessage[], current: ArticleState = article) => (
    <div className="bear-column">
      <AskContext.Provider value={{ messages, answer: vi.fn(), send, streaming: false, sessionId }}>
        <NextLessonContext.Provider value={nextLesson}>
          <CanvasView article={current} renderMessage={renderMessage} />
        </NextLessonContext.Provider>
      </AskContext.Provider>
      {withComposer && <div className="bear-composer" />}
    </div>
  );
  const result = render(view(messages ?? messagesOf(ending, phase, report)));
  return { ...result, view, article, ending, body, renderMessage, send };
}

beforeEach(() => {
  window.localStorage.clear();
  vi.spyOn(client, "data").mockResolvedValue({ ok: true, data: null });
  forgetEnds();
  FakeResizeObserver.instances = [];
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.stubGlobal("PointerEvent", TestPointerEvent);
  stubWidth(1200);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(() => setTodayOverride("2026-12-14"));
afterEach(() => setTodayOverride(null));

describe("下课卡的一行（不分宽窄）", () => {
  it("在写时只有一行，没有量 / 难度；等你点头时一行写着等你点头", () => {
    const end = endingOf();
    rememberEnd(end.heading, end.result, "09:05");
    const working = renderScene({ ending: end.message, body: end.body, phase: "working", remember: false });
    expect(working.container.querySelector(".bear-end-bar")).not.toBeNull();
    expect(working.container.querySelector(".bear-canvas-ending")).toBeNull();
    expect(working.container.querySelector(".bear-end-bar-status")?.textContent).toContain("学根在后台写小结，可以先去别处");
    expect(working.container.querySelector(".bear-end-feedback")).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button", { name: endStrings.expand })).not.toBeNull();
    cleanup();

    const waiting = renderScene({ ending: end.message, body: end.body, phase: "waiting", remember: false });
    expect(waiting.container.querySelector(".bear-end-bar-status")?.textContent).toBe("等你点头：在下面答一句");
    expect(waiting.container.querySelector(".bear-canvas-ending")).toBeNull();
    expect(waiting.container.querySelector(".bear-end-feedback")).toBeNull();
  });

  it("写着写着变成补完自动展开一次，收起后一行里还有接着学，卸载再打开是收起的", async () => {
    const end = endingOf();
    rememberEnd(end.heading, end.result, "09:05");
    const scene = renderScene({ ending: end.message, body: end.body, phase: "working", remember: false });
    expect(scene.container.querySelector(".bear-canvas-ending")).toBeNull();
    act(() => {
      scene.rerender(scene.view(messagesOf(end.message, "done")));
    });
    const expanded = scene.container.querySelector(".bear-canvas-ending");
    expect(expanded?.closest(".bear-canvas")).not.toBeNull();
    await waitFor(() => expect(expanded?.querySelector(".bear-end-report")?.textContent).toContain("D5 打了勾"));
    expect(expanded?.querySelector(".bear-end-feedback")).not.toBeNull();
    expect(screen.getByRole("button", { name: compactStrings.ahead("D6") })).toBeTruthy();
    const stored = JSON.parse(window.localStorage.getItem("xuegen.canvas.endSeen") ?? "[]") as string[];
    expect(stored).toContain(endSeenKey("s1", endPromptFields(end.body)?.heading, 1));

    fireEvent.click(screen.getByRole("button", { name: endStrings.collapse }));
    expect(scene.container.querySelector(".bear-canvas-ending")).toBeNull();
    expect(screen.getByRole("button", { name: compactStrings.ahead("D6") })).toBeTruthy();
    expect(screen.queryByRole("button", { name: endStrings.collapse })).toBeNull();

    scene.unmount();
    const reopened = renderScene({ ending: end.message, body: end.body, phase: "done", remember: false });
    expect(reopened.container.querySelector(".bear-canvas-ending")).toBeNull();
    expect(screen.getByRole("button", { name: endStrings.expand })).toBeTruthy();
  });

  it("离开时在写，回来已经补完，展开一次", async () => {
    const end = endingOf();
    const first = renderScene({ ending: end.message, body: end.body, phase: "working" });
    expect(first.container.querySelector(".bear-canvas-ending")).toBeNull();
    first.unmount();
    const back = renderScene({ ending: end.message, body: end.body, phase: "done" });
    expect(back.container.querySelector(".bear-canvas-ending")).not.toBeNull();
    await waitFor(() => expect(back.container.querySelector(".bear-end-report")).not.toBeNull());
  });

  it("localStorage 读写都报错时不崩，仍能手动开合", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    const end = endingOf();
    const scene = renderScene({ ending: end.message, body: end.body, phase: "done" });
    expect(scene.container.querySelector(".bear-canvas-ending")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: endStrings.collapse }));
    expect(scene.container.querySelector(".bear-canvas-ending")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: endStrings.expand }));
    expect(scene.container.querySelector(".bear-canvas-ending")).not.toBeNull();
  });

  it("四种状态、展开和收起，撤销下课都正好一个", () => {
    const end = endingOf();
    for (const phase of ["working", "waiting", "failed", "done"] as const) {
      const scene = renderScene({ ending: end.message, body: end.body, phase });
      expect(screen.getAllByRole("button", { name: endStrings.undo })).toHaveLength(1);
      const toggle = scene.container.querySelector<HTMLButtonElement>(".bear-end-bar-toggle")!;
      fireEvent.click(toggle);
      expect(screen.getAllByRole("button", { name: endStrings.undo })).toHaveLength(1);
      fireEvent.click(toggle);
      expect(screen.getAllByRole("button", { name: endStrings.undo })).toHaveLength(1);
      scene.unmount();
    }
  });

  it("选了正好再收起展开还选着，接着学连点两次只发一次", () => {
    const end = endingOf();
    const send = vi.fn();
    const scene = renderScene({ ending: end.message, body: end.body, phase: "done", send });
    fireEvent.click(screen.getByRole("radio", { name: "刚好" }));
    fireEvent.click(screen.getByRole("radio", { name: "正好" }));
    expect(send).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: endStrings.collapse }));
    fireEvent.click(screen.getByRole("button", { name: endStrings.expand }));
    expect(screen.getByRole("radio", { name: "刚好" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "正好" }).getAttribute("aria-checked")).toBe("true");
    expect(send).toHaveBeenCalledTimes(1);
    expect(scene.container.querySelector(".bear-end-tip")).not.toBeNull();

    const ahead = screen.getByRole("button", { name: compactStrings.ahead("D6") });
    fireEvent.click(ahead);
    fireEvent.click(ahead);
    expect(send).toHaveBeenCalledTimes(2);
    const expected = withActionMarker(compactStrings.aheadPrompt("D6"), "ahead");
    expect(send).toHaveBeenLastCalledWith(expected);
  });

  it("没有下一节、没有汇报、课次叫第 7 讲时不出空按钮也不撑破", () => {
    const end = endingOf("第 7 讲");
    const scene = renderScene({
      ending: end.message,
      body: end.body,
      phase: "done",
      report: "",
      nextLesson: null,
    });
    expect(scene.container.querySelector(".bear-end-bar")?.textContent).toContain(endStrings.title("第 7 讲"));
    expect(scene.container.querySelector(".bear-end-report")).toBeNull();
    expect(screen.queryByRole("button", { name: new RegExp(compactStrings.ahead("").trim().slice(0, 3)) })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: endStrings.collapse }));
    expect(screen.queryByRole("button", { name: /接着学/ })).toBeNull();
    expect(scene.container.querySelector(".bear-end-bar")?.textContent).not.toBe("");
  });

  it("点画布空白、按 Esc 或点收起会收起，拖动画布不算点空白", () => {
    const end = endingOf();
    const scene = renderScene({ ending: end.message, body: end.body, phase: "done" });
    const expanded = () => scene.container.querySelector(".bear-canvas-ending");
    expect(expanded()).not.toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(expanded()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: endStrings.expand }));
    expect(expanded()).not.toBeNull();
    const canvas = scene.container.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: 5, clientY: 5 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 5, clientY: 5 });
    expect(expanded()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: endStrings.expand }));
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 2, clientX: 5, clientY: 5 });
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 80, clientY: 40 });
    fireEvent.pointerUp(canvas, { pointerId: 2, clientX: 80, clientY: 40 });
    expect(expanded()).not.toBeNull();
  });

  it("输入框里按 Esc 已经 preventDefault 时，不让展开的下课卡跟着收起", () => {
    const end = endingOf();
    const scene = renderScene({ ending: end.message, body: end.body, phase: "done" });
    expect(scene.container.querySelector(".bear-canvas-ending")).not.toBeNull();
    const stopped = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    stopped.preventDefault();
    act(() => {
      window.dispatchEvent(stopped);
    });
    expect(scene.container.querySelector(".bear-canvas-ending")).not.toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(scene.container.querySelector(".bear-canvas-ending")).toBeNull();
  });

  it("等你点头时展开、收起，确认框的最大高度跟着变，两张卡不重叠", () => {
    const end = endingOf();
    rememberEnd(end.heading, end.result, "09:05");
    const scene = renderScene({
      ending: end.message,
      body: end.body,
      phase: "waiting",
      withComposer: true,
      remember: false,
    });
    const canvas = scene.container.querySelector<HTMLElement>(".bear-canvas")!;
    const composer = scene.container.querySelector<HTMLElement>(".bear-composer")!;
    setBox(canvas, { left: 0, top: 40, width: 800, height: 600 });
    Object.defineProperty(canvas, "clientWidth", { value: 800, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 600, configurable: true });
    setBox(composer, { left: 150, top: 500, width: 500, height: 80 });
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    const dock = scene.container.querySelector<HTMLElement>(".bear-canvas-ask")!;
    expect(dock.style.maxHeight).toBe("436px");

    fireEvent.click(screen.getByRole("button", { name: endStrings.expand }));
    const ending = scene.container.querySelector<HTMLElement>(".bear-canvas-ending")!;
    expect(ending).not.toBeNull();
    setBox(ending, { left: 80, top: 48, width: 640, height: 184 });
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    expect(dock.style.maxHeight).toBe("244px");
    const bottom = Number.parseFloat(dock.style.bottom);
    const height = Number.parseFloat(dock.style.maxHeight);
    expect(600 - bottom - height).toBeGreaterThanOrEqual(8 + 184 + 8);

    fireEvent.click(screen.getByRole("button", { name: endStrings.collapse }));
    expect(scene.container.querySelector(".bear-canvas-ending")).toBeNull();
    expect(dock.style.maxHeight).toBe("436px");
  });

  it("同一次下课消息 id 换了不再展开；换会话标题一样会展开一次；撤销后重新下课标题一样也展开一次", () => {
    const end = endingOf();
    rememberEnd(end.heading, end.result, "09:05");
    const first = renderScene({ ending: end.message, body: end.body, phase: "done", remember: false });
    expect(first.container.querySelector(".bear-canvas-ending")).not.toBeNull();
    first.unmount();

    const changed = { ...end.message, id: "user-changed-after-history" };
    const sameCard = renderScene({ ending: changed, body: end.body, phase: "done", remember: false });
    expect(sameCard.container.querySelector(".bear-canvas-ending")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: endStrings.expand }));
    expect(sameCard.container.querySelector(".bear-canvas-ending")).not.toBeNull();
    sameCard.unmount();

    const otherSession = renderScene({
      ending: end.message,
      body: end.body,
      phase: "done",
      remember: false,
      sessionId: "s2",
    });
    expect(otherSession.container.querySelector(".bear-canvas-ending")).not.toBeNull();
    otherSession.unmount();

    const redo = { ...end.message, id: "u-close-2" };
    const undoMessage: ChatMessage = {
      id: "u-undo",
      role: "user",
      markdown: withActionMarker("撤销下课", "undo-close"),
      streaming: false,
      toolCalls: [],
    };
    const reply: ChatMessage = { id: "a-done-2", role: "assistant", markdown: "补完了", streaming: false, toolCalls: [] };
    const again = renderScene({
      ending: redo,
      body: end.body,
      phase: "done",
      remember: false,
      messages: [cardMessage(), end.message, undoMessage, redo, reply],
    });
    expect(again.container.querySelector(".bear-canvas-ending")).not.toBeNull();
  });

  it("没有会话号或标题时不自动展开，可以手动点开", () => {
    const end = endingOf();
    const noSession = renderScene({ ending: end.message, body: end.body, phase: "done", sessionId: null });
    expect(noSession.container.querySelector(".bear-canvas-ending")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: endStrings.expand }));
    expect(noSession.container.querySelector(".bear-canvas-ending")).not.toBeNull();
    noSession.unmount();

    const bareEnding = { ...end.message, id: "u-bare" };
    const bare = renderScene({
      ending: bareEnding,
      body: "下课了",
      phase: "done",
      sessionId: "s1",
    });
    expect(bare.container.querySelector(".bear-canvas-ending")).toBeNull();
  });

  it("等回答的问题出现时窄窗口展开的下课卡自动收起一次，答完不自动再展开", () => {
    const end = endingOf();
    const scene = renderScene({ ending: end.message, body: end.body, phase: "done" });
    expect(scene.container.querySelector(".bear-canvas-ending")).not.toBeNull();
    act(() => {
      scene.rerender(scene.view(messagesOf(end.message, "waiting")));
    });
    expect(scene.container.querySelector(".bear-canvas-ending")).toBeNull();
    act(() => {
      scene.rerender(scene.view(messagesOf(end.message, "done")));
    });
    expect(scene.container.querySelector(".bear-canvas-ending")).toBeNull();
  });

  it("等回答时展开的下课卡给确认框留出 160 和间隔，不等时和现在一样", () => {
    const end = endingOf();
    const waiting = renderScene({
      ending: end.message,
      body: end.body,
      phase: "waiting",
      withComposer: true,
    });
    const canvas = waiting.container.querySelector<HTMLElement>(".bear-canvas")!;
    const composer = waiting.container.querySelector<HTMLElement>(".bear-composer")!;
    setBox(canvas, { left: 0, top: 40, width: 800, height: 562 });
    Object.defineProperty(canvas, "clientWidth", { value: 800, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 562, configurable: true });
    setBox(composer, { left: 150, top: 474, width: 500, height: 80 });
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    fireEvent.click(screen.getByRole("button", { name: endStrings.expand }));
    const ending = waiting.container.querySelector<HTMLElement>(".bear-canvas-ending")!;
    expect(ending.style.maxHeight).toBe(`${endingMaxHeight(434, 8, true)}px`);
    setBox(ending, { left: 80, top: 48, width: 640, height: 202 });
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    const dock = waiting.container.querySelector<HTMLElement>(".bear-canvas-ask")!;
    const dockBottom = Number.parseFloat(dock.style.bottom);
    const dockHeight = Number.parseFloat(dock.style.maxHeight);
    const dockTop = 562 - dockBottom - dockHeight;
    expect(dockTop - (8 + 202)).toBeGreaterThanOrEqual(8);
    expect(dock.style.maxHeight).toBe("200px");
    waiting.unmount();

    const calm = renderScene({ ending: end.message, body: end.body, phase: "done", withComposer: true });
    const calmCanvas = calm.container.querySelector<HTMLElement>(".bear-canvas")!;
    const calmComposer = calm.container.querySelector<HTMLElement>(".bear-composer")!;
    setBox(calmCanvas, { left: 0, top: 40, width: 800, height: 562 });
    Object.defineProperty(calmCanvas, "clientWidth", { value: 800, configurable: true });
    Object.defineProperty(calmCanvas, "clientHeight", { value: 562, configurable: true });
    setBox(calmComposer, { left: 150, top: 474, width: 500, height: 80 });
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    expect(calm.container.querySelector<HTMLElement>(".bear-canvas-ending")?.style.maxHeight).toBe(
      `${endingMaxHeight(434, 8, false)}px`,
    );
  });

  it("1200 宽时学根补完自动展开一次，看过的再打开不自动展开，等你点头时不展开", () => {
    const end = endingOf();
    rememberEnd(end.heading, end.result, "09:05");
    const working = renderScene({ ending: end.message, body: end.body, phase: "working", remember: false });
    expect(working.container.querySelector(".bear-end-bar")).not.toBeNull();
    expect(working.container.querySelector(".bear-canvas-ending")).toBeNull();
    act(() => {
      working.rerender(working.view(messagesOf(end.message, "done")));
    });
    expect(working.container.querySelector(".bear-canvas-ending")).not.toBeNull();
    working.unmount();

    const reopened = renderScene({ ending: end.message, body: end.body, phase: "done", remember: false });
    expect(reopened.container.querySelector(".bear-end-bar")).not.toBeNull();
    expect(reopened.container.querySelector(".bear-canvas-ending")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: endStrings.expand }));
    expect(reopened.container.querySelector(".bear-canvas-ending")).not.toBeNull();
    reopened.unmount();

    const waiting = renderScene({ ending: end.message, body: end.body, phase: "waiting", remember: false });
    expect(waiting.container.querySelector(".bear-end-bar")).not.toBeNull();
    expect(waiting.container.querySelector(".bear-canvas-ending")).toBeNull();
  });

  it("800、1200、1600 宽下课后都是标题下面一行，点展开看全部，点空白和 Esc 收回", async () => {
    for (const width of [800, 1200, 1600]) {
      stubWidth(width);
      const end = endingOf(`D${width}`);
      rememberEnd(end.heading, end.result, "09:05");
      const scene = renderScene({ ending: end.message, body: end.body, phase: "done", remember: false });
      expect(scene.container.querySelector(".bear-end-bar")).not.toBeNull();
      expect(scene.container.querySelector(".bear-canvas-ending")).not.toBeNull();
      fireEvent.click(screen.getByRole("button", { name: endStrings.collapse }));
      expect(scene.container.querySelector(".bear-end-bar")).not.toBeNull();
      expect(scene.container.querySelector(".bear-canvas-ending")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: endStrings.expand }));
      const ending = scene.container.querySelector<HTMLElement>(".bear-canvas-ending");
      expect(ending).not.toBeNull();
      await waitFor(() => expect(ending?.querySelector(".bear-end-report")?.textContent).toContain("D5 打了勾"));
      const canvas = scene.container.querySelector<HTMLElement>(".bear-canvas")!;
      fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: 5, clientY: 5 });
      fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 5, clientY: 5 });
      expect(scene.container.querySelector(".bear-canvas-ending")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: endStrings.expand }));
      expect(scene.container.querySelector(".bear-canvas-ending")).not.toBeNull();
      fireEvent.keyDown(window, { key: "Escape" });
      expect(scene.container.querySelector(".bear-canvas-ending")).toBeNull();
      scene.unmount();
    }
  });

  it("1200 宽时等回答也按同样办法限高，不等时和现在一样", () => {
    const end = endingOf();
    const waiting = renderScene({
      ending: end.message,
      body: end.body,
      phase: "waiting",
      withComposer: true,
    });
    const canvas = waiting.container.querySelector<HTMLElement>(".bear-canvas")!;
    const composer = waiting.container.querySelector<HTMLElement>(".bear-composer")!;
    setBox(canvas, { left: 0, top: 0, width: 1200, height: 562 });
    Object.defineProperty(canvas, "clientWidth", { value: 1200, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 562, configurable: true });
    setBox(composer, { left: 300, top: 434, width: 600, height: 80 });
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    fireEvent.click(screen.getByRole("button", { name: endStrings.expand }));
    expect(waiting.container.querySelector<HTMLElement>(".bear-canvas-ending")?.style.maxHeight).toBe(
      `${endingMaxHeight(434, 8, true)}px`,
    );
    waiting.unmount();

    const calm = renderScene({ ending: end.message, body: end.body, phase: "done", withComposer: true });
    const calmCanvas = calm.container.querySelector<HTMLElement>(".bear-canvas")!;
    const calmComposer = calm.container.querySelector<HTMLElement>(".bear-composer")!;
    setBox(calmCanvas, { left: 0, top: 0, width: 1200, height: 562 });
    Object.defineProperty(calmCanvas, "clientWidth", { value: 1200, configurable: true });
    Object.defineProperty(calmCanvas, "clientHeight", { value: 562, configurable: true });
    setBox(calmComposer, { left: 300, top: 434, width: 600, height: 80 });
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    expect(calm.container.querySelector<HTMLElement>(".bear-canvas-ending")?.style.maxHeight).toBe(
      `${endingMaxHeight(434, 8, false)}px`,
    );
  });
});

describe("消息框收起时下课卡的高度", () => {
  it("收起时下课卡能用到画布底，展开消息框后又让开", () => {
    const end = endingOf();
    rememberEnd(end.heading, end.result, "09:05");
    const note = publishComposerNote("贴在第 3 节旁", false);
    const article = articleOf(end.message);
    const messages = messagesOf(end.message, "done");
    const renderMessage = (message: ChatMessage): ReactNode =>
      message.id === end.message.id ? <EndCard message={message} body={end.body} /> : <div>{message.markdown}</div>;
    const composerProps = {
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
    const scene = render(
      <div className="bear-column">
        <AskContext.Provider value={{ messages, answer: vi.fn(), send: vi.fn(), sessionId: "s1" }}>
          <NextLessonContext.Provider value={null}>
            <CanvasView article={article} renderMessage={renderMessage} />
          </NextLessonContext.Provider>
        </AskContext.Provider>
        <Composer {...composerProps} />
      </div>,
    );
    try {
      const canvas = scene.container.querySelector<HTMLElement>(".bear-canvas")!;
      const composer = scene.container.querySelector<HTMLElement>(".bear-composer")!;
      expect(composer.hasAttribute("data-folded")).toBe(true);
      setBox(canvas, { left: 0, top: 0, width: 800, height: 600 });
      Object.defineProperty(canvas, "clientWidth", { value: 800, configurable: true });
      Object.defineProperty(canvas, "clientHeight", { value: 600, configurable: true });
      setBox(composer, { left: 150, top: 520, width: 500, height: 80 });
      act(() => {
        for (const observer of FakeResizeObserver.instances) observer.fire();
      });
      let ending = scene.container.querySelector<HTMLElement>(".bear-canvas-ending");
      if (ending === null) {
        fireEvent.click(screen.getByRole("button", { name: endStrings.expand }));
        ending = scene.container.querySelector<HTMLElement>(".bear-canvas-ending");
      }
      if (ending === null) throw new Error("no ending card");
      setBox(ending, { left: 80, top: 8, width: 640, height: 184 });
      act(() => {
        for (const observer of FakeResizeObserver.instances) observer.fire();
      });
      expect(ending.style.maxHeight).toBe(`${endingMaxHeight(600, 8, false)}px`);

      fireEvent.click(screen.getByRole("button", { name: "问学根" }));
      expect(composer.hasAttribute("data-folded")).toBe(false);
      setBox(composer, { left: 150, top: 500, width: 500, height: 80 });
      act(() => {
        for (const observer of FakeResizeObserver.instances) observer.fire();
      });
      expect(ending.style.maxHeight).toBe(`${endingMaxHeight(500, 8, false)}px`);
    } finally {
      act(() => {
        clearComposerNote(note);
      });
    }
  });
});

describe("下课卡与查看模式", () => {
  it("开着查看时不画下课卡也不记看过了，关掉后自动展开一次", () => {
    window.localStorage.setItem("xuegen.canvas.viewMode.lesson", "1");
    const end = endingOf();
    const scene = renderScene({ ending: end.message, body: end.body, phase: "done", remember: false });
    expect(scene.container.querySelector(".bear-canvas")?.hasAttribute("data-view-only")).toBe(true);
    expect(scene.container.querySelector(".bear-end-bar")).toBeNull();
    expect(scene.container.querySelector(".bear-canvas-ending")).toBeNull();
    expect(window.localStorage.getItem("xuegen.canvas.endSeen")).toBeNull();
    fireEvent.keyDown(window, { key: "l", metaKey: true });
    expect(scene.container.querySelector(".bear-end-bar")).not.toBeNull();
    expect(scene.container.querySelector(".bear-canvas-ending")).not.toBeNull();
    expect(window.localStorage.getItem("xuegen.canvas.endSeen")).toContain("2026-12-14-01");
  });

  it("开着查看时学根补完，关掉查看后自动展开", () => {
    const end = endingOf();
    const scene = renderScene({ ending: end.message, body: end.body, phase: "working", remember: false });
    fireEvent.keyDown(window, { key: "l", metaKey: true });
    act(() => {
      scene.rerender(scene.view(messagesOf(end.message, "done")));
    });
    expect(scene.container.querySelector(".bear-end-bar")).toBeNull();
    expect(window.localStorage.getItem("xuegen.canvas.endSeen")).toBeNull();
    fireEvent.keyDown(window, { key: "l", metaKey: true });
    expect(scene.container.querySelector(".bear-end-bar")).not.toBeNull();
    expect(scene.container.querySelector(".bear-canvas-ending")).not.toBeNull();
  });
});
