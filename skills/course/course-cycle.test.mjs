#!/usr/bin/env node
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { courseTodayOf, weekOf } from "./course-today.mjs";
import { closeBrief } from "./close/brief.mjs";

const exec = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const STATE = join(HERE, "course-state.mjs");
const BOARD = join(HERE, "render-board.mjs");
const CYCLE_SCRIPT = join(ROOT, "skills", "cycle-plan", "cycle.mjs");

const TODAY = "2026-12-15";
const CYCLE_FROM = "2026-12-11";
const CYCLE_TO = "2026-12-17";
const NATURAL_FROM = "2026-12-14";

const CYCLE = `---
cycle: X9
start: 2026-11-06
end: 2026-12-24
---

# X9 · 测试周期

## Weekly Template

| 星期 | 类型 | 课程 |
|---|---|---|
| 周一 | 深度 | [[subjects/x\\|离散]] |
| 周二 | 低强度 | — |
| 周三 | 深度 | [[subjects/x\\|离散]] |
| 周四 | 低强度 | — |
| 周五 | 整合 | — |
| 周六 | 低强度 | — |
| 周日 | 休息 | — |
`;

const SCHEDULE = `<!-- xuegen:schedule:start rest=sun -->
| 天 | 日期 | 内容 | 材料 | 完成条件 |
|---|---|---|---|---|
| K1 | 2026-12-09（周三） | 第 1 课 | — | — |
| K2 | 2026-12-11（周五） | 第 2 课 | — | — |
| K3 | 2026-12-15（周二） | 第 3 课 | — | — |
| K4 | 2026-12-16（周三） | 第 4 课 | — | — |
<!-- xuegen:schedule:end -->`;

const PAGE = ({ link = "[[cycles/x9]]", record = "### 2026-12-11-01\n\n- 完成：K1、K2\n", schedule = SCHEDULE } = {}) => `<!-- xuegen:course-state -->
# 排期课

## Key Facts

- 课程 slug：epp

## Overall Goals

- [ ] 里程碑一

## This Week

- [ ] K3

## Today

日期：${TODAY}

## Next Session

接着讲第 3 课。

## 计划表

${schedule}

## Learning Record

${record}## Relationships

- [[subjects/x|离散]]
- ${link}
`;

async function makeVault({ cycle = "x9", page = PAGE() } = {}) {
  const root = await mkdtemp(join(tmpdir(), "course-cycle-week-"));
  const vault = join(root, "vault");
  const put = async (rel, text) => {
    const file = join(vault, rel);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text, "utf8");
  };
  if (cycle !== null) await put(`wiki/cycles/${cycle}.md`, CYCLE);
  await put("wiki/subjects/x.md", "# 离散\n\n## Courses\n\n- [[courses/epp|离散]]\n");
  await put("wiki/courses/epp.md", page);
  return { root, vault, course: join(vault, "wiki", "courses", "epp.md"), dir: join(vault, "wiki", "courses") };
}

async function run(script, ...args) {
  const { stdout } = await exec(process.execPath, [script, ...args], { encoding: "utf8" });
  return stdout;
}

async function stage(f, text) {
  const staged = join(f.root, "staging", "wiki", "courses", "epp.md");
  await mkdir(dirname(staged), { recursive: true });
  await writeFile(staged, text, "utf8");
  return { kind: "close", vault: f.vault, slug: "epp", subject: "x", base: {} };
}

test("本周：课程链接的周期页起点是周五 → 12-11 ~ 12-17、第 6 周；不再是自然周 12-14 起", async (t) => {
  const f = await makeVault();
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const text = await readFile(f.course, "utf8");
  const view = courseTodayOf(text, TODAY, { file: f.course });
  assert.equal(view.week.from, CYCLE_FROM);
  assert.equal(view.week.to, CYCLE_TO);
  assert.equal(view.week.cycleWeek, 6);
  assert.notEqual(view.week.from, NATURAL_FROM);
  assert.deepEqual(view.week.lessons.map((item) => [item.id, item.done]), [
    ["K2", true],
    ["K3", false],
    ["K4", false],
  ]);
  assert.deepEqual([view.week.doneCount, view.week.plannedCount], [1, 3]);
  assert.equal(view.week.label, "第 6 周 · 12-11 ~ 12-17 · K2–K4");
  const natural = weekOf(view.rows, TODAY);
  assert.equal(natural.from, NATURAL_FROM, "不传周期起点仍是自然周");
  assert.notDeepEqual(natural.from, view.week.from);
});

test("CLI：course-today / course-state list / 看板都用周期周", async (t) => {
  const f = await makeVault();
  const html = join(f.root, "courses.html");
  try {
    const today = JSON.parse(await run(join(HERE, "course-today.mjs"), f.course, "--today", TODAY, "--json"));
    assert.deepEqual(
      [today.week.from, today.week.to, today.week.cycleWeek, today.week.doneCount, today.week.plannedCount],
      [CYCLE_FROM, CYCLE_TO, 6, 1, 3],
    );
    const [entry] = JSON.parse(await run(STATE, "list", f.dir, "--json", "--today", TODAY));
    assert.deepEqual({ done: entry.week.done, total: entry.week.total }, { done: 1, total: 3 });
    const board = JSON.parse(await run(BOARD, f.dir, html, "--today", TODAY));
    assert.deepEqual(board.courses[0].weekCount, { done: 1, total: 3 });
    assert.equal(board.courses[0].week, "第 6 周 · 12-11 ~ 12-17 · K2–K4");
    const page = await readFile(html, "utf8");
    assert.ok(page.includes("第 6 周 · 12-11 ~ 12-17 · K2–K4"), "看板的当前周按周期周算");
    const dash = join(f.vault, "wiki", "_generated", "courses.md");
    await run(STATE, "dashboard", f.dir, dash, "--today", TODAY);
    assert.ok((await readFile(dash, "utf8")).includes("第 6 周 · 12-11 ~ 12-17 · K2–K4"), "Markdown 看板的当前周按周期周算");
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});

test("退回自然周：没有周期链接 / 周期页缺失 / 今天在周期之外", async (t) => {
  const noLink = await makeVault({ page: PAGE({ link: "[[shelf/epp-book]]" }) });
  const noPage = await makeVault({ cycle: null });
  const outside = await makeVault({
    page: PAGE({ link: "[[cycles/x9]]" }),
  });
  t.after(() => Promise.all([noLink, noPage, outside].map((f) => rm(f.root, { recursive: true, force: true }))));
  const textOf = (f) => readFile(f.course, "utf8");
  for (const f of [noLink, noPage]) {
    const view = courseTodayOf(await textOf(f), TODAY, { file: f.course });
    assert.deepEqual(
      [view.week.from, view.week.to, view.week.cycleWeek, view.week.doneCount, view.week.plannedCount],
      [NATURAL_FROM, "2026-12-20", null, 0, 2],
    );
  }
  const late = "2026-12-25";
  const view = courseTodayOf(await textOf(outside), late, { file: outside.course });
  assert.equal(view.week.cycleWeek, null);
  assert.equal(view.week.from, "2026-12-21", "周期之外按自然周");
  assert.equal(view.week.to, "2026-12-27");
});

test("三处一致：brief.week、courses.list 的 week、cycle.mjs week 的周次", async (t) => {
  const f = await makeVault({ cycle: "c9", page: PAGE({ link: "[[cycles/c9]]" }) });
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const text = await readFile(f.course, "utf8");
  const brief = await closeBrief(join(f.root, "staging"), await stage(f, text), TODAY);
  const [entry] = JSON.parse(await run(STATE, "list", f.dir, "--json", "--today", TODAY));
  const cycleWeek = JSON.parse(await run(CYCLE_SCRIPT, "week", f.vault, "--date", TODAY, "--json"));
  assert.equal(brief.week.cycleWeek, 6);
  assert.deepEqual([brief.week.from, brief.week.to], [CYCLE_FROM, CYCLE_TO]);
  assert.equal(brief.cycleWeek, cycleWeek.week, "brief.cycleWeek 与周期视图周次一致");
  assert.deepEqual([cycleWeek.week, cycleWeek.start, cycleWeek.end], [6, CYCLE_FROM, CYCLE_TO]);
  assert.deepEqual(
    [brief.week.doneCount, brief.week.plannedCount],
    [entry.week.done, entry.week.total],
    "brief 本周与 courses.list 的 week 同一口径",
  );
});

test("brief.week：删掉手写 ### Wn 标题也不为 null；没有排期表才退回手写标题", async (t) => {
  const f = await makeVault();
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const text = await readFile(f.course, "utf8");
  assert.ok(!/^###\s+W\d+/m.test(text), "课程页里没有手写周标题");
  const brief = await closeBrief(join(f.root, "staging"), await stage(f, text), TODAY);
  assert.notEqual(brief.week, null);
  assert.equal(brief.week.label, "第 6 周 · 12-11 ~ 12-17 · K2–K4");
  const handwritten = PAGE({ schedule: "" }).replace(
    "## 计划表\n",
    "## 计划表\n\n### W2 — 量词｜2026-12-11 ~ 2026-12-17\n",
  );
  const fallback = await closeBrief(join(f.root, "staging"), await stage(f, handwritten), TODAY);
  assert.deepEqual(fallback.week, { label: "W2 — 量词", from: "2026-12-11", to: "2026-12-17" });
});
