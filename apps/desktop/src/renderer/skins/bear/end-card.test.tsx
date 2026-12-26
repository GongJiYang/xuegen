import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ChatMessage } from "@shared/protocol.js";
import type { CourseEndResult } from "@shared/course-end.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import type { LessonReview } from "@shared/lesson-calls.js";
import { ArticleContext } from "../../core/lesson-article/article-context.js";
import { articleCards, articleView } from "../../core/lesson-article/cards.js";
import type { CardCheck, CheckStatus } from "../../core/lesson-article/card-check.js";
import { endArticle } from "../../core/lesson-article/strings.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { withActionMarker } from "../../core/chat/action-marker.js";
import { endStrings } from "../../core/chat/end-strings.js";
import { forgetEnds, rememberEnd } from "../../core/chat/end-results.js";
import { NextLessonContext, type NextLesson } from "../../core/course-compact/next-lesson-context.js";
import { strings } from "../../core/strings.js";
import { EndCard } from "./end-card.js";

afterEach(cleanup);

const RESULT: CourseEndResult = {
  slug: "ctm",
  lesson: { id: "D5", content: "第 5 天" },
  heading: "2026-12-14-01（下课：D5 · 小结待写）",
  next: { id: "D6", date: "2026-12-16" },
};

const BODY = endStrings.prompt("D5", RESULT.heading);

function user(text: string): ChatMessage {
  return { id: "u1", role: "user", markdown: text, streaming: false, toolCalls: [] };
}

function answer(): ChatMessage {
  return { id: "a1", role: "assistant", markdown: "补完了", streaming: false, toolCalls: [] };
}

const CARD = user(withActionMarker(BODY, "close-finish", { slug: "ctm", title: "离散" }));

function draw(messages: ChatMessage[], send = vi.fn(), nextLesson?: NextLesson | null, streaming = false) {
  return render(
    <AskContext.Provider value={{ messages, answer: vi.fn(), send, streaming }}>
      <NextLessonContext.Provider value={nextLesson}>
        <EndCard message={CARD} body={BODY} />
      </NextLessonContext.Provider>
    </AskContext.Provider>,
  );
}

function cardView(n: number, check: string): LessonCardView {
  return { n, title: `卡 ${n}`, covers: [], paragraphs: ["…"], check, terms: [] };
}

function reviewOf(verdict: LessonReview["verdict"]): LessonReview {
  return { verdict, issues: [], model: "m", same: false };
}

function articleStateOf(statuses: Record<number, CheckStatus>, takeReport = vi.fn(() => null)): ArticleState {
  const entries = [cardView(1, "题一"), cardView(2, "题二")];
  const messages: ChatMessage[] = [
    {
      id: "a0",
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
  const cards = articleCards(messages);
  return {
    view: articleView(cards, 2),
    layout: {
      opening: [],
      notes: [{ key: "n1", cardN: 1, question: "为什么", answer: "因为", streaming: false }],
      failure: null,
      ending: CARD,
    },
    writing: false,
    checks: {
      get: (n, question): CardCheck => ({
        n,
        question,
        draft: "",
        answer: null,
        status: statuses[n] ?? "idle",
        feedback: null,
        hints: [],
        hinting: false,
        reported: false,
      }),
      setDraft: vi.fn(),
      submit: vi.fn(),
      hint: vi.fn(),
      skip: vi.fn(),
      takeReport,
    },
    asks: { notesOf: () => [], ask: vi.fn(), busy: () => false },
    reviews: {
      stateOf: (entry) =>
        entry.card.n === 1
          ? { status: "done", review: reviewOf("ok") }
          : { status: "done", review: reviewOf("doubt") },
      dismissed: () => false,
      dismiss: vi.fn(),
      fix: vi.fn(),
      fixedCount: () => 1,
    },
    stack: { panes: [], open: vi.fn(), close: vi.fn(), closeAll: vi.fn(), activeLinks: new Set<string>() },
    readAt: new Map(),
    next: vi.fn(),
    show: vi.fn(),
    focusN: null,
    focus: vi.fn(),
  };
}

function drawInArticle(article: ArticleState, send = vi.fn(), messages: ChatMessage[] = [CARD, answer()], streaming = false) {
  return render(
    <AskContext.Provider value={{ messages, answer: vi.fn(), send, streaming }}>
      <ArticleContext.Provider value={article}>
        <EndCard message={CARD} body={BODY} />
      </ArticleContext.Provider>
    </AskContext.Provider>,
  );
}

beforeEach(forgetEnds);

describe("EndCard", () => {
  it("draws the title and the three ✓ rows once the end result is known", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const { container } = draw([CARD, answer()]);
    expect(container.querySelector(".bear-end-card")?.textContent).toContain(endStrings.title("D5"));
    const rows = [...container.querySelectorAll(".bear-end-row")];
    expect(rows).toHaveLength(3);
    expect(rows[0]?.textContent).toBe(`✓ ${endStrings.recorded("09:05")}`);
    expect(rows[1]?.textContent).toBe(`✓ ${endStrings.next("D6", "2026-12-16")}`);
    expect(rows[2]?.textContent).toBe(`✓ ${endStrings.done}`);
    expect(rows[2]?.hasAttribute("data-ok")).toBe(true);
    expect(rows[2]?.hasAttribute("data-run")).toBe(false);
  });

  it("shows 学根 working while the answer has not arrived", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const { container } = draw([CARD]);
    const row = container.querySelector(".bear-end-row:last-of-type");
    expect(row?.textContent).toBe(`◌ ${endStrings.working}`);
    expect(row?.hasAttribute("data-run")).toBe(true);
    expect(row?.hasAttribute("data-ok")).toBe(false);
  });


  it("等回答时写「等你点头」，不显示补完了和量 / 难度反馈", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const asked: ChatMessage = {
      id: "a2",
      role: "assistant",
      markdown: "",
      streaming: false,
      toolCalls: [
        {
          toolCallId: "t1",
          toolName: "ask_user",
          argsSummary: "",
          status: "success",
          ask: { question: "要收课写库吗？", options: [{ label: "全部写入" }, { label: "这次不写" }] },
        },
      ],
    };
    const article = articleStateOf({ 1: "right" }, vi.fn(() => null));
    const { container } = drawInArticle(article, vi.fn(), [CARD, asked]);
    const row = container.querySelector(".bear-end-row[data-wait]");
    expect(row?.textContent).toBe(endStrings.waiting);
    expect(row?.hasAttribute("data-ok")).toBe(false);
    expect(container.textContent).not.toContain(endStrings.done);
    expect(container.querySelector(".bear-end-feedback")).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("补完了才显示量 / 难度反馈", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const article = articleStateOf({ 1: "right" }, vi.fn(() => null));
    const { container } = drawInArticle(article);
    const rows = [...container.querySelectorAll(".bear-end-row")];
    expect(rows[2]?.textContent).toBe(`✓ ${endStrings.done}`);
    expect(container.querySelector(".bear-end-feedback")).not.toBeNull();
    expect(screen.getAllByRole("radio")).toHaveLength(6);
  });

  it("学根出错停下时写「学根中途停了，没补完」", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const failed: ChatMessage = { id: "a2", role: "assistant", markdown: "", streaming: false, toolCalls: [], errorMessage: "连接断了" };
    const { container } = draw([CARD, failed]);
    const row = container.querySelector(".bear-end-row:last-of-type");
    expect(row?.textContent).toBe(endStrings.failed);
  });

  it("busy 时即使回答文字到了仍写「在写」", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const { container } = draw([CARD, answer()], vi.fn(), undefined, true);
    const row = container.querySelector(".bear-end-row:last-of-type");
    expect(row?.textContent).toBe(`◌ ${endStrings.working}`);
  });

  it("sends 撤销下课 with the undo-close marker", async () => {
    const send = vi.fn();
    rememberEnd(RESULT.heading, RESULT, "09:05");
    draw([CARD, answer()], send);
    await userEvent.click(screen.getByRole("button", { name: endStrings.undo }));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(withActionMarker(strings.lesson.undoClosePrompt, "undo-close"));
  });

  it("falls back to the title and the third row when the result is gone", () => {
    const { container } = draw([CARD]);
    expect(container.querySelector(".bear-end-card")?.textContent).toContain(endStrings.title("D5"));
    const rows = [...container.querySelectorAll(".bear-end-row")];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toBe(`◌ ${endStrings.working}`);
  });

  it("学根补完后，卡上的下一节改用 useNextLesson 那一份（没打勾是 D9）", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const { container } = draw([CARD, answer()], vi.fn(), { id: "D9", date: "2026-12-25" });
    const rows = [...container.querySelectorAll(".bear-end-row")];
    expect(rows[1]?.textContent).toBe(`✓ ${endStrings.next("D9", "2026-12-25")}`);
  });

  it("学根补完打了勾，卡上的下一节也是 useNextLesson 那一份（下一节 D8）", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const { container } = draw([CARD, answer()], vi.fn(), { id: "D8", date: "2026-12-14" });
    const rows = [...container.querySelectorAll(".bear-end-row")];
    expect(rows[1]?.textContent).toBe(`✓ ${endStrings.next("D8", "2026-12-14")}`);
  });

  it("学根还没补完时照下课时算的 next，不换成补完后的那节", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const { container } = draw([CARD], vi.fn(), { id: "D9", date: "2026-12-25" });
    const rows = [...container.querySelectorAll(".bear-end-row")];
    expect(rows[1]?.textContent).toBe(`✓ ${endStrings.next("D6", "2026-12-16")}`);
  });

  it("leaves out the next-lesson row when the course has no next lesson", () => {
    rememberEnd(RESULT.heading, { ...RESULT, next: null }, "09:05");
    const { container } = draw([CARD, answer()]);
    const rows = [...container.querySelectorAll(".bear-end-row")];
    expect(rows).toHaveLength(2);
    expect(rows[1]?.textContent).toBe(`✓ ${endStrings.done}`);
  });

  it("has ArticleContext 时多两行统计", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const { container } = drawInArticle(articleStateOf({ 1: "right", 2: "skipped" }));
    const rows = [...container.querySelectorAll(".bear-end-row")];
    expect(rows).toHaveLength(5);
    expect(rows[3]?.textContent).toBe(endArticle.cards(2, 2, 1, 1));
    expect(rows[4]?.textContent).toBe(endArticle.checks({ right: 1, partial: 0, wrong: 0, skipped: 1 }, 1));
    expect(rows[3]?.textContent).toContain("学习卡 2 张");
    expect(rows[4]?.textContent).toBe("小题：对 1 · 跳过 1 · 提问 1 次");
  });

  it("两项都选后发一次反馈，改选再发一次", async () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const send = vi.fn();
    const article = articleStateOf({ 1: "right" }, vi.fn(() => null));
    const { container } = drawInArticle(article, send);
    await userEvent.click(screen.getByRole("radio", { name: "偏多" }));
    expect(send).not.toHaveBeenCalled();
    expect(container.querySelector(".bear-end-tip")).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "吃力" }));
    expect(send).toHaveBeenCalledTimes(1);
    const first = send.mock.calls[0]?.[0] as string;
    expect(first).toContain("量 偏多 · 难度 吃力");
    expect(first.startsWith("这节课的反馈：量 偏多 · 难度 吃力。")).toBe(true);
    expect(first).toContain("⟦xuegen:answers||下课反馈⟧");
    expect(container.querySelector(".bear-end-tip")?.textContent).toBe(endArticle.tip);
    await userEvent.click(screen.getByRole("radio", { name: "刚好" }));
    expect(send).toHaveBeenCalledTimes(2);
    const second = send.mock.calls[1]?.[0] as string;
    expect(second).toContain("量 刚好 · 难度 吃力");
  });
});
