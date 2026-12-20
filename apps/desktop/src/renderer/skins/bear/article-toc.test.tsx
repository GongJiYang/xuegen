import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import { articleCards, articleView } from "../../core/lesson-article/cards.js";
import type { ArticleLayout } from "../../core/lesson-article/layout.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { CardChecks } from "../../core/lesson-article/use-card-checks.js";
import type { LessonAsks } from "../../core/lesson-article/use-lesson-asks.js";
import { ArticleToc } from "./article-toc.js";

afterEach(cleanup);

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

function card(n: number, total: number): LessonCardView {
  return {
    n,
    total,
    title: `第 ${n} 张的标题`,
    covers: [],
    paragraphs: [`第 ${n} 张的正文`],
    terms: [],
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

function layoutOf(opening: string[] = ["今日要点：先看定义", "讲课清单：一张一张来"]): ArticleLayout {
  return { opening, notes: [], failure: null, ending: null };
}

describe("ArticleToc", () => {
  it("打开后显示标题、开场内容和卡列表", () => {
    const article = stateOf(2, [card(1, 4), card(2, 4), card(3, 4)]);
    render(<ArticleToc open onClose={vi.fn()} article={article} layout={layoutOf()} />);
    expect(screen.getByText(articleStrings.toc)).toBeTruthy();
    expect(screen.getByText(articleStrings.tocOpening)).toBeTruthy();
    expect(screen.getByText("今日要点：先看定义")).toBeTruthy();
    expect(screen.getByText("讲课清单：一张一张来")).toBeTruthy();
    expect(screen.getByText(articleStrings.tocCards)).toBeTruthy();
    expect(screen.getByRole("button", { name: "1 · 第 1 张的标题" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "2 · 第 2 张的标题" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "3 · 第 3 张的标题" })).toBeTruthy();
  });

  it("当前那张卡带 aria-current", () => {
    const article = stateOf(2, [card(1, 4), card(2, 4), card(3, 4)]);
    render(<ArticleToc open onClose={vi.fn()} article={article} layout={layoutOf()} />);
    expect(screen.getByRole("button", { name: "2 · 第 2 张的标题" }).getAttribute("aria-current")).toBe("true");
    expect(screen.getByRole("button", { name: "1 · 第 1 张的标题" }).getAttribute("aria-current")).toBeNull();
  });

  it("点一张卡调 show(n) 并关闭抽屉", () => {
    const article = stateOf(2, [card(1, 4), card(2, 4), card(3, 4)]);
    const onClose = vi.fn();
    render(<ArticleToc open onClose={onClose} article={article} layout={layoutOf()} />);
    fireEvent.click(screen.getByRole("button", { name: "1 · 第 1 张的标题" }));
    expect(article.show).toHaveBeenCalledWith(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("点右上 ✕ 关闭", () => {
    const article = stateOf(1, [card(1, 2)]);
    const onClose = vi.fn();
    render(<ArticleToc open onClose={onClose} article={article} layout={layoutOf([])} />);
    fireEvent.click(screen.getByRole("button", { name: articleStrings.close }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("点遮罩关闭", async () => {
    const user = userEvent.setup();
    const article = stateOf(1, [card(1, 2)]);
    const onClose = vi.fn();
    render(<ArticleToc open onClose={onClose} article={article} layout={layoutOf([])} />);
    const scrim = document.querySelector(".bear-article-toc-scrim");
    expect(scrim).not.toBeNull();
    await user.click(scrim!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("关闭时不显示内容", () => {
    const article = stateOf(1, [card(1, 2)]);
    render(<ArticleToc open={false} onClose={vi.fn()} article={article} layout={layoutOf()} />);
    expect(screen.queryByText(articleStrings.tocOpening)).toBeNull();
  });
});
