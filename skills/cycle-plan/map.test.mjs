// map.mjs 的测试：学习地图的纯函数（状态、周期、分层、计数）与一次真实的 CLI 运行。全部在临时目录。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mapSubjects, mapRoute, parseMaterials } from "./map.mjs";
import { parseDays, parseRest, planSchedule, renderTable } from "../course/course-schedule.mjs";

const run = promisify(execFile);
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "map.mjs");
const SUN = parseRest("sun");

const SUBJECTS = [
  { slug: "discrete-math", title: "离散数学", layer: "A 数学与理论基础", related: ["algorithms", "theory-of-computation"] },
  { slug: "programming-paradigms", title: "编程语言与编程范式", layer: "A 数学与理论基础", related: [] },
  { slug: "data-structures", title: "数据结构与算法", layer: "B 计算系统", related: [] },
  { slug: "reliability", title: "可靠性与可观测性", layer: "D 工程与职业能力", related: [] },
];

const ROUTE = {
  rows: [
    {
      id: "C1",
      start: "2026-11-06",
      end: "2026-12-24",
      main: ["离散数学", "编程语言与编程范式"],
      aux: ["数据结构与算法", "C 与系统编程"],
      recovery: false,
    },
    { id: "恢复周", start: "2026-12-25", end: "2026-12-31", main: [], aux: [], recovery: true },
    {
      id: "C2",
      start: "2027-01-01",
      end: "2027-02-18",
      main: ["数据结构与算法", "C 与系统编程"],
      aux: ["计算机体系结构", "计算理论"],
      recovery: false,
    },
  ],
};

const LAYERS = new Map([["计算理论", "A 数学与理论基础"]]);

function fixture(date) {
  return mapSubjects({
    date,
    subjects: SUBJECTS,
    route: ROUTE,
    layersByName: LAYERS,
    currentCycle: date >= "2026-11-06" && date <= "2026-12-24" ? "C1" : date >= "2027-01-01" && date <= "2027-02-18" ? "C2" : null,
    lessonsBySubject: new Map([["discrete-math", { done: 5, total: 15 }]]),
    readingBySubject: new Map([["data-structures", { done: 1, total: 14 }]]),
    conceptsBySubject: new Map([
      ["discrete-math", 13],
      ["programming-paradigms", 15],
      ["data-structures", 3],
      ["reliability", 2],
    ]),
  });
}

function node(result, name) {
  for (const layer of result.layers) {
    const found = layer.subjects.find((subject) => subject.name === name);
    if (found) return { ...found, layer: layer.name };
  }
  return null;
}

function layer(result, name) {
  return result.layers.find((entry) => entry.name === name);
}

test("2026-12-08: now / aux / todo / off states, cycle ids and layers", () => {
  const result = fixture("2026-12-08");
  assert.equal(result.date, "2026-12-08");
  assert.equal(result.cycle, "C1");

  const discrete = node(result, "离散数学");
  assert.equal(discrete.state, "now");
  assert.equal(discrete.cycle, "C1");
  assert.equal(discrete.id, "discrete-math");
  assert.deepEqual(discrete.lessons, { done: 5, total: 15 });
  assert.deepEqual(discrete.related, ["algorithms", "theory-of-computation"]);

  const data = node(result, "数据结构与算法");
  assert.equal(data.state, "aux");
  assert.equal(data.cycle, "C1");
  assert.deepEqual(data.reading, { done: 1, total: 14 });

  const architecture = node(result, "计算机体系结构");
  assert.equal(architecture.state, "todo");
  assert.equal(architecture.cycle, "C2");
  assert.equal(architecture.id, null);
  assert.equal(architecture.layer, "未分层");

  const theory = node(result, "计算理论");
  assert.equal(theory.layer, "A 数学与理论基础");

  const reliability = node(result, "可靠性与可观测性");
  assert.equal(reliability.state, "off");
  assert.equal(reliability.cycle, null);
});

test("2027-01-20: a past main subject is done, the next cycle's main is now", () => {
  const result = fixture("2027-01-20");
  assert.equal(result.cycle, "C2");
  assert.equal(node(result, "离散数学").state, "done");
  assert.equal(node(result, "离散数学").cycle, "C1");
  assert.equal(node(result, "数据结构与算法").state, "now");
  assert.equal(node(result, "数据结构与算法").cycle, "C2");
});

test("done outranks a future aux: now > aux > done > todo", () => {
  const route = {
    rows: [
      { id: "C1", start: "2026-01-01", end: "2026-02-01", main: ["甲"], aux: [], recovery: false },
      { id: "C2", start: "2027-01-01", end: "2027-02-01", main: [], aux: ["甲"], recovery: false },
    ],
  };
  const result = mapSubjects({
    date: "2026-06-01",
    subjects: [{ slug: "a", title: "甲", layer: "A 数学与理论基础", related: [] }],
    route,
    layersByName: new Map(),
    currentCycle: null,
    lessonsBySubject: new Map(),
    readingBySubject: new Map(),
    conceptsBySubject: new Map(),
  });
  const found = result.layers[0].subjects.find((subject) => subject.name === "甲");
  assert.equal(found.state, "done");
  assert.equal(found.cycle, "C1");
});

test("layers put now before todo", () => {
  const result = fixture("2026-12-08");
  const states = layer(result, "A 数学与理论基础").subjects.map((subject) => subject.state);
  assert.deepEqual(states, ["now", "now", "todo"]);
});

test("counts add up the nodes and their concepts", () => {
  const result = fixture("2026-12-08");
  assert.deepEqual(result.counts, { subjects: 7, now: 2, aux: 2, concepts: 33 });
});

const CYCLE = `---
cycle: C1
start: 2026-11-06
end: 2026-12-24
---

# C1 · 离散

## Weekly Template

| 星期 | 类型 | 课程 |
|---|---|---|
| 周一 | 深度 | [[subjects/discrete-math\\|离散数学]] |
| 周二 | 深度 | [[subjects/discrete-math\\|离散数学]] |
| 周三 | 深度 | [[subjects/discrete-math\\|离散数学]] |
| 周四 | 深度 | [[subjects/discrete-math\\|离散数学]] |
| 周五 | 整合 | — |
| 周六 | 低强度 | — |
| 周日 | 休息 | — |
`;

const ROUTE_PAGE = `---
route: 计算机知识体系 v19
start: 2026-11-06
end: 2027-04-08
buffer_weeks: 0
---

# 路线

## 分层

说明文字跳过。
- A 数学与理论基础：离散数学

## Cycles

| 周期 | 开始 | 结束 | 主项 | 辅助（下周期主项） | 状态 |
|---|---|---|---|---|---|
| C1 | 2026-11-06 | 2026-12-24 | 离散数学 | — | 进行中 |
`;

const SUBJECT_PAGE = `---
layer: A 数学与理论基础
route: C1 主项
related: [algorithms, theory-of-computation]
---

# 离散数学

## Courses
- [[courses/epp]] - Epp
`;

const lessons = (n) => Array.from({ length: n }, (_, i) => ({ content: `第 ${i + 1} 课` }));
const A_DAYS = parseDays("mon,wed", SUN);
const rows = planSchedule(lessons(2), {
  start: "2026-11-06",
  end: "2026-12-24",
  rest: SUN,
  days: A_DAYS,
  extra: ["2026-11-06"],
});

const COURSE_PAGE = [
  "# Epp",
  "",
  "## 计划表",
  "",
  renderTable(rows, SUN, A_DAYS, "anki"),
  "",
  "## Learning Record",
  "### 2026-11-06-01",
  "完成：D1",
  "",
].join("\n");

test("CLI: subjects --json reads route, cycle, lessons and concept pages", async () => {
  const vault = await mkdtemp(join(tmpdir(), "map-"));
  try {
    await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
    await mkdir(join(vault, "wiki", "subjects"), { recursive: true });
    await mkdir(join(vault, "wiki", "courses"), { recursive: true });
    await mkdir(join(vault, "wiki", "knowledge", "concepts", "discrete-math"), { recursive: true });
    await writeFile(join(vault, "wiki", "cycles", "c1.md"), CYCLE);
    await writeFile(join(vault, "wiki", "cycles", "route.md"), ROUTE_PAGE);
    await writeFile(join(vault, "wiki", "subjects", "discrete-math.md"), SUBJECT_PAGE);
    await writeFile(join(vault, "wiki", "courses", "epp.md"), COURSE_PAGE);
    await writeFile(join(vault, "wiki", "knowledge", "concepts", "discrete-math", "010-a.md"), "# a\n");
    await writeFile(join(vault, "wiki", "knowledge", "concepts", "discrete-math", "020-b.md"), "# b\n");

    const result = JSON.parse((await run("node", [SCRIPT, "subjects", vault, "--date", "2026-11-13", "--json"])).stdout);
    assert.equal(result.route, "计算机知识体系 v19");
    assert.equal(result.cycle, "C1");
    const discrete = result.layers.flatMap((entry) => entry.subjects).find((subject) => subject.name === "离散数学");
    assert.equal(discrete.id, "discrete-math");
    assert.equal(discrete.state, "now");
    assert.equal(discrete.cycle, "C1");
    assert.deepEqual(discrete.lessons, { done: 1, total: 2 });
    assert.equal(discrete.reading, null);
    assert.equal(discrete.concepts, 2);
    assert.deepEqual(discrete.related, ["algorithms", "theory-of-computation"]);

    const text = (await run("node", [SCRIPT, "subjects", vault, "--date", "2026-11-13"])).stdout;
    assert.match(text, /^A 数学与理论基础：离散数学（在学 1\/2）/);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

const MATERIALS_PAGE = `---
route: 计算机知识体系 v19
start: 2026-11-06
end: 2027-04-08
buffer_weeks: 0
---

# 路线

## Cycles

| 周期 | 开始 | 结束 | 主项 | 辅助（下周期主项） | 状态 |
|---|---|---|---|---|---|
| C1 | 2026-11-06 | 2026-12-24 | 离散数学 | — | 进行中 |

## 资料

| 科目 | 周期 | 主线 | 练习 | 课次 |
|---|---|---|---|---|
| 数据结构与算法 | C2 | 算法（第 4 版）· [[shelf/sedgewick-algorithms]] | 书里的习题 | 约 21 次课 |
| C 与系统编程 | C2 | K&R· raw/library/c/kr.pdf | — | 待估 |
| 计算理论 | C3 | 计算理论导引（Sipser）· [[shelf/sipser]] | 题单 | 约 8 次课 |

## Log
`;

test("parseMaterials: title before ·, practice —, lessons from 约 N 次课", () => {
  const materials = parseMaterials(MATERIALS_PAGE);
  assert.equal(materials.size, 3);
  assert.deepEqual(materials.get("数据结构与算法"), {
    cycle: "C2",
    title: "算法（第 4 版）",
    practice: "书里的习题",
    lessons: 21,
  });
  assert.deepEqual(materials.get("C 与系统编程"), {
    cycle: "C2",
    title: "K&R",
    practice: null,
    lessons: null,
  });
  assert.deepEqual(materials.get("计算理论"), {
    cycle: "C3",
    title: "计算理论导引（Sipser）",
    practice: "题单",
    lessons: 8,
  });
});

test("parseMaterials: no ## 资料 section → empty Map", () => {
  assert.equal(parseMaterials("# 路线\n\n## Cycles\n").size, 0);
  assert.equal(parseMaterials(MATERIALS_PAGE.slice(0, MATERIALS_PAGE.indexOf("## 资料"))).size, 0);
});

const ROUTE_ROWS = {
  route: "计算机知识体系 v19",
  rows: [
    {
      id: "C1",
      start: "2026-11-06",
      end: "2026-12-24",
      plannedEnd: "2026-12-24",
      status: "进行中",
      recovery: false,
      main: ["离散数学", "编程语言与编程范式"],
      aux: ["数据结构与算法"],
    },
    {
      id: "恢复周",
      start: "2026-12-25",
      end: "2026-12-31",
      plannedEnd: "2026-12-31",
      status: "",
      recovery: true,
      main: [],
      aux: [],
    },
    {
      id: "C2",
      start: "2027-01-01",
      end: "2027-02-18",
      plannedEnd: "2027-02-18",
      status: "未开始",
      recovery: false,
      main: ["数据结构与算法", "C 与系统编程"],
      aux: [],
    },
    {
      id: "C3",
      start: "2027-02-19",
      end: "2027-04-08",
      plannedEnd: "2027-04-08",
      status: "未开始",
      recovery: false,
      main: ["计算理论"],
      aux: [],
    },
  ],
};

test("mapRoute: when states, materials, current-cycle lessons and counts", () => {
  const materials = new Map([
    ["数据结构与算法", { cycle: "C2", title: "算法（第 4 版）", practice: "书里的习题", lessons: 21 }],
  ]);
  const result = mapRoute({
    date: "2026-12-08",
    route: ROUTE_ROWS,
    materials,
    currentCycle: "C1",
    lessonsBySubject: new Map([["离散数学", { done: 5, total: 15 }]]),
  });
  assert.equal(result.date, "2026-12-08");
  assert.equal(result.route, "计算机知识体系 v19");
  assert.equal(result.current, "C1");
  assert.deepEqual(result.rows.map((row) => [row.id, row.when]), [
    ["C1", "now"],
    ["恢复周", "later"],
    ["C2", "next"],
    ["C3", "later"],
  ]);

  const c1 = result.rows[0];
  assert.deepEqual(c1.main, [
    { name: "离散数学", title: null, lessons: 15, done: 5 },
    { name: "编程语言与编程范式", title: null, lessons: null, done: null },
  ]);
  assert.deepEqual(c1.aux, ["数据结构与算法"]);
  assert.equal(c1.missing, 0);

  const recovery = result.rows[1];
  assert.equal(recovery.recovery, true);
  assert.deepEqual(recovery.main, []);
  assert.deepEqual(recovery.aux, []);
  assert.equal(recovery.missing, 0);

  const c2 = result.rows[2];
  assert.deepEqual(c2.main, [
    { name: "数据结构与算法", title: "算法（第 4 版）", lessons: 21, done: null },
    { name: "C 与系统编程", title: null, lessons: null, done: null },
  ]);
  assert.equal(c2.missing, 1);

  assert.equal(result.rows[3].missing, 1);
  assert.deepEqual(result.counts, { cycles: 3, filled: 2, missing: 2 });
});

test("mapRoute: past rows never count as missing, and null route is empty", () => {
  const result = mapRoute({
    date: "2027-03-01",
    route: ROUTE_ROWS,
    materials: new Map(),
    currentCycle: "C3",
    lessonsBySubject: new Map(),
  });
  assert.equal(result.rows[0].when, "past");
  assert.equal(result.rows[0].missing, 0);

  assert.deepEqual(
    mapRoute({ date: "2026-12-08", route: null, materials: new Map(), currentCycle: null, lessonsBySubject: new Map() }),
    { date: "2026-12-08", route: null, current: null, rows: [], counts: { cycles: 0, filled: 0, missing: 0 } },
  );
});

test("CLI: route --json reads ## 资料 and the shifted cycle rows", async () => {
  const vault = await mkdtemp(join(tmpdir(), "map-route-"));
  try {
    await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
    await writeFile(join(vault, "wiki", "cycles", "route.md"), MATERIALS_PAGE);
    const result = JSON.parse((await run("node", [SCRIPT, "route", vault, "--date", "2026-12-08", "--json"])).stdout);
    assert.equal(result.date, "2026-12-08");
    assert.equal(result.route, "计算机知识体系 v19");
    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].id, "C1");
    assert.equal(result.rows[0].when, "now");
    assert.deepEqual(result.rows[0].main, [{ name: "离散数学", title: null, lessons: null, done: null }]);

    const text = (await run("node", [SCRIPT, "route", vault, "--date", "2026-12-08"])).stdout;
    assert.match(text, /^C1 11-06–12-24/);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});
