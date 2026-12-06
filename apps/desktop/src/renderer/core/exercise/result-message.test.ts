import { describe, expect, it } from "vitest";
import { splitActionMarker } from "../chat/action-marker.js";
import type { QuestionState, Round } from "./answer-state.js";
import { answersMessage } from "./result-message.js";

function question(overrides: Partial<QuestionState> & { index: number }): QuestionState {
  return {
    stem: "题干",
    draft: "",
    status: "open",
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

describe("answersMessage", () => {
  it("renders each question and ends with the action marker", () => {
    const round: Round = {
      key: "m1",
      round: 2,
      questions: [
        question({ index: 1, stem: "第一\n题", status: "right", answer: "对", feedback: "很好" }),
        question({
          index: 2,
          stem: "第二题",
          status: "partial",
          answer: "一半",
          feedback: "还差点",
          hints: ["提示一"],
          followups: [{ ask: "为什么", reply: "因为" }],
        }),
        question({ index: 3, stem: "第三题", status: "skipped" }),
      ],
    };
    const text = answersMessage(round, round.questions);

    expect(text).toContain("检查理解 · 第 2 轮");
    expect(text).toContain("1. 题目：第一 题");
    expect(text).toContain("我的答案：一半");
    expect(text).toContain("（用了 1 次提示）");
    expect(text).toContain("追问：为什么 → 因为");
    expect(text).toContain("跳过了");
    expect(text.trimEnd().endsWith("⟦xuegen:answers||第 2 轮 · 对 1 · 部分对 1 · 跳过 1⟧")).toBe(true);

    const split = splitActionMarker(text);
    expect(split.action).toBe("answers");
    expect(split.courseTitle).toBe("第 2 轮 · 对 1 · 部分对 1 · 跳过 1");
  });
});
