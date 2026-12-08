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
import { PAGES_PER_LESSON, draftReport, estimateLessons, parseDraft } from "./plan-draft.mjs";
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

test("PAGES_PER_LESSON 是 40", () => {
  assert.equal(PAGES_PER_LESSON, 40);
});

test("estimateLessons：Sedgewick Ch1 按 40 页上限逐节切开", () => {
  assert.deepEqual(estimateLessons(sedgewick, ["Ch1"]), [
    { id: "D1", title: "Ch1 §1.1", from: 4, to: 37 },
    { id: "D2", title: "Ch1 §1.2", from: 38, to: 73 },
    { id: "D3", title: "Ch1 §1.3", from: 74, to: 107 },
    { id: "D4", title: "Ch1 §1.4", from: 108, to: 135 },
    { id: "D5", title: "Ch1 §1.5", from: 136, to: 151 },
  ]);
});

test("estimateLessons：Sedgewick Ch2 连续节合到 40 页为止", () => {
  assert.deepEqual(estimateLessons(sedgewick, ["Ch2"]), [
    { id: "D1", title: "Ch2 §2.1–2.2", from: 153, to: 181 },
    { id: "D2", title: "Ch2 §2.3–2.4", from: 182, to: 213 },
    { id: "D3", title: "Ch2 §2.5", from: 214, to: 226 },
  ]);
});

test("estimateLessons：无节章 34 页一次课；100 页平分成 3 次、最后到章末", () => {
  assert.deepEqual(estimateLessons(effectiveC, ["Ch2"]), [
    { id: "D1", title: "Ch2", from: 13, to: 46 },
  ]);
  assert.deepEqual(estimateLessons(bigChapter, null), [
    { id: "D1", title: "ChX（1/3）", from: 1, to: 34 },
    { id: "D2", title: "ChX（2/3）", from: 35, to: 67 },
    { id: "D3", title: "ChX（3/3）", from: 68, to: 100 },
  ]);
});

test("estimateLessons：chapters 只给 Ch2 就只有 Ch2 的课次", () => {
  const lessons = estimateLessons(sedgewick, ["Ch2"]);
  assert.equal(lessons.length, 3);
  assert.ok(lessons.every((lesson) => lesson.title.startsWith("Ch2")));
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

  const sat = draftReport(
    { ...baseDraft({ place: "now", routeCycle: null, lessons, days: ["sat"] }) },
    { today: "2026-11-06", cycle },
  );
  assert.ok(!sat.problems.some((problem) => problem.includes("主攻日")), sat.problems.join("\n"));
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
  await writeDraft(vault, "sipser", first);

  const out = await jsonP(["accept", vault, "sipser", "--today", "2026-11-06"]);
  assert.equal(out.ok, true);
  assert.equal(out.place, "route");
  assert.equal(out.subject, "计算理论");
  assert.equal(out.lessons, 8);
  assert.ok([ "ok", "skipped" ].includes(out.jj) || String(out.jj).startsWith("failed:"));

  const text = await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8");
  assert.match(text, /## 资料/);
  assert.ok(text.indexOf("## 资料") < text.indexOf("## Log"), "资料在 Log 前");
  assert.ok(text.includes(ROUTE.slice(ROUTE.indexOf("## Cycles"), ROUTE.indexOf("## Log"))), "Cycles 表逐字不变");
  assert.match(
    text,
    /\| 计算理论 \| C3 \| 计算理论导引（Sipser）· raw\/library\/theory-of-computation\/sipser\.pdf \| 书里的习题 \| 约 8 次课 \|/,
  );
  assert.equal(existsSync(join(vault, "wiki", "plans", ".drafts", "sipser.json")), false);

  const second = baseDraft({ title: "计算理论第二版" });
  second.toc = sedgewick;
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

// ---- 9：CLI drop ----

test("drop：不存在的 slug 输出 dropped false、退出码 0", async () => {
  const vault = await makeVault();
  const out = await jsonP(["drop", vault, "no-such-draft"]);
  assert.deepEqual(out, { ok: true, slug: "no-such-draft", dropped: false });
});
