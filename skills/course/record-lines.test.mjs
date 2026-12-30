import { test } from "node:test";
import assert from "node:assert/strict";
import {
  doneLine,
  feedbackLine,
  feedbackOfLines,
  feedbackValue,
  halfLearnedLine,
  halfLearnedValue,
  halfLearnedValueOf,
  hasFinishRecordLine,
  isUnansweredLine,
  lessonOfRecordBlock,
  unansweredLine,
} from "./record-lines.mjs";

test("record-lines：三种固定行的写法与识别（行首可带 -、冒号全半角都认）", () => {
  assert.equal(doneLine("D10"), "完成：D10");
  assert.equal(unansweredLine(), "- 作答：没有，还没验证");
  assert.equal(halfLearnedLine("§5.2、§5.3"), "- 只学了一半：还没讲完 §5.2、§5.3");
  for (const line of ["作答：没有，还没验证", "- 作答：没有，还没验证", "- 作答: 没有，还没验证", "作答: 没有，还没验证"]) {
    assert.equal(isUnansweredLine(line), true, line);
  }
  assert.equal(isUnansweredLine("作答：已经验证"), false);
  assert.equal(halfLearnedValue("- 只学了一半：还没讲完 §5.2"), "还没讲完 §5.2");
  assert.equal(halfLearnedValue("只学了一半: 还没讲完 §5.3"), "还没讲完 §5.3");
  assert.equal(halfLearnedValue("- 只学了一半："), null);
  assert.equal(halfLearnedValueOf(["- 课次：D10", "- 只学了一半：还没讲完 §5.2"]), "还没讲完 §5.2");
  assert.equal(halfLearnedValueOf(["- 课次：D10"]), null);
  assert.equal(hasFinishRecordLine(["完成：D10"]), true);
  assert.equal(hasFinishRecordLine(["- 作答：没有，还没验证"]), true);
  assert.equal(hasFinishRecordLine(["- 只学了一半：还没讲完 §5.2"]), true);
  assert.equal(hasFinishRecordLine(["- 课次：D10（第 10 课）。21:30 下课；完成判断、小结、仍待验证由学根补写。"]), false);
});

test("record-lines：从标题括号或课次行认课次，认不出时取第一个词", () => {
  const known = new Set(["D10", "W3-2", "第4讲"]);
  assert.equal(lessonOfRecordBlock({ heading: "### 2026-12-29-01（下课：D10 · 小结待写）", body: [] }, known), "D10");
  assert.equal(lessonOfRecordBlock({ heading: "### 2026-12-29-01（收课：W3-2 · 开头）", body: [] }, known), "W3-2");
  assert.equal(lessonOfRecordBlock({ heading: "### 2026-12-29-01（收课：第4讲）", body: [] }, known), "第4讲");
  assert.equal(
    lessonOfRecordBlock({ heading: "### 2026-12-29-01", body: ["- 课次：第4讲（第 4 讲）。"] }, known),
    "第4讲",
  );
  assert.equal(lessonOfRecordBlock({ heading: "### 2026-12-29-01（下课：D99 · 小结待写）", body: [] }, known), "D99");
});

test("record-lines：反馈行的写法与识别", () => {
  assert.equal(feedbackLine("刚好", "吃力"), "- 反馈：量 刚好 · 难度 吃力");
  assert.deepEqual(feedbackValue("- 反馈：量 刚好 · 难度 吃力"), { amount: "刚好", level: "吃力" });
  assert.deepEqual(feedbackValue("反馈: 量 偏少 · 难度 轻松"), { amount: "偏少", level: "轻松" });
  assert.equal(feedbackValue("- 反馈：量 刚好"), null);
  assert.deepEqual(feedbackOfLines(["- 课次：D10", "- 反馈：量 偏多 · 难度 正好"]), { amount: "偏多", level: "正好" });
  assert.equal(feedbackOfLines(["- 课次：D10"]), null);
});
