#!/usr/bin/env node
import { test } from "node:test";
import assert from "node:assert/strict";
import { planCheck } from "./rules.mjs";

const PAGE = "wiki/courses/epp.md";
const ARCHIVE = "wiki/courses/epp/records/2026-12.md";

const SCHEDULE = [
  "<!-- xuegen:schedule:start rest=sun -->",
  "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
  "|---|---|---|---|---|",
  "| D10 | 2026-12-29 | 第 10 课 | — | — |",
  "| D11 | 2026-12-30 | 第 11 课 | — | — |",
  "<!-- xuegen:schedule:end -->",
].join("\n");

function pageWith(record = "", extra = {}) {
  return [
    "<!-- xuegen:course-state -->",
    "",
    "# 离散数学（Epp）学习计划",
    "",
    "## 计划表（参考）",
    "",
    SCHEDULE,
    "",
    ...(extra.thisWeek === undefined ? [] : ["## This Week", "", extra.thisWeek, ""]),
    ...(extra.today === undefined ? [] : ["## Today", "", extra.today, ""]),
    "## Learning Record",
    "",
    ...(record === "" ? [] : [record, ""]),
    "## Relationships",
    "",
    "- [[subjects/demo|示例]]",
    "",
  ].join("\n");
}

const record = (heading, lines) => [`### ${heading}`, "", ...lines].join("\n");

const SUMMARY = [
  "- 学到哪：讲完了 · 第 10 课讲完",
  "- 还差什么：没有",
  "- 下次从哪开始：先复习定义",
];

const SKELETON = record("2026-12-29-01（下课：D10 · 小结待写）", [
  "完成：D10",
  "",
  "- 课次：D10（第 10 课）。14:05 点了学完了；小结和仍待验证由学根补写。",
  "- 作答：没有，还没验证",
]);

const FILLED = record("2026-12-29-01（收课：D10 · 第 10 课）", [
  "完成：D10",
  "",
  ...SUMMARY,
  "- 作答：没有，还没验证",
]);

const HALF_LINES = [
  "- 课次：D10（第 10 课）。14:05 点了学完了；小结和仍待验证由学根补写。",
  "- 只学了一半：还没讲完 §5.2",
];

const HALF = record("2026-12-29-01（下课：D10 · 小结待写）", HALF_LINES);

function runCheck({ base, staged, baseArchive = null, stagedArchive = null, kind = "close" }) {
  const current = new Map([[PAGE, { sha: "base-page", text: base }]]);
  const manifest = { kind, slug: "epp", subject: "demo", base: { [PAGE]: "base-page" } };
  const stagedItems = [{ path: PAGE, sha: "new-page", text: staged, symlink: false }];
  if (baseArchive !== null) {
    current.set(ARCHIVE, { sha: "base-archive", text: baseArchive });
    manifest.base[ARCHIVE] = "base-archive";
  }
  if (stagedArchive !== null) {
    stagedItems.push({ path: ARCHIVE, sha: "new-archive", text: stagedArchive, symlink: false });
  }
  return planCheck(manifest, stagedItems, current);
}

function finishProblems(result) {
  return result.problems.filter((problem) => problem.kind === "finish-kept");
}

test("finish-kept：照规矩补写（保留完成与作答行、补三句）→ 通过", () => {
  const result = runCheck({ base: pageWith(SKELETON), staged: pageWith(FILLED) });
  assert.deepEqual(result.problems, []);
  assert.equal(result.ok, true);
});

test("finish-kept：补写时去掉「完成：」→ 报一条，文案点名完成课次", () => {
  const staged = FILLED.replace("完成：D10\n\n", "");
  const result = runCheck({ base: pageWith(SKELETON), staged: pageWith(staged) });
  const problems = finishProblems(result);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].detail, "用户点了学完了，不能去掉「完成：D10」");
  assert.equal(result.problems.length, 1);
});

test("finish-kept：补写时去掉「作答：没有，还没验证」→ 报一条；行首可带 -，冒号全角半角都认", () => {
  const noAnswer = FILLED.replace("\n- 作答：没有，还没验证", "");
  const result = runCheck({ base: pageWith(SKELETON), staged: pageWith(noAnswer) });
  const problems = finishProblems(result);
  assert.equal(problems.length, 1);
  assert.match(problems[0].detail, /不能去掉/);
  assert.match(problems[0].detail, /作答/);
  assert.equal(result.problems.length, 1);

  for (const line of ["- 作答: 没有，还没验证", "作答：没有，还没验证", "作答: 没有，还没验证"]) {
    const variant = record("2026-12-29-01（下课：D10 · 小结待写）", [
      "- 课次：D10（第 10 课）。14:05 点了学完了；小结和仍待验证由学根补写。",
      line,
    ]);
    const variantProblems = finishProblems(runCheck({ base: pageWith(variant), staged: pageWith(FILLED) }));
    assert.equal(variantProblems.length, 0, line);
  }
});

test("finish-kept：删掉整条记录 → 报一条「不能删掉这条记录」", () => {
  const result = runCheck({ base: pageWith(SKELETON), staged: pageWith("") });
  const problems = finishProblems(result);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].detail, "不能删掉这条记录");
  assert.equal(result.problems.length, 1);
});

test("finish-kept：给学了一半的加上「完成：」→ 报一条；照规矩补写不加完成 → 通过", () => {
  const withDone = record("2026-12-29-01（下课：D10 · 小结待写）", ["完成：D10", "", ...HALF_LINES]);
  const wrong = runCheck({ base: pageWith(HALF), staged: pageWith(withDone) });
  const problems = finishProblems(wrong);
  assert.equal(problems.length, 1);
  assert.match(problems[0].detail, /只学了一半/);
  assert.match(problems[0].detail, /完成：D10/);
  assert.equal(wrong.problems.length, 1);

  const halfFilled = record("2026-12-29-01（收课：D10 · 讲了一半）", [
    ...HALF_LINES,
    "- 学到哪：没讲完 · 只讲了开头",
    "- 还差什么：§5.2 还没讲",
    "- 下次从哪开始：接着讲 §5.2",
  ]);
  const right = runCheck({ base: pageWith(HALF), staged: pageWith(halfFilled) });
  assert.deepEqual(right.problems, []);
});

test("finish-kept：只学了一半这一行被改掉 → 报一条，要求原样留着", () => {
  const altered = record("2026-12-29-01（收课：D10 · 讲了一半）", [
    "- 课次：D10（第 10 课）。14:05 点了学完了；小结和仍待验证由学根补写。",
    "- 只学了一半：还没讲完 §5.3",
    "- 学到哪：没讲完 · 只讲了开头",
    "- 还差什么：§5.3 还没讲",
    "- 下次从哪开始：接着讲 §5.3",
  ]);
  const result = runCheck({ base: pageWith(HALF), staged: pageWith(altered) });
  const problems = finishProblems(result);
  assert.equal(problems.length, 1);
  assert.match(problems[0].detail, /只学了一半/);
  assert.match(problems[0].detail, /§5\.2/);
});

test("finish-kept：记录挪进归档、内容照规矩 → 通过；归档里去掉完成 → 仍报", () => {
  const archive = `# 离散数学（Epp）学习计划 · 2026 年 12 月收课记录\n\n> 由课程页 [[courses/epp]] 归档，原文不改。\n\n${FILLED}\n`;
  const moved = runCheck({ base: pageWith(SKELETON), staged: pageWith(""), stagedArchive: archive });
  assert.deepEqual(moved.problems, []);

  const broken = archive.replace("完成：D10\n\n", "");
  const result = runCheck({ base: pageWith(SKELETON), staged: pageWith(""), stagedArchive: broken });
  const problems = finishProblems(result);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].detail, "用户点了学完了，不能去掉「完成：D10」");
});

function runFinishRecordCheck({ base, staged, record }) {
  const current = new Map([[PAGE, { sha: "base-page", text: base }]]);
  const manifest = { kind: "close", slug: "epp", subject: "demo", record, base: { [PAGE]: "base-page" } };
  const stagedItems = [{ path: PAGE, sha: "new-page", text: staged, symlink: false }];
  return planCheck(manifest, stagedItems, current);
}

function finishRecordProblems(result) {
  return result.problems.filter((problem) => problem.kind === "finish-record");
}

test("finish-record：整段替换成（收课：…）→ 通过；骨架没动、另加新记录各报", () => {
  const base = pageWith(SKELETON);
  assert.deepEqual(finishRecordProblems(runFinishRecordCheck({ base, staged: pageWith(FILLED), record: "2026-12-29-01" })), []);
  const untouched = runFinishRecordCheck({ base, staged: base, record: "2026-12-29-01" });
  const untouchedProblems = finishRecordProblems(untouched);
  assert.equal(untouchedProblems.length, 1);
  assert.match(untouchedProblems[0].detail, /小结待写/);
  const extra = record("2026-12-29-02（收课：D11 · 新加的）", ["- 学到哪：讲完了 · 多写一条", "- 还差什么：没有", "- 下次从哪开始：先复习"]);
  const withExtra = runFinishRecordCheck({ base, staged: pageWith(`${FILLED}\n\n${extra}`), record: "2026-12-29-01" });
  const extraProblems = finishRecordProblems(withExtra);
  assert.equal(extraProblems.length, 1);
  assert.match(extraProblems[0].detail, /不能新加记录/);
});

test("finish-record：Today 还写着更早的日期 → 报一条；换成学完那天 → 通过", () => {
  const oldToday = "日期：2026-12-14\n\n- [ ] 讲 §5.1";
  const newToday = "日期：2026-12-29\n\n- [x] 讲 §5.1";
  const base = pageWith(SKELETON, { today: oldToday });
  const wrong = runFinishRecordCheck({ base, staged: pageWith(FILLED, { today: oldToday }), record: "2026-12-29-01" });
  const problems = finishRecordProblems(wrong);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].detail, "Today 还写着 2026-12-14，要换成 2026-12-29 学完的这一节");
  const right = runFinishRecordCheck({ base, staged: pageWith(FILLED, { today: newToday }), record: "2026-12-29-01" });
  assert.deepEqual(finishRecordProblems(right), []);
});

test("finish-record：This Week 还是旧的一周 → 报一条；换成新一周 → 通过", () => {
  const oldWeek = "W1 · 命题逻辑｜日期范围：2026-12-22 ~ 2026-12-28";
  const newWeek = "W2 · 归纳法｜日期范围：2026-12-29 ~ 2027-01-04";
  const base = pageWith(SKELETON, { thisWeek: oldWeek });
  const wrong = runFinishRecordCheck({ base, staged: pageWith(FILLED, { thisWeek: oldWeek }), record: "2026-12-29-01" });
  const problems = finishRecordProblems(wrong);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].detail, "This Week 还是 2026-12-22 ~ 2026-12-28 那一周，要换成新的一周（brief.week）");
  const right = runFinishRecordCheck({ base, staged: pageWith(FILLED, { thisWeek: newWeek }), record: "2026-12-29-01" });
  assert.deepEqual(finishRecordProblems(right), []);
});

test("finish-record：没有 Today 和 This Week 的课程页 → 通过", () => {
  const result = runFinishRecordCheck({ base: pageWith(SKELETON), staged: pageWith(FILLED), record: "2026-12-29-01" });
  assert.deepEqual(finishRecordProblems(result), []);
});

test("finish-record：旧的 stage 不带 --record → 不查 Today 和 This Week", () => {
  const oldToday = "日期：2026-12-14";
  const oldWeek = "W1 · 命题逻辑｜日期范围：2026-12-22 ~ 2026-12-28";
  const result = runCheck({
    base: pageWith(SKELETON, { today: oldToday, thisWeek: oldWeek }),
    staged: pageWith(FILLED, { today: oldToday, thisWeek: oldWeek }),
  });
  assert.deepEqual(finishRecordProblems(result), []);
});

test("finish-kept：旧的 end 骨架没有这三种行，删掉或改写不报 finish-kept", () => {
  const oldSkeleton = record("2026-12-29-01（下课：D10 · 小结待写）", [
    "- 课次：D10（第 10 课）。21:30 下课；完成判断、小结、仍待验证由学根补写。",
  ]);
  const result = runCheck({ base: pageWith(oldSkeleton), staged: pageWith("") });
  assert.deepEqual(finishProblems(result), []);
  assert.deepEqual(result.problems, []);
});

test("finish-kept：只管标题含「小结待写」的记录，正式收课记录改了不报这条", () => {
  const normal = record("2026-12-29-01（收课：D10）", ["完成：D10", ...SUMMARY]);
  const staged = record("2026-12-29-01（收课：D10）", [
    "- 学到哪：讲完了 · 第 10 课讲完",
    "- 还差什么：没有",
    "- 下次从哪开始：先复习定义",
  ]);
  const result = runCheck({ base: pageWith(normal), staged: pageWith(staged) });
  assert.deepEqual(finishProblems(result), []);
});
