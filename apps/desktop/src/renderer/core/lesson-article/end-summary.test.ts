import { describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@shared/protocol.js";
import type { LessonReview } from "@shared/lesson-calls.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import { articleCards, articleView } from "./cards.js";
import type { ArticleLayout } from "./layout.js";
import { articleEndSummary } from "./end-summary.js";
import type { ArticleState } from "./use-article.js";
import type { CardCheck, CheckStatus } from "./card-check.js";
import type { ParagraphAsk } from "./use-lesson-asks.js";

function card(n: number, check?: string): LessonCardView {
  return {
    n,
    title: `卡 ${n}`,
    covers: [],
    paragraphs: ["…"],
    terms: [],
    ...(check !== undefined ? { check } : {}),
  };
}

function messagesOf(...entries: LessonCardView[]): ChatMessage[] {
  return [
    {
      id: "a1",
      role: "assistant",
      markdown: "",
      streaming: false,
      toolCalls: entries.map((entry) => ({
        toolCallId: `t${entry.n}`,
        toolName: "lesson_card",
        argsSummary: "",
        status: "success",
        card: entry,
      })),
    },
  ];
}

function reviewOf(verdict: LessonReview["verdict"]): LessonReview {
  return { verdict, issues: [], model: "m", same: false };
}

function stateOf(
  entries: LessonCardView[],
  options: {
    statuses?: Record<number, CheckStatus>;
    notesPerCard?: number;
    marginNotes?: number;
    reviews?: Record<number, LessonReview["verdict"]>;
    fixed?: number;
  } = {},
): ArticleState {
  const cards = articleCards(messagesOf(...entries));
  const layout: ArticleLayout = {
    opening: [],
    notes: Array.from({ length: options.marginNotes ?? 0 }, (_, i) => ({
      key: `n${i}`,
      cardN: 1,
      question: `问 ${i}`,
      answer: "答",
      streaming: false,
    })),
    failure: null,
    ending: null,
  };
  return {
    view: articleView(cards, entries.length),
    layout,
    writing: false,
    checks: {
      get: (n, question): CardCheck => ({
        n,
        question,
        draft: "",
        answer: null,
        status: options.statuses?.[n] ?? "idle",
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
    asks: {
      notesOf: () =>
        Array.from(
          { length: options.notesPerCard ?? 0 },
          (_, i): ParagraphAsk => ({
            paragraph: i,
            question: `问题 ${i}`,
            answer: "回答",
            error: null,
            at: "2026-12-16T09:00:00.000Z",
          }),
        ),
      ask: vi.fn(),
      busy: () => false,
    },
    reviews: {
      stateOf: (entry) => {
        const verdict = options.reviews?.[entry.card.n];
        return verdict === undefined
          ? { status: "none" }
          : { status: "done", review: reviewOf(verdict) };
      },
      dismissed: () => false,
      dismiss: vi.fn(),
      fix: vi.fn(),
      fixedCount: () => options.fixed ?? 0,
    },
    stack: { panes: [], open: vi.fn(), close: vi.fn(), closeAll: vi.fn(), activeLinks: new Set<string>() },
    readAt: new Map(),
    next: vi.fn(),
    show: vi.fn(),
    focusN: null,
    focus: vi.fn(),
  };
}

describe("articleEndSummary", () => {
  it("数已交卡、各种小题状态、提问、对照原书、存疑和改过", () => {
    const article = stateOf(
      [card(1, "题一"), card(2, "题二"), card(3, "题三"), card(4, "题四"), card(5, "题五")],
      {
        statuses: { 1: "right", 2: "partial", 3: "wrong", 4: "skipped", 5: "idle" },
        notesPerCard: 2,
        marginNotes: 3,
        reviews: { 1: "ok", 2: "doubt", 3: "ok", 4: "doubt", 5: "unchecked" },
        fixed: 1,
      },
    );
    expect(articleEndSummary(article)).toEqual({
      cards: 5,
      checks: { right: 1, partial: 1, wrong: 1, skipped: 1 },
      asks: 13,
      reviewed: 5,
      doubts: 2,
      fixed: 1,
    });
  });

  it("没做的小题、没问的、没审的都不算", () => {
    const article = stateOf([card(1, "题一"), card(2)], {});
    expect(articleEndSummary(article)).toEqual({
      cards: 2,
      checks: { right: 0, partial: 0, wrong: 0, skipped: 0 },
      asks: 0,
      reviewed: 0,
      doubts: 0,
      fixed: 0,
    });
  });

  it("没有卡时全是 0", () => {
    const article = stateOf([]);
    expect(articleEndSummary(article)).toEqual({
      cards: 0,
      checks: { right: 0, partial: 0, wrong: 0, skipped: 0 },
      asks: 0,
      reviewed: 0,
      doubts: 0,
      fixed: 0,
    });
  });
});
