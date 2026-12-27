import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import type { CardCheck } from "../../core/lesson-article/card-check.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { CardChecks } from "../../core/lesson-article/use-card-checks.js";
import type { LessonAsks } from "../../core/lesson-article/use-lesson-asks.js";
import type { Reviews } from "../../core/lesson-article/use-reviews.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { CanvasThink } from "./canvas-think.js";

afterEach(cleanup);

const QUESTION = "为什么 0! = 1？";

function cardWith(question: string | null): ArticleCard {
  return {
    toolCallId: "t1",
    messageId: "m1",
    status: "success",
    card: {
      n: 1,
      title: "标题",
      covers: [],
      paragraphs: ["第一段"],
      terms: [],
      ...(question === null ? {} : { check: question }),
    },
  };
}

function checkOf(overrides: Partial<CardCheck> = {}): CardCheck {
  return {
    n: 1,
    question: QUESTION,
    draft: "",
    answer: null,
    status: "idle",
    feedback: null,
    hints: [],
    hinting: false,
    reported: false,
    ...overrides,
  };
}

function checksOf(check: CardCheck): CardChecks {
  return {
    get: () => check,
    setDraft: vi.fn(),
    submit: vi.fn(),
    hint: vi.fn(),
    skip: vi.fn(),
    takeReport: vi.fn(() => null),
  };
}

function articleOf(check: CardCheck): ArticleState {
  const asks: LessonAsks = {
    notesOf: vi.fn(() => []),
    ask: vi.fn(),
    busy: vi.fn(() => false),
  };
  const reviews: Reviews = {
    stateOf: () => ({ status: "none" }),
    dismissed: () => false,
    dismiss: vi.fn(),
    fix: vi.fn(),
    fixedCount: () => 0,
  };
  return {
    view: null,
    layout: { opening: [], notes: [], failure: null, ending: null },
    writing: false,
    checks: checksOf(check),
    asks,
    reviews,
    stack: { panes: [], open: vi.fn(), close: vi.fn(), closeAll: vi.fn(), activeLinks: new Set<string>() },
    readAt: new Map(),
    next: vi.fn(),
    show: vi.fn(),
    focusN: null,
    focus: vi.fn(),
  };
}

describe("CanvasThink", () => {
  it("没有 check 时不渲染", () => {
    const article = articleOf(checkOf());
    const { container } = render(<CanvasThink article={article} card={cardWith(null)} />);
    expect(container.firstChild).toBeNull();
  });

  it("收起时一行显示标签和纯文本问题", () => {
    const check = checkOf();
    const article = articleOf(check);
    const { container } = render(<CanvasThink article={article} card={cardWith("为什么 **0!** = 1？")} />);
    const root = container.querySelector<HTMLElement>(".bear-think");
    expect(root?.dataset.status).toBe("idle");
    const toggle = container.querySelector<HTMLButtonElement>(".bear-think-toggle");
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    expect(toggle?.querySelector(".bear-think-label")?.textContent).toBe(canvasStrings.think);
    expect(toggle?.querySelector(".bear-think-q")?.textContent).toBe(QUESTION);
    expect(container.querySelector(".bear-think-input")).toBeNull();
  });

  it("收起时把问题里的公式排成行内公式", () => {
    const check = checkOf();
    const article = articleOf(check);
    const { container } = render(
      <CanvasThink article={article} card={cardWith("$P(n)$ 和 $2^{2n}-1$")} />,
    );
    const question = container.querySelector(".bear-think-q");
    expect(question?.querySelectorAll(".katex")).toHaveLength(2);
    const html = question?.querySelector(".katex-html")?.textContent ?? "";
    expect(html.match(/P\(n\)/g)).toHaveLength(1);
    expect(html).not.toContain("^{");
    expect(question?.textContent).not.toContain("$");
  });

  it("收起的题干里多写的反斜杠也排成真公式", () => {
    const check = checkOf();
    const article = articleOf(check);
    const stem = String.raw`$1+\\left(\\frac12\\right)^m$`;
    const { container } = render(<CanvasThink article={article} card={cardWith(stem)} />);
    const question = container.querySelector(".bear-think-q");
    expect(question?.querySelector(".katex")).not.toBeNull();
    const html = question?.querySelector(".katex-html")?.textContent ?? "";
    expect(html).not.toContain("left");
    expect(html).not.toContain("frac");
    expect(container.querySelector(".newline")).toBeNull();
    expect(question?.textContent).not.toContain("$");
  });

  it("展开后仍用 Markdown 排公式和强调", () => {
    const check = checkOf();
    const article = articleOf(check);
    const { container } = render(
      <CanvasThink article={article} card={cardWith("$P(n)$ 和 **0!**")} />,
    );
    fireEvent.click(container.querySelector(".bear-think-toggle")!);
    const full = container.querySelector(".bear-think-full");
    expect(full?.querySelector(".katex")).not.toBeNull();
    expect(full?.querySelector("strong")?.textContent).toBe("0!");
    expect(full?.textContent).not.toContain("**");
  });

  it("点开后出现输入框并聚焦、显示提示", () => {
    const check = checkOf({ hints: ["先看定义"] });
    const article = articleOf(check);
    const { container } = render(<CanvasThink article={article} card={cardWith(QUESTION)} />);
    fireEvent.click(container.querySelector(".bear-think-toggle")!);
    const input = container.querySelector<HTMLInputElement>(".bear-think-input");
    expect(input).not.toBeNull();
    expect(input?.placeholder).toBe(canvasStrings.thinkPlaceholder);
    expect(document.activeElement).toBe(input);
    expect(container.querySelector(".bear-think-full")?.textContent).toContain(QUESTION);
    expect(container.querySelector(".bear-think-hint")?.textContent).toBe(
      `${canvasStrings.hintPrefix}先看定义`,
    );
  });

  it("空草稿时「交」disabled，输入调 setDraft，按 Enter 交", () => {
    const check = checkOf();
    const article = articleOf(check);
    const { container } = render(<CanvasThink article={article} card={cardWith(QUESTION)} />);
    fireEvent.click(container.querySelector(".bear-think-toggle")!);
    const send = container.querySelector<HTMLButtonElement>(".bear-think-send");
    expect(send?.disabled).toBe(true);
    const input = container.querySelector<HTMLInputElement>(".bear-think-input")!;
    fireEvent.change(input, { target: { value: "我的答案" } });
    expect(article.checks.setDraft).toHaveBeenCalledWith(1, QUESTION, "我的答案");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(article.checks.submit).toHaveBeenCalledWith(1, QUESTION);
  });

  it("有草稿时点「交」提交，点「提示」「跳过」调对应动作", () => {
    const check = checkOf({ draft: "我的答案" });
    const article = articleOf(check);
    const { container } = render(<CanvasThink article={article} card={cardWith(QUESTION)} />);
    fireEvent.click(container.querySelector(".bear-think-toggle")!);
    const send = container.querySelector<HTMLButtonElement>(".bear-think-send")!;
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    expect(article.checks.submit).toHaveBeenCalledWith(1, QUESTION);
    fireEvent.click(screen.getByRole("button", { name: articleStrings.hint }));
    expect(article.checks.hint).toHaveBeenCalledWith(1, QUESTION);
    fireEvent.click(screen.getByRole("button", { name: articleStrings.skip }));
    expect(article.checks.skip).toHaveBeenCalledWith(1, QUESTION);
  });

  it("提示中「提示」disabled", () => {
    const check = checkOf({ hinting: true });
    const article = articleOf(check);
    const { container } = render(<CanvasThink article={article} card={cardWith(QUESTION)} />);
    fireEvent.click(container.querySelector(".bear-think-toggle")!);
    const hint = screen.getByRole("button", { name: articleStrings.hint }) as HTMLButtonElement;
    expect(hint.disabled).toBe(true);
    fireEvent.click(hint);
    expect(article.checks.hint).not.toHaveBeenCalled();
  });

  it("grading 显示转圈和批改文案，不出输入框", () => {
    const article = articleOf(checkOf({ status: "grading" }));
    const { container } = render(<CanvasThink article={article} card={cardWith(QUESTION)} />);
    const wait = container.querySelector(".bear-think-wait");
    expect(wait?.textContent).toBe(articleStrings.grading);
    expect(wait?.querySelector(".bear-spin")).toBeTruthy();
    expect(container.querySelector(".bear-think-input")).toBeNull();
  });

  it("right / partial / wrong 显示判定、答案和反馈", () => {
    for (const status of ["right", "partial", "wrong"] as const) {
      const article = articleOf(checkOf({ status, answer: "答案", draft: "答案", feedback: "好" }));
      const { container } = render(<CanvasThink article={article} card={cardWith(QUESTION)} />);
      const verdict = container.querySelector<HTMLElement>(".bear-think-verdict");
      expect(verdict?.dataset.status).toBe(status);
      expect(verdict?.textContent).toBe(articleStrings.verdict[status]);
      expect(container.querySelector(".bear-think-res")?.textContent).toContain("答案");
      expect(container.querySelector(".bear-think-fb")?.textContent).toContain("好");
      cleanup();
    }
  });

  it("failed 显示「再交一次」和错误反馈", () => {
    const article = articleOf(checkOf({ status: "failed", feedback: "超时" }));
    const { container } = render(<CanvasThink article={article} card={cardWith(QUESTION)} />);
    expect(screen.getByRole("button", { name: articleStrings.retry })).toBeTruthy();
    expect(container.querySelector(".bear-think-error")?.textContent).toBe("超时");
    expect(container.querySelector(".bear-think-input")).not.toBeNull();
  });

  it("skipped 显示跳过了", () => {
    const article = articleOf(checkOf({ status: "skipped" }));
    const { container } = render(<CanvasThink article={article} card={cardWith(QUESTION)} />);
    expect(container.querySelector(".bear-think-wait")?.textContent).toBe(articleStrings.skipped);
  });
});
