import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AnswerPanel } from "./answer-panel.js";
import type { AnswerPanelView } from "../../core/exercise/view.js";
import type { QuestionState, QuestionStatus } from "../../core/exercise/answer-state.js";

afterEach(cleanup);

function question(
  index: number,
  overrides: Partial<QuestionState> = {},
): QuestionState {
  return {
    index,
    stem: `第 ${index} 题的题干`,
    draft: "",
    status: "open" as QuestionStatus,
    answer: null,
    feedback: null,
    hints: [],
    followups: [],
    pending: null,
    error: null,
    reported: false,
    ...overrides,
  };
}

function makeView(overrides: Partial<AnswerPanelView> = {}): AnswerPanelView {
  return {
    round: 1,
    questions: [question(1), question(2)],
    focus: 1,
    onClose: vi.fn(),
    onDraft: vi.fn(),
    onFocus: vi.fn(),
    onSubmit: vi.fn(),
    onHint: vi.fn(),
    onSkip: vi.fn(),
    onFollowup: vi.fn(),
    ...overrides,
  };
}

describe("AnswerPanel", () => {
  it("renders only the focused question", () => {
    const { container } = render(<AnswerPanel view={makeView()} />);
    expect(container.querySelectorAll(".bear-ap-card")).toHaveLength(1);
    expect(container.querySelector(".bear-ap-card")?.textContent).toContain("第 1 题的题干");
    expect(container.textContent).not.toContain("第 2 题的题干");
  });

  it("switches to another question from its dot", () => {
    const onFocus = vi.fn();
    const { container } = render(
      <AnswerPanel
        view={makeView({
          onFocus,
          questions: [question(1), question(2), question(3)],
        })}
      />,
    );
    fireEvent.click(container.querySelectorAll(".bear-ap-dot")[2]!);
    expect(onFocus).toHaveBeenCalledWith(3);
  });

  it("falls back to the first question when focus is null", () => {
    render(<AnswerPanel view={makeView({ focus: null })} />);
    expect(screen.getByRole("textbox").getAttribute("placeholder")).toContain("写你的答案");
  });

  it("reports drafts and Cmd+Enter submits", () => {
    const onDraft = vi.fn();
    const onSubmit = vi.fn();
    render(<AnswerPanel view={makeView({ onDraft, onSubmit })} />);
    const field = document.querySelector("textarea.bear-ap-input") as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "答案" } });
    expect(onDraft).toHaveBeenCalledWith(1, "答案");
    fireEvent.keyDown(field, { key: "Enter", metaKey: true });
    expect(onSubmit).toHaveBeenCalledWith(1);
  });

  it("moves between questions with the arrow keys outside the field", () => {
    const onFocus = vi.fn();
    const { container } = render(<AnswerPanel view={makeView({ onFocus })} />);
    fireEvent.keyDown(container.querySelector(".bear-ap")!, { key: "ArrowRight" });
    expect(onFocus).toHaveBeenCalledWith(2);
  });

  it("closes on Escape", () => {
    const onClose = vi.fn();
    render(<AnswerPanel view={makeView({ onClose })} />);
    fireEvent.keyDown(screen.getByRole("complementary"), { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("clamps a long answer behind 展开 until expanded", () => {
    const long = "答".repeat(130);
    const { container } = render(
      <AnswerPanel
        view={makeView({
          questions: [
            question(1, { status: "right", answer: long, feedback: "好" }),
            question(2),
          ],
        })}
      />,
    );
    const mine = container.querySelector(".bear-ap-mine") as HTMLElement;
    expect(mine.hasAttribute("data-clamp")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "展开" }));
    expect(mine.hasAttribute("data-clamp")).toBe(false);
  });

  it("shows a retry when grading failed", () => {
    const { container } = render(
      <AnswerPanel
        view={makeView({
          questions: [question(1, { status: "open", error: "批改超时" })],
        })}
      />,
    );
    expect(container.textContent).toContain("没批改成 · 重试");
  });

  it("keeps the foot count and the back button", () => {
    const { container } = render(
      <AnswerPanel
        view={makeView({
          questions: [
            question(1, { status: "right", answer: "甲" }),
            question(2, { status: "partial", answer: "乙" }),
          ],
        })}
      />,
    );
    expect(container.querySelector(".bear-ap-foot")?.textContent).toContain("交完 2 / 2");
    expect(screen.getByRole("button", { name: "回到课上 · 交给学根" })).toBeTruthy();
  });

  it("shows only the latest hint and folds the earlier ones", () => {
    const { container } = render(
      <AnswerPanel
        view={makeView({
          questions: [question(1, { status: "open", hints: ["第一条提示", "第二条提示"] })],
        })}
      />,
    );
    expect(container.querySelector(".bear-ap-hint-now")?.textContent).toContain("第二条提示");
    expect(container.querySelector(".bear-ap-hint-now")?.textContent).not.toContain("第一条提示");
    const folded = container.querySelector(".bear-ap-hints details");
    expect(folded?.querySelector("summary")?.textContent).toContain("前 1 条提示");
    expect(folded?.textContent).toContain("第一条提示");
    expect(container.querySelector(".bear-ap-acts")?.textContent).toContain("还剩 1 次");
  });

  it("folds a settled question's stem behind 题目", () => {
    const { container } = render(
      <AnswerPanel
        view={makeView({
          questions: [question(1, { status: "right", answer: "甲", feedback: "对" })],
        })}
      />,
    );
    const folded = container.querySelector(".bear-ap-card details");
    expect(folded?.querySelector("summary")?.textContent).toBe("题目");
    expect(folded?.textContent).toContain("第 1 题的题干");
    expect(container.textContent).toContain("批改");
  });

  it("disables the hint button and shows 要提示中… while a hint is pending", () => {
    render(
      <AnswerPanel
        view={makeView({
          questions: [question(1, { status: "open", pending: "hint" })],
        })}
      />,
    );
    const hint = screen.getByRole("button", { name: "要提示中…" }) as HTMLButtonElement;
    expect(hint.disabled).toBe(true);
  });

  it("disables the hint button and shows 提示用完了 after three hints", () => {
    render(
      <AnswerPanel
        view={makeView({
          questions: [question(1, { status: "open", hints: ["一", "二", "三"] })],
        })}
      />,
    );
    const hint = screen.getByRole("button", { name: "提示用完了" }) as HTMLButtonElement;
    expect(hint.disabled).toBe(true);
  });

  it("renders the hint and skip buttons as md secondary base buttons", () => {
    const { container } = render(<AnswerPanel view={makeView()} />);
    const buttons = [...container.querySelectorAll(".bear-ap-acts button")].filter(
      (button) => !button.classList.contains("bear-ap-submit"),
    );
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button.classList.contains("bear-btn")).toBe(true);
      expect(button.classList.contains("bear-btn--md")).toBe(true);
      expect(button.classList.contains("bear-btn-secondary")).toBe(true);
    }
  });

  it("renders the follow-up send button as an md secondary base button", () => {
    const { container } = render(
      <AnswerPanel
        view={makeView({
          questions: [question(1, { status: "right", answer: "甲", feedback: "对" })],
        })}
      />,
    );
    const button = container.querySelector(".bear-ap-followup-row button");
    expect(button?.classList.contains("bear-btn")).toBe(true);
    expect(button?.classList.contains("bear-btn--md")).toBe(true);
    expect(button?.classList.contains("bear-btn-secondary")).toBe(true);
  });

  it("puts the question number in the card head", () => {
    const { container } = render(<AnswerPanel view={makeView()} />);
    const head = container.querySelector(".bear-ap-card .bear-ap-qhead");
    expect(head?.textContent).toContain("第 1 题");
  });
});

describe("AnswerPanel math", () => {
  it("typesets a $x^2$ stem with KaTeX instead of showing the dollar signs", () => {
    const { container } = render(
      <AnswerPanel view={makeView({ questions: [question(1, { stem: "含 $x^2$ 的题" })] })} />,
    );
    expect(container.querySelector(".bear-ap-stem .katex")).toBeTruthy();
    expect(container.querySelector(".bear-ap-stem")?.textContent).not.toContain("$");
  });
});

describe("AnswerPanel 底栏固定", () => {
  it("题卡区是容器里的滚动项，底栏留在容器最后一行", () => {
    const { container } = render(<AnswerPanel view={makeView()} />);
    const panel = container.querySelector(".bear-ap");
    const card = container.querySelector(".bear-ap-card");
    const foot = container.querySelector(".bear-ap-foot");
    expect(panel).not.toBeNull();
    expect(card).not.toBeNull();
    expect(foot).not.toBeNull();
    if (panel === null || card === null || foot === null) throw new Error("missing answer panel pieces");
    expect(card.parentElement).toBe(panel);
    expect(foot.parentElement).toBe(panel);
    expect(panel.lastElementChild).toBe(foot);
  });
});
