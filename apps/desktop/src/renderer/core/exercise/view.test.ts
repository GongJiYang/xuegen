import { describe, expect, it, vi } from "vitest";
import type { useAnswerPanel } from "./use-answer-panel.js";
import { initialAnswerPanel, type QuestionState } from "./answer-state.js";
import { answerPanelView, isSettled } from "./view.js";

type Panel = ReturnType<typeof useAnswerPanel>;

function question(index: number, status: QuestionState["status"]): QuestionState {
  return {
    index,
    stem: `第 ${index} 题`,
    draft: "",
    status,
    answer: null,
    feedback: null,
    hints: [],
    followups: [],
    pending: null,
    error: null,
    reported: false,
  };
}

function panel(overrides: Partial<Panel> = {}): Panel {
  return {
    state: initialAnswerPanel,
    open: vi.fn(),
    close: vi.fn(),
    draft: vi.fn(),
    focus: vi.fn(),
    submit: vi.fn(),
    hint: vi.fn(),
    skip: vi.fn(),
    followup: vi.fn(),
    statusOf: vi.fn(),
    ...overrides,
  };
}

describe("answerPanelView", () => {
  it("returns null when no panel is open", () => {
    expect(answerPanelView(panel())).toBeNull();
  });

  it("carries the open round's questions and focus", () => {
    const close = vi.fn();
    const view = answerPanelView(
      panel({
        state: {
          rounds: { m0: { key: "m0", round: 2, questions: [question(1, "open")] } },
          openKey: "m0",
          focus: 1,
        },
        close,
      }),
    );
    expect(view).not.toBeNull();
    expect(view?.round).toBe(2);
    expect(view?.questions.map((q) => q.index)).toEqual([1]);
    expect(view?.focus).toBe(1);
    view?.onClose();
    expect(close).toHaveBeenCalled();
  });
});

describe("isSettled", () => {
  it("is true for right, partial, wrong and skipped", () => {
    expect(isSettled("right")).toBe(true);
    expect(isSettled("partial")).toBe(true);
    expect(isSettled("wrong")).toBe(true);
    expect(isSettled("skipped")).toBe(true);
  });

  it("is false while open or grading", () => {
    expect(isSettled("open")).toBe(false);
    expect(isSettled("grading")).toBe(false);
  });
});
