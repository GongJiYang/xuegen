import { useContext, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import { ArticleContext } from "../../core/lesson-article/article-context.js";
import { articleCards, articleView } from "../../core/lesson-article/cards.js";
import type { ArticleLayout } from "../../core/lesson-article/layout.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { CardChecks } from "../../core/lesson-article/use-card-checks.js";
import type { LessonAsks } from "../../core/lesson-article/use-lesson-asks.js";
import { withActionMarker } from "../../core/chat/action-marker.js";
import { ArticleColumn } from "./article-column.js";

afterEach(cleanup);

function card(n: number): LessonCardView {
  return { n, title: `第 ${n} 张的标题`, covers: [], paragraphs: [`第 ${n} 张的正文`], terms: [] };
}

function call(n: number): ToolCallView {
  return { toolCallId: `t${n}`, toolName: "lesson_card", argsSummary: "", status: "success", card: card(n) };
}

function messagesOf(...ns: number[]): ChatMessage[] {
  if (ns.length === 0) return [];
  return [{ id: "a1", role: "assistant", markdown: "", streaming: false, toolCalls: ns.map(call) }];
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

function stateOf(current: number | null, ...ns: number[]): ArticleState {
  const cards = articleCards(messagesOf(...ns));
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

function emptyLayout(overrides: Partial<ArticleLayout> = {}): ArticleLayout {
  return { opening: [], notes: [], failure: null, ending: null, ...overrides };
}

function failureMessage(): ChatMessage {
  return {
    id: "a9",
    role: "assistant",
    markdown: "",
    streaming: false,
    toolCalls: [],
    errorMessage: "terminated",
  };
}

describe("ArticleColumn", () => {
  it("view 为 null 时不渲染", () => {
    const { container } = render(
      <ArticleColumn
        article={stateOf(null)}
        layout={emptyLayout()}
        renderMessage={() => null}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("有卡时画 ArticleBlock", () => {
    const { container } = render(
      <ArticleColumn
        article={stateOf(1, 1)}
        layout={emptyLayout()}
        renderMessage={() => null}
      />,
    );
    expect(container.querySelector(".bear-article-title")?.textContent).toBe("第 1 张的标题");
  });

  it("只显示当前卡的 notes，别的卡的不显示", () => {
    const layout = emptyLayout({
      notes: [
        { key: "u1", cardN: 1, question: "第一张的问题", answer: "第一张的回答", streaming: false },
        { key: "u2", cardN: 2, question: "第二张的问题", answer: "第二张的回答", streaming: false },
      ],
    });
    render(
      <ArticleColumn
        article={stateOf(1, 1, 2)}
        layout={layout}
        renderMessage={() => null}
      />,
    );
    expect(screen.getByText("第一张的问题")).toBeTruthy();
    expect(screen.getByText("第一张的回答")).toBeTruthy();
    expect(screen.queryByText("第二张的问题")).toBeNull();
    expect(screen.queryByText("第二张的回答")).toBeNull();
  });

  it("answer 为空时显示「在回答…」", () => {
    const layout = emptyLayout({
      notes: [{ key: "u1", cardN: 1, question: "为什么？", answer: "", streaming: true }],
    });
    render(
      <ArticleColumn
        article={stateOf(1, 1)}
        layout={layout}
        renderMessage={() => null}
      />,
    );
    expect(screen.getByText("在回答…")).toBeTruthy();
  });

  it("顶栏有进度，点「目录」打开抽屉，抽屉里点卡会跳转并关闭", () => {
    const article = stateOf(1, 1, 2);
    render(
      <ArticleColumn
        article={article}
        layout={emptyLayout({ opening: ["今天的开场"] })}
        renderMessage={() => null}
      />,
    );
    expect(screen.getByText("第 1 / 2 张")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "目录" }));
    expect(screen.getByText("开场")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "2 · 第 2 张的标题" }));
    expect(article.show).toHaveBeenCalledWith(2);
  });

  it("当前是第一张时在正文上方画开场", () => {
    const { container } = render(
      <ArticleColumn
        article={stateOf(1, 1, 2)}
        layout={emptyLayout({ opening: ["今日要点", "回忆题：为什么？"] })}
        renderMessage={() => null}
      />,
    );
    const opening = container.querySelector(".bear-article-opening");
    expect(opening?.textContent).toContain("今日要点");
    expect(opening?.textContent).toContain("回忆题：为什么？");
    const main = container.querySelector(".bear-article-main");
    const children = Array.from(main?.children ?? []);
    expect(children.findIndex((node) => node.classList.contains("bear-article-opening")))
      .toBeLessThan(children.findIndex((node) => node.classList.contains("bear-article")));
  });

  it("show(2) 后不画开场", () => {
    const article = stateOf(1, 1, 2);
    const { container, rerender } = render(
      <ArticleColumn
        article={article}
        layout={emptyLayout({ opening: ["今日要点"] })}
        renderMessage={() => null}
      />,
    );
    expect(container.querySelector(".bear-article-opening")).not.toBeNull();
    rerender(
      <ArticleColumn
        article={stateOf(2, 1, 2)}
        layout={emptyLayout({ opening: ["今日要点"] })}
        renderMessage={() => null}
      />,
    );
    expect(container.querySelector(".bear-article-opening")).toBeNull();
  });


  it("有叠放列时加 data-stack，Escape 关最右一列", () => {
    const base = stateOf(1, 1);
    const close = vi.fn();
    const article: ArticleState = {
      ...base,
      stack: {
        panes: [
          { key: "card:1", target: { kind: "card", n: 1 }, from: null },
          { key: "card:2", target: { kind: "card", n: 2 }, from: "0:card:2" },
        ],
        open: vi.fn(),
        close,
        closeAll: vi.fn(),
        activeLinks: new Set<string>(),
      },
    };
    const { container } = render(
      <ArticleColumn article={article} layout={emptyLayout()} renderMessage={() => null} />,
    );
    const layout = container.querySelector(".bear-article-layout");
    expect(layout?.hasAttribute("data-stack")).toBe(true);
    fireEvent.keyDown(container.querySelector(".bear-article-title")!, { key: "Escape" });
    expect(close).toHaveBeenCalledWith(1);
  });

  it("有 ending 时不画当前卡，所有卡收成行，下面画 renderMessage(ending)", () => {
    const ending: ChatMessage = {
      id: "u9",
      role: "user",
      markdown: withActionMarker("下课了", "close-finish", { slug: "ctm", title: "离散" }),
      streaming: false,
      toolCalls: [],
    };
    const renderMessage = vi.fn(() => <p>下课卡</p>);
    const { container } = render(
      <ArticleColumn
        article={stateOf(2, 1, 2)}
        layout={emptyLayout({ ending })}
        renderMessage={renderMessage}
      />,
    );
    expect(container.querySelector(".bear-article-title")).toBeNull();
    expect(container.querySelector(".bear-article-card")).toBeNull();
    expect(renderMessage).toHaveBeenCalledWith(ending, false);
    expect(screen.getByText("下课卡")).toBeTruthy();
    const rows = [...container.querySelectorAll(".bear-article-row")];
    expect(rows.map((row) => row.querySelector(".bear-article-row-title")?.textContent)).toEqual([
      "第 1 张的标题",
      "第 2 张的标题",
    ]);
  });

  it("撤销下课后恢复画当前卡", () => {
    const ending: ChatMessage = {
      id: "u9",
      role: "user",
      markdown: withActionMarker("下课了", "close-finish", { slug: "ctm", title: "离散" }),
      streaming: false,
      toolCalls: [],
    };
    const renderMessage = vi.fn(() => <p>下课卡</p>);
    const article = stateOf(2, 1, 2);
    const { container, rerender } = render(
      <ArticleColumn article={article} layout={emptyLayout({ ending })} renderMessage={renderMessage} />,
    );
    expect(container.querySelector(".bear-article-card")).toBeNull();
    rerender(
      <ArticleColumn article={article} layout={emptyLayout()} renderMessage={renderMessage} />,
    );
    expect(container.querySelector(".bear-article-title")?.textContent).toBe("第 2 张的标题");
  });

  it("renderMessage 里能通过 ArticleContext 拿到文章状态", () => {
    function Probe(): JSX.Element {
      const article = useContext(ArticleContext);
      return <span data-probe>{article?.view?.cards.length ?? "none"}</span>;
    }
    const ending: ChatMessage = {
      id: "u9",
      role: "user",
      markdown: withActionMarker("下课了", "close-finish", { slug: "ctm", title: "离散" }),
      streaming: false,
      toolCalls: [],
    };
    const { container } = render(
      <ArticleColumn
        article={stateOf(2, 1, 2)}
        layout={emptyLayout({ ending })}
        renderMessage={() => <Probe />}
      />,
    );
    expect(container.querySelector("[data-probe]")?.textContent).toBe("2");
  });

  it("有 failure 时调用 renderMessage", () => {
    const failure = failureMessage();
    const renderMessage = vi.fn(() => <p>出错了</p>);
    render(
      <ArticleColumn
        article={stateOf(1, 1)}
        layout={emptyLayout({ failure })}
        renderMessage={renderMessage}
      />,
    );
    expect(renderMessage).toHaveBeenCalledWith(failure, false);
    expect(screen.getByText("出错了")).toBeTruthy();
  });
});
