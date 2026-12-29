import { describe, expect, it } from "vitest";
import { selfCorrectionProblem } from "./text.js";

describe("selfCorrectionProblem", () => {
  it.each([
    "总数从 k 变成 k+2，多出 2 分；不对，这里只多 2 分。原文的做法是……",
    "不对，前面少算了一项。",
    "等等，这里应该是 3 不是 4。",
    "等一下，我重新看一下这个式子。",
    "说错了，条件应该是 x>0。",
    "刚才算错了，结果应当是 12。",
    "重新算一遍：2+3=5。",
    "写错了，应该是必要条件不是充分条件。",
    "我前面搞错了，这个例子不成立。",
    "哦不对，这里漏了一步。",
    "先算一遍；重新算，应该是 7。",
  ])("recognizes a real self-correction: %s", (text) => {
    expect(selfCorrectionProblem(text)).not.toBeNull();
  });

  it.each([
    "这个说法不对：它忽略了边界情况。",
    "哪里不对？先看第一步。",
    "图形是不对称的。",
    "如果结果不对，就回到上一步。",
    "有人会说这个做法太慢，这不对，因为这里的目的是理解。",
    "苹果、香蕉等等，都是水果。",
    "代码里写着 `不对，说错了，重新算` 这样的分支。",
    "代码块：\n```\n等等，重新算\n```\n只是在演示。",
    "公式 $不对，说错了，重新算$ 只是符号。",
    "这一步没有算错的话，结果成立。",
    "条件不对时返回空值。",
    "书上写着「不对」两个字，意思是错误。",
    "左右互换以后，不对称的情形就露出来了。",
    "两边个数不同，不对应的元素要单独看。",
    "把 k 换成 k+1，重新算左边，得到下一行。",
    "先固定 x，重算一次总和。",
  ])("does not flag normal wording: %s", (text) => {
    expect(selfCorrectionProblem(text)).toBeNull();
  });
});
