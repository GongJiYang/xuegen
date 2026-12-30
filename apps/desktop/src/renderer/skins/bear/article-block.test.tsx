import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import type { LessonReview, LessonReviewIssue } from "@shared/lesson-calls.js";
import { articleCards, articleView } from "../../core/lesson-article/cards.js";
import type { CardCheck } from "../../core/lesson-article/card-check.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { CardChecks } from "../../core/lesson-article/use-card-checks.js";
import type { LessonAsks, ParagraphAsk } from "../../core/lesson-article/use-lesson-asks.js";
import type { Reviews, ReviewState } from "../../core/lesson-article/use-reviews.js";
import { LessonViewContext, type LessonViewControl } from "../../core/lesson-views/context.js";
import { lessonCanvasEntry, readLessonViewPrefs } from "../../core/lesson-views/registry.js";
import { TermIndexContext } from "../../core/terms/context.js";
import type { TermInfo, TermIndex } from "../../core/terms/term-index.js";
import { ArticleBlock } from "./article-block.js";
import { Thread } from "./slots.js";

vi.mock("../../core/lesson-article/request.js", () => ({
  requestLessonCall: () => new Promise(() => undefined),
}));

beforeEach(() => {
  lessonCanvasEntry.on = true;
});

afterEach(() => {
  lessonCanvasEntry.on = false;
  cleanup();
});

function card(n: number, overrides: Partial<LessonCardView> = {}): LessonCardView {
  return {
    n,
    title: `第 ${n} 张的标题`,
    covers: [],
    paragraphs: [`第 ${n} 张的正文`],
    terms: [],
    ...overrides,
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

function messagesOf(...entries: LessonCardView[]): ChatMessage[] {
  return [
    {
      id: "a1",
      role: "assistant",
      markdown: "",
      streaming: false,
      toolCalls: entries.map(call),
    },
  ];
}

function termIndex(term: string, subject = "discrete"): TermIndex {
  const info: TermInfo = {
    key: term,
    term,
    en: null,
    definition: `${term}的定义`,
    page: term,
    path: `/wiki/${term}.md`,
    subjectId: subject,
    subjectTitle: subject,
    lesson: "D8",
    date: "2026-12-16",
  };
  return { byKey: new Map([[term, info]]), keys: [term] };
}

function idleCheck(n: number, question: string): CardCheck {
  return {
    n,
    question,
    draft: "",
    answer: null,
    status: "idle",
    feedback: null,
    hints: [],
    hinting: false,
    reported: false,
  };
}

function checksOf(check?: CardCheck): CardChecks {
  return {
    get: (_n, question) => check ?? idleCheck(_n, question),
    setDraft: vi.fn(),
    submit: vi.fn(),
    hint: vi.fn(),
    skip: vi.fn(),
    takeReport: vi.fn(() => null),
  };
}

function asksOf(notes: ParagraphAsk[] = []): LessonAsks {
  return {
    notesOf: vi.fn(() => notes),
    ask: vi.fn(),
    busy: vi.fn(() => false),
  };
}

function reviewsOf(overrides: Partial<Reviews> = {}): Reviews {
  return {
    stateOf: (entry): ReviewState =>
      entry.card.review === undefined
        ? { status: "none" }
        : { status: "done", review: entry.card.review },
    dismissed: () => false,
    dismiss: vi.fn(),
    fix: vi.fn(),
    fixedCount: () => 0,
    ...overrides,
  };
}

function stateOf(
  messages: ChatMessage[],
  current: number | null,
  overrides: Partial<ArticleState> = {},
): ArticleState {
  const cards = articleCards(messages);
  return {
    view: cards.length === 0 ? null : articleView(cards, current),
    layout: { opening: [], notes: [], failure: null, ending: null },
    writing: false,
    checks: checksOf(),
    asks: asksOf(),
    reviews: reviewsOf(),
    stack: { panes: [], open: vi.fn(), close: vi.fn(), closeAll: vi.fn(), activeLinks: new Set<string>() },
    next: vi.fn(),
    show: vi.fn(),
    focusN: null,
    focus: vi.fn(),
    ...overrides,
  };
}

function issue(claim: string): LessonReviewIssue {
  return { claim, book: "原书对照", fix: "按原书改" };
}

function review(verdict: LessonReview["verdict"], issues: LessonReviewIssue[] = []): LessonReview {
  return { verdict, issues, model: "m", same: false };
}

describe("ArticleBlock", () => {
  it("view 为 null 时不渲染", () => {
    const article: ArticleState = {
      view: null,
      layout: { opening: [], notes: [], failure: null, ending: null },
      writing: false,
      checks: checksOf(),
      asks: asksOf(),
      reviews: reviewsOf(),
      stack: { panes: [], open: vi.fn(), close: vi.fn(), closeAll: vi.fn(), activeLinks: new Set<string>() },
      next: vi.fn(),
      show: vi.fn(),
      focusN: null,
      focus: vi.fn(),
    };
    const { container } = render(<ArticleBlock article={article} />);
    expect(container.firstChild).toBeNull();
  });

  it("当前卡为 null 时不渲染", () => {
    const article: ArticleState = {
      view: articleView([], null),
      layout: { opening: [], notes: [], failure: null, ending: null },
      writing: false,
      checks: checksOf(),
      asks: asksOf(),
      reviews: reviewsOf(),
      stack: { panes: [], open: vi.fn(), close: vi.fn(), closeAll: vi.fn(), activeLinks: new Set<string>() },
      next: vi.fn(),
      show: vi.fn(),
      focusN: null,
      focus: vi.fn(),
    };
    const { container } = render(<ArticleBlock article={article} />);
    expect(container.firstChild).toBeNull();
  });

  it("3 张卡当前第 3 张时画 2 行读过的卡和当前卡标题与段落", () => {
    const article = stateOf(messagesOf(card(1), card(2), card(3)), 3);
    const { container } = render(<ArticleBlock article={article} />);
    const rows = container.querySelectorAll("button.bear-article-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("第 1 张的标题");
    expect(rows[1]?.textContent).toContain("第 2 张的标题");
    expect(container.querySelector(".bear-article-title")?.textContent).toBe("第 3 张的标题");
    expect(container.querySelector(".bear-article-p")?.textContent).toContain("第 3 张的正文");
    expect(container.querySelector(".bear-article-earlier")).toBeNull();
  });

  it("当前卡标题里的公式排成真公式", () => {
    const article = stateOf(messagesOf(card(1, { title: String.raw`$\sqrt2$ 无理与素数无穷` })), 1);
    const { container } = render(<ArticleBlock article={article} />);
    const title = container.querySelector(".bear-article-title");
    expect(title?.querySelector(".katex")).not.toBeNull();
    expect(title?.textContent).not.toContain("$");
  });

  it("读过 5 张时显示「前 2 张」，只画最近 3 行", () => {
    const entries = [1, 2, 3, 4, 5, 6].map((n) => card(n));
    const article = stateOf(messagesOf(...entries), 6);
    const { container } = render(<ArticleBlock article={article} />);
    expect(container.querySelector(".bear-article-earlier")?.textContent).toBe("前 2 张");
    const rows = container.querySelectorAll("button.bear-article-row");
    expect(rows).toHaveLength(3);
    expect(rows[0]?.textContent).toContain("第 3 张的标题");
  });

  it("点读过的行调 show(n)", () => {
    const article = stateOf(messagesOf(card(1), card(2), card(3)), 3);
    const { container } = render(<ArticleBlock article={article} />);
    fireEvent.click(container.querySelectorAll("button.bear-article-row")[1]!);
    expect(article.show).toHaveBeenCalledWith(2);
  });

  it("点「下一张 →」调 next", () => {
    const article = stateOf(messagesOf(card(1)), 1);
    render(<ArticleBlock article={article} />);
    fireEvent.click(screen.getByRole("button", { name: "下一张 →" }));
    expect(article.next).toHaveBeenCalledTimes(1);
  });

  it("writing 时按钮文字是「在写下一张…」且 disabled", () => {
    const article = stateOf(messagesOf(card(1)), 1, { writing: true });
    render(<ArticleBlock article={article} />);
    const button = screen.getByRole("button", { name: "在写下一张…" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it("有 pages 时显示「原书 pp.264–265」，标签带小节", () => {
    const entry = card(4, { section: "§5.1", pages: { from: 264, to: 265 } });
    const article = stateOf(messagesOf(entry), 4);
    const { container } = render(<ArticleBlock article={article} />);
    expect(container.querySelector(".bear-article-label")?.textContent).toBe("第 4 张 · §5.1");
    expect(container.querySelector(".bear-article-pages")?.textContent).toBe("原书 pp.264–265");
  });


  it("点「原书 pp.264–265」调 open 开原书列", () => {
    const entry = card(4, { pages: { from: 264, to: 265 } });
    const article = stateOf(messagesOf(entry), 4);
    render(<ArticleBlock article={article} />);
    fireEvent.click(screen.getByRole("button", { name: "原书 pp.264–265" }));
    expect(article.stack.open).toHaveBeenCalledWith(
      { kind: "book", from: 264, to: 265 },
      -1,
      "-1:book:264-265",
    );
  });

  it("点术语 span 调 open 开术语列并阻止冒泡", () => {
    const entry = card(1, { paragraphs: ["看这个空积。"] });
    const article = stateOf(messagesOf(entry), 1);
    const { container } = render(
      <TermIndexContext.Provider value={termIndex("空积")}>
        <ArticleBlock article={article} />
      </TermIndexContext.Provider>,
    );
    const span = container.querySelector<HTMLElement>('.xg-term[data-term="空积"]');
    expect(span).not.toBeNull();
    fireEvent.click(span!);
    expect(article.stack.open).toHaveBeenCalledWith(
      { kind: "term", term: "空积", subject: "discrete" },
      -1,
      "-1:term:discrete:空积",
    );
  });

  it("activeLinks 里的原书与术语链接带 data-open", () => {
    const entry = card(4, { pages: { from: 264, to: 265 }, paragraphs: ["看这个空积。"] });
    const article = stateOf(messagesOf(entry), 4, {
      stack: {
        panes: [],
        open: vi.fn(),
        close: vi.fn(),
        closeAll: vi.fn(),
        activeLinks: new Set(["-1:book:264-265", "-1:term:discrete:空积"]),
      },
    });
    const { container } = render(
      <TermIndexContext.Provider value={termIndex("空积")}>
        <ArticleBlock article={article} />
      </TermIndexContext.Provider>,
    );
    expect(container.querySelector(".bear-article-pages")?.hasAttribute("data-open")).toBe(true);
    expect(container.querySelector('.xg-term[data-term="空积"]')?.hasAttribute("data-open")).toBe(true);
  });

  it("review ok 显示已对照原书", () => {
    const entry = card(1, { review: review("ok") });
    const { container } = render(<ArticleBlock article={stateOf(messagesOf(entry), 1)} />);
    const badge = container.querySelector(".bear-article-review");
    expect(badge?.textContent).toBe(articleStrings.reviewOk);
    expect(badge?.getAttribute("data-state")).toBe("ok");
  });

  it("review doubt 显示存疑处数和黄框条目", () => {
    const entry = card(1, {
      review: review("doubt", [
        { claim: "上下限可以不同", book: "同一组上下限 m、n", fix: "三条都用同一组" },
        issue("乙"),
      ]),
    });
    const { container } = render(<ArticleBlock article={stateOf(messagesOf(entry), 1)} />);
    const badge = container.querySelector(".bear-article-review");
    expect(badge?.textContent).toBe(articleStrings.reviewDoubt(2));
    expect(badge?.getAttribute("data-state")).toBe("doubt");
    const doubt = container.querySelector(".bear-article-doubt");
    expect(doubt?.getAttribute("role")).toBe("note");
    const items = container.querySelectorAll(".bear-article-doubt-item");
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toContain(articleStrings.doubtTitle);
    expect(items[0]?.textContent).toContain("上下限可以不同");
    expect(items[0]?.textContent).toContain(`原书：同一组上下限 m、n`);
    expect(items[0]?.textContent).toContain("建议：三条都用同一组");
  });

  it("存疑里的反引号和公式排版，原书自己带前缀时不重复", () => {
    const entry = card(1, {
      review: review("doubt", [
        {
          claim: "看 `FailedValue X Y` 和 $a^2$",
          book: "原书：`FailedValue` 是 $x+1$",
          fix: "改成 `foo` 和 $y$",
        },
      ]),
    });
    const { container } = render(<ArticleBlock article={stateOf(messagesOf(entry), 1)} />);
    const item = container.querySelector(".bear-article-doubt-item")!;
    expect(item.querySelectorAll("code").length).toBeGreaterThanOrEqual(3);
    expect(item.querySelectorAll(".katex").length).toBeGreaterThanOrEqual(3);
    expect(item.textContent).not.toContain("`");
    expect(item.textContent).not.toContain("$");
    expect(item.textContent).not.toContain("原书：原书：");
  });

  it("checking 显示在对照原书和转圈", () => {
    const article = stateOf(messagesOf(card(1)), 1, {
      reviews: reviewsOf({ stateOf: () => ({ status: "checking" }) }),
    });
    const { container } = render(<ArticleBlock article={article} />);
    const badge = container.querySelector(".bear-article-review");
    expect(badge?.textContent).toBe(articleStrings.reviewing);
    expect(badge?.getAttribute("data-state")).toBe("checking");
    expect(badge?.querySelector(".bear-spin")).toBeTruthy();
  });

  it("failed 显示没对照成", () => {
    const article = stateOf(messagesOf(card(1)), 1, {
      reviews: reviewsOf({ stateOf: () => ({ status: "failed", error: "超时" }) }),
    });
    const { container } = render(<ArticleBlock article={article} />);
    const badge = container.querySelector(".bear-article-review");
    expect(badge?.textContent).toBe(articleStrings.reviewFailed);
    expect(badge?.getAttribute("data-state")).toBe("failed");
  });

  it("点「按原书改这张卡」调 fix，按钮显示在按原书改并禁用", () => {
    const entry = card(1, { review: review("doubt", [issue("甲")]) });
    const reviews = reviewsOf();
    const article = stateOf(messagesOf(entry), 1, { reviews });
    render(<ArticleBlock article={article} />);
    const fix = screen.getByRole("button", { name: articleStrings.fix });
    fireEvent.click(fix);
    expect(reviews.fix).toHaveBeenCalledWith(article.view?.current);
    const fixing = screen.getByRole("button", { name: articleStrings.fixing }) as HTMLButtonElement;
    expect(fixing.disabled).toBe(true);
  });

  it("点「我看过了，卡片没错」调 dismiss，黄框消失，角标仍是 1 处存疑", async () => {
    const entry = card(1, { review: review("doubt", [issue("甲")]) });
    const base = stateOf(messagesOf(entry), 1);
    const dismiss = vi.fn();
    function StatefulArticle() {
      const [dismissed, setDismissed] = useState(false);
      const reviews: Reviews = {
        ...base.reviews,
        dismissed: () => dismissed,
        dismiss: (card) => {
          dismiss(card);
          setDismissed(true);
        },
      };
      return <ArticleBlock article={{ ...base, reviews }} />;
    }
    const { container } = render(<StatefulArticle />);
    fireEvent.click(screen.getByRole("button", { name: articleStrings.keep }));
    expect(dismiss).toHaveBeenCalledWith(base.view?.current);
    await waitFor(() => expect(container.querySelector(".bear-article-doubt")).toBeNull());
    expect(container.querySelector(".bear-article-review")?.textContent).toBe(
      articleStrings.reviewDoubt(1),
    );
  });

  it("review unchecked 显示没对照原书，没有 review 不画", () => {
    const unchecked = card(1, { review: review("unchecked") });
    const first = render(<ArticleBlock article={stateOf(messagesOf(unchecked), 1)} />);
    expect(first.container.querySelector(".bear-article-review")?.textContent).toBe(articleStrings.reviewSkipped);
    expect(first.container.querySelector(".bear-article-review")?.getAttribute("data-state")).toBe("unchecked");
    cleanup();
    const second = render(<ArticleBlock article={stateOf(messagesOf(card(1)), 1)} />);
    expect(second.container.querySelector(".bear-article-review")).toBeNull();
  });

  it("有 check 时画小题、输入框和按钮", () => {
    const entry = card(1, { check: "为什么 0! = 1？" });
    const { container } = render(<ArticleBlock article={stateOf(messagesOf(entry), 1)} />);
    const check = container.querySelector(".bear-article-check");
    expect(check?.textContent).toContain(articleStrings.check);
    expect(check?.textContent).toContain("为什么 0! = 1？");
    expect(container.querySelector(".bear-article-check-input")).toBeTruthy();
    expect(screen.getByRole("button", { name: articleStrings.hint })).toBeTruthy();
    expect(screen.getByRole("button", { name: articleStrings.skip })).toBeTruthy();
    expect(screen.getByRole("button", { name: articleStrings.submit })).toBeTruthy();
  });

  it("空草稿时「交」disabled，输入后点「交」调 submit", () => {
    const entry = card(1, { check: "题目" });
    const check = idleCheck(1, "题目");
    const checks: CardChecks = {
      get: () => check,
      setDraft: vi.fn((_n: number, _question: string, text: string) => {
        check.draft = text;
      }),
      submit: vi.fn(),
      hint: vi.fn(),
      skip: vi.fn(),
      takeReport: vi.fn(() => null),
    };
    const article = () => stateOf(messagesOf(entry), 1, { checks });
    const { container, rerender } = render(<ArticleBlock article={article()} />);
    const submitBefore = screen.getByRole("button", {
      name: articleStrings.submit,
    }) as HTMLButtonElement;
    expect(submitBefore.disabled).toBe(true);
    const input = container.querySelector(".bear-article-check-input") as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: "我的答案" } });
    expect(checks.setDraft).toHaveBeenCalledWith(1, "题目", "我的答案");
    rerender(<ArticleBlock article={article()} />);
    const submitAfter = screen.getByRole("button", {
      name: articleStrings.submit,
    }) as HTMLButtonElement;
    expect(submitAfter.disabled).toBe(false);
    fireEvent.click(submitAfter);
    expect(checks.submit).toHaveBeenCalledWith(1, "题目");
  });

  it("输入后点「交」调 submit，⌘↵ 也提交", () => {
    const entry = card(1, { check: "题目" });
    const check = { ...idleCheck(1, "题目"), draft: "答案" };
    const checks = checksOf(check);
    const { container } = render(<ArticleBlock article={stateOf(messagesOf(entry), 1, { checks })} />);
    fireEvent.click(screen.getByRole("button", { name: articleStrings.submit }));
    expect(checks.submit).toHaveBeenCalledWith(1, "题目");
    const input = container.querySelector(".bear-article-check-input") as HTMLTextAreaElement;
    fireEvent.keyDown(input, { key: "Enter", metaKey: true });
    expect(checks.submit).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
    expect(checks.submit).toHaveBeenCalledTimes(3);
  });

  it("点「提示」「跳过」调对应动作，提示中 disabled", () => {
    const entry = card(1, { check: "题目" });
    const checks = checksOf(idleCheck(1, "题目"));
    render(<ArticleBlock article={stateOf(messagesOf(entry), 1, { checks })} />);
    fireEvent.click(screen.getByRole("button", { name: articleStrings.hint }));
    expect(checks.hint).toHaveBeenCalledWith(1, "题目");
    fireEvent.click(screen.getByRole("button", { name: articleStrings.skip }));
    expect(checks.skip).toHaveBeenCalledWith(1, "题目");
    cleanup();
    const busy = checksOf({ ...idleCheck(1, "题目"), hinting: true });
    render(<ArticleBlock article={stateOf(messagesOf(entry), 1, { checks: busy })} />);
    const hint = screen.getByRole("button", { name: articleStrings.hint }) as HTMLButtonElement;
    expect(hint.disabled).toBe(true);
    fireEvent.click(hint);
    expect(busy.hint).not.toHaveBeenCalled();
  });

  it("grading 显示在批改…；right 显示对和反馈；failed 显示再交一次和错误", () => {
    const entry = card(1, { check: "题目" });
    const grading = render(
      <ArticleBlock
        article={stateOf(messagesOf(entry), 1, {
          checks: checksOf({ ...idleCheck(1, "题目"), status: "grading" }),
        })}
      />,
    );
    expect(grading.container.querySelector(".bear-article-check-wait")?.textContent).toBe(
      articleStrings.grading,
    );
    expect(grading.container.querySelector(".bear-article-check-input")).toBeNull();
    cleanup();
    const right = render(
      <ArticleBlock
        article={stateOf(messagesOf(entry), 1, {
          checks: checksOf({
            ...idleCheck(1, "题目"),
            status: "right",
            answer: "答案",
            feedback: "很好",
          }),
        })}
      />,
    );
    expect(right.container.querySelector(".bear-pill")?.textContent).toBe(articleStrings.verdict.right);
    expect(right.container.querySelector(".bear-article-check-result")?.textContent).toContain("很好");
    cleanup();
    const failed = render(
      <ArticleBlock
        article={stateOf(messagesOf(entry), 1, {
          checks: checksOf({ ...idleCheck(1, "题目"), status: "failed", feedback: "超时" }),
        })}
      />,
    );
    expect(screen.getByRole("button", { name: articleStrings.retry })).toBeTruthy();
    expect(failed.container.querySelector(".bear-article-check-error")?.textContent).toBe("超时");
  });

  it("段落带 data-para 和 tabIndex，点「问 ⌘↵」或聚焦按 ⌘↵ 调 onAsk", () => {
    const entry = card(1, { paragraphs: ["第一段", "第二段"] });
    const onAsk = vi.fn();
    const { container } = render(<ArticleBlock article={stateOf(messagesOf(entry), 1)} onAsk={onAsk} />);
    const paragraphs = container.querySelectorAll<HTMLElement>(".bear-article-p");
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0]?.dataset.para).toBe("0");
    expect(paragraphs[1]?.dataset.para).toBe("1");
    expect(paragraphs[0]?.tabIndex).toBe(0);
    fireEvent.click(paragraphs[1]!.querySelector(".bear-article-p-ask")!);
    expect(onAsk).toHaveBeenCalledWith(1);
    fireEvent.keyDown(paragraphs[0]!, { key: "Enter", metaKey: true });
    expect(onAsk).toHaveBeenCalledWith(0);
    fireEvent.keyDown(paragraphs[0]!, { key: "Enter", ctrlKey: true });
    expect(onAsk).toHaveBeenCalledTimes(3);
  });

  it("有历史问答的段落带 data-asked，右侧显示「问 1」且点它调 onAsk", () => {
    const entry = card(1, { paragraphs: ["第一段", "第二段"] });
    const asks = asksOf([
      { paragraph: 0, question: "为什么", answer: "因为", error: null, at: "2026-12-20T01:00:00.000Z" },
    ]);
    const onAsk = vi.fn();
    const { container } = render(
      <ArticleBlock article={stateOf(messagesOf(entry), 1, { asks })} onAsk={onAsk} />,
    );
    const paragraphs = container.querySelectorAll<HTMLElement>(".bear-article-p");
    expect(paragraphs[0]?.dataset.asked).toBe("");
    expect(paragraphs[1]?.dataset.asked).toBeUndefined();
    const mark = paragraphs[0]!.querySelector(".bear-article-p-mark") as HTMLButtonElement;
    expect(mark.textContent).toBe("问 1");
    fireEvent.click(mark);
    expect(onAsk).toHaveBeenCalledWith(0);
  });

  it("skipped 显示跳过了", () => {
    const entry = card(1, { check: "题目" });
    const { container } = render(
      <ArticleBlock
        article={stateOf(messagesOf(entry), 1, {
          checks: checksOf({ ...idleCheck(1, "题目"), status: "skipped" }),
        })}
      />,
    );
    expect(container.querySelector(".bear-article-check-wait")?.textContent).toBe(articleStrings.skipped);
  });
});

describe("文章列接进 Thread", () => {
  it("画布式只画画布，不画文章列与对话流，但保留右边学习栏", () => {
    const messages = messagesOf(card(1, { title: "第 1 张的标题" }));
    const { container } = render(
      <Thread
        termReader={null}
        header={null}
        older={null}
        messages={messages}
        thinking={false}
        noModels={false}
        modelsReason={null}
        intro={null}
        systemNotes={[]}
        activity={null}
        pin={null}
        book={{ slug: "s", short: "S", head: "S · 自己读", groups: [], digests: [] }}
        renderMessage={(message) => <p>{message.id}</p>}
      />,
    );
    expect(container.querySelector(".bear-canvas")).toBeTruthy();
    expect(container.querySelector(".bear-article-layout")).toBeNull();
    expect(container.querySelector(".bear-turn-part")).toBeNull();
    expect(container.querySelector(".bear-thread-wrap.has-study")).not.toBeNull();
  });

  it("有讲解卡的旧会话按对话显示，讲解卡看得到", () => {
    lessonCanvasEntry.on = false;
    const messages = messagesOf(card(1, { title: "旧课里的卡" }));
    const { container } = render(
      <Thread
        termReader={null}
        header={null}
        older={null}
        messages={messages}
        thinking={false}
        noModels={false}
        modelsReason={null}
        intro={null}
        systemNotes={[]}
        activity={null}
        pin={null}
        renderMessage={() => null}
      />,
    );
    expect(container.querySelector(".bear-canvas")).toBeNull();
    expect(container.querySelector(".bear-turn-part")).toBeTruthy();
    expect(container.querySelector(".bear-article-title")?.textContent).toBe("旧课里的卡");
  });

  it("对话式时画对话流与学习卡块，不画文章列", () => {
    const messages = messagesOf(card(1, { title: "对话里的卡" }));
    const control: LessonViewControl = {
      prefs: readLessonViewPrefs({ lessonView: "chat" }),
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
          messages={messages}
          thinking={false}
          noModels={false}
          modelsReason={null}
          intro={null}
          systemNotes={[]}
          activity={null}
          pin={null}
          renderMessage={(message) => <p>{message.id}</p>}
        />
      </LessonViewContext.Provider>,
    );
    expect(container.querySelector(".bear-article-layout")).toBeNull();
    expect(container.querySelector(".bear-turn-part")).toBeTruthy();
    expect(container.querySelector(".bear-article-title")?.textContent).toBe("对话里的卡");
  });
});
