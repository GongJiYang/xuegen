import { describe, expect, it } from "vitest";
import { cardCheckReport, type CardCheck } from "./card-check.js";

function check(overrides: Partial<CardCheck> & { n: number }): CardCheck {
  return {
    question: "题目",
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

describe("cardCheckReport", () => {
  it("没有已批改或跳过的小题时返回 null", () => {
    expect(cardCheckReport([])).toBeNull();
    expect(cardCheckReport([check({ n: 1 }), check({ n: 2, status: "grading" })])).toBeNull();
    expect(cardCheckReport([check({ n: 1, status: "right", answer: "对", reported: true })])).toBeNull();
  });

  it("按张数排序拼出结果，题目和反馈压成一行，带提示次数", () => {
    const text = cardCheckReport([
      check({
        n: 2,
        question: "第二\n题",
        answer: "一半",
        status: "partial",
        feedback: "还差\n一点",
        hints: ["提示一", "提示二"],
      }),
      check({ n: 1, question: "第一题", answer: "答案", status: "right", feedback: "很好" }),
      check({ n: 3, question: "第三题", status: "skipped" }),
    ]);
    expect(text).toBe(
      [
        "学习卡小题的结果（我在卡上答的，批改已经看过了）：",
        "",
        "第 1 张：第一题",
        "    我的答案：答案",
        "    批改：对。很好",
        "第 2 张：第二 题",
        "    我的答案：一半",
        "    批改：部分对。还差 一点",
        "    （用了 2 次提示）",
        "第 3 张：第三题",
        "    跳过了",
        "",
        "没答对或跳过的地方，在后面的卡里用一两句补上；不要再批改一遍。",
      ].join("\n"),
    );
  });

  it("没对和失败的区分：只有 settled 状态进报告", () => {
    const text = cardCheckReport([
      check({ n: 1, answer: "错", status: "wrong", feedback: "再想想" }),
      check({ n: 2, status: "failed", feedback: "网络错误" }),
      check({ n: 3, status: "skipped" }),
    ]);
    expect(text).toContain("第 1 张：题目");
    expect(text).toContain("批改：没对。再想想");
    expect(text).not.toContain("第 2 张");
    expect(text).toContain("第 3 张：题目\n    跳过了");
  });
});
