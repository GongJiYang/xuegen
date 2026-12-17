#!/usr/bin/env node
// route-draft.mjs 的测试：node:test + node:assert，无第三方依赖。
// 每个测试在 os.tmpdir() 下建临时库，不触碰真实库。
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { parseRoute } from "../cycle-plan/cycle.mjs";
import {
  cycleWeeksFor,
  materialLessons,
  parseRouteDraft,
  planRoute,
  renderCycles,
  routeReport,
} from "./route-draft.mjs";

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "route-draft.mjs");
const PLAN_SCRIPT = join(HERE, "plan-draft.mjs");

const TMP = [];
after(async () => {
  for (const dir of TMP.splice(0)) await rm(dir, { recursive: true, force: true });
});

async function makeVault() {
  const dir = await mkdtemp(join(tmpdir(), "route-draft-test-"));
  TMP.push(dir);
  await mkdir(join(dir, "wiki", "plans", ".routes"), { recursive: true });
  await mkdir(join(dir, "wiki", "shelf"), { recursive: true });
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

function pStdin(args, input) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("close", (code) => resolve({ ok: code === 0, code, stdout, stderr }));
    child.stdin.end(input);
  });
}

async function writeDraft(vault, slug, draft) {
  const file = join(vault, "wiki", "plans", ".routes", `${slug}.json`);
  await writeFile(file, `${JSON.stringify(draft, null, 2)}\n`, "utf8");
  return file;
}

// ---- 夹具 ----

const ROUTE = `---
route: 两年学习路线
start: 2026-11-06
end: 2027-06-10
buffer_weeks: 3
---

# 学习路线

## Overview

两年计划。

## Cycles

| 周期 | 开始 | 结束 | 主项 | 辅助（下周期主项） | 状态 |
|---|---|---|---|---|---|
| [[cycles/c1\\|C1]] | 2026-11-06 | 2026-12-24 | 离散数学、编程语言与编程范式 | 数据结构与算法、C 与系统编程 | 进行中 |
| C2 | 2026-12-25 | 2027-02-11 | 数据结构与算法、C 与系统编程 | 计算机体系结构、计算理论 | 未开始 |
| 恢复周 | 2027-02-12 | 2027-02-18 | — | — | |
| C3 | 2027-02-19 | 2027-04-08 | 计算机体系结构、计算理论 | 操作系统、并发编程 | 未开始 |
| C4 | 2027-04-09 | 2027-05-27 | 操作系统、并发编程 | 编译原理、编程语言理论 | 未开始 |
| 恢复周 | 2027-05-28 | 2027-06-03 | — | — | |

## 资料

| 科目 | 周期 | 主线 | 练习 | 课次 |
|---|---|---|---|---|

## Log
- 2026-11-06: 建立
`;

function routeWithText(text = ROUTE) {
  return { ...parseRoute(text), text };
}

function baseDraft(overrides = {}) {
  return {
    version: 1,
    title: "计算机知识体系 v19",
    source: { ref: "raw/library/计算机知识体系.md" },
    cycleWeeks: 7,
    deepPerWeek: 4,
    recovery: { every: 2, weeks: 1 },
    cycles: [
      { id: "C1", main: ["离散数学", "编程语言与编程范式"], aux: ["数据结构与算法", "C 与系统编程"] },
      { id: "C2", main: ["数据结构与算法", "C 与系统编程"], aux: ["计算机体系结构", "计算理论"] },
      { id: "C3", main: ["计算机体系结构", "计算理论"], aux: ["操作系统", "并发编程"] },
      { id: "C4", main: ["操作系统", "并发编程"], aux: ["编译原理", "编程语言理论"] },
    ],
    materials: [
      {
        subject: "数据结构与算法",
        title: "算法（第 4 版）",
        shelf: "algo",
        ref: null,
        chapters: null,
        practice: "book",
        lessons: null,
      },
      {
        subject: "计算理论",
        title: "Sipser 计算理论导引",
        shelf: null,
        ref: "raw/library/计算理论/sipser.pdf",
        chapters: null,
        practice: "book",
        lessons: null,
      },
    ],
    ...overrides,
  };
}

const SHELF = `# 算法（第 4 版）

## 目录

- Ch1 基础 · pp.1–120
  - §1.1 入门 · pp.1–60
  - §1.2 进阶 · pp.61–120
- Ch2 排序 · pp.121–240
  - §2.1 冒泡 · pp.121–180
  - §2.2 快排 · pp.181–240
`;

// ---- 1：parseRouteDraft ----

test("parseRouteDraft：缺 title / cycles 空 / id 重复 / C2x / shelf+ref 都空 / practice 乱写都抛错并带字段名", () => {
  const noTitle = baseDraft();
  delete noTitle.title;
  assert.throws(() => parseRouteDraft(JSON.stringify(noTitle), "x.json"), /title/);

  assert.throws(() => parseRouteDraft(JSON.stringify(baseDraft({ cycles: [] })), "x.json"), /cycles/);

  const duplicate = baseDraft();
  duplicate.cycles[1].id = "C1";
  assert.throws(() => parseRouteDraft(JSON.stringify(duplicate), "x.json"), /id/);

  const badId = baseDraft();
  badId.cycles[1].id = "C2x";
  assert.throws(() => parseRouteDraft(JSON.stringify(badId), "x.json"), /id/);

  const noSource = baseDraft();
  noSource.materials[0].shelf = null;
  assert.throws(() => parseRouteDraft(JSON.stringify(noSource), "x.json"), /shelf|ref/);

  const badPractice = baseDraft();
  badPractice.materials[0].practice = "wat";
  assert.throws(() => parseRouteDraft(JSON.stringify(badPractice), "x.json"), /practice/);
});

// ---- 2：cycleWeeksFor ----

test("cycleWeeksFor：两门 15 / 14 次、每周 4 个深度块 → 8 周；缺资料用 cycleWeeks；单主项 12 次 → 3 周", () => {
  const draft = baseDraft();
  const pair = new Map([
    ["离散数学", 15],
    ["编程语言与编程范式", 14],
  ]);
  assert.equal(cycleWeeksFor(draft.cycles[0], pair, draft), 8);

  const one = new Map([["数据结构与算法", 12]]);
  assert.equal(cycleWeeksFor(draft.cycles[1], one, draft), 7);

  const single = { id: "C9", main: ["计算理论"], aux: [] };
  assert.equal(cycleWeeksFor(single, new Map([["计算理论", 12]]), draft), 3);
});

// ---- 3：planRoute ----

test("planRoute：保留 C1 原行、C2 从 12-25 开始、每 2 个周期后插恢复周（末尾不插）", () => {
  const draft = baseDraft();
  const lessons = new Map([
    ["数据结构与算法", 14],
    ["C 与系统编程", 11],
    ["计算机体系结构", 11],
    ["计算理论", 12],
  ]);
  const report = planRoute(draft, routeWithText(), lessons, "2027-01-04");
  assert.deepEqual(report.kept, ["C1"]);
  assert.match(report.rows[0].line, /\[\[cycles\/c1\\\|C1\]\]/);
  assert.deepEqual(report.rows.map((row) => row.id), ["C1", "C2", "恢复周", "C3", "C4"]);
  assert.equal(report.rows[1].start, "2026-12-25");
  assert.equal(report.rows[1].end, "2027-02-11");
  assert.equal(report.rows[2].start, "2027-02-12");
  assert.equal(report.rows[2].end, "2027-02-18");
  assert.equal(report.rows[3].start, "2027-02-19");
  assert.equal(report.rows[4].start, "2027-04-02");
  assert.deepEqual(report.problems, []);
});

test("planRoute：草稿 C1 主项和路线不同只进 notes；保留区后从 C3 开始进 problems", () => {
  const draft = baseDraft();
  draft.cycles[0] = { ...draft.cycles[0], main: ["离散数学", "别的科目"] };
  const one = planRoute(draft, routeWithText(), new Map(), "2027-01-04");
  assert.ok(one.notes.some((note) => note.includes("C1") && note.includes("主项")), one.notes.join("\n"));
  assert.deepEqual(one.problems, []);

  const gap = baseDraft({ cycles: baseDraft().cycles.slice(2) });
  const two = planRoute(gap, routeWithText(), new Map(), "2027-01-04");
  assert.ok(two.problems.length > 0, "保留到 C1，草稿却从 C3 开始应报错");
});

test("planRoute：路线里草稿没写的周期进 notes（连续写区间），草稿覆盖全部则没有这条提示", () => {
  const partial = baseDraft({ cycles: baseDraft().cycles.slice(0, 2) });
  const one = planRoute(partial, routeWithText(), new Map(), "2027-01-04");
  const missing = one.notes.find((note) => note.includes("不在这份草稿里"));
  assert.ok(missing, one.notes.join("\n"));
  assert.ok(missing.includes("C3–C4"), missing);
  assert.ok(/共 2 个周期/.test(missing), missing);

  const full = planRoute(baseDraft(), routeWithText(), new Map(), "2027-01-04");
  assert.ok(!full.notes.some((note) => note.includes("不在这份草稿里")), full.notes.join("\n"));
});

test("planRoute：没有 route 时从传入 start 排 C1 / C2，最后一个周期后不插恢复周", () => {
  const draft = baseDraft({ cycles: baseDraft().cycles.slice(0, 2) });
  const report = planRoute(draft, null, new Map(), "2027-01-04");
  assert.deepEqual(report.kept, []);
  assert.deepEqual(report.rows.map((row) => row.id), ["C1", "C2"]);
  assert.equal(report.rows[0].start, "2027-01-04");
  assert.equal(report.rows[0].end, "2027-02-21");
  assert.equal(report.rows[1].start, "2027-02-22");
});

test("planRoute：最后一个周期后面不排恢复周，中间的照旧", () => {
  const four = baseDraft({ materials: [] });
  const fourReport = planRoute(four, null, new Map(), "2027-01-04");
  assert.deepEqual(fourReport.rows.map((row) => row.id), ["C1", "C2", "恢复周", "C3", "C4"]);

  const three = baseDraft({ materials: [], cycles: baseDraft().cycles.slice(0, 3) });
  const threeReport = planRoute(three, null, new Map(), "2027-01-04");
  assert.deepEqual(threeReport.rows.map((row) => row.id), ["C1", "C2", "恢复周", "C3"]);
});

// ---- 4：renderCycles ----

test("renderCycles：保留 C1 原行、更新 frontmatter end、Cycles 外的段落原样", () => {
  const draft = baseDraft();
  const lessons = new Map([
    ["数据结构与算法", 10],
    ["C 与系统编程", 10],
  ]);
  const report = planRoute(draft, routeWithText(), lessons, "2027-01-04");
  const text = renderCycles(ROUTE, report.rows);
  assert.match(text, /^\| \[\[cycles\/c1\\\|C1\]\] \| 2026-11-06 \|/m);
  assert.match(text, /^end: 2027-05-13$/m);
  assert.ok(text.includes("## Overview\n\n两年计划。"));
  assert.ok(text.includes("## 资料\n\n| 科目 | 周期 | 主线 | 练习 | 课次 |"));
  assert.ok(text.includes("## Log\n- 2026-11-06: 建立"));
  assert.match(text, /^\| C2 \| 2026-12-25 \| 2027-01-28 \| 数据结构与算法、C 与系统编程 \| 计算机体系结构、计算理论 \| 未开始 \|$/m);
  assert.match(text, /^\| 恢复周 \| 2027-01-29 \| 2027-02-04 \| — \| — \| \|$/m);
  assert.match(text, /^\| C4 \| 2027-03-26 \| 2027-05-13 \|[^\n]*\n\n## 资料$/m);
  assert.ok(!text.includes("| C2 | 2026-12-25 | 2027-02-11 |"), "新周期不能沿用旧日期");
});

// ---- 5：CLI 端到端 ----

test("CLI：show 估算课次，accept 只写 route.md 的周期表 / 资料表 / Log，草稿删除", async () => {
  const vault = await makeVault();
  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  await writeFile(join(vault, "wiki", "cycles", "route.md"), ROUTE, "utf8");
  await writeFile(join(vault, "wiki", "shelf", "algo.md"), SHELF, "utf8");
  await writeDraft(vault, "cs-v19", baseDraft());

  const shown = await jsonP(["show", vault, "cs-v19", "--today", "2026-12-08"]);
  const algo = shown.materials.find((item) => item.subject === "数据结构与算法");
  assert.equal(algo.lessons, 4);
  assert.equal(algo.cycle, "C2");
  assert.equal(algo.weeks, 2);

  const accepted = await jsonP(["accept", vault, "cs-v19", "--today", "2026-12-08"]);
  assert.equal(accepted.ok, true);
  assert.equal(accepted.cycles, 3);
  assert.ok([ "ok", "skipped" ].includes(accepted.jj) || String(accepted.jj).startsWith("failed:"));

  const text = await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8");
  assert.match(text, /^\| 数据结构与算法 \| C2 \| 算法（第 4 版）· \[\[shelf\/algo\]\] \| 书里的习题 \| 约 4 次课 \|$/m);
  assert.match(text, /^\| 计算理论 \| C3 \| Sipser 计算理论导引· raw\/library\/计算理论\/sipser\.pdf \| 书里的习题 \| 待估 \|$/m);
  assert.match(text, /^- 2026-12-08: 导入路线《计算机知识体系 v19》：新排 3 个周期，资料 2 门$/m);
  assert.equal(existsSync(join(vault, "wiki", "plans", ".routes", "cs-v19.json")), false);
});

test("CLI：没有现成路线时 show / accept 都不在最后一个周期后多排恢复周", async () => {
  const vault = await makeVault();
  await writeDraft(vault, "cs-v20", baseDraft({ materials: [] }));

  const shown = await jsonP(["show", vault, "cs-v20", "--today", "2026-12-08"]);
  assert.deepEqual(shown.rows.map((row) => row.id), ["C1", "C2", "恢复周", "C3", "C4"]);
  const lastEnd = shown.rows[shown.rows.length - 1].end;

  const accepted = await jsonP(["accept", vault, "cs-v20", "--today", "2026-12-08"]);
  assert.equal(accepted.ok, true);
  const text = await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8");
  const ids = text.split("\n").flatMap((line) => {
    if (/^\|\s*恢复周\s*\|/.test(line)) return ["恢复周"];
    const cycle = /^\|\s*(?:\[\[[^\]|]*\|)?(C\d+)\]?\s*\|/.exec(line);
    return cycle ? [cycle[1]] : [];
  });
  assert.deepEqual(ids, ["C1", "C2", "恢复周", "C3", "C4"]);
  assert.match(text, new RegExp(`^end: ${lastEnd}$`, "m"));
});

test("CLI：有 problem 的草稿 accept 退出码 1、route.md 不变", async () => {
  const vault = await makeVault();
  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  await writeFile(join(vault, "wiki", "cycles", "route.md"), ROUTE, "utf8");
  await writeDraft(vault, "gap", baseDraft({ cycles: baseDraft().cycles.slice(2) }));

  const result = await p(["accept", vault, "gap", "--today", "2026-12-08"], { expectFail: true });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /route-draft/);
  assert.equal(await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8"), ROUTE);
  assert.equal(existsSync(join(vault, "wiki", "plans", ".routes", "gap.json")), true);
});

test("CLI：list 列出草稿；plan-draft list 看不见 .routes", async () => {
  const vault = await makeVault();
  const draft = baseDraft();
  draft.materials = draft.materials.slice(0, 1);
  await writeDraft(vault, "cs-v19", draft);

  const listed = await jsonP(["list", vault]);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].slug, "cs-v19");
  assert.equal(listed[0].cycles, 4);
  assert.equal(listed[0].subjects, 10);
  assert.equal(listed[0].filled, 1);

  await mkdir(join(vault, "wiki", "plans", ".drafts"), { recursive: true });
  const { stdout } = await run(process.execPath, [PLAN_SCRIPT, "list", vault, "--json"], { encoding: "utf8" });
  assert.deepEqual(JSON.parse(stdout), []);
});

// ---- 6：routeReport 的资料行 ----

test("routeReport：科目的周期取第一次当主项，没当过主项取辅助，不在路线里报 problem", () => {
  const draft = baseDraft();
  draft.materials.push({
    subject: "不存在的科目",
    title: "某书",
    shelf: null,
    ref: "raw/library/x.pdf",
    chapters: null,
    practice: null,
    lessons: 3,
  });
  const lessons = new Map([
    ["数据结构与算法", 14],
    ["C 与系统编程", 11],
    ["计算理论", 12],
    ["不存在的科目", 3],
  ]);
  const report = routeReport(draft, routeWithText(), lessons, "2027-01-04");
  assert.equal(report.materials.find((item) => item.subject === "数据结构与算法").cycle, "C2");
  assert.equal(report.materials.find((item) => item.subject === "计算理论").cycle, "C3");
  assert.equal(report.materials.find((item) => item.subject === "不存在的科目").cycle, null);
  assert.ok(report.problems.some((problem) => problem.includes("不存在的科目")));
  assert.equal(materialLessons({ lessons: 9, chapters: null }, []), 9);
});

test("CLI：from-route 从路线页生成草稿，再跑一次报已有草稿，没有路线页报错", async () => {
  const vault = await makeVault();
  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  await writeFile(join(vault, "wiki", "cycles", "route.md"), ROUTE, "utf8");

  const created = await jsonP(["from-route", vault]);
  assert.deepEqual(created, { ok: true, slug: "current-route", cycles: 4, materials: 0 });
  const file = join(vault, "wiki", "plans", ".routes", "current-route.json");
  const draft = JSON.parse(await readFile(file, "utf8"));
  assert.equal(draft.title, "当前路线");
  assert.equal(draft.cycleWeeks, 7);
  assert.deepEqual(draft.recovery, { every: 2, weeks: 1 });
  assert.deepEqual(draft.cycles.map((cycle) => cycle.id), ["C1", "C2", "C3", "C4"]);

  const again = await p(["from-route", vault], { expectFail: true });
  assert.equal(again.code, 1);
  assert.match(again.stderr, /已有草稿 current-route/);

  const empty = await makeVault();
  const missing = await p(["from-route", empty], { expectFail: true });
  assert.equal(missing.code, 1);
  assert.match(missing.stderr, /还没有路线页/);
});

test("CLI：save 写入草稿；非法 JSON 退出 1 不写文件；坏 slug 退出 2", async () => {
  const vault = await makeVault();
  const draft = baseDraft();
  const saved = await pStdin(["save", vault, "cs-v19", "--json"], JSON.stringify(draft));
  assert.equal(saved.code, 0);
  assert.deepEqual(JSON.parse(saved.stdout), { ok: true, slug: "cs-v19" });
  const file = join(vault, "wiki", "plans", ".routes", "cs-v19.json");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), draft);

  const bad = await pStdin(["save", vault, "broken", "--json"], "{oops");
  assert.equal(bad.code, 1);
  assert.match(bad.stderr, /不是合法 JSON/);
  assert.equal(existsSync(join(vault, "wiki", "plans", ".routes", "broken.json")), false);

  const badSlug = await pStdin(["save", vault, "Bad Slug", "--json"], JSON.stringify(draft));
  assert.equal(badSlug.code, 2);
});

test("CLI：set-material 写进草稿、show 按书页目录算课次；unset-material 删掉；参数不对退出 2", async () => {
  const vault = await makeVault();
  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  await writeFile(join(vault, "wiki", "cycles", "route.md"), ROUTE, "utf8");
  await writeFile(join(vault, "wiki", "shelf", "algo.md"), SHELF, "utf8");
  await jsonP(["from-route", vault]);

  const set = await jsonP([
    "set-material",
    vault,
    "current-route",
    "--subject",
    "数据结构与算法",
    "--title",
    "算法（第 4 版）",
    "--shelf",
    "algo",
    "--practice",
    "book",
  ]);
  assert.deepEqual(set, { ok: true, slug: "current-route", subject: "数据结构与算法" });

  const shown = await jsonP(["show", vault, "current-route", "--today", "2026-12-08"]);
  const algo = shown.materials.find((item) => item.subject === "数据结构与算法");
  assert.equal(algo.lessons, 4);
  assert.equal(algo.cycle, "C2");

  const unset = await jsonP(["unset-material", vault, "current-route", "--subject", "数据结构与算法"]);
  assert.deepEqual(unset, { ok: true, slug: "current-route", subject: "数据结构与算法" });
  const after = await jsonP(["show", vault, "current-route", "--today", "2026-12-08"]);
  assert.equal(after.materials.some((item) => item.subject === "数据结构与算法"), false);

  const noSource = await p(
    ["set-material", vault, "current-route", "--subject", "计算理论", "--title", "Sipser"],
    { expectFail: true },
  );
  assert.equal(noSource.code, 2);
  const both = await p(
    [
      "set-material",
      vault,
      "current-route",
      "--subject",
      "计算理论",
      "--title",
      "Sipser",
      "--shelf",
      "algo",
      "--ref",
      "raw/x.pdf",
    ],
    { expectFail: true },
  );
  assert.equal(both.code, 2);
  const badLessons = await p(
    ["set-material", vault, "current-route", "--subject", "计算理论", "--title", "Sipser", "--ref", "raw/x.pdf", "--lessons", "0"],
    { expectFail: true },
  );
  assert.equal(badLessons.code, 2);
  const badPractice = await p(
    ["set-material", vault, "current-route", "--subject", "计算理论", "--title", "Sipser", "--ref", "raw/x.pdf", "--practice", "wat"],
    { expectFail: true },
  );
  assert.equal(badPractice.code, 2);
});

test("CLI：from-route / save / set-material / unset-material 都不改 route.md", async () => {
  const vault = await makeVault();
  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  const routePath = join(vault, "wiki", "cycles", "route.md");
  await writeFile(routePath, ROUTE, "utf8");
  await writeFile(join(vault, "wiki", "shelf", "algo.md"), SHELF, "utf8");

  await jsonP(["from-route", vault, "--deep-per-week", "5"]);
  const file = join(vault, "wiki", "plans", ".routes", "current-route.json");
  assert.equal(JSON.parse(await readFile(file, "utf8")).deepPerWeek, 5);
  assert.equal(await readFile(routePath, "utf8"), ROUTE);

  await pStdin(["save", vault, "other", "--json"], JSON.stringify(baseDraft()));
  assert.equal(await readFile(routePath, "utf8"), ROUTE);

  await jsonP([
    "set-material",
    vault,
    "other",
    "--subject",
    "计算理论",
    "--title",
    "Sipser 计算理论导引",
    "--ref",
    "raw/x.pdf",
    "--practice",
    "list",
    "--lessons",
    "9",
  ]);
  assert.equal(await readFile(routePath, "utf8"), ROUTE);
  const draftAfter = JSON.parse(await readFile(join(vault, "wiki", "plans", ".routes", "other.json"), "utf8"));
  const theory = draftAfter.materials.find((item) => item.subject === "计算理论");
  assert.equal(theory.lessons, 9);
  assert.equal(theory.practice, "list");
  assert.equal(theory.ref, "raw/x.pdf");

  await jsonP(["unset-material", vault, "other", "--subject", "计算理论"]);
  assert.equal(await readFile(routePath, "utf8"), ROUTE);
});

const SHELF_BOOK = `---
kind: book
title: "算法（第 4 版）"
subject: data-structures-algorithms
file: raw/library/data-structures-algorithms/A.pdf
---

${SHELF}`;

test("CLI：show --json 带 diff（只比没开始的周期）", async () => {
  const vault = await makeVault();
  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  await writeFile(join(vault, "wiki", "cycles", "route.md"), ROUTE, "utf8");
  const draft = baseDraft();
  draft.cycles[1] = { id: "C2", main: ["数据结构与算法"], aux: ["计算机体系结构", "计算理论"] };
  draft.cycles.push({ id: "C5", main: ["编译原理"], aux: [] });
  await writeDraft(vault, "cs-v19", draft);

  const shown = await jsonP(["show", vault, "cs-v19", "--today", "2026-12-08"]);
  assert.deepEqual(shown.diff, {
    same: ["C3", "C4"],
    changed: [
      {
        id: "C2",
        main: { from: ["数据结构与算法", "C 与系统编程"], to: ["数据结构与算法"] },
        aux: null,
      },
    ],
    added: ["C5"],
    removed: [],
  });
});

test("CLI：show --json 带周期设置、出处行号、没读出来的、资料四栅；没写的给空", async () => {
  const vault = await makeVault();
  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  await writeFile(join(vault, "wiki", "cycles", "route.md"), ROUTE, "utf8");
  const draft = baseDraft({
    source: {
      ref: "raw/library/计算机知识体系.md",
      lines: { cycles: "143-156", cycleWeeks: 204, extra: 9 },
      missed: ["专项主线（第 213 行起）", "", "  "],
    },
  });
  await writeDraft(vault, "cs-v19", draft);

  const shown = await jsonP(["show", vault, "cs-v19", "--today", "2026-12-08"]);
  assert.deepEqual(shown.shape, {
    cycleWeeks: 7,
    deepPerWeek: 4,
    recovery: { every: 2, weeks: 1 },
  });
  assert.deepEqual(shown.source, {
    ref: "raw/library/计算机知识体系.md",
    lines: { cycles: "143-156", cycleWeeks: 204 },
    missed: ["专项主线（第 213 行起）"],
  });
  const algo = shown.materials.find((item) => item.subject === "数据结构与算法");
  assert.equal(algo.title, "算法（第 4 版）");
  assert.equal(algo.shelf, "algo");
  assert.equal(algo.ref, null);
  assert.equal(algo.practice, "book");
  const theory = shown.materials.find((item) => item.subject === "计算理论");
  assert.equal(theory.title, "Sipser 计算理论导引");
  assert.equal(theory.shelf, null);
  assert.equal(theory.ref, "raw/library/计算理论/sipser.pdf");
  assert.equal(theory.practice, "book");

  await writeDraft(vault, "bare", baseDraft({ recovery: null }));
  const bare = await jsonP(["show", vault, "bare", "--today", "2026-12-08"]);
  assert.deepEqual(bare.shape, { cycleWeeks: 7, deepPerWeek: 4, recovery: null });
  assert.deepEqual(bare.source, { ref: "raw/library/计算机知识体系.md", lines: {}, missed: [] });
});

test("CLI：list --json 每条正常草稿带本地日期 updated，读坏的条目不带", async () => {
  const vault = await makeVault();
  await writeDraft(vault, "cs-v19", baseDraft());
  await writeFile(join(vault, "wiki", "plans", ".routes", "broken.json"), "{oops", "utf8");

  const listed = await jsonP(["list", vault]);
  const good = listed.find((entry) => entry.slug === "cs-v19");
  assert.match(good.updated, /^\d{4}-\d{2}-\d{2}$/);
  const bad = listed.find((entry) => entry.slug === "broken");
  assert.equal(bad.updated, undefined);
  assert.equal(typeof bad.error, "string");
});

test("CLI：set-shape 改周期长度 / 深度块 / 恢复周，不写 route.md；参数不对退出 2", async () => {
  const vault = await makeVault();
  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  const routePath = join(vault, "wiki", "cycles", "route.md");
  await writeFile(routePath, ROUTE, "utf8");
  await writeDraft(vault, "cs-v19", baseDraft());

  const changed = await jsonP([
    "set-shape",
    vault,
    "cs-v19",
    "--cycle-weeks",
    "8",
    "--deep-per-week",
    "6",
  ]);
  assert.deepEqual(changed, { ok: true, slug: "cs-v19" });
  const shown = await jsonP(["show", vault, "cs-v19", "--today", "2026-12-08"]);
  assert.deepEqual(shown.shape, {
    cycleWeeks: 8,
    deepPerWeek: 6,
    recovery: { every: 2, weeks: 1 },
  });
  assert.equal(await readFile(routePath, "utf8"), ROUTE);

  const text = await p(["set-shape", vault, "cs-v19", "--recovery-every", "3", "--recovery-weeks", "2"]);
  assert.equal(text.stdout.trim(), "已改路线草稿 cs-v19 的周期设置。");
  const recovery = await jsonP(["show", vault, "cs-v19", "--today", "2026-12-08"]);
  assert.deepEqual(recovery.shape.recovery, { every: 3, weeks: 2 });
  assert.equal(recovery.shape.cycleWeeks, 8);

  const cleared = await jsonP(["set-shape", vault, "cs-v19", "--no-recovery"]);
  assert.deepEqual(cleared, { ok: true, slug: "cs-v19" });
  const after = await jsonP(["show", vault, "cs-v19", "--today", "2026-12-08"]);
  assert.equal(after.shape.recovery, null);
  assert.equal(after.shape.cycleWeeks, 8);
  assert.equal(await readFile(routePath, "utf8"), ROUTE);

  const bad = [
    [],
    ["--recovery-every", "3"],
    ["--recovery-weeks", "1"],
    ["--no-recovery", "--recovery-every", "3", "--recovery-weeks", "1"],
    ["--cycle-weeks", "0"],
    ["--cycle-weeks", "-2"],
    ["--deep-per-week", "abc"],
    ["--recovery-every", "0", "--recovery-weeks", "1"],
    ["--recovery-every", "2", "--recovery-weeks", "0"],
  ];
  for (const args of bad) {
    const failed = await p(["set-shape", vault, "cs-v19", ...args], { expectFail: true });
    assert.equal(failed.code, 2, args.join(" "));
  }
  assert.deepEqual(JSON.parse(await readFile(join(vault, "wiki", "plans", ".routes", "cs-v19.json"), "utf8")).cycleWeeks, 8);
});

test("CLI：candidates 列出书房和库里的资料；缺 --subject 退出 2", async () => {
  const vault = await makeVault();
  await mkdir(join(vault, "wiki", "subjects"), { recursive: true });
  await writeFile(join(vault, "wiki", "subjects", "data-structures-algorithms.md"), "# 数据结构与算法\n", "utf8");
  await writeFile(join(vault, "wiki", "shelf", "algo.md"), SHELF_BOOK, "utf8");
  await mkdir(join(vault, "raw", "library", "data-structures-algorithms"), { recursive: true });
  await writeFile(
    join(vault, "raw", "library", "data-structures-algorithms", "B (z-library.sk).pdf"),
    "",
    "utf8",
  );

  const data = await jsonP(["candidates", vault, "--subject", "数据结构与算法"]);
  assert.equal(data.subject, "数据结构与算法");
  assert.equal(data.id, "data-structures-algorithms");
  assert.deepEqual(data.items.map((item) => item.title), ["算法（第 4 版）", "B"]);

  const text = await p(["candidates", vault, "--subject", "数据结构与算法"]);
  assert.match(text.stdout, /^《算法（第 4 版）》 · 书房有 · 有目录 · 约 4 次课$/m);
  assert.match(text.stdout, /^《B》 · 库里有 · 没登记$/m);

  const missing = await p(["candidates", vault], { expectFail: true });
  assert.equal(missing.code, 2);

  const none = await p(["candidates", vault, "--subject", "线性代数"]);
  assert.equal(none.stdout.trim(), "还没有科目页");
});

const ROUTE_WITH_MATERIAL = ROUTE.replace(
  "| 科目 | 周期 | 主线 | 练习 | 课次 |\n|---|---|---|---|---|",
  "| 科目 | 周期 | 主线 | 练习 | 课次 |\n|---|---|---|---|---|\n| 数据结构与算法 | C2 | 算法（第 4 版）· [[shelf/sedgewick-algorithms]] | 书里的习题 | 约 21 次课 |",
);

const LONG_SHELF = [
  "# 算法（第 4 版）",
  "",
  "## 目录",
  "",
  ...Array.from(
    { length: 21 },
    (_, i) => `- Ch${i + 1} 第 ${i + 1} 部 · pp.${i * 10 + 1}–${(i + 1) * 10}`,
  ),
  "",
].join("\n");

function weeksOf(row) {
  const days = (Date.parse(`${row.end}T00:00:00Z`) - Date.parse(`${row.start}T00:00:00Z`)) / 86_400_000;
  return Math.round((days + 1) / 7);
}

test("CLI：导入没写书的计划时，路线页已填的资料也进课次估算", async () => {
  const vault = await makeVault();
  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  await writeFile(join(vault, "wiki", "cycles", "route.md"), ROUTE_WITH_MATERIAL, "utf8");
  await writeFile(join(vault, "wiki", "shelf", "sedgewick-algorithms.md"), LONG_SHELF, "utf8");
  await writeDraft(vault, "cs-v21", baseDraft({ materials: [] }));

  const shown = await jsonP(["show", vault, "cs-v21", "--today", "2026-12-08"]);
  const c2 = shown.rows.find((row) => row.id === "C2");
  assert.ok(weeksOf(c2) > shown.shape.cycleWeeks, `C2 应长于 ${shown.shape.cycleWeeks} 周：${JSON.stringify(c2)}`);
  assert.deepEqual(shown.materials, []);
  assert.deepEqual(shown.problems, []);

  const accepted = await jsonP(["accept", vault, "cs-v21", "--today", "2026-12-08"]);
  assert.equal(accepted.ok, true);

  const text = await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8");
  assert.match(
    text,
    /^\| 数据结构与算法 \| C2 \| 算法（第 4 版）· \[\[shelf\/sedgewick-algorithms\]\] \| 书里的习题 \| 约 21 次课 \|$/m,
  );
  assert.match(text, new RegExp(`^\\| C2 \\| [^|]+ \\| ${c2.end} \\|`, "m"));
});

test("CLI：路线页资料引用的书房页不存在时，show 不报 problem、不挡接受", async () => {
  const vault = await makeVault();
  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  await writeFile(join(vault, "wiki", "cycles", "route.md"), ROUTE_WITH_MATERIAL, "utf8");
  await writeDraft(vault, "cs-v22", baseDraft({ materials: [] }));

  const shown = await jsonP(["show", vault, "cs-v22", "--today", "2026-12-08"]);
  assert.deepEqual(shown.problems, []);

  const accepted = await jsonP(["accept", vault, "cs-v22", "--today", "2026-12-08"]);
  assert.equal(accepted.ok, true);
});
