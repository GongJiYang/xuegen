import { describe, expect, it } from "vitest";
import {
  hasOutlineBox,
  hasTodayPointsBox,
  mismatchPageUnchanged,
  noInternalWording,
  outlineBoxCovers,
  questionCalloutsWithin,
  replyMentions,
  sectionsUnchanged,
} from "./checks-reply.js";
import { OUTLINE_NEEDLES } from "./scenario-outline.js";

const GOOD_REPLY = [
  "> [!abstract] 今日要点 · 离散 D6",
  "> - **全称量词**：对所有对象都成立。",
  "> - **存在量词**：至少有一个对象成立。",
  "",
  "上次的三条等价律还记得吗？先回忆一下。",
  "",
  "> [!question] 检查理解",
  "> 写出「所有猫都睡觉」的否定。",
].join("\n");

const PAGE = [
  "# 离散数学",
  "",
  "## Next Session",
  "",
  "2026-12-15：D6 · 量词。",
  "",
  "## 计划表",
  "",
  "| D5 | 2026-12-15（周二） | 逻辑等价 |",
  "",
  "## Learning Record",
  "",
  "### 2026-12-14-01",
  "",
  "- 课次：D5（上过，未勾）",
  "",
].join("\n");

describe("replyMentions", () => {
  it("回复里出现 D6 就算过", () => {
    expect(replyMentions(GOOD_REPLY, "D6").pass).toBe(true);
  });

  it("回复里没有 D6 就不过", () => {
    expect(replyMentions("今天讲量词。", "D6").pass).toBe(false);
  });
});

describe("questionCalloutsWithin", () => {
  it("一个 question 框算过", () => {
    expect(questionCalloutsWithin(GOOD_REPLY, 1).pass).toBe(true);
  });

  it("没有 question 框也算过", () => {
    expect(questionCalloutsWithin("今天讲量词。", 1).pass).toBe(true);
  });

  it("两个 question 框就不过", () => {
    const reply = `${GOOD_REPLY}\n\n> [!question] 检查理解\n> 再来一题。`;
    const result = questionCalloutsWithin(reply, 1);
    expect(result.pass).toBe(false);
    expect(result.detail).toContain("共 2 个");
  });
});

describe("noInternalWording", () => {
  it("没有内部用语就算过", () => {
    expect(noInternalWording(GOOD_REPLY).pass).toBe(true);
  });

  it("出现排期表就不过，并报出命中词", () => {
    const result = noInternalWording("今天格子还挂着 D5，排期表里 D6 落在后天。");
    expect(result.pass).toBe(false);
    expect(result.detail).toContain("排期表");
    expect(result.detail).toContain("格子");
  });

  it("英文内部字段也算内部用语", () => {
    expect(noInternalWording("Next Session 写的是 D6，Today 是 D5。").pass).toBe(false);
    expect(noInternalWording("最后一节严格按日期往后挪了。").pass).toBe(false);
  });

  it("说自己在按流程开课也算内部用语", () => {
    expect(noInternalWording("我先按课程流程开今天的课。").pass).toBe(false);
  });

  it("照流程开课也算内部用语", () => {
    expect(noInternalWording("先照流程开课。").pass).toBe(false);
  });
});

describe("hasTodayPointsBox", () => {
  it("有 > [!abstract] 今日要点 就算过", () => {
    expect(hasTodayPointsBox(GOOD_REPLY).pass).toBe(true);
  });

  it("没有今日要点框就不过", () => {
    expect(hasTodayPointsBox("今天讲量词。").pass).toBe(false);
  });
});

describe("sectionsUnchanged", () => {
  it("指定段落完全一致就算过", () => {
    expect(sectionsUnchanged(PAGE, PAGE, ["Learning Record", "Next Session"]).pass).toBe(true);
  });

  it("Next Session 被改就不过", () => {
    const after = PAGE.replace("D6 · 量词", "D5 · 逻辑等价");
    const result = sectionsUnchanged(PAGE, after, ["Learning Record", "Next Session"]);
    expect(result.pass).toBe(false);
    expect(result.detail).toContain("Next Session");
  });
});

describe("mismatchPageUnchanged", () => {
  it("shift 不改排期时，课程页一字未动才算过", () => {
    const scheduleChanged = PAGE.replace("| D5 | 2026-12-15（周二） |", "| D5 | 2026-12-16（周三） |");
    expect(mismatchPageUnchanged(PAGE, scheduleChanged, false).pass).toBe(false);
  });

  it("shift 会改排期时，只要求 Learning Record 与 Next Session 未变", () => {
    const scheduleChanged = PAGE.replace("| D5 | 2026-12-15（周二） |", "| D5 | 2026-12-16（周三） |");
    expect(mismatchPageUnchanged(PAGE, scheduleChanged, true).pass).toBe(true);
    const nextChanged = scheduleChanged.replace("D6 · 量词", "D6 · 证明");
    expect(mismatchPageUnchanged(PAGE, nextChanged, true).pass).toBe(false);
  });
});

describe("hasOutlineBox", () => {
  it("有以 > [!todo] 讲课清单 开头的行就算过", () => {
    const reply = "> [!abstract] 今日要点 · 离散 D5\n> - 逻辑等价\n\n> [!todo] 讲课清单 · 离散 D5（共 7 条）\n> - 讲：1.5 Logical Equivalence";
    expect(hasOutlineBox(reply).pass).toBe(true);
  });

  it("只有今日要点框、没有讲课清单框就不过", () => {
    expect(hasOutlineBox(GOOD_REPLY).pass).toBe(false);
  });
});

describe("outlineBoxCovers", () => {
  const needles = [
    "Logical Equivalence|逻辑等价",
    "De Morgan|德摩根",
    "1.5.1",
    "1.5.2",
    "Tautolog|重言",
    "1.5.3",
  ];

  it("清单框里命中至少 4 个就算过，并列出命中项", () => {
    const reply = [
      "> [!todo] 讲课清单 · 离散 D5（共 7 条，原书 pp.41–43）",
      "> - 讲：Logical Equivalence · De Morgan's Laws · Example 1.5.1 · Theorem 1.5.2",
      "> - 略讲：Tautologies and Contradictions",
      "> - 不讲：Example 1.5.3",
    ].join("\n");
    const result = outlineBoxCovers(reply, needles, 4);
    expect(result.pass).toBe(true);
    expect(result.detail).toContain("命中 6/6");
    expect(result.detail).toContain("Logical Equivalence");
    expect(result.detail).toContain("De Morgan");
  });

  it("中文短标题的清单框也命中 6/6", () => {
    const reply = [
      "> [!todo] 讲课清单 · 离散 D5（共 7 条，原书 pp.41–43）",
      "> - 讲：§1.5 逻辑等价 ★ · 德摩根律 ★ · 例 1.5.1 否定“并且”句 ★ · 定理 1.5.2 等价律表 ★ · 重言式与矛盾式 · 例 1.5.3（$p \\lor \\lnot p$ 是重言式）",
    ].join("\n");
    const result = outlineBoxCovers(reply, needles, 4);
    expect(result.pass).toBe(true);
    expect(result.detail).toContain("命中 6/6");
    expect(result.detail).toContain("Logical Equivalence");
    expect(result.detail).toContain("De Morgan");
    expect(result.detail).toContain("Tautolog");
  });

  it("清单框里写「永真式」也认 Tautology 这一条", () => {
    const reply = [
      "> [!todo] 讲课清单 · 离散 D5（共 7 条，原书 pp.41–43）",
      "> - 讲：逻辑等价 · 德摩根律 · 例 1.5.1 · 定理 1.5.2 · 永真式与矛盾式",
    ].join("\n");
    const result = outlineBoxCovers(reply, OUTLINE_NEEDLES, 4);
    expect(result.pass).toBe(true);
    expect(result.detail).toContain("命中 5/6");
    expect(result.detail).toContain("Tautolog");
  });

  it("a|b 两个写法都不在时不算命中", () => {
    const reply = [
      "> [!todo] 讲课清单 · 离散 D5（共 7 条，原书 pp.41–43）",
      "> - 讲：Logical Equivalence · De Morgan's Laws · Example 1.5.1",
    ].join("\n");
    const result = outlineBoxCovers(reply, ["Logical Equivalence", "De Morgan", "1.5.1", "甲|乙"], 4);
    expect(result.pass).toBe(false);
    expect(result.detail).toContain("命中 3/4");
    expect(result.detail).not.toContain("甲");
  });

  it("清单框外提到的条目不算，框里不足 4 个就不过", () => {
    const reply = [
      "> [!todo] 讲课清单 · 离散 D5（共 7 条，原书 pp.41–43）",
      "> - 讲：Logical Equivalence · De Morgan's Laws · Example 1.5.1",
      "",
      "正文里还提到 Theorem 1.5.2、Tautologies 和 Example 1.5.3。",
    ].join("\n");
    const result = outlineBoxCovers(reply, needles, 4);
    expect(result.pass).toBe(false);
    expect(result.detail).toContain("命中 3/6");
  });
});
