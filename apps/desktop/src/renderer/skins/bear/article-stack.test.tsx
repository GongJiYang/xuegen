import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import type { AsyncState } from "../../core/board/state.js";
import { articleCards, articleView } from "../../core/lesson-article/cards.js";
import type { Pane, PaneTarget } from "../../core/lesson-article/stack.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { BookPageText } from "../../core/lesson-article/use-book-page.js";
import type { WikiPageText } from "../../core/lesson-article/use-wiki-page.js";
import type * as TermsContext from "../../core/terms/context.js";
import type { TermInfo } from "../../core/terms/term-index.js";
import { ArticleStack } from "./article-stack.js";

const h = vi.hoisted(() => ({
  info: null as TermInfo | null,
  wiki: null as AsyncState<WikiPageText> | null,
  book: { status: "loading" } as AsyncState<BookPageText>,
  wikiCalls: [] as Array<string | null>,
  bookCalls: [] as Array<{ course: string | null; from: number; to: number }>,
}));

vi.mock("../../core/terms/context.js", async (importOriginal) => {
  const actual = await importOriginal<typeof TermsContext>();
  return {
    ...actual,
    useTermInfo: () => (key: string, subject: string | null) =>
      h.info !== null && h.info.term === key && h.info.subjectId === subject ? h.info : h.info,
  };
});

vi.mock("../../core/lesson-article/use-wiki-page.js", () => ({
  useWikiPage: (path: string | null) => {
    h.wikiCalls.push(path);
    return path === null ? null : h.wiki;
  },
}));

vi.mock("../../core/lesson-article/use-book-page.js", () => ({
  useBookPage: (course: string | null, from: number, to: number) => {
    h.bookCalls.push({ course, from, to });
    return h.book;
  },
}));

const TERM: TermInfo = {
  key: "空积",
  term: "空积",
  en: "empty product",
  definition: "一项都没有的乘积。",
  page: "空积",
  path: "/wiki/concepts/空积.md",
  subjectId: "discrete",
  subjectTitle: "离散数学",
  lesson: "D8",
  date: "2026-12-16",
};

function card(n: number, overrides: Partial<LessonCardView> = {}): LessonCardView {
  return { n, title: `第 ${n} 张的标题`, covers: [], paragraphs: [`第 ${n} 张的正文`], terms: [], ...overrides };
}

function call(entry: LessonCardView): ToolCallView {
  return { toolCallId: `t${entry.n}`, toolName: "lesson_card", argsSummary: "", status: "success", card: entry };
}

function messagesOf(...entries: LessonCardView[]): ChatMessage[] {
  return [{ id: "a1", role: "assistant", markdown: "", streaming: false, toolCalls: entries.map(call) }];
}

function stateOf(panes: Pane[], ...entries: LessonCardView[]): ArticleState {
  const cards = articleCards(messagesOf(...entries));
  return {
    view: articleView(cards, entries[entries.length - 1]?.n ?? null),
    layout: { opening: [], notes: [], failure: null, ending: null },
    writing: false,
    checks: {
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
    },
    asks: { notesOf: () => [], ask: vi.fn(), busy: () => false },
    reviews: { stateOf: () => ({ status: "none" }), dismissed: () => false, dismiss: vi.fn(), fix: vi.fn(), fixedCount: () => 0 },
    stack: {
      panes,
      open: vi.fn(),
      close: vi.fn(),
      closeAll: vi.fn(),
      activeLinks: new Set<string>(),
    },
    readAt: new Map(),
    next: vi.fn(),
    show: vi.fn(),
    focusN: null,
    focus: vi.fn(),
  };
}

function pane(target: PaneTarget, from: string | null = null): Pane {
  const key =
    target.kind === "term"
      ? `term:${target.subject ?? ""}:${target.term}`
      : target.kind === "book"
        ? `book:${target.from}-${target.to}`
        : `card:${target.n}`;
  return { key, target, from };
}

beforeEach(() => {
  h.info = null;
  h.wiki = null;
  h.book = { status: "loading" };
  h.wikiCalls = [];
  h.bookCalls = [];
});

afterEach(cleanup);

describe("ArticleStack", () => {
  it("空栈不渲染", () => {
    const { container } = render(<ArticleStack article={stateOf([], card(1))} course="discrete" />);
    expect(container.firstChild).toBeNull();
  });

  it("术语列有概念页时读页面并列出提到它的卡，点链接开卡列", () => {
    h.info = TERM;
    h.wiki = { status: "ready", value: { title: "空积", markdown: "一项都没有的乘积。" } };
    const article = stateOf(
      [pane({ kind: "term", term: "空积", subject: "discrete" })],
      card(1),
      card(2, { paragraphs: ["空积是一起乘的结果"] }),
      card(3, { terms: ["空积"] }),
    );
    const { container } = render(<ArticleStack article={article} course="discrete" />);
    expect(h.wikiCalls).toContain("/wiki/concepts/空积.md");
    expect(container.querySelector(".bear-article-pane-head")?.textContent).toContain("空积");
    expect(container.textContent).toContain("一项都没有的乘积。");
    const links = container.querySelectorAll<HTMLButtonElement>(".bear-article-backlink");
    expect([...links].map((link) => link.textContent)).toEqual([
      "第 2 张 · 第 2 张的标题",
      "第 3 张 · 第 3 张的标题",
    ]);
    fireEvent.click(links[0]!);
    expect(article.stack.open).toHaveBeenCalledWith(
      { kind: "card", n: 2 },
      0,
      "0:card:2",
    );
  });

  it("术语列没有概念页时显示定义和 noPage", () => {
    h.info = { ...TERM, path: "" };
    const article = stateOf([pane({ kind: "term", term: "空积", subject: "discrete" })], card(1));
    render(<ArticleStack article={article} course="discrete" />);
    expect(screen.getByText("一项都没有的乘积。")).toBeTruthy();
    expect(screen.getByText(articleStrings.noPage)).toBeTruthy();
    expect(h.wikiCalls).toContain(null);
  });

  it("原书列显示 label 与正文，翻页用 open(…, i - 1, null)", () => {
    h.book = {
      status: "ready",
      value: { label: "《epp》书内 pp.264–265", text: "原书文字", from: 264, to: 265 },
    };
    const article = stateOf([pane({ kind: "book", from: 264, to: 265 })], card(1, { pages: { from: 264, to: 265 } }));
    const { container } = render(<ArticleStack article={article} course="discrete" />);
    expect(h.bookCalls).toEqual([{ course: "discrete", from: 264, to: 265 }]);
    expect(container.textContent).toContain("《epp》书内 pp.264–265");
    expect(container.querySelector(".bear-article-booktext")?.textContent).toBe("原书文字");
    fireEvent.click(screen.getByRole("button", { name: "p.266 ›" }));
    expect(article.stack.open).toHaveBeenCalledWith({ kind: "book", from: 266, to: 266 }, -1, null);
    fireEvent.click(screen.getByRole("button", { name: "‹ p.263" }));
    expect(article.stack.open).toHaveBeenCalledWith({ kind: "book", from: 263, to: 263 }, -1, null);
    const backlink = container.querySelector(".bear-article-backlink");
    expect(backlink?.textContent).toBe("第 1 张 · 第 1 张的标题");
  });

  it("卡片列显示标题和段落，链接到这里列出提到「第 1 张」的卡", () => {
    const article = stateOf(
      [pane({ kind: "card", n: 1 })],
      card(1),
      card(2, { paragraphs: ["这一张接着第 1 张讲"] }),
    );
    const { container } = render(<ArticleStack article={article} course="discrete" />);
    expect(container.querySelector(".bear-article-title")?.textContent).toBe("第 1 张的标题");
    expect(container.querySelector(".bear-article-pane-p")?.textContent).toBe("第 1 张的正文");
    const backlinks = container.querySelectorAll<HTMLButtonElement>(".bear-article-backlink");
    expect([...backlinks].map((link) => link.textContent)).toEqual(["第 2 张 · 第 2 张的标题"]);
    fireEvent.click(backlinks[0]!);
    expect(article.stack.open).toHaveBeenCalledWith({ kind: "card", n: 2 }, 0, "0:card:2");
  });

  it("卡片列和回链里的卡片标题公式排成真公式", () => {
    const title = String.raw`$\sqrt2$ 无理与素数无穷`;
    const article = stateOf(
      [pane({ kind: "card", n: 1 })],
      card(1, { title }),
      card(2, { title, paragraphs: ["这一张接着第 1 张讲"] }),
    );
    const { container } = render(<ArticleStack article={article} course="discrete" />);
    const heading = container.querySelector(".bear-article-title");
    expect(heading?.querySelector(".katex")).not.toBeNull();
    expect(heading?.textContent).not.toContain("$");
    const backlink = container.querySelector(".bear-article-backlink");
    expect(backlink?.querySelector(".katex")).not.toBeNull();
    expect(backlink?.textContent).not.toContain("$");
  });

  it("✕ 调 close(i)", () => {
    const article = stateOf([pane({ kind: "card", n: 1 }), pane({ kind: "card", n: 2 })], card(1), card(2));
    render(<ArticleStack article={article} course="discrete" />);
    const closes = screen.getAllByRole("button", { name: articleStrings.closePane });
    fireEvent.click(closes[1]!);
    expect(article.stack.close).toHaveBeenCalledWith(1);
  });

  it("paneBoxes 判定为 spine 时带 data-spine，点竖条滚动到该列", () => {
    const clientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
    Object.defineProperty(HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get(this: HTMLElement) {
        return this.classList.contains("bear-article-stack") ? 900 : 0;
      },
    });
    const scrollTo = vi.fn();
    const originalScrollTo = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollTo");
    Object.defineProperty(HTMLElement.prototype, "scrollTo", {
      configurable: true,
      value: scrollTo,
    });
    const article = stateOf(
      [pane({ kind: "card", n: 1 }), pane({ kind: "card", n: 2 }), pane({ kind: "card", n: 3 })],
      card(1),
      card(2),
      card(3),
    );
    const { container } = render(<ArticleStack article={article} course="discrete" />);
    const spines = container.querySelectorAll(".bear-article-pane[data-spine]");
    expect(spines.length).toBeGreaterThan(0);
    scrollTo.mockClear();
    const buttons = container.querySelectorAll<HTMLButtonElement>(".bear-article-spine");
    fireEvent.click(buttons[1]!);
    expect(scrollTo).toHaveBeenCalledWith({ left: 360, behavior: "smooth" });
    if (clientWidth !== undefined) Object.defineProperty(HTMLElement.prototype, "clientWidth", clientWidth);
    if (originalScrollTo !== undefined) Object.defineProperty(HTMLElement.prototype, "scrollTo", originalScrollTo);
  });
});
