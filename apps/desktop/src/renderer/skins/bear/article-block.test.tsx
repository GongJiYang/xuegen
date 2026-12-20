import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import type { LessonReview, LessonReviewIssue } from "@shared/lesson-calls.js";
import { articleCards, articleView } from "../../core/lesson-article/cards.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import { ArticleBlock } from "./article-block.js";
import { Thread } from "./slots.js";

afterEach(cleanup);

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

function stateOf(messages: ChatMessage[], current: number | null, overrides: Partial<ArticleState> = {}): ArticleState {
  const cards = articleCards(messages);
  return {
    view: cards.length === 0 ? null : articleView(cards, current),
    writing: false,
    next: vi.fn(),
    show: vi.fn(),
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
    const article: ArticleState = { view: null, writing: false, next: vi.fn(), show: vi.fn() };
    const { container } = render(<ArticleBlock article={article} />);
    expect(container.firstChild).toBeNull();
  });

  it("当前卡为 null 时不渲染", () => {
    const article: ArticleState = {
      view: articleView([], null),
      writing: false,
      next: vi.fn(),
      show: vi.fn(),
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

  it("review ok 显示已对照原书", () => {
    const entry = card(1, { review: review("ok") });
    const { container } = render(<ArticleBlock article={stateOf(messagesOf(entry), 1)} />);
    const badge = container.querySelector(".bear-article-review");
    expect(badge?.textContent).toBe(articleStrings.reviewOk);
    expect(badge?.getAttribute("data-state")).toBe("ok");
  });

  it("review doubt 显示存疑处数", () => {
    const entry = card(1, { review: review("doubt", [issue("甲"), issue("乙")]) });
    const { container } = render(<ArticleBlock article={stateOf(messagesOf(entry), 1)} />);
    const badge = container.querySelector(".bear-article-review");
    expect(badge?.textContent).toBe(articleStrings.reviewDoubt(2));
    expect(badge?.getAttribute("data-state")).toBe("doubt");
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

  it("有 check 时画小题和内容", () => {
    const entry = card(1, { check: "为什么 0! = 1？" });
    const { container } = render(<ArticleBlock article={stateOf(messagesOf(entry), 1)} />);
    const check = container.querySelector(".bear-article-check");
    expect(check?.textContent).toContain(articleStrings.check);
    expect(check?.textContent).toContain("为什么 0! = 1？");
  });
});

describe("文章列接进 Thread", () => {
  it("文章式只画文章列与页边，不画对话流，也不画右边学习栏", () => {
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
    expect(container.querySelector(".bear-article-layout")).toBeTruthy();
    expect(container.querySelector(".bear-article-margin")).toBeTruthy();
    expect(container.querySelector(".bear-article-title")?.textContent).toBe("第 1 张的标题");
    expect(container.querySelector(".bear-turn-part")).toBeNull();
    expect(container.querySelector(".bear-thread-wrap.has-study")).toBeNull();
  });
});
