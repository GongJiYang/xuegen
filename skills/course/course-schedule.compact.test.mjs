// compactSchedule / CLI compact 的测试：多学、补课、跳着学、讲了一半、日期不动。
// 复用 course-schedule.test.mjs 的建排期方式（planSchedule），不碰真实库。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, chmod, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  compactSchedule,
  parseDays,
  parseRest,
  partialLessonIds,
  planSchedule,
  readSchedule,
  shiftSchedule,
  writeSchedule,
  renderTable,
} from "./course-schedule.mjs";

const run = promisify(execFile);
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "course-schedule.mjs");
const SUN = parseRest("sun");
const MW = parseDays("mon,wed", SUN);

const lessons = (n) =>
  Array.from({ length: n }, (_, i) => ({ id: `D${i + 1}`, content: `第 ${i + 1} 课：主题${i + 1}` }));

const datesOf = (rows) =>
  Object.fromEntries(rows.filter((row) => row.kind === "new").map((row) => [row.id, row.date]));

test("多学了 1 节：后面的课前移一次课，结课日提前", () => {
  const rows = planSchedule(lessons(6), {
    start: "2026-11-09",
    end: "2026-11-25",
    rest: SUN,
    days: MW,
    reviews: "anki",
  });
  const result = compactSchedule(rows, new Set(["D1", "D2", "D3", "D4", "D5"]), "2026-11-18", SUN, MW);
  assert.deepEqual(result.moves, [{ id: "D6", from: "2026-11-25", to: "2026-11-23" }]);
  assert.equal(datesOf(result.rows).D6, "2026-11-23");
  assert.equal(result.endBefore, "2026-11-25");
  assert.equal(result.endAfter, "2026-11-23");
  assert.deepEqual(result.freed, ["2026-11-25"]);
});

test("一天补 3 节：收回之前的顺延，后面排到下一个上课日起", () => {
  const planned = planSchedule(lessons(8), {
    start: "2026-11-09",
    end: "2026-12-02",
    rest: SUN,
    days: MW,
    reviews: "anki",
  });
  // D2（11-11）没学，11-16 开课时先顺延过一次：D2 起到 11-16，后面整体后移一个上课日。
  const shifted = shiftSchedule(planned, new Set(["D1"]), "2026-11-16", SUN, MW).rows;
  assert.equal(datesOf(shifted).D8, "2026-12-07");
  // 11-21（周六）把 D2–D7 一口气补完。
  const done = new Set(["D1", "D2", "D3", "D4", "D5", "D6", "D7"]);
  const result = compactSchedule(shifted, done, "2026-11-21", SUN, MW);
  assert.equal(datesOf(result.rows).D8, "2026-11-23", "顺延收回，D8 排到下一个上课日");
  assert.deepEqual(result.moves, [{ id: "D8", from: "2026-12-07", to: "2026-11-23" }]);
  assert.equal(result.endBefore, "2026-12-07");
  assert.equal(result.endAfter, "2026-11-23");
  assert.deepEqual(result.freed, ["2026-11-25", "2026-11-30", "2026-12-02", "2026-12-07"]);
});

test("只补 2 节：只收回 2 节，剩下的那节从下一个上课日排第一个", () => {
  const rows = planSchedule(lessons(6), {
    start: "2026-11-09",
    end: "2026-11-25",
    rest: SUN,
    days: MW,
    reviews: "anki",
  });
  const result = compactSchedule(rows, new Set(["D1", "D2", "D3"]), "2026-11-11", SUN, MW);
  const dates = datesOf(result.rows);
  assert.equal(dates.D4, "2026-11-16", "剩下没学的 D4 排在下一个上课日");
  assert.equal(dates.D5, "2026-11-18");
  assert.equal(dates.D6, "2026-11-23");
  assert.deepEqual(result.moves.map((move) => move.id), ["D4", "D5", "D6"]);
  assert.deepEqual(result.freed, ["2026-11-25"]);
});

test("跳着学 D8：其他课次不动，D8 原来那天空出", () => {
  const rows = planSchedule(lessons(10), {
    start: "2026-11-09",
    end: "2026-12-09",
    rest: SUN,
    days: MW,
    reviews: "anki",
  });
  const before = datesOf(rows);
  const result = compactSchedule(rows, new Set(["D1", "D8"]), "2026-11-11", SUN, MW);
  assert.deepEqual(result.moves, [], "跳着学不把别的课往前收");
  assert.deepEqual(datesOf(result.rows), before, "其他课次日期全不动");
  assert.deepEqual(result.freed, ["2026-12-02"], "D8 原来那天空出");
  assert.equal(result.endBefore, result.endAfter);
});

test("一节没学完又多学：讲了一半的课排第一个", () => {
  const rows = planSchedule(lessons(7), {
    start: "2026-11-09",
    end: "2026-11-30",
    rest: SUN,
    days: MW,
    reviews: "anki",
  });
  // D5 讲了一半（未完成），D6 已经学完，D7 还没学。
  const result = compactSchedule(
    rows,
    new Set(["D1", "D2", "D3", "D4", "D6"]),
    "2026-11-18",
    SUN,
    MW,
    new Set(["D5"]),
  );
  const dates = datesOf(result.rows);
  assert.equal(dates.D5, "2026-11-23", "D5 留在最前，排在下一个上课日");
  assert.equal(dates.D7, "2026-11-25", "D7 跟着往前");
  assert.deepEqual(result.moves.map((move) => move.id), ["D7"]);
});

test("日期不动：不改任何日期，只返回空出的日期", () => {
  const rows = planSchedule(lessons(6), {
    start: "2026-11-09",
    end: "2026-11-25",
    rest: SUN,
    days: MW,
    reviews: "anki",
  });
  const result = compactSchedule(
    rows,
    new Set(["D1", "D2", "D3", "D4", "D5"]),
    "2026-11-18",
    SUN,
    MW,
    new Set(),
    true,
  );
  assert.deepEqual(result.moves, []);
  assert.deepEqual(datesOf(result.rows), datesOf(rows), "日期全部照旧");
  assert.deepEqual(result.freed, ["2026-11-23"], "提前学完的 D5 原来那天空出");
  assert.equal(result.endBefore, result.endAfter);
});

test("没有可排的课时 moves 为空", () => {
  const rows = planSchedule(lessons(3), {
    start: "2026-11-09",
    end: "2026-11-16",
    rest: SUN,
    days: MW,
  });
  const done = new Set(["D1", "D2", "D3"]);
  const result = compactSchedule(rows, done, "2026-11-16", SUN, MW);
  assert.deepEqual(result.moves, []);
  assert.deepEqual(result.freed, []);
  assert.deepEqual(result.rows, rows);
  assert.equal(result.endBefore, result.endAfter);
});

const course = (table) =>
  [
    "<!-- xuegen:course-state -->",
    "# 测试课",
    "",
    "## 计划表",
    "",
    table,
    "",
    "## Learning Record",
    "### 2026-11-18-01",
    "完成：D1、D2、D3、D4、D5",
    "",
  ].join("\n");

const page = (table, { today = [], record = [] } = {}) =>
  [
    "<!-- xuegen:course-state -->",
    "# 测试课",
    "",
    "## Today",
    ...today,
    "",
    "## 计划表",
    "",
    table,
    "",
    "## Learning Record",
    ...record,
    "",
  ].join("\n");

test("partial：Today 的勾选与「日期：」行不再算讲了一半", () => {
  const rows = planSchedule(lessons(6), {
    start: "2026-11-09",
    end: "2026-11-25",
    rest: SUN,
    days: MW,
  });
  const text = page(renderTable(rows, SUN, MW), {
    today: ["日期：2026-11-18（周三 · D5）", "", "- [x] 讲了大半，差一题"],
  });
  assert.deepEqual([...partialLessonIds(text)], []);
});

test("partial：收课标题写了自己那节、没写「完成」才算；任意编号与复习行都对", () => {
  const custom = [
    { id: "L1", content: "第一讲：起点" },
    { id: "L2", content: "第二讲：推进" },
    { id: "第3讲", content: "第三讲：收束" },
    { id: "A-1", content: "加课：回顾" },
  ];
  const rows = planSchedule(custom, {
    start: "2026-11-09",
    end: "2026-11-18",
    rest: SUN,
    days: MW,
    reviews: "spaced",
  });
  const table = renderTable(rows, SUN, MW);
  const named = page(table, { record: ["### 2026-11-16-01（收课：第3讲 · 开头）", "", "- 讲了前半，还差练习。"] });
  assert.deepEqual([...partialLessonIds(named)], ["第3讲"]);

  const closed = page(table, {
    record: ["### 2026-11-16-01（收课：第3讲）", "", "- 讲完了。", "- 完成：第3讲"],
  });
  assert.deepEqual([...partialLessonIds(closed)], []);

  const body = page(table, { record: ["### 2026-11-18-01", "", "- A-1 又讲了一半。"] });
  assert.deepEqual([...partialLessonIds(body)], [], "正文提到的课次不算");

  const heading = page(table, { record: ["### 2026-11-18-01（收课：A-1 · 回顾）", "", "- 讲了一半。"] });
  assert.deepEqual([...partialLessonIds(heading)], ["A-1"]);

  const reviewOnly = page(table, { record: ["### 2026-11-10-01", "", "- 完成：R1-L1"] });
  assert.deepEqual([...partialLessonIds(reviewOnly)], [], "复习行点名不等于讲了一半");

  const reviewDone = page(table, { record: ["### 2026-11-10-01（收课：L1）", "", "- 完成：L1、R1-L1"] });
  assert.deepEqual([...partialLessonIds(reviewDone)], []);
});

test("partial：正文写「下一次：D8」不把 D8 算讲了一半", () => {
  const rows = planSchedule(lessons(9), {
    start: "2026-11-09",
    end: "2026-12-31",
    rest: SUN,
    days: MW,
    reviews: "anki",
  });
  const text = page(renderTable(rows, SUN, MW, "anki"), {
    record: [
      "### 2026-12-10-01（收课：D7）",
      "",
      "- 讲完了。",
      "- 完成：D7",
      "- 下一次：先把 D8 的后半补上。",
      "",
    ],
  });
  assert.deepEqual([...partialLessonIds(text)], []);
});

test("partial：D9 收课没写完成只算 D9，正文提到 D8 不算", () => {
  const rows = planSchedule(lessons(9), {
    start: "2026-11-09",
    end: "2026-12-31",
    rest: SUN,
    days: MW,
    reviews: "anki",
  });
  const text = page(renderTable(rows, SUN, MW, "anki"), {
    record: [
      "### 2026-12-25-01（收课：D9 · 讲了 4/11 张卡）",
      "",
      "- 讲了前半，下一次先补 D8。",
      "",
    ],
  });
  assert.deepEqual([...partialLessonIds(text)], ["D9"]);
});

test("partial：最近讲的在前，按标题日期-NN；文件里前后对调不变，同一天按 NN", () => {
  const rows = planSchedule(lessons(9), {
    start: "2026-11-09",
    end: "2026-12-31",
    rest: SUN,
    days: MW,
    reviews: "anki",
  });
  const table = renderTable(rows, SUN, MW, "anki");
  const older = "### 2026-12-10-01（收课：D6）\n\n- 讲了一半。";
  const newer = "### 2026-12-25-01（收课：D9）\n\n- 讲了一半。";
  assert.deepEqual([...partialLessonIds(page(table, { record: [older, newer] }))], ["D9", "D6"]);
  assert.deepEqual([...partialLessonIds(page(table, { record: [newer, older] }))], ["D9", "D6"]);

  const sameDay = page(table, {
    record: [
      "### 2026-12-25-01（收课：D6）\n\n- 讲了一半。",
      "### 2026-12-25-02（收课：D9）\n\n- 讲了一半。",
    ],
  });
  assert.deepEqual([...partialLessonIds(sameDay)], ["D9", "D6"]);
});

test("partial：标题没写课次时只认「- 课次：」行开头的第一个课次", () => {
  const custom = [
    { id: "L1", content: "第一讲：起点" },
    { id: "L2", content: "第二讲：推进" },
  ];
  const rows = planSchedule(custom, {
    start: "2026-11-09",
    end: "2026-11-11",
    rest: SUN,
    days: MW,
    reviews: "anki",
  });
  const table = renderTable(rows, SUN, MW, "anki");
  const one = page(table, {
    record: ["### 2026-11-11-01（收课：开头）", "", "- 课次：L2。讲了前半。", "- 下一次：L1。"],
  });
  assert.deepEqual([...partialLessonIds(one)], ["L2"]);

  const two = page(table, {
    record: ["### 2026-11-11-01（收课：开头）", "", "- 课次：L2。下次开头补 L1。", ""],
  });
  assert.deepEqual([...partialLessonIds(two)], ["L2"]);
});

test("partial：下课标题算，用户自报、课程创建、重排计划、收课补充都不算", () => {
  const rows = planSchedule(lessons(9), {
    start: "2026-11-09",
    end: "2026-12-31",
    rest: SUN,
    days: MW,
    reviews: "anki",
  });
  const table = renderTable(rows, SUN, MW, "anki");
  const ended = page(table, {
    record: ["### 2026-12-25-01（下课：D9 · 小结待写）", "", "- 课次：D9（第 9 课）。21:30 下课。"],
  });
  assert.deepEqual([...partialLessonIds(ended)], ["D9"]);
  const ignored = page(table, {
    record: [
      "### 2026-12-20-01（用户自报：D6 已学）",
      "",
      "- 课次：D6。",
      "### 2026-12-20-02（课程创建：D6）",
      "",
      "- 课次：D6。",
      "### 2026-12-20-03（重排计划：D6 挪到下周）",
      "",
      "- 课次：D6。",
      "### 2026-12-20-04（收课补充：D6）",
      "",
      "- 课次：D6。",
    ],
  });
  assert.deepEqual([...partialLessonIds(ignored)], []);
});

test("partial：编号边界和以前一样，D1 不匹配 D10，也不匹配 D1-2", () => {
  const rows = planSchedule(
    [
      { id: "D1", content: "第一课" },
      { id: "D10", content: "第十课" },
    ],
    {
      start: "2026-11-09",
      end: "2026-11-11",
      rest: SUN,
      days: MW,
      reviews: "anki",
    },
  );
  const table = renderTable(rows, SUN, MW, "anki");
  const tenth = page(table, { record: ["### 2026-11-11-01（收课：D10）", "", "- 讲了一半。"] });
  assert.deepEqual([...partialLessonIds(tenth)], ["D10"]);
  const dashed = page(table, { record: ["### 2026-11-11-01（收课：D1-2）", "", "- 讲了一半。"] });
  assert.deepEqual([...partialLessonIds(dashed)], []);
});

test("partial：Learning Record 真实标题里的 Dn 按标题算，不按（顺延后的）日期对排期", () => {
  const rows = planSchedule(lessons(6), {
    start: "2026-11-09",
    end: "2026-11-25",
    rest: SUN,
    days: MW,
  });
  // 顺延后 D5 排在 11-23；标题日期 11-18 对应的是 D4 的排期。
  const text = page(renderTable(rows, SUN, MW), {
    record: ["### 2026-11-18-01（收课：D5 · Ch3 §3.3–3.4）", "", "- 讲了大半，没记完成。"],
  });
  const partial = partialLessonIds(text);
  assert.ok(partial.has("D5"), "按标题里的 D5 算，而不是按日期对上 D4");
  assert.ok(!partial.has("D4"));
});

test("CLI compact：预览不写，--write 才写回，并处理只读锁", async () => {
  const dir = await mkdtemp(join(tmpdir(), "course-schedule-compact-"));
  try {
    const file = join(dir, "c.md");
    const rows = planSchedule(lessons(6), {
      start: "2026-11-09",
      end: "2026-11-25",
      rest: SUN,
      days: MW,
      reviews: "anki",
    });
    const table = renderTable(rows, SUN, MW, "anki");
    await writeFile(file, course(table));
    const original = await readFile(file, "utf8");

    const preview = JSON.parse(
      (await run("node", [SCRIPT, "compact", file, "--today", "2026-11-18", "--json"])).stdout,
    );
    assert.equal(preview.written, false);
    assert.deepEqual(preview.moves, [{ id: "D6", from: "2026-11-25", to: "2026-11-23" }]);
    assert.equal(await readFile(file, "utf8"), original, "预览不改文件");

    await chmod(file, 0o444);
    const applied = JSON.parse(
      (await run("node", [SCRIPT, "compact", file, "--today", "2026-11-18", "--write", "--json"])).stdout,
    );
    assert.equal(applied.written, true);
    const after = await readFile(file, "utf8");
    assert.equal(readSchedule(after).rows.find((row) => row.id === "D6").date, "2026-11-23");
    assert.equal((await stat(file)).mode & 0o777, 0o444, "写完重新上锁");

    const keep = JSON.parse(
      (await run("node", [SCRIPT, "compact", file, "--today", "2026-11-18", "--keep-dates", "--json"])).stdout,
    );
    assert.deepEqual(keep.moves, []);
    assert.equal(keep.written, false);
  } finally {
    await chmod(join(dir, "c.md"), 0o644).catch(() => {});
    await rm(dir, { recursive: true, force: true });
  }
});

test("CLI compact：next 是第一节没学的新课，带内容", async () => {
  const dir = await mkdtemp(join(tmpdir(), "course-schedule-compact-"));
  try {
    const file = join(dir, "c.md");
    const rows = planSchedule(lessons(6), {
      start: "2026-11-09",
      end: "2026-11-25",
      rest: SUN,
      days: MW,
    });
    await writeFile(file, course(renderTable(rows, SUN, MW)));
    const summary = JSON.parse(
      (await run("node", [SCRIPT, "compact", file, "--today", "2026-11-18", "--json"])).stdout,
    );
    assert.deepEqual(summary.next, { id: "D6", content: "第 6 课：主题6" });
  } finally {
    await chmod(join(dir, "c.md"), 0o644).catch(() => {});
    await rm(dir, { recursive: true, force: true });
  }
});

test("CLI compact：全部学完 next 为 null", async () => {
  const dir = await mkdtemp(join(tmpdir(), "course-schedule-compact-"));
  try {
    const file = join(dir, "c.md");
    const rows = planSchedule(lessons(5), {
      start: "2026-11-09",
      end: "2026-11-23",
      rest: SUN,
      days: MW,
    });
    await writeFile(file, course(renderTable(rows, SUN, MW)));
    const summary = JSON.parse(
      (await run("node", [SCRIPT, "compact", file, "--today", "2026-11-18", "--json"])).stdout,
    );
    assert.equal(summary.next, null);
  } finally {
    await chmod(join(dir, "c.md"), 0o644).catch(() => {});
    await rm(dir, { recursive: true, force: true });
  }
});
