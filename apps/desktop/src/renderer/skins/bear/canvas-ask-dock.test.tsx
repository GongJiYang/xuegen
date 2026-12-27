import { useContext, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import { articleView, type ArticleCard } from "../../core/lesson-article/cards.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { CardChecks } from "../../core/lesson-article/use-card-checks.js";
import type { LessonAsks } from "../../core/lesson-article/use-lesson-asks.js";
import type { Reviews, ReviewState } from "../../core/lesson-article/use-reviews.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { useComposerNote } from "../../core/lesson-canvas/composer-note.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { endStrings } from "../../core/chat/end-strings.js";
import { compactStrings } from "../../core/course-compact/strings.js";
import { withActionMarker } from "../../core/chat/action-marker.js";
import { NextLessonContext } from "../../core/course-compact/next-lesson-context.js";

vi.mock("../../core/lesson-article/request.js", () => ({
  requestLessonCall: () => new Promise(() => undefined),
}));

import { CanvasView } from "./canvas-view.js";
import * as client from "../../core/client.js";
import { EndCard } from "./end-card.js";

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

function cardView(n: number): LessonCardView {
  return {
    n,
    title: `第 ${n} 张的标题`,
    covers: [],
    paragraphs: [`第 ${n} 段的正文`],
    terms: [],
  };
}

function cardEntry(n: number): ArticleCard {
  return {
    toolCallId: `t${n}`,
    messageId: "a1",
    status: "success",
    card: cardView(n),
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
    readAt: new Map(),
    next: vi.fn(),
    show: vi.fn(),
    focusN: null,
    focus: vi.fn(),
    ...overrides,
  };
}

function cardMessage(): ChatMessage {
  const toolCalls: ToolCallView[] = [
    { toolCallId: "t1", toolName: "lesson_card", argsSummary: "", status: "success", card: cardView(1) },
  ];
  return { id: "a1", role: "assistant", markdown: "", streaming: false, toolCalls };
}

function askWaitingMessage(id = "t-ask", markdown = "闪卡草稿：D5 打了勾，新建概念页 2 个。"): ChatMessage {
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

function AskProbe(): ReactNode {
  const ask = useContext(AskContext);
  return <span data-ask={ask === null ? "none" : "some"} />;
}

function renderCanvasWithAsk(
  article: ArticleState,
  messages: ChatMessage[],
  options: {
    answer?: ReturnType<typeof vi.fn>;
    send?: ReturnType<typeof vi.fn>;
    renderMessage?: (message: ChatMessage, thinking: boolean) => ReactNode;
    nextLesson?: { id: string; date: string } | null;
  } = {},
) {
  const answer = options.answer ?? vi.fn();
  const send = options.send ?? vi.fn();
  const renderMessage = options.renderMessage ?? ((message: ChatMessage) => <span>{message.markdown}</span>);
  return render(
    <AskContext.Provider value={{ messages, answer, send }}>
      <NextLessonContext.Provider value={options.nextLesson}>
        <CanvasView article={article} renderMessage={renderMessage} />
      </NextLessonContext.Provider>
    </AskContext.Provider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  vi.spyOn(client, "data").mockResolvedValue({ ok: true, data: null });
  FakeResizeObserver.instances = [];
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.stubGlobal("PointerEvent", MouseEvent);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("CanvasView 画布上的确认框", () => {
  it("最后一条学根消息带 ask_user 时看得到问题和每个选项，它不在 .bear-canvas-world 里；连点只调一次 answer", () => {
    const answer = vi.fn();
    const messages = [cardMessage(), askWaitingMessage()];
    const { container } = renderCanvasWithAsk(articleOf([1], 1), messages, { answer });
    const dock = container.querySelector<HTMLElement>(".bear-canvas-ask");
    expect(dock).not.toBeNull();
    expect(container.querySelector(".bear-canvas-world .bear-canvas-ask")).toBeNull();
    expect(dock?.textContent).toContain("要收课写库吗？");
    expect(dock?.textContent).toContain("收课时翻了原书，写之前要你点头。");
    const options = [...(dock?.querySelectorAll<HTMLButtonElement>(".bear-ask-opt") ?? [])];
    expect(options.map((option) => option.textContent)).toEqual([
      expect.stringContaining("全部写入"),
      expect.stringContaining("这次不写"),
    ]);
    expect(dock?.querySelector(".bear-ask-own")).toBeNull();
    fireEvent.click(options[0]!);
    fireEvent.click(options[0]!);
    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer).toHaveBeenCalledWith(messages[1]?.toolCalls[0]?.ask?.options[0]);
  });

  it("回答以后确认框没了，输入框的提示换回贴在第几节旁", () => {
    const messages = [cardMessage(), askWaitingMessage()];
    const note = renderHook(() => useComposerNote());
    const { container, rerender } = renderCanvasWithAsk(articleOf([1], 1), messages);
    expect(container.querySelector(".bear-canvas-askto")).toBeNull();
    expect(note.result.current?.hint).toBe(canvasStrings.noteAsk);
    const answered: ChatMessage[] = [
      ...messages,
      { id: "u-reply", role: "user", markdown: "我选：全部写入", streaming: false, toolCalls: [] },
    ];
    rerender(
      <AskContext.Provider value={{ messages: answered, answer: vi.fn(), send: vi.fn() }}>
        <NextLessonContext.Provider value={undefined}>
          <CanvasView article={articleOf([1], 1)} renderMessage={() => null} />
        </NextLessonContext.Provider>
      </AskContext.Provider>,
    );
    expect(container.querySelector(".bear-canvas-ask")).toBeNull();
    expect(container.querySelector(".bear-canvas-askto")).toBeNull();
    expect(note.result.current?.hint).toBe(canvasStrings.notePin(1));
  });

  it("上课中途和下课后确认框都在同一个容器里", () => {
    const mid = renderCanvasWithAsk(articleOf([1], 1), [cardMessage(), askWaitingMessage()]);
    const midDock = mid.container.querySelector(".bear-canvas-ask");
    expect(midDock?.parentElement?.parentElement?.classList.contains("bear-canvas")).toBe(true);
    expect(midDock?.parentElement?.parentElement?.classList.contains("bear-canvas-world")).toBe(false);
    cleanup();
    const body = endStrings.prompt("D5", "2026-12-14-01（下课：D5 · 小结待写）");
    const ending: ChatMessage = {
      id: "u-close",
      role: "user",
      markdown: withActionMarker(body, "close-finish", { slug: "ctm", title: "离散" }),
      streaming: false,
      toolCalls: [],
    };
    const end = renderCanvasWithAsk(
      articleOf([1], 1, { layout: { opening: [], notes: [], failure: null, ending } }),
      [cardMessage(), ending, askWaitingMessage("t-end", "")],
    );
    const endDock = end.container.querySelector(".bear-canvas-ask");
    expect(endDock).not.toBeNull();
    expect(endDock?.parentElement?.parentElement?.classList.contains("bear-canvas")).toBe(true);
    expect(endDock?.parentElement?.parentElement?.classList.contains("bear-canvas-world")).toBe(false);
  });

  it("学根问之前写了闪卡草稿时展开「看学根刚写的」能看到，里面没有第二张确认卡；没写文字就没有这一项", () => {
    const seen: ChatMessage[] = [];
    const renderMessage = (message: ChatMessage): ReactNode => {
      seen.push(message);
      return (
        <div>
          {message.markdown}
          <AskProbe />
        </div>
      );
    };
    const messages = [cardMessage(), askWaitingMessage()];
    const { container } = renderCanvasWithAsk(articleOf([1], 1), messages, { renderMessage });
    const details = container.querySelector<HTMLDetailsElement>(".bear-ask-wrote");
    expect(details).not.toBeNull();
    expect(details?.querySelector("summary")?.textContent).toBe(askStrings.wrote);
    expect(details?.textContent).toContain("闪卡草稿：D5 打了勾，新建概念页 2 个。");
    expect(details?.querySelector(".bear-ask")).toBeNull();
    expect(details?.querySelector('[data-ask="none"]')).not.toBeNull();
    const synthetic = seen.find((message) => message.id.startsWith("canvas-ask-wrote"));
    expect(synthetic).toMatchObject({
      role: "assistant",
      toolCalls: [],
      markdown: "闪卡草稿：D5 打了勾，新建概念页 2 个。",
    });
    expect(messages.some((message) => message.id === synthetic?.id)).toBe(false);
    cleanup();
    const noText = renderCanvasWithAsk(articleOf([1], 1), [cardMessage(), askWaitingMessage("t-empty", "")], {
      renderMessage,
    });
    expect(noText.container.querySelector(".bear-ask-wrote")).toBeNull();
  });

  it("换了 toolCallId 后确认框的连点锁恢复", () => {
    const answer = vi.fn();
    const messages = [cardMessage(), askWaitingMessage("t-1")];
    const { container, rerender } = renderCanvasWithAsk(articleOf([1], 1), messages, { answer });
    fireEvent.click(container.querySelector(".bear-ask-opt")!);
    expect(answer).toHaveBeenCalledTimes(1);
    const nextAsk = askWaitingMessage("t-2", "");
    rerender(
      <AskContext.Provider value={{ messages: [cardMessage(), nextAsk], answer, send: vi.fn() }}>
        <NextLessonContext.Provider value={undefined}>
          <CanvasView article={articleOf([1], 1)} renderMessage={() => null} />
        </NextLessonContext.Provider>
      </AskContext.Provider>,
    );
    const options = container.querySelectorAll<HTMLButtonElement>(".bear-ask-opt");
    expect(options[0]?.disabled).toBe(false);
    fireEvent.click(options[0]!);
    expect(answer).toHaveBeenCalledTimes(2);
  });

  it("画布里 done 时下课卡有汇报原文和「接着学 D6 →」，点一次后不能再点；没有下一节没按钮", async () => {
    const body = endStrings.prompt("D5", "2026-12-14-01（下课：D5 · 小结待写）");
    const ending: ChatMessage = {
      id: "u-close",
      role: "user",
      markdown: withActionMarker(body, "close-finish", { slug: "ctm", title: "离散" }),
      streaming: false,
      toolCalls: [],
    };
    const reply: ChatMessage = {
      id: "a-done",
      role: "assistant",
      markdown: "D5 打了勾，新建概念页 2 个。",
      streaming: false,
      toolCalls: [],
    };
    const messages = [cardMessage(), ending, reply];
    const send = vi.fn();
    const renderMessage = (message: ChatMessage): ReactNode =>
      message.id === ending.id ? <EndCard message={message} body={body} /> : <div data-report>{message.markdown}</div>;
    const article = articleOf([1], 1, { layout: { opening: [], notes: [], failure: null, ending } });
    const { container } = renderCanvasWithAsk(article, messages, {
      send,
      renderMessage,
      nextLesson: { id: "D6", date: "2026-12-16" },
    });
    expect(container.querySelector(".bear-end-bar")).not.toBeNull();
    expect(container.querySelector(".bear-canvas-ending")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: endStrings.expand }));
    expect(container.querySelector(".bear-end-card")?.textContent).toContain(endStrings.doneHere);
    await waitFor(() =>
      expect(container.querySelector(".bear-end-report")?.textContent).toContain("D5 打了勾，新建概念页 2 个。"),
    );
    const ahead = screen.getByRole("button", { name: compactStrings.ahead("D6") });
    fireEvent.click(ahead);
    fireEvent.click(ahead);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(withActionMarker(compactStrings.aheadPrompt("D6"), "ahead"));
    expect((ahead as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    const noNext = renderCanvasWithAsk(article, messages, { renderMessage, nextLesson: null });
    expect(noNext.container.querySelector(".bear-end-ahead")).toBeNull();
  });

  it("空会话和别的课次编号都不报错", async () => {
    expect(() => renderCanvasWithAsk(articleOf([1], 1), [])).not.toThrow();
    const body = endStrings.prompt("第 7 讲", "2026-12-14-01（下课：第 7 讲 · 小结待写）");
    const ending: ChatMessage = {
      id: "u-close",
      role: "user",
      markdown: withActionMarker(body, "close-finish", { slug: "ctm", title: "离散" }),
      streaming: false,
      toolCalls: [],
    };
    const reply: ChatMessage = { id: "a-done", role: "assistant", markdown: "第 7 讲补完了", streaming: false, toolCalls: [] };
    const renderMessage = (message: ChatMessage): ReactNode =>
      message.id === ending.id ? <EndCard message={message} body={body} /> : <div data-report>{message.markdown}</div>;
    const { container } = renderCanvasWithAsk(
      articleOf([1], 1, { layout: { opening: [], notes: [], failure: null, ending } }),
      [cardMessage(), ending, reply],
      { renderMessage, nextLesson: { id: "第 8 讲", date: "2026-12-16" } },
    );
    fireEvent.click(screen.getByRole("button", { name: endStrings.expand }));
    await waitFor(() => expect(container.querySelector(".bear-end-report")?.textContent).toContain("第 7 讲补完了"));
    expect(screen.getByRole("button", { name: compactStrings.ahead("第 8 讲") })).toBeTruthy();
  });
});


function setBox(
  element: HTMLElement,
  box: { left: number; top: number; width: number; height: number },
): void {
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

describe("CanvasView 确认框和下课卡跟着输入框量到的位置走", () => {
  it("输入框高度、宽度变了，确认框左右宽度和下课卡底边都跟着变", () => {
    const body = endStrings.prompt("D5", "2026-12-14-01（下课：D5 · 小结待写）");
    const ending: ChatMessage = {
      id: "u-close",
      role: "user",
      markdown: withActionMarker(body, "close-finish", { slug: "ctm", title: "离散" }),
      streaming: false,
      toolCalls: [],
    };
    const messages = [cardMessage(), ending, askWaitingMessage("t-end", "")];
    const article = articleOf([1], 1, { layout: { opening: [], notes: [], failure: null, ending } });
    const renderMessage = (message: ChatMessage): ReactNode =>
      message.id === ending.id ? <EndCard message={message} body={body} /> : <span>{message.id}</span>;
    const { container } = render(
      <div className="bear-column">
        <AskContext.Provider value={{ messages, answer: vi.fn(), send: vi.fn() }}>
          <NextLessonContext.Provider value={undefined}>
            <CanvasView article={article} renderMessage={renderMessage} />
          </NextLessonContext.Provider>
        </AskContext.Provider>
        <div className="bear-composer" />
      </div>,
    );
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const composer = container.querySelector<HTMLElement>(".bear-composer")!;
    const dock = container.querySelector<HTMLElement>(".bear-canvas-ask")!;
    fireEvent.click(screen.getByRole("button", { name: endStrings.expand }));
    const endingBox = container.querySelector<HTMLElement>(".bear-canvas-ending")!;
    setBox(canvas, { left: 0, top: 0, width: 800, height: 600 });
    Object.defineProperty(canvas, "clientWidth", { value: 800, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 600, configurable: true });
    setBox(endingBox, { left: 80, top: 56, width: 640, height: 184 });
    setBox(composer, { left: 150, top: 500, width: 500, height: 80 });
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    expect(dock.style.left).toBe("150px");
    expect(dock.style.width).toBe("500px");
    expect(dock.style.transform).toBe("none");
    expect(dock.style.bottom).toBe("116px");
    expect(endingBox.style.maxHeight).toBe("308px");
    expect(dock.style.maxHeight).toBe("236px");
    setBox(composer, { left: 170, top: 440, width: 460, height: 140 });
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    expect(dock.style.left).toBe("170px");
    expect(dock.style.width).toBe("460px");
    expect(dock.style.bottom).toBe("176px");
    expect(endingBox.style.maxHeight).toBe("248px");
    expect(dock.style.maxHeight).toBe("176px");
    setBox(composer, { left: 170, top: 300, width: 460, height: 140 });
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    expect(dock.style.maxHeight).toBe("160px");
  });
});
