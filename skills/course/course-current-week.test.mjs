#!/usr/bin/env node
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { lessonToday } from "./course-today.mjs";
import { parseDays, parseRest } from "./course-schedule.mjs";

const exec = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const STATE = join(HERE, "course-state.mjs");
const BOARD = join(HERE, "render-board.mjs");
const TODAY = "2026-11-11";
const DERIVED = "11-09 ~ 11-15 · L3–L4";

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
];

function tableOf(rows) {
  return [
    "<!-- xuegen:schedule:start rest=sun days=mon,wed -->",
    "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
    "|---|---|---|---|---|",
    ...rows.map((item) => `| ${item.id} | ${item.date} | ${item.content} | — | — |`),
    "<!-- xuegen:schedule:end -->",
  ].join("\n");
}

const SCHEDULED = `<!-- xuegen:course-state -->

# 排期课

## Key Facts

- 当前周：W9 · 乱写

## Overall Goals

- [ ] 里程碑一

## This Week

W9 · 乱写

- [ ] L3 Ch3
- [ ] L4 Ch4

## Today

日期：${TODAY}

- [ ] L4 Ch4

## Next Session

接着讲 Ch4。

## 计划表

${tableOf(ROWS)}

## Learning Record

### 2026-11-09-01

- 完成：L1、L2、L3
`;

const HANDWRITTEN = `<!-- xuegen:course-state -->

# 旧课

## Key Facts

- 当前周：W2 · 旧课

## Overall Goals

- [ ] 里程碑一

## This Week

W2 · 旧课｜日期范围：11-09 ~ 11-15

- [x] 任务 A
- [ ] 任务 B

## Today

日期：${TODAY}

- [ ] 今天一件事

## Next Session

读下一节。

## Learning Record

### 2026-11-09-01

- 记录。
`;

const EMPTY_WEEK = SCHEDULED.replace(
  tableOf(ROWS),
  tableOf([row("L1", "2026-11-02"), row("L2", "2026-11-04"), row("L5", "2026-11-23")]),
).replace("完成：L1、L2、L3", "完成：L1、L2");

async function makeCoursesDir(files) {
  const dir = await mkdtemp(join(tmpdir(), "course-current-week-"));
  await mkdir(dir, { recursive: true });
  for (const [name, text] of Object.entries(files)) await writeFile(join(dir, `${name}.md`), text, "utf8");
  return dir;
}

async function run(script, ...args) {
  const { stdout } = await exec(process.execPath, [script, ...args], { encoding: "utf8" });
  return stdout;
}

test("有排期表：list 的当前周是派生值，Key Facts 的「当前周」被忽略", async () => {
  const dir = await makeCoursesDir({ sched: SCHEDULED });
  try {
    const [entry] = JSON.parse(await run(STATE, "list", dir, "--json", "--today", TODAY));
    assert.equal(entry.currentWeek, DERIVED);
    assert.equal(entry.weekLabel, DERIVED, "This Week 首行同样用派生值");
    assert.ok(!entry.weekLabel.includes("乱写"), `本周首行不该带手写文字：${entry.weekLabel}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("有排期表：dashboard 与看板 HTML 的当前周也是派生值", async () => {
  const dir = await makeCoursesDir({ sched: SCHEDULED });
  const dash = join(dirname(dir), "courses.md");
  const html = join(dirname(dir), "courses.html");
  try {
    await run(STATE, "dashboard", dir, dash, "--today", TODAY);
    const text = await readFile(dash, "utf8");
    assert.ok(text.includes(`- 当前周：${DERIVED}`), "dashboard 的当前周由排期算");
    assert.ok(text.includes(`- 本周安排：${DERIVED}`), "dashboard 的本周安排由排期算");
    assert.ok(!text.includes("乱写"), "dashboard 不出现手写当前周");
    const meta = JSON.parse(await run(BOARD, dir, html, "--today", TODAY));
    assert.equal(meta.courses[0].week, DERIVED);
    const page = await readFile(html, "utf8");
    assert.ok(page.includes(`<span class="chip">${DERIVED}</span>`), "看板的当前周标签由排期算");
    assert.ok(page.includes(`<p>${DERIVED}</p>`), "本周计划首行也换成派生值");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("没有排期表：当前周与本周首行照旧读手写", async () => {
  const dir = await makeCoursesDir({ old: HANDWRITTEN });
  try {
    const [entry] = JSON.parse(await run(STATE, "list", dir, "--json", "--today", TODAY));
    assert.equal(entry.currentWeek, "W2 · 旧课");
    assert.equal(entry.weekLabel, "W2 · 旧课｜日期范围：11-09 ~ 11-15");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("有排期表但本周没课：当前周写「本周无课」", async () => {
  const dir = await makeCoursesDir({ sched: EMPTY_WEEK });
  try {
    const [entry] = JSON.parse(await run(STATE, "list", dir, "--json", "--today", TODAY));
    assert.ok(entry.currentWeek.includes("本周无课"), `本周没课要写「本周无课」：${entry.currentWeek}`);
    assert.ok(entry.currentWeek.includes("11-09 ~ 11-15"), "日期范围照旧");
    assert.ok(!entry.currentWeek.includes("乱写"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("weekOf：有周期时标签带「第 N 周」，没有周期不带", () => {
  const rows = [row("L1", "2026-11-09"), row("L2", "2026-11-11")];
  const natural = lessonToday(schedule(rows), new Set(), "2026-11-09").week;
  assert.equal(natural.label, "11-09 ~ 11-15 · L1–L2");
  assert.equal(natural.cycleWeek, null);
  const cycle = lessonToday(schedule(rows), new Set(), TODAY, { cycleStart: "2026-11-04" }).week;
  assert.equal(cycle.cycleWeek, 2);
  assert.equal(cycle.label, "第 2 周 · 11-11 ~ 11-17 · L1–L2");
});
