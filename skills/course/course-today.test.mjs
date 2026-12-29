#!/usr/bin/env node
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { courseTodayOf, lessonToday } from "./course-today.mjs";
import { parseDays, parseRest, partialLessonIds, renderTable } from "./course-schedule.mjs";

const exec = promisify(execFile);
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "course-today.mjs");
const SUN = parseRest("sun");
const MW = parseDays("mon,wed", SUN);

const row = (id, date, kind = "new", content = `${id} 的内容`) => ({ id, date, kind, content, material: "—", doneWhen: "—" });
const schedule = (rows, days = MW) => ({ rows, rest: SUN, days, end: null });
const ids = (rows) => rows.map((item) => item.id);
const page = (table, record = "") => `# 课\n\n## 计划表\n\n${table}\n\n## Learning Record\n\n${record}\n`;

const ROWS = [
  row("D1", "2026-11-09"),
  row("D2", "2026-11-11"),
  row("D3", "2026-11-16"),
  row("D4", "2026-11-18"),
  row("D5", "2026-11-23"),
  row("D6", "2026-11-25"),
];
const firstFour = new Set(["D1", "D2", "D3", "D4"]);

test("基本：今天排期日那一节是「今天这节」，它之后是「下一节」", () => {
  const out = lessonToday(schedule(ROWS), firstFour, "2026-11-23");
  assert.equal(out.hasSchedule, true);
  assert.equal(out.nextLesson.id, "D5");
  assert.equal(out.nextLesson.date, "2026-11-23");
  assert.equal(out.todayLesson.id, "D5");
  assert.equal(out.defaultLesson.id, "D5");
  assert.equal(out.upcoming.id, "D6");
  assert.deepEqual(ids(out.plannedToday), ["D5"]);
  assert.deepEqual(out.plannedToday.map((item) => item.done), [false]);
  assert.deepEqual(out.overdue, []);
  assert.deepEqual(ids(out.rows), ["D1", "D2", "D3", "D4", "D5", "D6"]);
  assert.equal(out.rows[4].plannedDate, "2026-11-23");
});

test("今天那节已学完：todayLesson 为 null，plannedToday 带 done，下一节照给", () => {
  const out = lessonToday(schedule(ROWS), new Set([...firstFour, "D5"]), "2026-11-23");
  assert.equal(out.nextLesson.id, "D6");
  assert.equal(out.todayLesson, null);
  assert.deepEqual(out.plannedToday.map((item) => [item.id, item.done]), [["D5", true]]);
  assert.equal(out.upcoming.id, "D6");
  assert.deepEqual(out.overdue, []);
});

test("doneLessons：上周排的、今天学完的课次在里，没学完的不在；停用和没有排期是空数组", () => {
  const out = lessonToday(schedule(ROWS), new Set([...firstFour, "D5"]), "2026-11-25");
  assert.equal(out.todayLesson.id, "D6");
  assert.deepEqual(out.doneLessons, ["D1", "D2", "D3", "D4", "D5"]);
  assert.equal(out.doneLessons.includes("D6"), false);
  assert.deepEqual(lessonToday(schedule(ROWS), new Set([...firstFour, "D5"]), "2026-11-25", { archived: true }).doneLessons, []);
  assert.deepEqual(lessonToday(schedule(ROWS), new Set([...firstFour, "D5"]), "2026-11-25", {}).doneLessons, ["D1", "D2", "D3", "D4", "D5"]);
  assert.deepEqual(lessonToday(null, new Set(["D1"]), "2026-11-25").doneLessons, []);
});

test("没学的留在原日：逾期课次不改日期，今天这节只认原排今天，下一节仍是最早没学的", () => {
  const out = lessonToday(schedule(ROWS), firstFour, "2026-11-25");
  assert.deepEqual(ids(out.rows.filter((item) => item.kind === "new")), ["D1", "D2", "D3", "D4", "D5", "D6"]);
  assert.equal(out.nextLesson.id, "D5");
  assert.equal(out.nextLesson.date, "2026-11-23");
  assert.equal(out.todayLesson.id, "D6");
  assert.equal(out.defaultLesson.id, "D6");
  assert.equal(out.todayLesson.date, "2026-11-25");
  assert.equal(out.upcoming, null);
  assert.equal(out.rows.find((item) => item.id === "D5").plannedDate, "2026-11-23");
  assert.equal(out.rows.find((item) => item.id === "D5").date, "2026-11-23");
  assert.deepEqual(out.overdue.map((item) => [item.id, item.plannedDate, item.date]), [["D5", "2026-11-23", "2026-11-23"]]);
});

test("今天之前的未学新课进 overdue，按原排日升序，日期都是原排日", () => {
  const out = lessonToday(schedule(ROWS), new Set(["D1"]), "2026-11-23");
  assert.equal(out.todayLesson.id, "D5");
  assert.equal(out.nextLesson.id, "D2");
  assert.equal(out.nextLesson.date, "2026-11-11");
  assert.equal(out.upcoming.id, "D6");
  assert.equal(out.upcoming.date, "2026-11-25");
  assert.deepEqual(out.overdue.map((item) => [item.id, item.plannedDate, item.date]), [
    ["D2", "2026-11-11", "2026-11-11"],
    ["D3", "2026-11-16", "2026-11-16"],
    ["D4", "2026-11-18", "2026-11-18"],
  ]);
  const clean = lessonToday(schedule(ROWS), firstFour, "2026-11-23");
  assert.deepEqual(clean.overdue, []);
  assert.equal(clean.todayLesson.id, "D5");
});

test("讲了一半的课次优先，哪怕它排得更晚；已完成的 partial 不算", () => {
  const rows = [row("L1", "2026-11-09"), row("L2", "2026-11-11"), row("第3讲", "2026-11-16")];
  const plain = lessonToday(schedule(rows), new Set(["L1"]), "2026-11-11");
  assert.equal(plain.nextLesson.id, "L2");
  assert.equal(plain.todayLesson.id, "L2");
  assert.equal(plain.upcoming.id, "第3讲");

  const partial = lessonToday(schedule(rows), new Set(["L1"]), "2026-11-11", { partial: new Set(["第3讲"]) });
  assert.equal(partial.nextLesson.id, "第3讲");
  assert.equal(partial.defaultLesson.id, "第3讲", "讲了一半的那节最优先");
  assert.equal(partial.todayLesson.id, "L2", "原排今天的课次仍是今天这节");
  assert.equal(partial.upcoming.id, "第3讲", "原排晚于今天的第一节没学的");

  const bothDone = lessonToday(schedule(rows), new Set(["L1", "第3讲"]), "2026-11-11", { partial: new Set(["第3讲"]) });
  assert.equal(bothDone.nextLesson.id, "L2");
});

test("partial 从 Learning Record 派生：收课标题写了自己那节、没写「完成」算，写了「完成」不算，勾选不影响", () => {
  const rows = [row("L1", "2026-11-09"), row("L2", "2026-11-11"), row("第3讲", "2026-11-16")];
  const table = renderTable(rows, SUN, MW, "anki");
  const open = page(table, "### 2026-11-16-01（收课：第3讲 · 开头）\n\n- 讲了前半，还差练习。\n");
  const opened = lessonToday(schedule(rows), new Set(["L1"]), "2026-11-11", { partial: partialLessonIds(open) });
  assert.equal(opened.nextLesson.id, "第3讲", "任意编号都认，不依赖 D\\d+");

  const closed = page(table, "### 2026-11-16-01（收课：第3讲 · 开头）\n\n- 讲了前半。\n- 完成：第3讲\n");
  const finished = lessonToday(schedule(rows), new Set(["L1", "第3讲"]), "2026-11-11", { partial: partialLessonIds(closed) });
  assert.equal(finished.nextLesson.id, "L2");

  const checked = page(table, "### 2026-11-09-01\n\n- 完成：L1\n").replace(
    "## Learning Record",
    "## This Week\n\n- [x] 第3讲\n\n## Learning Record",
  );
  assert.deepEqual([...partialLessonIds(checked)], [], "勾选不再影响 partial");
});

test("partial：D7 收课写「下一次：D8」、D9 没打勾 → 只有 D9，默认那节和 nextLesson 都是 D9", () => {
  const rows = [row("D7", "2026-12-10"), row("D8", "2026-12-14"), row("D9", "2026-12-25")];
  const table = renderTable(rows, SUN, MW, "anki");
  const text = page(
    table,
    [
      "### 2026-12-10-01（收课：D7）",
      "",
      "- 讲完了。",
      "- 完成：D7",
      "- 下一次：D8。",
      "",
      "### 2026-12-25-01（收课：D9）",
      "",
      "- 讲了 4/11 张卡，下一次先补 D8。",
      "",
    ].join("\n"),
  );
  const partial = partialLessonIds(text);
  assert.deepEqual([...partial], ["D9"]);
  const view = lessonToday(schedule(rows), new Set(["D7"]), "2026-12-14", { partial });
  assert.equal(view.defaultLesson.id, "D9");
  assert.equal(view.nextLesson.id, "D9");
});

test("partial：有好几节讲了一半时，最近讲的那节优先，文件顺序对调不变；同一天按 NN", () => {
  const rows = [row("D6", "2026-12-10"), row("D8", "2026-12-14"), row("D9", "2026-12-25")];
  const table = renderTable(rows, SUN, MW, "anki");
  const older = "### 2026-12-10-01（收课：D6）\n\n- 讲了一半。\n";
  const newer = "### 2026-12-25-01（收课：D9）\n\n- 讲了一半。\n";
  for (const records of [older + newer, newer + older]) {
    const partial = partialLessonIds(page(table, records));
    assert.deepEqual([...partial], ["D9", "D6"]);
    const view = lessonToday(schedule(rows), new Set(), "2026-12-14", { partial });
    assert.equal(view.defaultLesson.id, "D9");
    assert.equal(view.nextLesson.id, "D9");
  }
  const sameDay = page(
    table,
    ["### 2026-12-25-01（收课：D6）", "", "- 讲了一半。", "### 2026-12-25-02（收课：D9）", "", "- 讲了一半。"].join("\n"),
  );
  const partial = partialLessonIds(sameDay);
  assert.deepEqual([...partial], ["D9", "D6"]);
  const view = lessonToday(schedule(rows), new Set(), "2026-12-14", { partial });
  assert.equal(view.defaultLesson.id, "D9");
  assert.equal(view.nextLesson.id, "D9");
});

test("复习行 R1-L1 与机动行不算课次，任意编号原样透传", () => {
  const rows = [
    row("A-1", "2026-11-09", "new", "Ch1：起点"),
    row("R1-A-1", "2026-11-10", "review", "复习：起点"),
    row("机动", "2026-11-11", "flex", "机动：补进度"),
    row("第3讲", "2026-11-16", "new", "Ch3：第三讲"),
  ];
  const out = lessonToday(schedule(rows), new Set(["A-1"]), "2026-11-16");
  assert.equal(out.nextLesson.id, "第3讲");
  assert.equal(out.todayLesson.id, "第3讲");
  assert.equal(out.upcoming, null);
  assert.deepEqual(ids(out.plannedToday), ["第3讲"]);
  assert.deepEqual(ids(out.overdue), []);
  assert.deepEqual(out.rows.filter((item) => item.kind === "new").map((item) => item.id), ["A-1", "第3讲"]);
});

test("没有排期表：全部为空并带 hasSchedule:false", () => {
  const out = lessonToday(null, new Set(["D1"]), "2026-11-23");
  assert.deepEqual(out, {
    rows: [],
    nextLesson: null,
    todayLesson: null,
    defaultLesson: null,
    plannedToday: [],
    overdue: [],
    upcoming: null,
    week: null,
    hasSchedule: false,
    doneLessons: [],
  });
});

test("defaultLesson：讲了一半的 → 今天排的第一节没学的 → 第一节没学的 → null", () => {
  const rows = [row("L1", "2026-11-09"), row("L2", "2026-11-11"), row("第3讲", "2026-11-16")];
  const partial = lessonToday(schedule(rows), new Set(["L1"]), "2026-11-11", { partial: new Set(["第3讲"]) });
  assert.equal(partial.defaultLesson.id, "第3讲");
  const today = lessonToday(schedule(rows), new Set(["L1"]), "2026-11-11");
  assert.equal(today.defaultLesson.id, "L2");
  const rest = lessonToday(schedule(rows), new Set(["L1"]), "2026-11-15");
  assert.equal(rest.todayLesson, null);
  assert.equal(rest.defaultLesson.id, "L2");
  const none = lessonToday(schedule(rows), new Set(["L1", "L2", "第3讲"]), "2026-11-16");
  assert.equal(none.defaultLesson, null);
  const archived = lessonToday(schedule(ROWS), firstFour, "2026-11-23", { archived: true });
  assert.equal(archived.defaultLesson, null);
});

test("停用的课不给出课次，排期行照旧返回", () => {
  const out = lessonToday(schedule(ROWS), firstFour, "2026-11-23", { archived: true });
  assert.equal(out.nextLesson, null);
  assert.equal(out.todayLesson, null);
  assert.equal(out.upcoming, null);
  assert.deepEqual(out.plannedToday, []);
  assert.equal(out.hasSchedule, true);
  assert.equal(out.rows.length, 6);
});

test("休息日：今天不消费课次，下一节照给", () => {
  const out = lessonToday(schedule(ROWS), new Set(["D1", "D2"]), "2026-11-15");
  assert.equal(out.todayLesson, null);
  assert.equal(out.nextLesson.id, "D3");
  assert.equal(out.nextLesson.date, "2026-11-16");
  assert.deepEqual(out.plannedToday, []);
});

test("额外上课日：排期行落在非 days 的星期，就是那天这节", () => {
  const rows = [row("D1", "2026-11-09"), row("X1", "2026-11-13"), row("D2", "2026-11-16")];
  const out = lessonToday(schedule(rows), new Set(["D1"]), "2026-11-13");
  assert.equal(out.nextLesson.id, "X1");
  assert.equal(out.todayLesson.id, "X1");
  assert.equal(out.upcoming.id, "D2");
});

test("跨月：上月最后一节学完，本月第一节是今天这节", () => {
  const rows = [row("D1", "2026-11-30"), row("D2", "2026-12-02")];
  const out = lessonToday(schedule(rows), new Set(["D1"]), "2026-12-02");
  assert.equal(out.todayLesson.id, "D2");
  assert.equal(out.rows.find((item) => item.id === "D2").plannedDate, "2026-12-02");
});

test("刚建还没上过：下一节是第一节，今天没排就 todayLesson 为 null", () => {
  const rows = [row("D1", "2026-12-07"), row("D2", "2026-12-09")];
  const out = lessonToday(schedule(rows), new Set(), "2026-12-01");
  assert.equal(out.nextLesson.id, "D1");
  assert.equal(out.todayLesson, null);
  assert.equal(out.upcoming.id, "D1");
  assert.deepEqual(out.overdue, []);
});

test("全部完成：没有下一节，今天排过的那节只出现在 plannedToday", () => {
  const out = lessonToday(schedule(ROWS), new Set(ids(ROWS)), "2026-11-25");
  assert.equal(out.nextLesson, null);
  assert.equal(out.todayLesson, null);
  assert.equal(out.upcoming, null);
  assert.deepEqual(out.plannedToday.map((item) => [item.id, item.done]), [["D6", true]]);
  assert.deepEqual(out.overdue, []);
});

test("CLI：输出今天这节 / 下一节 / plannedToday；没有排期标记时 hasSchedule 为 false", async () => {
  const dir = await mkdtemp(join(tmpdir(), "course-today-"));
  try {
    const file = join(dir, "c.md");
    const table = renderTable(ROWS, SUN, MW, "anki");
    await writeFile(file, page(table, "### 2026-11-18-01\n\n- 完成：D1、D2、D3、D4\n"));
    const { stdout } = await exec(process.execPath, [SCRIPT, file, "--today", "2026-11-23", "--json"]);
    const out = JSON.parse(stdout);
    assert.equal(out.todayLesson.id, "D5");
    assert.equal(out.nextLesson.id, "D5");
    assert.equal(out.defaultLesson.id, "D5");
    assert.equal(out.upcoming.id, "D6");
    assert.deepEqual(out.plannedToday.map((item) => item.id), ["D5"]);
    assert.equal(out.rows.find((item) => item.id === "D2").done, true);

    const bare = join(dir, "bare.md");
    await writeFile(bare, "# 没有排期\n");
    const empty = JSON.parse((await exec(process.execPath, [SCRIPT, bare, "--today", "2026-11-23", "--json"])).stdout);
    assert.equal(empty.hasSchedule, false);
    assert.equal(empty.todayLesson, null);
    assert.equal(empty.defaultLesson, null);

    const plain = await exec(process.execPath, [SCRIPT, file, "--today", "2026-11-23"]);
    assert.match(plain.stdout, /D5/);
    assert.match(plain.stdout, /D6/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("CLI --vault：整库逐门给 slug / 标题 / 今天这节 / 下一节 / 原排 / 欠账；停用与没有排期各带标记", async () => {
  const root = await mkdtemp(join(tmpdir(), "course-today-vault-"));
  try {
    const dir = join(root, "wiki", "courses");
    await mkdir(dir, { recursive: true });
    const head = (title) => `<!-- xuegen:course-state — 测试 -->\n\n# ${title}\n\n## 计划表\n\n`;
    const table = renderTable(ROWS, SUN, MW, "anki");
    await writeFile(
      join(dir, "ctm.md"),
      `${head("编程范式")}${table}\n\n## Learning Record\n\n### 2026-11-18-01\n\n- 完成：D1、D2、D3、D4、D5\n`,
    );
    await writeFile(
      join(dir, "archived.md"),
      `${head("停用课")}${table}\n\n## Key Facts\n\n- 状态：停用（2026-11-01）\n\n## Learning Record\n\n`,
    );
    await writeFile(join(dir, "noschedule.md"), `${head("没有排期")}\n\n## Learning Record\n\n`);
    await writeFile(join(dir, "notes.md"), "# 不是课程页\n");

    const { stdout } = await exec(process.execPath, [SCRIPT, "--vault", root, "--today", "2026-11-23", "--json"]);
    const out = JSON.parse(stdout);
    assert.deepEqual(out.map((item) => item.slug), ["archived", "ctm", "noschedule"]);

    const ctm = out.find((item) => item.slug === "ctm");
    assert.equal(ctm.title, "编程范式");
    assert.equal(ctm.hasSchedule, true);
    assert.equal(ctm.archived, false);
    assert.equal(ctm.todayLesson, null);
    assert.equal(ctm.nextLesson.id, "D6");
    assert.equal(ctm.defaultLesson.id, "D6");
    assert.deepEqual(ctm.plannedToday.map((item) => [item.id, item.done]), [["D5", true]]);
    assert.deepEqual(ctm.doneLessons, ["D1", "D2", "D3", "D4", "D5"]);

    const archived = out.find((item) => item.slug === "archived");
    assert.equal(archived.archived, true);
    assert.equal(archived.nextLesson, null);
    assert.equal(archived.todayLesson, null);
    assert.equal(archived.defaultLesson, null);
    assert.deepEqual(archived.doneLessons, []);

    const none = out.find((item) => item.slug === "noschedule");
    assert.equal(none.hasSchedule, false);
    assert.equal(none.nextLesson, null);
    assert.equal(none.defaultLesson, null);
    assert.deepEqual(none.plannedToday, []);
    assert.deepEqual(none.doneLessons, []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("courseTodayOf 读 recordsDir：只记在月度归档里的完成也算，今天这节跳过它", async () => {
  const dir = await mkdtemp(join(tmpdir(), "course-today-records-"));
  try {
    const recordsDir = join(dir, "records");
    await mkdir(recordsDir, { recursive: true });
    await writeFile(join(recordsDir, "2026-11.md"), ["# 记录", "", "### 2026-11-09-01", "", "- 完成：D1", ""].join("\n"));
    const table = renderTable([row("D1", "2026-11-09"), row("D2", "2026-11-11")], SUN, MW, "anki");
    const text = page(table);
    const withoutRecords = courseTodayOf(text, "2026-11-11", { cycleStart: null });
    assert.equal(withoutRecords.todayLesson?.id, "D2", "今天这节只认原排今天");
    assert.equal(withoutRecords.nextLesson?.id, "D1", "下一节仍是最早没学的");
    assert.equal(courseTodayOf(text, "2026-11-11", { cycleStart: null, recordsDir }).todayLesson?.id, "D2");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
