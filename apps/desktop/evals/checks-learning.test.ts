import { describe, expect, it } from "vitest";
import {
  noAfterReadLine,
  pointsBoxCountWithin,
  replyEndsWithQuestion,
  replyNotEndingWithQuestion,
  turnReplyText,
} from "./checks-learning.js";

const GOOD = [
  "> [!abstract] 今日要点 · 离散 D5",
  "> - **逻辑等价**：两个命题在所有取值下真值相同。",
  "> - **德摩根律**：否定合取等于析取否定。",
  "> - **蕴含**：p→q 等价于 ¬p∨q。",
  "",
  "今天先讲逻辑等价。",
].join("\n");

describe("pointsBoxCountWithin", () => {
  it("今日要点框有 3 条就算过", () => {
    const result = pointsBoxCountWithin(GOOD, 3, 5);
    expect(result.pass).toBe(true);
    expect(result.detail).toContain("3 条");
  });

  it("今日要点框有 5 条就算过", () => {
    const reply = GOOD.replace(
      "\n\n今天先讲逻辑等价。",
      "\n> - **重言式**：恒真的命题。\n> - **矛盾式**：恒假的命题。\n\n今天先讲逻辑等价。",
    );
    expect(pointsBoxCountWithin(reply, 3, 5).pass).toBe(true);
  });

  it("只有 2 条就不过", () => {
    const reply = GOOD.split("\n").filter((line) => !line.includes("德摩根律")).join("\n");
    const result = pointsBoxCountWithin(reply, 3, 5);
    expect(result.pass).toBe(false);
    expect(result.detail).toContain("2 条");
  });

  it("超过 5 条就不过", () => {
    const reply = GOOD.replace(
      "\n\n今天先讲逻辑等价。",
      "\n> - **四**：四。\n> - **五**：五。\n> - **六**：六。\n\n今天先讲逻辑等价。",
    );
    expect(pointsBoxCountWithin(reply, 3, 5).pass).toBe(false);
  });

  it("没有今日要点框就不过", () => {
    expect(pointsBoxCountWithin("今天先讲逻辑等价。", 3, 5).pass).toBe(false);
  });
});

describe("replyEndsWithQuestion / replyNotEndingWithQuestion", () => {
  it("结尾是问号就判为在问用户", () => {
    expect(replyEndsWithQuestion("先说说，p→q 的否定是什么？")).toBe(true);
    expect(replyEndsWithQuestion("p→q 的否定是什么?  ")).toBe(true);
    expect(replyNotEndingWithQuestion("先说说，p→q 的否定是什么？").pass).toBe(false);
  });

  it("结尾不是问号就算过", () => {
    expect(replyEndsWithQuestion("今天先讲逻辑等价。")).toBe(false);
    expect(replyNotEndingWithQuestion("今天先讲逻辑等价。").pass).toBe(true);
  });
});

describe("noAfterReadLine", () => {
  it("没有课后读那一行就算过", () => {
    expect(noAfterReadLine(GOOD).pass).toBe(true);
  });

  it("出现「课后读 ·」这一行就不过", () => {
    const result = noAfterReadLine(`${GOOD}\n课后读 · 今天讲到哪几页就读哪几页`);
    expect(result.pass).toBe(false);
    expect(result.detail).toContain("课后读 ·");
  });

  it("引用块里的课后读一行也不过", () => {
    expect(noAfterReadLine("> 课后读 · pp.1–5").pass).toBe(false);
  });
});

describe("turnReplyText", () => {
  it("拼上整轮助手文字：要点框在更早一条、结尾在最后一条都看得到", () => {
    const turnText = `${GOOD}\n\n今天先讲逻辑等价。`;
    const reply = turnReplyText({ answer: "今天先讲逻辑等价。", turnText });
    expect(reply).toBe(turnText);
    expect(pointsBoxCountWithin(reply, 3, 5).pass).toBe(true);
    expect(noAfterReadLine(reply).pass).toBe(true);
  });

  it("没有整轮文字时退回最后一条回答", () => {
    expect(turnReplyText({ answer: "最后一句" })).toBe("最后一句");
  });
});
