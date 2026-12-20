import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import { articleCards, articleView } from "../../core/lesson-article/cards.js";
import type { ArticleLayout } from "../../core/lesson-article/layout.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { CardChecks } from "../../core/lesson-article/use-card-checks.js";
import type { LessonAsks, ParagraphAsk } from "../../core/lesson-article/use-lesson-asks.js";
import { ArticleColumn } from "./article-column.js";

afterEach(cleanup);


function card(n: number, paragraphs = ["第一段", "第二段"]): LessonCardView {
  return { n, title: `第 ${n} 张的标题`, covers: [], paragraphs, terms: [] };
}

function call(entry: LessonCardView): ToolCallView {
  return {
    toolCallId: `t${entry.n}`,
    toolName: "lesson_card",
    argsSummary: "",
    status: "success",
    card: entry,
  };
}

function messagesOf(entry: LessonCardView): ChatMessage[] {
  return [{ id: "a1", role: "assistant", markdown: "", streaming: true, toolCalls: [call(entry)] }];
}

function noChecks(): CardChecks {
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

function asksWith(notes: ParagraphAsk[] = []): LessonAsks {
  return {
    notesOf: vi.fn(() => notes),
    ask: vi.fn(),
    busy: vi.fn(() => false),
  };
}

function stateOf(entry: LessonCardView, asks: LessonAsks): ArticleState {
  const cards = articleCards(messagesOf(entry));
  return {
    view: articleView(cards, entry.n),
    layout: { opening: [], notes: [], failure: null, ending: null },
    writing: false,
    checks: noChecks(),
    asks,
    reviews: { stateOf: () => ({ status: "none" }), dismissed: () => false, dismiss: vi.fn(), fix: vi.fn(), fixedCount: () => 0 },
    stack: { panes: [], open: vi.fn(), close: vi.fn(), closeAll: vi.fn(), activeLinks: new Set<string>() },
    readAt: new Map(),
    next: vi.fn(),
    show: vi.fn(),
    focusN: null,
    focus: vi.fn(),
  };
}

const EMPTY_LAYOUT: ArticleLayout = { opening: [], notes: [], failure: null, ending: null };

function renderColumn(entry: LessonCardView, asks: LessonAsks): ReturnType<typeof render> {
  return render(
    <ArticleColumn
      article={stateOf(entry, asks)}
      layout={EMPTY_LAYOUT}
      renderMessage={() => null}
    />,
  );
}

describe("ArticleMargin — 段落提问", () => {
  it("点段落的「问 ⌘↵」出现这一段的小卡", () => {
    const entry = card(1);
    const { container } = renderColumn(entry, asksWith());
    expect(container.querySelector(".bear-article-ask")).toBeNull();
    const para = container.querySelector<HTMLElement>('.bear-article-p[data-para="1"]');
    fireEvent.click(para!.querySelector(".bear-article-p-ask")!);
    const ask = container.querySelector<HTMLElement>('.bear-article-ask[data-para="1"]');
    expect(ask).toBeTruthy();
    expect(ask?.textContent).toContain("第 2 段");
    expect(ask?.querySelector("textarea")?.getAttribute("placeholder")).toBe("这一段哪里不懂？");
  });

  it("输入后按 ⌘↵ 调 asks.ask(card, k, 问题)", () => {
    const entry = card(1);
    const asks = asksWith();
    const { container } = renderColumn(entry, asks);
    fireEvent.click(container.querySelector('.bear-article-p[data-para="1"] .bear-article-p-ask')!);
    const textarea = container.querySelector<HTMLTextAreaElement>(".bear-article-ask textarea")!;
    fireEvent.change(textarea, { target: { value: "这段为什么" } });
    fireEvent.keyDown(textarea, { key: "Enter", metaKey: true });
    expect(asks.ask).toHaveBeenCalledTimes(1);
    const [askedCard, paragraph, question] = (asks.ask as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect((askedCard as { toolCallId: string }).toolCallId).toBe("t1");
    expect(paragraph).toBe(1);
    expect(question).toBe("这段为什么");
  });

  it("有历史问答时显示问答，段落带 data-asked 和「问 1」", () => {
    const entry = card(1);
    const asks = asksWith([
      {
        paragraph: 0,
        question: "这里为什么成立？",
        answer: "因为定义。",
        error: null,
        at: "2026-12-20T01:00:00.000Z",
      },
    ]);
    const { container } = renderColumn(entry, asks);
    const para = container.querySelector<HTMLElement>('.bear-article-p[data-para="0"]');
    expect(para?.dataset.asked).toBe("");
    expect(para?.querySelector(".bear-article-p-mark")?.textContent).toBe("问 1");
    const ask = container.querySelector<HTMLElement>('.bear-article-ask[data-para="0"]');
    expect(ask?.querySelector(".q")?.textContent).toBe("这里为什么成立？");
    expect(ask?.querySelector(".a")?.textContent).toContain("因为定义。");
  });

  it("点「收起」后小卡消失、小标还在，点小标又展开", async () => {
    const entry = card(1);
    const asks = asksWith([
      {
        paragraph: 0,
        question: "问",
        answer: "答",
        error: null,
        at: "2026-12-20T01:00:00.000Z",
      },
    ]);
    const { container } = renderColumn(entry, asks);
    const collapse = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "收起",
    )!;
    fireEvent.click(collapse);
    await waitFor(() => expect(container.querySelector(".bear-article-ask")).toBeNull());
    const mark = container.querySelector<HTMLButtonElement>(".bear-article-p-mark")!;
    expect(mark.textContent).toBe("问 1");
    fireEvent.click(mark);
    expect(container.querySelector(".bear-article-ask")).toBeTruthy();
  });

  it("answer 为 null 显示在回答…，有 error 显示没问成：…", () => {
    const entry = card(1);
    const asks = asksWith([
      {
        paragraph: 0,
        question: "正在问",
        answer: null,
        error: null,
        at: "2026-12-20T01:00:00.000Z",
      },
      {
        paragraph: 0,
        question: "没问成",
        answer: null,
        error: "超时",
        at: "2026-12-20T02:00:00.000Z",
      },
    ]);
    const { container } = renderColumn(entry, asks);
    const ask = container.querySelector(".bear-article-ask");
    expect(ask?.textContent).toContain("在回答…");
    expect(ask?.textContent).toContain("没问成：超时");
  });
});
