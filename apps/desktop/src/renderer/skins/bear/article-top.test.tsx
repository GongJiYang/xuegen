import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import { articleCards, articleView } from "../../core/lesson-article/cards.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { CardChecks } from "../../core/lesson-article/use-card-checks.js";
import type { LessonAsks } from "../../core/lesson-article/use-lesson-asks.js";
import { ArticleTop } from "./article-top.js";

afterEach(cleanup);

function card(n: number, total?: number): LessonCardView {
  return {
    n,
    title: `第 ${n} 张的标题`,
    covers: [],
    paragraphs: [`第 ${n} 张的正文`],
    terms: [],
    ...(total !== undefined ? { total } : {}),
  };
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

function noAsks(): LessonAsks {
  return {
    notesOf: () => [],
    ask: vi.fn(),
    busy: () => false,
  };
}

function stateOf(current: number | null, entries: LessonCardView[]): ArticleState {
  const messages: ChatMessage[] = [
    { id: "a1", role: "assistant", markdown: "", streaming: false, toolCalls: entries.map(call) },
  ];
  const cards = articleCards(messages);
  return {
    view: cards.length === 0 ? null : articleView(cards, current),
    layout: { opening: [], notes: [], failure: null, ending: null },
    writing: false,
    checks: noChecks(),
    asks: noAsks(),
    reviews: { stateOf: () => ({ status: "none" }), dismissed: () => false, dismiss: vi.fn(), fix: vi.fn(), fixedCount: () => 0 },
    stack: { panes: [], open: vi.fn(), close: vi.fn(), closeAll: vi.fn(), activeLinks: new Set<string>() },
    readAt: new Map(),
    next: vi.fn(),
    show: vi.fn(),
    focusN: null,
    focus: vi.fn(),
  };
}

describe("ArticleTop", () => {
  it("显示第 n / N 张和每个点的 data-state", () => {
    const article = stateOf(2, [card(1, 5), card(2, 5), card(4, 5)]);
    const { container } = render(<ArticleTop article={article} onToc={vi.fn()} />);
    expect(screen.getByText("第 2 / 5 张")).toBeTruthy();
    const dots = [...container.querySelectorAll<HTMLButtonElement>(".bear-article-dot")];
    expect(dots.map((dot) => dot.dataset.state)).toEqual(["read", "current", "todo", "ready", "todo"]);
    expect(dots.map((dot) => dot.getAttribute("aria-label"))).toEqual([
      "第 1 张",
      "第 2 张",
      "第 3 张",
      "第 4 张",
      "第 5 张",
    ]);
  });

  it("没有 total 时总张数取已交卡里最大的 n", () => {
    const article = stateOf(2, [card(1), card(2), card(4)]);
    render(<ArticleTop article={article} onToc={vi.fn()} />);
    expect(screen.getByText("第 2 / 4 张")).toBeTruthy();
  });

  it("点可点的点调 show(n)", () => {
    const article = stateOf(2, [card(1, 5), card(2, 5), card(4, 5)]);
    const { container } = render(<ArticleTop article={article} onToc={vi.fn()} />);
    const dots = [...container.querySelectorAll<HTMLButtonElement>(".bear-article-dot")];
    fireEvent.click(dots[0]!);
    fireEvent.click(dots[3]!);
    expect(article.show).toHaveBeenNthCalledWith(1, 1);
    expect(article.show).toHaveBeenNthCalledWith(2, 4);
  });

  it("todo 的点 disabled", () => {
    const article = stateOf(2, [card(1, 5), card(2, 5), card(4, 5)]);
    const { container } = render(<ArticleTop article={article} onToc={vi.fn()} />);
    const dots = [...container.querySelectorAll<HTMLButtonElement>(".bear-article-dot")];
    expect(dots[0]?.disabled).toBe(false);
    expect(dots[1]?.disabled).toBe(false);
    expect(dots[2]?.disabled).toBe(true);
    expect(dots[3]?.disabled).toBe(false);
    expect(dots[4]?.disabled).toBe(true);
    fireEvent.click(dots[2]!);
    expect(article.show).not.toHaveBeenCalled();
  });

  it("点「目录」调 onToc", () => {
    const onToc = vi.fn();
    const article = stateOf(1, [card(1)]);
    render(<ArticleTop article={article} onToc={onToc} />);
    fireEvent.click(screen.getByRole("button", { name: "目录" }));
    expect(onToc).toHaveBeenCalledTimes(1);
  });

  it("view 为 null 时不渲染", () => {
    const { container } = render(<ArticleTop article={stateOf(null, [])} onToc={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });
});
