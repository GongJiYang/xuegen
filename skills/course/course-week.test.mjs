#!/usr/bin/env node
// #492 3/3：本周应学 / 已学由排期表 + 完成 id 派生（不再数 This Week 的勾选）。
// 全部在 os.tmpdir() 下跑；用虚构课程与编号，不碰真实库。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { lessonToday, weekOf } from "./course-today.mjs";
import { parseDays, parseRest } from "./course-schedule.mjs";

const exec = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const STATE = join(HERE, "course-state.mjs");
const BOARD = join(HERE, "render-board.mjs");
const SUN = parseRest("sun");
const MW = parseDays("mon,wed", SUN);

const row = (id, date, content = `${id} 的内容`) => ({ id, date, kind: "new", content, material: "—", doneWhen: "—" });
const schedule = (rows) => ({ rows, rest: SUN, days: MW, end: null });

const ROWS = [
  row("L1", "2026-11-02"),
  row("L2", "2026-11-04"),
  row("L3", "2026-11-09"),
  row("L4", "2026-11-11"),
  row("L5", "2026-11-16"),
  row("L6", "2026-11-18"),
];

const table = [
  "<!-- xuegen:schedule:start rest=sun days=mon,wed -->",
  "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
  "|---|---|---|---|---|",
  ...ROWS.map((item) => `| ${item.id} | ${item.date} | ${item.content} | — | — |`),
  "<!-- xuegen:schedule:end -->",
].join("\n");

/** 有排期表的课：本周排了 L3 L4，完成行只写了 L1–L3；This Week 里 L4 被手勾了。 */
const SCHEDULED = `<!-- xuegen:course-state -->

# 排期课

## Key Facts

- 课程 slug：sched

## Overall Goals

- [ ] 里程碑一

## This Week

本周｜2026-11-09 ~ 2026-11-15

- [ ] L3 Ch3
- [x] L4 Ch4
- [x] 周核实 W2 · 11-14（完成条件：独立答对两题）

## Today

日期：2026-11-11

- [ ] L4 Ch4

## Next Session

接着讲 Ch4。

## 计划表

${table}

## Learning Record

### 2026-11-09-01

- 完成：L1、L2、L3
`;

/** 没有排期表的课：只有手写勾选。 */
const HANDWRITTEN = `<!-- xuegen:course-state -->

# 旧课

## Key Facts

- 当前周：W2 · 旧课

## Overall Goals

- [ ] 里程碑一

## This Week

W2 · 旧课

- [x] 任务 A
- [x] 任务 B
- [ ] 任务 C

## Today

日期：2026-11-11

- [ ] 今天一件事

## Next Session

读下一节。

## Learning Record

### 2026-11-09-01

- 记录。
`;

async function makeCoursesDir(files) {
  const dir = await mkdtemp(join(tmpdir(), "course-week-"));
  await mkdir(dir, { recursive: true });
  for (const [name, text] of Object.entries(files)) await writeFile(join(dir, `${name}.md`), text, "utf8");
  return dir;
}

async function state(...args) {
  try {
    const { stdout, stderr } = await exec(process.execPath, [STATE, ...args], { encoding: "utf8" });
    return { ok: true, stdout, stderr };
  } catch (error) {
    return { ok: false, stdout: error.stdout ?? "", stderr: error.stderr ?? "" };
  }
}

test("weekOf：按自然周（周一到周日）取本周新课次，已学只看完成 id", () => {
  const view = lessonToday(schedule(ROWS), new Set(["L1", "L2", "L3"]), "2026-11-11");
  assert.deepEqual(
    view.week.lessons.map((item) => [item.id, item.done]),
    [
      ["L3", true],
      ["L4", false],
    ],
  );
  assert.equal(view.week.from, "2026-11-09");
  assert.equal(view.week.to, "2026-11-15");
  assert.equal(view.week.doneCount, 1);
  assert.equal(view.week.plannedCount, 2);
});

test("weekOf：给了周期起点就按周期周算；rest= 标记不算课次", () => {
  const view = lessonToday(schedule(ROWS), new Set(["L1", "L2", "L3"]), "2026-11-11", { cycleStart: "2026-11-04" });
  assert.equal(view.week.from, "2026-11-11");
  assert.equal(view.week.to, "2026-11-17");
  assert.deepEqual(
    view.week.lessons.map((item) => item.id),
    ["L4", "L5"],
  );
  assert.equal(view.week.cycleWeek, 2);
  assert.equal(weekOf(view.rows, null), null);
});

test("本周数字：This Week 手勾了 L4 但完成行没有它 → 仍是 1/2", async () => {
  const dir = await makeCoursesDir({ sched: SCHEDULED });
  try {
    const { stdout } = await exec(process.execPath, [STATE, "list", dir, "--json", "--today", "2026-11-11"], {
      encoding: "utf8",
    });
    const [entry] = JSON.parse(stdout);
    assert.deepEqual({ done: entry.week.done, total: entry.week.total }, { done: 1, total: 2 });
    const byLabel = (text) => entry.week.tasks.find((task) => task.label.startsWith(text));
    assert.equal(byLabel("L4").done, false, "课次行的勾选按完成 id 重算，只读");
    assert.equal(byLabel("L3").done, true, "L3 写在完成行里，没勾也显示成勾");
    assert.equal(byLabel("周核实").done, true, "非课次任务照旧读手写勾选");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("本周数字：没有排期表的课照旧数手写勾选（2/3）", async () => {
  const dir = await makeCoursesDir({ old: HANDWRITTEN });
  try {
    const { stdout } = await exec(process.execPath, [STATE, "list", dir, "--json", "--today", "2026-11-11"], {
      encoding: "utf8",
    });
    const [entry] = JSON.parse(stdout);
    assert.deepEqual({ done: entry.week.done, total: entry.week.total }, { done: 2, total: 3 });
    assert.deepEqual(
      entry.week.tasks.map((task) => [task.label, task.done]),
      [
        ["任务 A", true],
        ["任务 B", true],
        ["任务 C", false],
      ],
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("看板 HTML / dashboard 文本 / courses.list 三处本周数字一致，当前周由脚本生成", async () => {
  const dir = await makeCoursesDir({ sched: SCHEDULED });
  const dash = join(dirname(dir), "courses.md");
  const html = join(dirname(dir), "courses.html");
  try {
    const listJson = JSON.parse(
      (await exec(process.execPath, [STATE, "list", dir, "--json", "--today", "2026-11-11"], { encoding: "utf8" }))
        .stdout,
    )[0];
    assert.equal((await state("dashboard", dir, dash, "--today", "2026-11-11")).ok, true);
    const board = await exec(process.execPath, [BOARD, dir, html, "--today", "2026-11-11"], { encoding: "utf8" });
    const meta = JSON.parse(board.stdout);
    const dashboard = await readFile(dash, "utf8");
    const page = await readFile(html, "utf8");
    const label = `${listJson.week.done}/${listJson.week.total}`;
    assert.equal(label, "1/2");
    assert.deepEqual(meta.courses[0].weekCount, { done: 1, total: 2 }, "看板进度条");
    assert.match(dashboard, /\| 1\/2 \|/, "dashboard 表格的本周列");
    assert.ok(page.includes(`<b>1/2</b>`), "看板 HTML 的本周 bar");
    assert.ok(dashboard.includes("2026-11-09 ~ 2026-11-15"), "dashboard 的当前周由排期算");
    assert.ok(page.includes("2026-11-09 ~ 2026-11-15"), "看板的当前周由排期算");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("看板渲染：This Week 里 L4 的勾按完成 id 画，不再读文件里的 [x]", async () => {
  const dir = await makeCoursesDir({ sched: SCHEDULED });
  const html = join(dirname(dir), "courses.html");
  try {
    await exec(process.execPath, [BOARD, dir, html, "--today", "2026-11-11"], { encoding: "utf8" });
    const page = await readFile(html, "utf8");
    const boxOf = (text) => {
      const at = page.indexOf(text);
      const start = page.lastIndexOf("<li", at);
      return page.slice(start, page.indexOf("</li>", start));
    };
    assert.ok(!/box on/.test(boxOf("L4 Ch4")), "L4 没写完成行，框不勾");
    assert.ok(/box on/.test(boxOf("L3 Ch3")), "L3 在完成行里，框勾上（读完成 id 不读 [x]）");
    assert.ok(/box on/.test(boxOf("周核实")), "周核实是手写勾选，照旧勾上");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("verify：有排期表的课缺「当前周」不报；没有排期表的课照旧报", async () => {
  const dir = await makeCoursesDir({ sched: SCHEDULED, old: HANDWRITTEN.replace("- 当前周：W2 · 旧课\n", "") });
  try {
    const { stdout } = await exec(process.execPath, [STATE, "verify", dir, "--json"], { encoding: "utf8" });
    const kinds = JSON.parse(stdout).problems.map((problem) => `${problem.slug}:${problem.kind}`);
    assert.ok(!kinds.includes("sched:no-week"), `排期课的当前周由脚本算，不该报缺：${kinds.join(",")}`);
    assert.ok(kinds.includes("old:no-week"), `没排期表的课照旧报缺当前周：${kinds.join(",")}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
