// #524：周期长度不写死（去掉 49 天）、周期 id 任意、cycle.mjs sync 把存盘日期同步成推算值、check 报落后。
// 全部在 mkdtemp 临时目录里造库；不碰真实库，不跑 jj（临时库不是 jj 仓库，committed 一律 skipped）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { cycleWeeks, loadElasticCycles, loadRoute, parseCycle } from "./cycle.mjs";
import { parseDays, parseRest, planSchedule, readSchedule, renderTable } from "../course/course-schedule.mjs";

const run = promisify(execFile);
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "cycle.mjs");
const SUBJECTS = join(dirname(fileURLToPath(import.meta.url)), "subjects.mjs");
const SUN = parseRest("sun");
const A_DAYS = parseDays("mon,wed", SUN);
const B_DAYS = parseDays("tue,thu", SUN);

function cyclePage(id, start, end) {
  return `---
cycle: ${id}
start: ${start}
end: ${end}
---

# ${id}

## Weekly Template

| 星期 | 类型 | 课程 |
|---|---|---|
| 周一 | 深度 | [[subjects/x\\|离散]] |
| 周二 | 深度 | [[subjects/y\\|范式]] |
| 周三 | 深度 | [[subjects/x\\|离散]] |
| 周四 | 深度 | [[subjects/y\\|范式]] |
| 周五 | 整合 | — |
| 周六 | 低强度 | — |
| 周日 | 休息 | — |

## Log
- 2026-11-05: 创建
`;
}

const CYCLE_X9 = cyclePage("x9", "2026-11-06", "2026-12-24");

const SUBJECT_X = "# 离散\n\n## Materials\n\n### 书籍\n\n- ● 学习中 · 主线 · [[src-a]] → [[courses/a\\|离散]]\n";
const SUBJECT_Y = "# 范式\n\n## Materials\n\n### 书籍\n\n- ● 学习中 · 主线 · [[src-b]] → [[courses/b\\|范式]]\n";

const ROUTE = `---
route: 测试路线
start: 2026-11-06
end: 2027-04-08
buffer_weeks: 12
---

# 两年学习路线

## Cycles

| 周期 | 开始 | 结束 | 主项 | 辅助（下周期主项） | 状态 |
|---|---|---|---|---|---|
| [[cycles/x9\\|x9]] | 2026-11-06 | 2026-12-24 | 离散 | — | 进行中 |
| C2 | 2026-12-25 | 2027-02-11 | 范式 | — | 未开始 |
| 恢复周 | 2027-02-12 | 2027-02-18 | — | — | |

## Log
- 2026-11-06: 建立
`;

const lessons = (n) => Array.from({ length: n }, (_, i) => ({ content: `第 ${i + 1} 课` }));

function courseText(rows, days) {
  return ["# 课", "", "## 计划表", "", renderTable(rows, SUN, days, "anki"), "", "## Learning Record", ""].join("\n");
}

const aLateRows = planSchedule(lessons(20), { start: "2026-11-06", end: "2027-01-13", rest: SUN, days: A_DAYS, reviews: "anki" });
const bRows = planSchedule(lessons(4), { start: "2026-11-06", end: "2026-12-24", rest: SUN, days: B_DAYS, reviews: "anki" });

async function makeVault(files) {
  const vault = await mkdtemp(join(tmpdir(), "cycle-sync-"));
  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  await mkdir(join(vault, "wiki", "subjects"), { recursive: true });
  await mkdir(join(vault, "wiki", "courses"), { recursive: true });
  await writeFile(join(vault, "wiki", "subjects", "x.md"), SUBJECT_X);
  await writeFile(join(vault, "wiki", "subjects", "y.md"), SUBJECT_Y);
  for (const [rel, text] of Object.entries(files)) await writeFile(join(vault, "wiki", rel), text);
  return vault;
}

async function cli(vault, ...args) {
  try {
    const { stdout } = await run("node", [SCRIPT, ...args, vault, "--json"]);
    return { code: 0, json: JSON.parse(stdout) };
  } catch (error) {
    return { code: error.code ?? 1, json: error.stdout ? JSON.parse(error.stdout) : null };
  }
}

async function text(vault, ...args) {
  try {
    const { stdout } = await run("node", [SCRIPT, ...args, vault]);
    return { code: 0, stdout };
  } catch (error) {
    return { code: error.code ?? 1, stdout: error.stdout ?? "" };
  }
}

test("check: 主课最后一节越过存盘结束日 → 报落后、不报长度", async () => {
  const vault = await makeVault({
    "cycles/x9.md": CYCLE_X9,
    "cycles/route.md": ROUTE,
    "courses/a.md": courseText(aLateRows, A_DAYS),
    "courses/b.md": courseText(bRows, B_DAYS),
  });
  try {
    assert.equal(readSchedule(courseText(aLateRows, A_DAYS)).rows.filter((row) => row.kind === "new").at(-1).date, "2027-01-13");
    const check = await cli(vault, "check");
    assert.equal(check.code, 1);
    assert.ok(
      check.json.problems.some((problem) => /x9 存盘结束日 12-24 落后于主课排期（最后一节 01-13），跑 `cycle\.mjs sync`/.test(problem)),
      JSON.stringify(check.json.problems),
    );
    assert.ok(!check.json.problems.some((problem) => /天，应为|49 天|7 周/.test(problem)), JSON.stringify(check.json.problems));
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("sync --dry-run: 打印后移 20 天，不写文件", async () => {
  const vault = await makeVault({
    "cycles/x9.md": CYCLE_X9,
    "cycles/route.md": ROUTE,
    "courses/a.md": courseText(aLateRows, A_DAYS),
    "courses/b.md": courseText(bRows, B_DAYS),
  });
  try {
    const dry = await text(vault, "sync", "--dry-run");
    assert.equal(dry.code, 0);
    assert.match(dry.stdout, /x9 结束 12-24 → 01-13（\+20 天）/);
    assert.match(dry.stdout, /后移 20 天/);
    assert.equal((await readFile(join(vault, "wiki", "cycles", "x9.md"), "utf8")), CYCLE_X9);
    assert.equal((await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8")), ROUTE);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("sync: 周期页与路线页该行、后面所有行（含恢复周）都后移 20 天，再 check 无问题", async () => {
  const vault = await makeVault({
    "cycles/x9.md": CYCLE_X9,
    "cycles/route.md": ROUTE,
    "courses/a.md": courseText(aLateRows, A_DAYS),
    "courses/b.md": courseText(bRows, B_DAYS),
  });
  try {
    const result = await cli(vault, "sync");
    assert.equal(result.code, 0);
    assert.equal(result.json.committed, "skipped");
    assert.deepEqual(
      result.json.changes.map((change) => [change.cycle, change.end.from, change.end.to, change.end.days]),
      [["x9", "2026-12-24", "2027-01-13", 20]],
    );

    const page = await readFile(join(vault, "wiki", "cycles", "x9.md"), "utf8");
    assert.match(page, /^end: 2027-01-13$/m);
    assert.match(page, /^start: 2026-11-06$/m);

    const route = await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8");
    assert.match(route, /\| \[\[cycles\/x9\\?\|x9\]\] \| 2026-11-06 \| 2027-01-13 \|/);
    assert.match(route, /\| C2 \| 2027-01-14 \| 2027-03-03 \|/);
    assert.match(route, /\| 恢复周 \| 2027-03-04 \| 2027-03-10 \|/);
    assert.match(route, /^end: 2027-04-28$/m);

    const after = await cli(vault, "check");
    assert.equal(after.code, 0, JSON.stringify(after.json));
    assert.deepEqual(after.json, { ok: true, problems: [] });

    const again = await cli(vault, "sync");
    assert.equal(again.code, 0);
    assert.deepEqual(again.json.changes, []);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("105 天的周期：check 不报长度，weeks 由起止推算（15）", async () => {
  const vault = await makeVault({
    "cycles/spring-a.md": cyclePage("spring-a", "2026-11-06", "2027-02-18"),
    "courses/a.md": courseText(planSchedule(lessons(6), { start: "2026-11-06", end: "2027-02-18", rest: SUN, days: A_DAYS, reviews: "anki" }), A_DAYS),
    "courses/b.md": courseText(bRows, B_DAYS),
  });
  try {
    const cycle = parseCycle(await readFile(join(vault, "wiki", "cycles", "spring-a.md"), "utf8"));
    assert.equal(cycleWeeks(cycle), 15);
    const check = await cli(vault, "check");
    assert.equal(check.code, 0, JSON.stringify(check.json));

    const { stdout } = await run("node", [SUBJECTS, "list", vault, "--date", "2026-11-09", "--json"]);
    const subjects = JSON.parse(stdout);
    assert.equal(subjects.cycle.cycle, "spring-a");
    assert.equal(subjects.cycle.weeks, 15);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("没有路线页：sync 只改周期页", async () => {
  const vault = await makeVault({
    "cycles/x9.md": CYCLE_X9,
    "courses/a.md": courseText(aLateRows, A_DAYS),
    "courses/b.md": courseText(bRows, B_DAYS),
  });
  try {
    const result = await cli(vault, "sync");
    assert.equal(result.code, 0);
    assert.equal(result.json.route, null);
    assert.deepEqual(result.json.rows, []);
    assert.match(await readFile(join(vault, "wiki", "cycles", "x9.md"), "utf8"), /^end: 2027-01-13$/m);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("只有一个周期、id 不是 cN（x9）：sync 照常", async () => {
  const route = ROUTE.replace(/\| C2 \|.*\n/, "").replace(/\| 恢复周 \|.*\n/, "");
  const vault = await makeVault({
    "cycles/x9.md": CYCLE_X9,
    "cycles/route.md": route,
    "courses/a.md": courseText(aLateRows, A_DAYS),
    "courses/b.md": courseText(bRows, B_DAYS),
  });
  try {
    const result = await cli(vault, "sync");
    assert.equal(result.code, 0);
    assert.deepEqual(
      result.json.rows.map((row) => [row.id, row.to.end]),
      [["x9", "2027-01-13"]],
    );
    const saved = await loadRoute(vault);
    assert.deepEqual(saved.rows.map((row) => [row.id, row.start, row.end]), [["x9", "2026-11-06", "2027-01-13"]]);
    assert.equal(saved.end, "2027-04-28");
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("主课没有排期表：不推算、sync 与 check 都不报", async () => {
  const vault = await makeVault({
    "cycles/x9.md": CYCLE_X9,
    "cycles/route.md": ROUTE,
    "courses/a.md": "# 课\n\n## 计划表\n\n还没排\n",
    "courses/b.md": courseText(bRows, B_DAYS),
  });
  try {
    const result = await cli(vault, "sync");
    assert.equal(result.code, 0);
    assert.deepEqual(result.json.changes, []);
    assert.deepEqual(result.json.rows, []);
    const check = await cli(vault, "check");
    assert.ok(!check.json.problems.some((problem) => /落后于主课排期/.test(problem)), JSON.stringify(check.json.problems));
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("课提前学完：实际结束早于存盘结束日 → sync 不自动提前", async () => {
  const early = planSchedule(lessons(6), { start: "2026-11-06", end: "2026-12-02", rest: SUN, days: A_DAYS, reviews: "anki" });
  const vault = await makeVault({
    "cycles/x9.md": CYCLE_X9,
    "cycles/route.md": ROUTE,
    "courses/a.md": courseText(early, A_DAYS),
    "courses/b.md": courseText(bRows, B_DAYS),
  });
  try {
    const elastic = await loadElasticCycles(vault);
    assert.equal(elastic[0].end, "2026-12-24");
    const result = await cli(vault, "sync");
    assert.equal(result.code, 0);
    assert.deepEqual(result.json.changes, []);
    assert.match(await readFile(join(vault, "wiki", "cycles", "x9.md"), "utf8"), /^end: 2026-12-24$/m);
    const route = await loadRoute(vault);
    assert.deepEqual([route.rows[0].start, route.rows[0].end], ["2026-11-06", "2026-12-24"]);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("后续周期也有周期页：一起顺延，周期页之间不重叠", async () => {
  const c2 = cyclePage("C2", "2026-12-25", "2027-02-11");
  const vault = await makeVault({
    "cycles/x9.md": CYCLE_X9,
    "cycles/c2.md": c2,
    "cycles/route.md": ROUTE,
    "courses/a.md": courseText(aLateRows, A_DAYS),
    "courses/b.md": courseText(bRows, B_DAYS),
  });
  try {
    const result = await cli(vault, "sync");
    assert.equal(result.code, 0);
    assert.deepEqual(
      result.json.changes.map((change) => [change.cycle, change.start.to, change.end.to]),
      [
        ["x9", "2026-11-06", "2027-01-13"],
        ["C2", "2027-01-14", "2027-03-03"],
      ],
    );
    assert.match(await readFile(join(vault, "wiki", "cycles", "c2.md"), "utf8"), /^start: 2027-01-14$/m);
    assert.match(await readFile(join(vault, "wiki", "cycles", "c2.md"), "utf8"), /^end: 2027-03-03$/m);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});
