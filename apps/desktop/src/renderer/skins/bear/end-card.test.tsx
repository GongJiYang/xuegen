import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setTodayOverride } from "../../core/today.js";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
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
import { lessonActions } from "../../core/chat/lesson-actions.js";
import { endStrings } from "../../core/chat/end-strings.js";
import { forgetEnds, rememberEnd } from "../../core/chat/end-results.js";
import { NextLessonContext, type NextLesson } from "../../core/course-compact/next-lesson-context.js";
import { strings } from "../../core/strings.js";
import { compactStrings } from "../../core/course-compact/strings.js";
import { CanvasEndContext } from "./canvas-end-context.js";
import * as client from "../../core/client.js";
import { EndCard } from "./end-card.js";
import { StudyRouteContext, type StudyRouteView } from "./study-route.js";
import { Composer } from "./composer.js";
import type { ComposerProps } from "../contract.js";
import { clearComposerNote, publishComposerNote, type ComposerNote } from "../../core/lesson-canvas/composer-note.js";

let activeNote: ComposerNote | null = null;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  if (activeNote !== null) {
    act(() => {
      clearComposerNote(activeNote!);
    });
    activeNote = null;
  }
});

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

beforeEach(() => {
  forgetEnds();
  vi.spyOn(client, "data").mockResolvedValue({ ok: true, data: null });
});

beforeEach(() => setTodayOverride("2026-12-14"));
afterEach(() => setTodayOverride(null));

describe("EndCard", () => {
  it("draws the title and the three ✓ rows once the end result is known", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const { container } = draw([CARD, answer()]);
    expect(container.querySelector(".bear-end-card")?.textContent).toContain(endStrings.title("D5"));
    const rows = [...container.querySelectorAll(".bear-end-row")];
    expect(rows).toHaveLength(3);
    expect(rows[0]?.textContent).toBe(`✓ ${endStrings.recordedDone("09:05")}`);
    expect(rows[1]?.textContent).toBe(`✓ ${endStrings.next("D6", "2026-12-16")}`);
    expect(rows[2]?.textContent).toBe(`✓ ${endStrings.done}`);
    expect(rows[2]?.hasAttribute("data-ok")).toBe(true);
    expect(rows[2]?.hasAttribute("data-run")).toBe(false);
  });

  it("shows 学根 working while the answer has not arrived", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const { container } = draw([CARD]);
    const rows = [...container.querySelectorAll(".bear-end-row")];
    expect(rows[0]?.textContent).toBe(`✓ ${endStrings.recorded("09:05")}`);
    expect(rows[0]?.textContent).toContain("还没打勾");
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
    const rows = [...container.querySelectorAll(".bear-end-row")];
    expect(rows[0]?.textContent).toBe(`✓ ${endStrings.recorded("09:05")}`);
    expect(rows[0]?.textContent).toContain("还没打勾");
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

  it("隔天再看，下课卡上没有「撤销下课」（撤销只退最近一次）", () => {
    setTodayOverride("2026-12-15");
    draw([CARD, answer()]);
    expect(screen.queryByRole("button", { name: endStrings.undo })).toBeNull();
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

  it("有三句时记录、学习卡和检查收进默认收起的详情，量 / 难度仍在外面", async () => {
    const summary = {
      lesson: "D5",
      state: "done" as const,
      reached: "两条定理都讲了",
      left: "没有",
      next: "先回扣定义",
    };
    vi.spyOn(client, "data").mockResolvedValue({ ok: true, data: summary });
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const article = articleStateOf({ 1: "right", 2: "skipped" });
    const { container } = drawInArticle(article, vi.fn(), [CARD, answer()]);
    await waitFor(() => expect(container.querySelector(".bear-end-summary")).not.toBeNull());
    const details = container.querySelector("details");
    expect(details?.hasAttribute("open")).toBe(false);
    expect(details?.querySelector("summary")?.textContent).toBe(endStrings.details);
    const rows = [...(details?.querySelectorAll(".bear-end-row") ?? [])];
    expect(rows[0]?.textContent).toBe(endStrings.recordedDone("09:05"));
    expect(rows[1]?.textContent).toContain("学习卡 2 张");
    expect(rows[2]?.textContent).toBe("小题：对 1 · 跳过 1 · 提问 1 次");
    expect(details?.querySelector(".bear-end-feedback")).toBeNull();
    expect(container.querySelector(".bear-end-feedback")).not.toBeNull();
    expect(container.querySelector(".bear-end-summary")?.querySelector(".bear-end-feedback")).toBeNull();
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


function drawCanvas(
  messages: ChatMessage[],
  send = vi.fn(),
  nextLesson?: NextLesson | null,
  renderMessage: (message: ChatMessage, thinking: boolean) => React.ReactNode = (message) => (
    <div data-report>{message.markdown}</div>
  ),
) {
  return render(
    <CanvasEndContext.Provider value={renderMessage}>
      <AskContext.Provider value={{ messages, answer: vi.fn(), send, streaming: false }}>
        <NextLessonContext.Provider value={nextLesson}>
          <EndCard message={CARD} body={BODY} />
        </NextLessonContext.Provider>
      </AskContext.Provider>
    </CanvasEndContext.Provider>,
  );
}

describe("EndCard 在画布里", () => {
  it("done 时写「学根补完了」，下面画汇报原文，最下面是接着学主按钮", async () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const report: ChatMessage = {
      id: "a1",
      role: "assistant",
      markdown: "D5 打了勾，新建概念页 2 个。",
      streaming: false,
      toolCalls: [],
    };
    const messages = [CARD, report];
    const send = vi.fn();
    const seen: ChatMessage[] = [];
    const { container } = drawCanvas(messages, send, { id: "D6", date: "2026-12-16" }, (message) => {
      seen.push(message);
      return <div data-report>{message.markdown}</div>;
    });
    const rows = [...container.querySelectorAll(".bear-end-row")];
    expect(rows[0]?.textContent).toBe(`✓ ${endStrings.recordedDone("09:05")}`);
    expect(rows[0]?.textContent).not.toContain("还没打勾");
    expect(rows[2]?.textContent).toBe(`✓ ${endStrings.doneHere}`);
    expect(container.textContent).not.toContain(endStrings.done);
    await waitFor(() =>
      expect(container.querySelector(".bear-end-report")?.textContent).toContain("D5 打了勾，新建概念页 2 个。"),
    );
    const rendered = seen.find((message) => message.id.startsWith("canvas-end-report"));
    expect(rendered).toMatchObject({ role: "assistant", toolCalls: [], markdown: "D5 打了勾，新建概念页 2 个。" });
    expect(messages.some((message) => message.id === rendered?.id)).toBe(false);
    const ahead = screen.getByRole("button", { name: compactStrings.ahead("D6") });
    await userEvent.click(ahead);
    await userEvent.click(ahead);
    expect(send).toHaveBeenCalledTimes(1);
    const expected = lessonActions("ctm", messages, "D6", false).find((action) => action.label === compactStrings.ahead("D6"));
    expect(send).toHaveBeenCalledWith(expected?.text);
    expect((ahead as HTMLButtonElement).disabled).toBe(true);
  });

  it("接着学先去画布讲下一节，画布返回 true 时不在对话里发消息", async () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const send = vi.fn();
    const study = vi.fn(() => true);
    const route = {
      pending: null,
      consume: vi.fn(),
      study,
      openCanvas: vi.fn(() => true),
      routeOf: vi.fn(),
      labelOf: vi.fn(),
    } as unknown as StudyRouteView;
    render(
      <StudyRouteContext.Provider value={route}>
        <CanvasEndContext.Provider value={() => null}>
          <AskContext.Provider value={{ messages: [CARD, answer()], answer: vi.fn(), send, streaming: false }}>
            <NextLessonContext.Provider value={{ id: "D6", date: "2026-12-16" }}>
              <EndCard message={CARD} body={BODY} />
            </NextLessonContext.Provider>
          </AskContext.Provider>
        </CanvasEndContext.Provider>
      </StudyRouteContext.Provider>,
    );
    await userEvent.click(screen.getByRole("button", { name: compactStrings.ahead("D6") }));
    expect(study).toHaveBeenCalledWith("ctm", "D6");
    expect(send).not.toHaveBeenCalled();
  });

  it("画布返回 false 时接着学照旧在对话里发消息", async () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const send = vi.fn();
    const study = vi.fn(() => false);
    const route = {
      pending: null,
      consume: vi.fn(),
      study,
      openCanvas: vi.fn(() => false),
      routeOf: vi.fn(),
      labelOf: vi.fn(),
    } as unknown as StudyRouteView;
    render(
      <StudyRouteContext.Provider value={route}>
        <CanvasEndContext.Provider value={() => null}>
          <AskContext.Provider value={{ messages: [CARD, answer()], answer: vi.fn(), send, streaming: false }}>
            <NextLessonContext.Provider value={{ id: "D6", date: "2026-12-16" }}>
              <EndCard message={CARD} body={BODY} />
            </NextLessonContext.Provider>
          </AskContext.Provider>
        </CanvasEndContext.Provider>
      </StudyRouteContext.Provider>,
    );
    await userEvent.click(screen.getByRole("button", { name: compactStrings.ahead("D6") }));
    expect(study).toHaveBeenCalledWith("ctm", "D6");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("没有下一节时画布里没有接着学按钮", async () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const { container } = drawCanvas([CARD, answer()], vi.fn(), null);
    expect(container.querySelector(".bear-end-ahead")).toBeNull();
    expect(screen.queryByRole("button", { name: compactStrings.ahead("D6") })).toBeNull();
    await waitFor(() => expect(container.querySelector(".bear-end-report")?.textContent).toContain("补完了"));
  });

  it("对话式里不写「学根补完了」、不画汇报、没有接着学按钮", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const { container } = draw([CARD, answer()], vi.fn(), { id: "D6", date: "2026-12-16" });
    const rows = [...container.querySelectorAll(".bear-end-row")];
    expect(rows[2]?.textContent).toBe(`✓ ${endStrings.done}`);
    expect(container.querySelector(".bear-end-report")).toBeNull();
    expect(container.querySelector(".bear-end-ahead")).toBeNull();
    expect(screen.queryByRole("button", { name: compactStrings.ahead("D6") })).toBeNull();
  });

  it("换成别的课次编号一样能画汇报和按钮", async () => {
    const body = endStrings.prompt("第 7 讲", "2026-12-14-01（下课：第 7 讲 · 小结待写）");
    const card = user(withActionMarker(body, "close-finish", { slug: "ctm", title: "离散" }));
    const report: ChatMessage = { id: "a1", role: "assistant", markdown: "第 7 讲补完了", streaming: false, toolCalls: [] };
    const { container } = render(
      <CanvasEndContext.Provider value={(message) => <div data-report>{message.markdown}</div>}>
        <AskContext.Provider value={{ messages: [card, report], answer: vi.fn(), send: vi.fn(), streaming: false }}>
          <NextLessonContext.Provider value={{ id: "第 8 讲", date: "2026-12-16" }}>
            <EndCard message={card} body={body} />
          </NextLessonContext.Provider>
        </AskContext.Provider>
      </CanvasEndContext.Provider>,
    );
    await waitFor(() => expect(container.querySelector(".bear-end-report")?.textContent).toContain("第 7 讲补完了"));
    expect(screen.getByRole("button", { name: compactStrings.ahead("第 8 讲") })).toBeTruthy();
  });
});


describe("EndCard 画布里长汇报", () => {
  it("汇报块只装汇报，接着学按钮在滚动块外面", async () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const longReport = Array.from({ length: 24 }, (_, index) => `第 ${index + 1} 行汇报`).join("\n");
    const report: ChatMessage = { id: "a1", role: "assistant", markdown: longReport, streaming: false, toolCalls: [] };
    const { container } = drawCanvas([CARD, report], vi.fn(), { id: "D6", date: "2026-12-16" });
    await waitFor(() =>
      expect(container.querySelector(".bear-end-report")?.textContent).toContain("第 24 行汇报"),
    );
    const block = container.querySelector(".bear-end-report");
    expect(block?.textContent).toContain("第 24 行汇报");
    expect(block?.querySelector(".bear-end-ahead")).toBeNull();
    expect(block?.querySelector("button")).toBeNull();
    expect(container.querySelector(".bear-end-ahead")?.textContent).toBe(compactStrings.ahead("D6"));
  });

  it("对话式 done 时学习记录那行也不带「还没打勾」", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const { container } = draw([CARD, answer()]);
    const rows = [...container.querySelectorAll(".bear-end-row")];
    expect(rows[0]?.textContent).toBe(`✓ ${endStrings.recordedDone("09:05")}`);
    expect(rows[0]?.textContent).not.toContain("还没打勾");
  });
});

function composerActions(messages: ChatMessage[], next: string | null): ComposerProps["lessonActions"] {
  return lessonActions("ctm", messages, next, false).map((action) => ({
    label: action.label,
    hint: action.hint,
    run: vi.fn(),
    options: action.options.map((option) => ({ label: option.label, run: vi.fn() })),
    ...(action.onEndCard === true ? { onEndCard: true as const } : {}),
  }));
}

function composerProps(actions: ComposerProps["lessonActions"]): ComposerProps {
  return {
    streaming: false,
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
    lessonActions: actions,
  };
}

describe("EndCard 和输入框只留一个撤销和接着学", () => {
  it("用下课收课后整个界面只有一个撤销下课，卡上点的发的话和以前一样", async () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const messages = [CARD, answer()];
    const actions = composerActions(messages, null);
    const expected = lessonActions("ctm", messages, null, false).find((action) => action.label === endStrings.undo)?.text;
    activeNote = publishComposerNote("贴在第 1 节旁", true);
    const send = vi.fn();
    render(
      <CanvasEndContext.Provider value={() => null}>
        <AskContext.Provider value={{ messages, answer: vi.fn(), send, streaming: false }}>
          <EndCard message={CARD} body={BODY} />
          <Composer {...composerProps(actions)} />
        </AskContext.Provider>
      </CanvasEndContext.Provider>,
    );
    const undos = screen.getAllByRole("button", { name: endStrings.undo });
    expect(undos).toHaveLength(1);
    expect(undos[0]?.closest(".bear-end-card")).not.toBeNull();
    await userEvent.click(undos[0]!);
    expect(send).toHaveBeenCalledWith(expected);
  });

  it("补完且有下一节时整个界面只有一个接着学，在下课卡上", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const messages = [CARD, answer()];
    const actions = composerActions(messages, "D6");
    activeNote = publishComposerNote("贴在第 1 节旁", true);
    render(
      <CanvasEndContext.Provider value={() => null}>
        <AskContext.Provider value={{ messages, answer: vi.fn(), send: vi.fn(), streaming: false }}>
          <NextLessonContext.Provider value={{ id: "D6", date: "2026-12-16" }}>
            <EndCard message={CARD} body={BODY} />
            <Composer {...composerProps(actions)} />
          </NextLessonContext.Provider>
        </AskContext.Provider>
      </CanvasEndContext.Provider>,
    );
    const ahead = screen.getAllByRole("button", { name: compactStrings.ahead("D6") });
    expect(ahead).toHaveLength(1);
    expect(ahead[0]?.closest(".bear-end-card")).not.toBeNull();
    expect(screen.getAllByRole("button", { name: endStrings.undo })).toHaveLength(1);
  });
});
