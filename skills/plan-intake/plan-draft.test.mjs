#!/usr/bin/env node
// plan-draft.mjs 的测试：node:test + node:assert，无第三方依赖。
// 每个测试在 os.tmpdir() 下建临时库，不触碰真实库。
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  DIFFICULTY_FACTORS,
  LESSON_BUDGET,
  draftReport,
  estimateLessons,
  estimatePlan,
  parseDraft,
} from "./plan-draft.mjs";
import { parseCycle } from "../cycle-plan/cycle.mjs";

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "plan-draft.mjs");

const TMP = [];
after(async () => {
  for (const dir of TMP.splice(0)) await rm(dir, { recursive: true, force: true });
});

async function makeVault() {
  const dir = await mkdtemp(join(tmpdir(), "plan-draft-test-"));
  TMP.push(dir);
  await mkdir(join(dir, "wiki", "plans", ".drafts"), { recursive: true });
  return dir;
}

async function p(args, { expectFail = false } = {}) {
  let result;
  try {
    const { stdout } = await run(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
    result = { ok: true, code: 0, stdout, stderr: "" };
  } catch (error) {
    result = { ok: false, code: error.code ?? 1, stderr: error.stderr ?? "", stdout: error.stdout ?? "" };
  }
  const margin = result.ok ? result.stdout : result.stderr;
  if (expectFail && result.ok) assert.fail(`期望失败但成功：${args.join(" ")}\n${margin}`);
  if (!expectFail && !result.ok) assert.fail(`期望成功却失败：${args.join(" ")}\n${margin}`);
  return result;
}

async function jsonP(args, opts = {}) {
  const { stdout } = await p([...args, "--json"], opts);
  return JSON.parse(stdout);
}

async function writeDraft(vault, slug, draft) {
  const file = join(vault, "wiki", "plans", ".drafts", `${slug}.json`);
  await writeFile(file, `${JSON.stringify(draft, null, 2)}\n`, "utf8");
  return file;
}

// ---- 夹具 ----

const sedgewick = [
  {
    label: "Ch1",
    title: "Fundamentals",
    from: 4,
    to: 151,
    sections: [
      { label: "§1.1", title: "Basic Programming Model", from: 4, to: 37 },
      { label: "§1.2", title: "Data Abstraction", from: 38, to: 73 },
      { label: "§1.3", title: "Bags, Queues, and Stacks", from: 74, to: 107 },
      { label: "§1.4", title: "Analysis of Algorithms", from: 108, to: 135 },
      { label: "§1.5", title: "Case Study: Union-Find", from: 136, to: 151 },
    ],
  },
  {
    label: "Ch2",
    title: "Sorting",
    from: 153,
    to: 226,
    sections: [
      { label: "§2.1", title: "Elementary Sorts", from: 153, to: 169 },
      { label: "§2.2", title: "Mergesort", from: 170, to: 181 },
      { label: "§2.3", title: "Quicksort", from: 182, to: 194 },
      { label: "§2.4", title: "Priority Queues", from: 195, to: 213 },
      { label: "§2.5", title: "Applications", from: 214, to: 226 },
    ],
  },
];

const effectiveC = [
  { label: "Ch1", title: "Accustoming Yourself to C++", from: 1, to: 12, sections: [] },
  { label: "Ch2", title: "Constructors, Destructors, and Assignment Operators", from: 13, to: 46, sections: [] },
  { label: "Ch3", title: "Resource Management", from: 47, to: 72, sections: [] },
];

const bigChapter = [{ label: "ChX", title: "Big", from: 1, to: 100, sections: [] }];

const pairOfTwenty = [
  {
    label: "Ch1",
    title: "Pair",
    from: 1,
    to: 40,
    sections: [
      { label: "§1.1", title: "A", from: 1, to: 20 },
      { label: "§1.2", title: "B", from: 21, to: 40 },
    ],
  },
];

const hardSection = [
  {
    label: "Ch3",
    title: "Hard",
    from: 1,
    to: 24,
    sections: [{ label: "§3.1", title: "Proofs", from: 1, to: 24 }],
  },
];

const longSection = [
  {
    label: "Ch4",
    title: "Long",
    from: 1,
    to: 80,
    sections: [{ label: "§4.1", title: "Long", from: 1, to: 80 }],
  },
];

const CYCLE = `---
cycle: C1
start: 2026-11-06
end: 2026-12-24
---

# C1 · 离散 + 范式

## Weekly Template

| 星期 | 类型 | 课程 |
|---|---|---|
| 周一 | 深度 | [[subjects/x\\|离散]] |
| 周二 | 深度 | [[subjects/y\\|编程范式]] |
| 周三 | 深度 | [[subjects/x\\|离散]] |
| 周四 | 深度 | [[subjects/y\\|编程范式]] |
| 周五 | 整合 | — |
| 周六 | 低强度 | — |
| 周日 | 休息 | — |

## Log
- 2026-11-05: 创建
`;

const ROUTE = `---
route: 测试路线
start: 2026-11-06
end: 2027-04-08
buffer_weeks: 12
---

# 两年学习路线

## Overview

两年计划。

## Cycles

| 周期 | 开始 | 结束 | 主项 | 辅助（下周期主项） | 状态 |
|---|---|---|---|---|---|
| [[cycles/c1\\|C1]] | 2026-11-06 | 2026-12-24 | 离散数学、编程范式 | 数据结构与算法、C 与系统编程 | 进行中 |
| C2 | 2026-12-25 | 2027-02-11 | 数据结构与算法、C 与系统编程 | 体系结构、计算理论 | 未开始 |
| 恢复周 | 2027-02-12 | 2027-02-18 | — | — | |
| C3 | 2027-02-19 | 2027-04-08 | 体系结构、计算理论 | — | 未开始 |

## Log
- 2026-11-06: 建立
`;

function baseDraft(overrides = {}) {
  return {
    version: 1,
    title: "计算理论导引（Sipser）",
    source: { type: "book", ref: "raw/library/theory-of-computation/sipser.pdf", shelf: null },
    subject: {
      id: "theory-of-computation",
      name: "计算理论",
      new: true,
      layer: "A 数学与理论基础",
      why: "书名、目录；路线 v19 C3 主项",
    },
    place: "route",
    routeCycle: "C3",
    days: ["tue", "thu"],
    deadline: null,
    chapters: null,
    toc: null,
    lessons: null,
    gaps: [],
    practice: "book",
    ...overrides,
  };
}

// ---- 1 / 2 / 3：estimateLessons ----

test("LESSON_BUDGET 是 30", () => {
  assert.equal(LESSON_BUDGET, 30);
});

test("DIFFICULTY_FACTORS 是 light 0.7 / normal 1.0 / hard 1.3", () => {
  assert.deepEqual(DIFFICULTY_FACTORS, { light: 0.7, normal: 1.0, hard: 1.3 });
});

test("estimateLessons：Sedgewick Ch1 按 30 当量页逐节切开", () => {
  assert.deepEqual(estimateLessons(sedgewick, ["Ch1"]), [
    { id: "D1", title: "Ch1 §1.1", from: 4, to: 37, weight: 34 },
    { id: "D2", title: "Ch1 §1.2", from: 38, to: 73, weight: 36 },
    { id: "D3", title: "Ch1 §1.3", from: 74, to: 107, weight: 34 },
    { id: "D4", title: "Ch1 §1.4", from: 108, to: 135, weight: 28 },
    { id: "D5", title: "Ch1 §1.5", from: 136, to: 151, weight: 16 },
  ]);
});

test("estimateLessons：Sedgewick Ch2 连续节合到 30 当量页为止", () => {
  assert.deepEqual(estimateLessons(sedgewick, ["Ch2"]), [
    { id: "D1", title: "Ch2 §2.1–2.2", from: 153, to: 181, weight: 29 },
    { id: "D2", title: "Ch2 §2.3", from: 182, to: 194, weight: 13 },
    { id: "D3", title: "Ch2 §2.4", from: 195, to: 213, weight: 19 },
    { id: "D4", title: "Ch2 §2.5", from: 214, to: 226, weight: 13 },
  ]);
});

test("estimateLessons：无节章 34 页一次课；100 页没写 split 就一次课并待定，写 3 才平分", () => {
  assert.deepEqual(estimateLessons(effectiveC, ["Ch2"]), [
    { id: "D1", title: "Ch2", from: 13, to: 46, weight: 34 },
  ]);
  assert.deepEqual(estimateLessons(bigChapter, null), [
    { id: "D1", title: "ChX", from: 1, to: 100, weight: 100 },
  ]);
  assert.deepEqual(estimatePlan(bigChapter, null).oversize, [{ label: "ChX", weight: 100 }]);
  assert.deepEqual(estimateLessons(bigChapter, null, { split: { ChX: 3 } }), [
    { id: "D1", title: "ChX（1/3）", from: 1, to: 34, weight: 34 },
    { id: "D2", title: "ChX（2/3）", from: 35, to: 67, weight: 33 },
    { id: "D3", title: "ChX（3/3）", from: 68, to: 100, weight: 33 },
  ]);
  assert.deepEqual(estimatePlan(bigChapter, null, { split: { ChX: 3 } }).oversize, []);
});

test("estimateLessons：chapters 只给 Ch2 就只有 Ch2 的课次", () => {
  const lessons = estimateLessons(sedgewick, ["Ch2"]);
  assert.equal(lessons.length, 4);
  assert.ok(lessons.every((lesson) => lesson.title.startsWith("Ch2")));
});

test("estimateLessons：两节各 20 页全 normal 切两次；bookFactor 0.65 合成一次 weight 26", () => {
  assert.deepEqual(estimateLessons(pairOfTwenty, null), [
    { id: "D1", title: "Ch1 §1.1", from: 1, to: 20, weight: 20 },
    { id: "D2", title: "Ch1 §1.2", from: 21, to: 40, weight: 20 },
  ]);
  assert.deepEqual(estimateLessons(pairOfTwenty, null, { bookFactor: 0.65 }), [
    { id: "D1", title: "Ch1 §1.1–1.2", from: 1, to: 40, weight: 26 },
  ]);
});

test("estimateLessons：单节 24 页 hard 当量 31.2，没写 split 就一次课 weight 31 并待定", () => {
  const options = { difficulty: { "§3.1": "hard" } };
  assert.deepEqual(estimateLessons(hardSection, null, options), [
    { id: "D1", title: "Ch3 §3.1", from: 1, to: 24, weight: 31 },
  ]);
  assert.deepEqual(estimatePlan(hardSection, null, options).oversize, [{ label: "§3.1", weight: 31 }]);
});

test("estimateLessons：单节 split 2 拆两次、页码平分、带（1/2）（2/2）", () => {
  const plan = estimatePlan(hardSection, null, {
    difficulty: { "§3.1": "hard" },
    split: { "§3.1": 2 },
  });
  assert.deepEqual(plan.lessons, [
    { id: "D1", title: "Ch3 §3.1（1/2）", from: 1, to: 12, weight: 16 },
    { id: "D2", title: "Ch3 §3.1（2/2）", from: 13, to: 24, weight: 16 },
  ]);
  assert.deepEqual(plan.oversize, []);
});

test("estimateLessons：单节 split 1 就一次课，不再算待定", () => {
  const plan = estimatePlan(hardSection, null, {
    difficulty: { "§3.1": "hard" },
    split: { "§3.1": 1 },
  });
  assert.deepEqual(plan.lessons, [{ id: "D1", title: "Ch3 §3.1", from: 1, to: 24, weight: 31 }]);
  assert.deepEqual(plan.oversize, []);
});

test("estimateLessons：节只看节标签，章标签不替这一节决定拆几次", () => {
  const plan = estimatePlan(hardSection, null, {
    difficulty: { "§3.1": "hard" },
    split: { Ch3: 2 },
  });
  assert.deepEqual(plan.lessons, [{ id: "D1", title: "Ch3 §3.1", from: 1, to: 24, weight: 31 }]);
  assert.deepEqual(plan.oversize, [{ label: "§3.1", weight: 31 }]);
});

test("estimateLessons：单节 80 页没写 split 就一次课并待定，写 3 才拆、最后到节末", () => {
  assert.deepEqual(estimateLessons(longSection, null), [
    { id: "D1", title: "Ch4 §4.1", from: 1, to: 80, weight: 80 },
  ]);
  assert.deepEqual(estimatePlan(longSection, null).oversize, [{ label: "§4.1", weight: 80 }]);
  assert.deepEqual(estimateLessons(longSection, null, { split: { "§4.1": 3 } }), [
    { id: "D1", title: "Ch4 §4.1（1/3）", from: 1, to: 27, weight: 27 },
    { id: "D2", title: "Ch4 §4.1（2/3）", from: 28, to: 54, weight: 27 },
    { id: "D3", title: "Ch4 §4.1（3/3）", from: 55, to: 80, weight: 26 },
  ]);
});

test("estimateLessons：difficulty 只给章标签，该章各节按 light 0.7 算", () => {
  assert.deepEqual(estimateLessons(sedgewick, ["Ch2"], { difficulty: { Ch2: "light" } }), [
    { id: "D1", title: "Ch2 §2.1–2.3", from: 153, to: 194, weight: 29 },
    { id: "D2", title: "Ch2 §2.4–2.5", from: 195, to: 226, weight: 22 },
  ]);
});

// ---- 4：draftReport ----

test("draftReport：截止太近、now 撞主攻日都报出来，周六低强度不报", () => {
  const cycle = parseCycle(CYCLE);
  const lessons = Array.from({ length: 10 }, (_, i) => ({
    id: `D${i + 1}`,
    title: `第 ${i + 1} 次`,
    from: i * 10 + 1,
    to: i * 10 + 10,
  }));
  const tight = draftReport(
    { ...baseDraft({ deadline: "2026-11-20", lessons, days: ["mon"] }) },
    { today: "2026-11-06", cycle: null },
  );
  assert.ok(tight.problems.some((problem) => problem.includes("截止前只有")), tight.problems.join("\n"));

  const now = draftReport(
    { ...baseDraft({ place: "now", routeCycle: null, lessons, days: ["tue"] }) },
    { today: "2026-11-06", cycle },
  );
  assert.ok(now.problems.some((problem) => problem === "周二是主攻日（编程范式），会和主项抢时间"), now.problems.join("\n"));
  assert.deepEqual(now.dayProblems, ["周二是主攻日（编程范式），会和主项抢时间"]);
  assert.deepEqual(tight.dayProblems, []);

  const sat = draftReport(
    { ...baseDraft({ place: "now", routeCycle: null, lessons, days: ["sat"] }) },
    { today: "2026-11-06", cycle },
  );
  assert.ok(!sat.problems.some((problem) => problem.includes("主攻日")), sat.problems.join("\n"));
});

test("draftReport：待定的节每节一条 problem，oversize 带 label 与当量页", () => {
  const report = draftReport(baseDraft({ toc: hardSection, difficulty: { "§3.1": "hard" } }), {
    today: "2026-11-06",
    cycle: null,
  });
  assert.deepEqual(report.oversize, [{ label: "§3.1", weight: 31 }]);
  assert.deepEqual(report.problems, [
    '§3.1 约 31 当量页，超过 30：读这一节原文按难度定拆成几次（草稿 split 里写 "§3.1": n，1 为不拆）',
  ]);

  const decided = draftReport(
    baseDraft({ toc: hardSection, difficulty: { "§3.1": "hard" }, split: { "§3.1": 2 } }),
    { today: "2026-11-06", cycle: null },
  );
  assert.deepEqual(decided.oversize, []);
  assert.deepEqual(decided.problems, []);
  assert.equal(decided.lessons.length, 2);
});

test("draftReport：手写 lessons 时 oversize 为 []", () => {
  const lessons = [{ id: "D1", title: "一", from: 1, to: 20 }];
  const report = draftReport(baseDraft({ lessons }), { today: "2026-11-06", cycle: null });
  assert.deepEqual(report.oversize, []);
  assert.deepEqual(report.problems, []);
});

test("draftReport：草稿带 bookFactor / difficulty 时按加权切课次", () => {
  const weighted = draftReport(
    baseDraft({ toc: pairOfTwenty, bookFactor: 0.65, difficulty: { Ch1: "normal" } }),
    { today: "2026-11-06", cycle: null },
  );
  assert.equal(weighted.lessons.length, 1);
  assert.equal(weighted.lessons[0].weight, 26);

  const plain = draftReport(baseDraft({ toc: pairOfTwenty }), { today: "2026-11-06", cycle: null });
  assert.equal(plain.lessons.length, 2);
});

// ---- 5：parseDraft ----

test("parseDraft：缺 days / place 非法 / route 缺 routeCycle 都抛错并带字段名", () => {
  const noDays = baseDraft();
  delete noDays.days;
  assert.throws(() => parseDraft(JSON.stringify(noDays), "x.json"), /days/);

  const badPlace = baseDraft({ place: "somewhere" });
  assert.throws(() => parseDraft(JSON.stringify(badPlace), "x.json"), /place/);

  const noCycle = baseDraft({ place: "route", routeCycle: null });
  assert.throws(() => parseDraft(JSON.stringify(noCycle), "x.json"), /routeCycle/);
});

test("parseDraft：bookFactor 越界、difficulty 值不认识都抛错并带字段名", () => {
  assert.throws(
    () => parseDraft(JSON.stringify(baseDraft({ bookFactor: 2 })), "x.json"),
    /bookFactor 要在 0\.3–1\.5/,
  );
  assert.throws(
    () => parseDraft(JSON.stringify(baseDraft({ bookFactor: "0.8" })), "x.json"),
    /bookFactor 要在 0\.3–1\.5/,
  );
  assert.throws(
    () => parseDraft(JSON.stringify(baseDraft({ difficulty: { "§5.2": "medium" } })), "x.json"),
    /difficulty 里 §5\.2 的难度不认识：medium/,
  );
});

test("parseDraft：split 值不是 ≥1 的整数就抛错并带键名", () => {
  for (const bad of [0, -1, 1.5, "2", null, true]) {
    assert.throws(
      () => parseDraft(JSON.stringify(baseDraft({ split: { "§5.2": bad } })), "x.json"),
      /split 里 §5\.2 要写正整数（1 为不拆）/,
      `split 值 ${JSON.stringify(bad)} 应该抛错`,
    );
  }
  assert.throws(() => parseDraft(JSON.stringify(baseDraft({ split: [] })), "x.json"), /split 必须是对象/);
  assert.equal(parseDraft(JSON.stringify(baseDraft({ split: { "§5.2": 2 } })), "x.json").split["§5.2"], 2);
});

// ---- 6：CLI list ----

test("list --json：两份草稿 + 一份坏 JSON，坏的带 error，按 slug 排序", async () => {
  const vault = await makeVault();
  await writeDraft(vault, "b-draft", baseDraft({ title: "B 计划" }));
  await writeDraft(vault, "a-draft", baseDraft({ title: "A 计划" }));
  await writeFile(join(vault, "wiki", "plans", ".drafts", "c-bad.json"), "{ 这不是 JSON", "utf8");

  const out = await jsonP(["list", vault, "--today", "2026-11-06"]);
  assert.equal(out.length, 3);
  assert.deepEqual(out.map((item) => item.slug), ["a-draft", "b-draft", "c-bad"]);
  const bad = out.find((item) => item.slug === "c-bad");
  assert.ok(typeof bad.error === "string" && bad.error.length > 0);
  assert.equal(out.find((item) => item.slug === "a-draft").title, "A 计划");
});

// ---- 7 / 8：CLI accept ----

test("accept route：资料表插在 Log 前、Cycles 不动、草稿删除；同科目再 accept 替换行", async () => {
  const vault = await makeVault();
  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  await writeFile(join(vault, "wiki", "cycles", "route.md"), ROUTE, "utf8");
  const first = baseDraft({ title: "计算理论导引（Sipser）" });
  first.toc = sedgewick;
  first.chapters = null;
  first.split = { "§1.1": 1, "§1.2": 1, "§1.3": 1 };
  await writeDraft(vault, "sipser", first);

  const out = await jsonP(["accept", vault, "sipser", "--today", "2026-11-06"]);
  assert.equal(out.ok, true);
  assert.equal(out.place, "route");
  assert.equal(out.subject, "计算理论");
  assert.equal(out.lessons, 9);
  assert.ok([ "ok", "skipped" ].includes(out.jj) || String(out.jj).startsWith("failed:"));

  const text = await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8");
  assert.match(text, /## 资料/);
  assert.ok(text.indexOf("## 资料") < text.indexOf("## Log"), "资料在 Log 前");
  assert.ok(text.includes(ROUTE.slice(ROUTE.indexOf("## Cycles"), ROUTE.indexOf("## Log"))), "Cycles 表逐字不变");
  assert.match(
    text,
    /\| 计算理论 \| C3 \| 计算理论导引（Sipser）· raw\/library\/theory-of-computation\/sipser\.pdf \| 书里的习题 \| 约 9 次课 \|/,
  );
  assert.equal(existsSync(join(vault, "wiki", "plans", ".drafts", "sipser.json")), false);

  const second = baseDraft({ title: "计算理论第二版" });
  second.toc = sedgewick;
  second.split = { "§1.1": 1, "§1.2": 1, "§1.3": 1 };
  await writeDraft(vault, "sipser-2", second);
  await jsonP(["accept", vault, "sipser-2", "--today", "2026-11-07"]);
  const after = await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8");
  const rows = after.split("\n").filter((line) => line.startsWith("| 计算理论 "));
  assert.equal(rows.length, 1, "同科目只留一行");
  assert.match(rows[0], /计算理论第二版/);
});

test("accept now：退出码 1、route 不变、草稿还在", async () => {
  const vault = await makeVault();
  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  await writeFile(join(vault, "wiki", "cycles", "route.md"), ROUTE, "utf8");
  const draft = baseDraft({ place: "now", routeCycle: null, lessons: [ { id: "D1", title: "一", from: 1, to: 20 } ] });
  await writeDraft(vault, "now-draft", draft);

  const result = await p(["accept", vault, "now-draft", "--today", "2026-11-06"], { expectFail: true });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /plan-intake/);
  assert.equal(await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8"), ROUTE);
  assert.equal(existsSync(join(vault, "wiki", "plans", ".drafts", "now-draft.json")), true);
});

test("accept --place route：草稿 place: now 有 routeCycle → 按路线写库并删草稿", async () => {
  const vault = await makeVault();
  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  await writeFile(join(vault, "wiki", "cycles", "route.md"), ROUTE, "utf8");
  const draft = baseDraft({
    title: "操作系统导论",
    source: { type: "book", ref: "raw/library/os/os.pdf", shelf: null },
    subject: { id: "operating-systems", name: "操作系统", new: true, layer: "B 计算系统", why: "书名、目录" },
    place: "now",
    routeCycle: "C2",
    lessons: [{ id: "D1", title: "一", from: 1, to: 20 }],
  });
  await writeDraft(vault, "os-plan", draft);

  const out = await jsonP(["accept", vault, "os-plan", "--place", "route", "--today", "2026-11-06"]);
  assert.equal(out.ok, true);
  assert.equal(out.place, "route");
  assert.equal(out.subject, "操作系统");
  const text = await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8");
  assert.match(text, /\| 操作系统 \| C2 \| 操作系统导论· raw\/library\/os\/os\.pdf \| 书里的习题 \| 约 1 次课 \|/);
  assert.equal(existsSync(join(vault, "wiki", "plans", ".drafts", "os-plan.json")), false);
});

test("accept --place=route：草稿 place: shelf 有 routeCycle → 按路线写库并删草稿", async () => {
  const vault = await makeVault();
  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  await writeFile(join(vault, "wiki", "cycles", "route.md"), ROUTE, "utf8");
  const draft = baseDraft({
    title: "概率论入门",
    source: { type: "book", ref: "raw/library/probability/prob.pdf", shelf: null },
    subject: { id: "probability", name: "概率论", new: true, layer: "A 数学与理论基础", why: "书名、目录" },
    place: "shelf",
    routeCycle: "C3",
    lessons: [{ id: "D1", title: "一", from: 1, to: 20 }],
  });
  await writeDraft(vault, "prob-plan", draft);

  const out = await jsonP(["accept", vault, "prob-plan", "--place=route", "--today", "2026-11-06"]);
  assert.equal(out.ok, true);
  assert.equal(out.place, "route");
  const text = await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8");
  assert.match(text, /\| 概率论 \| C3 \| 概率论入门· raw\/library\/probability\/prob\.pdf \| 书里的习题 \| 约 1 次课 \|/);
  assert.equal(existsSync(join(vault, "wiki", "plans", ".drafts", "prob-plan.json")), false);
});

test("accept --place route：routeCycle 是 null 退出码 1，route 和草稿都不动", async () => {
  const vault = await makeVault();
  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  await writeFile(join(vault, "wiki", "cycles", "route.md"), ROUTE, "utf8");
  const draft = baseDraft({
    title: "线性代数入门",
    place: "now",
    routeCycle: null,
    lessons: [{ id: "D1", title: "一", from: 1, to: 20 }],
  });
  const file = await writeDraft(vault, "linalg-plan", draft);
  const before = await readFile(file, "utf8");

  const result = await p(["accept", vault, "linalg-plan", "--place", "route", "--today", "2026-11-06"], { expectFail: true });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /这份草稿没有写路线里的周期，不能按路线记/);
  assert.equal(await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8"), ROUTE);
  assert.equal(await readFile(file, "utf8"), before);
});

test("accept --place now：退出码 2，route 和草稿都不动", async () => {
  const vault = await makeVault();
  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  await writeFile(join(vault, "wiki", "cycles", "route.md"), ROUTE, "utf8");
  const file = await writeDraft(vault, "route-plan", baseDraft({ lessons: [{ id: "D1", title: "一", from: 1, to: 20 }] }));
  const before = await readFile(file, "utf8");

  const result = await p(["accept", vault, "route-plan", "--place", "now", "--today", "2026-11-06"], { expectFail: true });
  assert.equal(result.code, 2);
  assert.equal(await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8"), ROUTE);
  assert.equal(await readFile(file, "utf8"), before);
});

test("drop 带 --place：退出码 2，草稿还在", async () => {
  const vault = await makeVault();
  const file = await writeDraft(vault, "keep-plan", baseDraft());
  const before = await readFile(file, "utf8");

  const result = await p(["drop", vault, "keep-plan", "--place", "route"], { expectFail: true });
  assert.equal(result.code, 2);
  assert.equal(await readFile(file, "utf8"), before);
});

// ---- 9：CLI drop ----

test("drop：不存在的 slug 输出 dropped false、退出码 0", async () => {
  const vault = await makeVault();
  const out = await jsonP(["drop", vault, "no-such-draft"]);
  assert.deepEqual(out, { ok: true, slug: "no-such-draft", dropped: false });
});

test("list：草稿省掉可空字段时补齐，界面拿到的形状不缺", async () => {
  const vault = await makeVault();
  for (const [slug, id, name] of [["networks-now", "networks", "计算机网络"], ["algebra-now", "algebra", "线性代数"]]) {
    await writeDraft(vault, slug, {
      title: name,
      source: { type: "book", ref: `raw/books/${id}.pdf`, shelf: null },
      subject: { id, name },
      place: "now",
      days: ["sat"],
      lessons: [{ title: "一", from: 1, to: 20 }],
    });
  }
  const drafts = await jsonP(["list", vault, "--today", "2026-11-06"]);
  assert.equal(drafts.length, 2);
  for (const draft of drafts) {
    assert.deepEqual(draft.gaps, []);
    assert.equal(draft.routeCycle, null);
    assert.equal(draft.deadline, null);
    assert.equal(draft.practice, null);
    assert.equal(draft.subject.new, false);
    assert.equal(draft.subject.layer, null);
    assert.equal(draft.subject.why, "");
    assert.deepEqual(draft.report.problems, []);
  }
});

test("list：gaps 不是字符串数组时这份草稿报错，别的草稿照常列出", async () => {
  const vault = await makeVault();
  await writeDraft(vault, "a-bad", baseDraft({ gaps: "不学：第 8 章" }));
  await writeDraft(vault, "b-bad", baseDraft({ gaps: [{ chapter: 8 }] }));
  await writeDraft(vault, "c-good", baseDraft({ gaps: ["不学：第 8 章（用户不要）"] }));
  const drafts = await jsonP(["list", vault, "--today", "2026-11-06"]);
  assert.match(drafts[0].error, /gaps 必须是字符串数组/);
  assert.match(drafts[1].error, /gaps 必须是字符串数组/);
  assert.deepEqual(drafts[2].gaps, ["不学：第 8 章（用户不要）"]);
});
