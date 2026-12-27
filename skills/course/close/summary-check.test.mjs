#!/usr/bin/env node
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSummaryLines, planCheck } from "./rules.mjs";

const SUFFIX = "（见 course 技能 references/record.md）";

function scheduleTable(ids) {
  const lines = [
    "<!-- xuegen:schedule:start rest=sun -->",
    "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
    "|---|---|---|---|---|",
  ];
  ids.forEach((id, index) => {
    lines.push(`| ${id} | 2026-11-${String(7 + index).padStart(2, "0")}（周六） | 第 ${index + 1} 课 | — | — |`);
  });
  lines.push("<!-- xuegen:schedule:end -->");
  return lines.join("\n");
}

function coursePage(record = "", { ids = ["D1", "D2", "D3"], table = scheduleTable(ids) } = {}) {
  const plan = table === null ? "" : `\n## 计划表（参考）\n\n${table}\n`;
  return [
    "<!-- xuegen:course-state -->",
    "",
    "# 课",
    plan,
    "## Learning Record",
    "",
    record,
    "",
    "## Relationships",
    "",
    "- [[subjects/demo|示例]]",
    "",
  ].join("\n");
}

const record = (heading, lines) => [`### ${heading}`, "", ...lines].join("\n");
const GOOD = [
  "- 学到哪：讲完了 · 两条定理都讲了，三道题答对",
  "- 还差什么：没有",
  "- 下次从哪开始：先回扣定义，再讲下一节",
];

test("checkSummaryLines：新收课记录三句都对 → 通过", () => {
  const base = coursePage(record("2026-11-07-01（下课：D1 · 小结待写）", ["- 课次：D1。"]));
  const staged = base.replace(
    record("2026-11-07-01（下课：D1 · 小结待写）", ["- 课次：D1。"]),
    record("2026-11-07-01（收课：D1 · 开头）", ["完成：D1", ...GOOD]),
  );
  assert.deepEqual(checkSummaryLines(base, staged), []);
});

test("checkSummaryLines：新记录缺一句 → 报清记录编号、缺哪句和怎么改", () => {
  const base = coursePage();
  const staged = coursePage(
    record("2026-11-07-01（收课：D1）", ["完成：D1", GOOD[0], GOOD[1]]),
  );
  const problems = checkSummaryLines(base, staged);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /2026-11-07-01/);
  assert.match(problems[0], /缺「下次从哪开始」/);
  assert.ok(problems[0].endsWith(SUFFIX));
});

test("checkSummaryLines：超过 40 字报字数；开头不对报写法", () => {
  const base = coursePage();
  const tooLong = "这".repeat(41);
  const stagedLong = coursePage(
    record("2026-11-07-01（收课：D1）", [
      "- 学到哪：讲完了 · 讲完了很多内容",
      `- 还差什么：${tooLong}`,
      "- 下次从哪开始：下一节",
    ]),
  );
  const longProblems = checkSummaryLines(base, stagedLong);
  assert.equal(longProblems.length, 1);
  assert.match(longProblems[0], /2026-11-07-01/);
  assert.match(longProblems[0], /还差什么/);
  assert.match(longProblems[0], /41 个字/);
  assert.ok(longProblems[0].endsWith(SUFFIX));

  const stagedBad = coursePage(
    record("2026-11-07-02（收课：D1）", [
      "- 学到哪：两条定理都讲了",
      "- 还差什么：没有",
      "- 下次从哪开始：下一节",
    ]),
  );
  const badProblems = checkSummaryLines(base, stagedBad);
  assert.equal(badProblems.length, 1);
  assert.match(badProblems[0], /2026-11-07-02/);
  assert.match(badProblems[0], /讲完了.*没讲完/);
  assert.ok(badProblems[0].endsWith(SUFFIX));
});

test("checkSummaryLines：写了这一节的「完成：」又写「没讲完」→ 报矛盾", () => {
  const base = coursePage();
  const staged = coursePage(
    record("2026-11-07-01（收课：D1）", [
      "完成：D1",
      "- 学到哪：没讲完 · 只讲了定义",
      "- 还差什么：例题",
      "- 下次从哪开始：接着讲",
    ]),
  );
  const problems = checkSummaryLines(base, staged);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /2026-11-07-01/);
  assert.match(problems[0], /完成：D1/);
  assert.match(problems[0], /没讲完/);
  assert.ok(problems[0].endsWith(SUFFIX));
});

test("checkSummaryLines：下课骨架换成同编号正式记录却没写三句 → 报错", () => {
  const skeleton = record("2026-11-07-01（下课：D1 · 小结待写）", ["- 课次：D1（第 1 课）。21:30 下课。"]);
  const base = coursePage(skeleton);
  const staged = coursePage(record("2026-11-07-01（收课：D1 · 讲了一半）", ["完成：D1", "- 讲了前半。"]));
  const problems = checkSummaryLines(base, staged);
  assert.equal(problems.length, 3);
  assert.ok(problems.every((item) => item.includes("2026-11-07-01")));
});

test("checkSummaryLines：旧收课记录没有三句，只补一行反馈 → 不报；加了一句就按同样规矩查", () => {
  const old = record("2026-11-07-01（收课：D1）", ["完成：D1", "- 讲了前半。"]);
  const base = coursePage(old);
  const feedback = coursePage(record("2026-11-07-01（收课：D1）", ["完成：D1", "- 讲了前半。", "- 反馈：量 3 · 难度 2"]));
  assert.deepEqual(checkSummaryLines(base, feedback), []);
  const partialLines = coursePage(
    record("2026-11-07-01（收课：D1）", ["完成：D1", "- 讲了前半。", "- 学到哪：讲完了 · 讲完"]),
  );
  const problems = checkSummaryLines(base, partialLines);
  assert.equal(problems.length, 2);
  assert.match(problems.join("\n"), /缺「还差什么」/);
  assert.match(problems.join("\n"), /缺「下次从哪开始」/);
});

test("checkSummaryLines：旧收课记录没改 → 不查", () => {
  const old = record("2026-11-07-01（收课：D1）", ["完成：D1", "- 讲了前半。"]);
  const base = coursePage(old);
  assert.deepEqual(checkSummaryLines(base, coursePage(old)), []);
});

test("planCheck：计划暂存不查三句", () => {
  const page = "wiki/courses/epp.md";
  const base = coursePage(record("2026-11-07-01（下课：D1 · 小结待写）", ["- 课次：D1。"]));
  const staged = coursePage(record("2026-11-07-01（收课：D1）", ["完成：D1", "- 讲了前半。"]));
  const current = new Map([[page, { sha: "s", text: base }]]);
  const result = planCheck(
    { kind: "plan", slug: "epp", subject: "demo", base: { [page]: "s" } },
    [{ path: page, sha: "s2", text: staged, symlink: false }],
    current,
  );
  assert.deepEqual(result.problems, []);
});

test("planCheck：收课暂存的新记录缺三句进 problems，kind 是 course-page", () => {
  const page = "wiki/courses/epp.md";
  const base = coursePage();
  const staged = coursePage(record("2026-11-07-01（收课：D1）", ["完成：D1", "- 讲了前半。"]));
  const current = new Map([[page, { sha: "s", text: base }]]);
  const result = planCheck(
    { kind: "close", slug: "epp", subject: "demo", base: { [page]: "s" } },
    [{ path: page, sha: "s2", text: staged, symlink: false }],
    current,
  );
  assert.equal(result.ok, false);
  assert.equal(result.problems.length, 3);
  assert.ok(result.problems.every((item) => item.path === page && item.kind === "course-page"));
});

test("checkSummaryLines：L3、第3讲、W2-1 都能认课次", () => {
  for (const id of ["L3", "第3讲", "W2-1"]) {
    const base = coursePage("", { ids: ["L1", id] });
    const staged = coursePage(
      record("2026-11-07-01（收课：" + id + " · 开头）", [
        "完成：" + id,
        "- 学到哪：没讲完 · 只讲了开头",
        "- 还差什么：没讲完",
        "- 下次从哪开始：接着讲",
      ]),
      { ids: ["L1", id] },
    );
    const problems = checkSummaryLines(base, staged);
    assert.equal(problems.length, 1, id);
    assert.match(problems[0], new RegExp(`完成：${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  }
});

test("checkSummaryLines：没有排期表的课，完成任意非周核实 id 配「没讲完」也报矛盾", () => {
  const base = coursePage("", { table: null });
  const staged = coursePage(
    record("2026-11-07-01（收课：D1）", [
      "完成：D1",
      "- 学到哪：没讲完 · 只讲了开头",
      "- 还差什么：练习",
      "- 下次从哪开始：接着讲",
    ]),
    { table: null },
  );
  const problems = checkSummaryLines(base, staged);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /没讲完/);
  const verify = coursePage(
    record("2026-11-08-01（收课：D1）", [
      "完成：周核实W2",
      "- 学到哪：没讲完 · 只讲了开头",
      "- 还差什么：练习",
      "- 下次从哪开始：接着讲",
    ]),
    { table: null },
  );
  assert.deepEqual(checkSummaryLines(base, verify), []);
});

test("checkSummaryLines：三句里的维基链接按显示字、公式按 1 个字算，不超 40 字就通过", () => {
  const base = coursePage();
  const formula = "$x_1+x_2+\\cdots+x_{100}$";
  const staged = coursePage(
    record("2026-11-07-01（收课：D1）", [
      "完成：D1",
      "- 学到哪：讲完了 · 讲了 [[教材|两条]] 定理",
      `- 还差什么：练习 ${formula} 和 [[页|三道题]]`,
      "- 下次从哪开始：下一节",
    ]),
  );
  assert.deepEqual(checkSummaryLines(base, staged), []);
});
