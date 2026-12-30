#!/usr/bin/env node
// close/brief.mjs 的测试：临时目录建小库（周期页、科目页、另一门主课、概念目录）与小暂存，
// 不碰真实库。closeBrief 只读，fixture 里没有 index/log——它不看这两个文件。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { closeBrief, openBrief } from "./brief.mjs";

const SCHEDULE = `<!-- xuegen:schedule:start rest=sun -->
| 天 | 日期 | 内容 | 材料 | 完成条件 |
|---|---|---|---|---|
| D1 | 2026-11-09（周一） | 第 1 课 | — | — |
| D2 | 2026-11-10（周二） | 第 2 课 | — | — |
| D3 | 2026-11-16（周一） | Ch3 §3.3–3.4：多重量词 | 书 §3 | 复述 |
| D4 | 2026-11-18（周三） | Ch3 §3.4：嵌套量词 | — | — |
<!-- xuegen:schedule:end -->`;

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
| 周二 | 深度 | [[subjects/y\\|范式]] |
| 周三 | 深度 | [[subjects/x\\|离散]] |
| 周四 | 深度 | [[subjects/y\\|范式]] |
| 周五 | 整合 | — |
| 周六 | 低强度 | — |
| 周日 | 休息 | — |
`;

// 另一门主课（周二/周四）：P1 在本周二，P2 在下下周二——周四收课时下一个另一门主课日落到了下周。
const PLF = `# 编程范式

## 计划表

<!-- xuegen:schedule:start rest=sun -->
| 天 | 日期 | 内容 | 材料 | 完成条件 |
|---|---|---|---|---|
| P1 | 2026-11-17（周二） | 范式 1 | — | — |
| P2 | 2026-11-24（周二） | 范式 2 | — | — |
<!-- xuegen:schedule:end -->
`;

const BOOK = `# Epp 离散数学

## 目录

- Ch3 量化命题逻辑 · pp.108–159
  - §3.3 量词 · pp.108–122
  - §3.4 嵌套量词 · pp.123–136
`;

const PAGE = (record = "", weeks = "", schedule = SCHEDULE) => `<!-- xuegen:course-state -->
# 离散数学（Epp）学习计划

${weeks}## 计划表

${schedule}

## Learning Record

${record}## Relationships

- [[subjects/x|离散]]
- [[shelf/epp-book|Epp 书页]]
`;

async function makeVault({ cycle = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), "close-brief-"));
  const vault = join(root, "vault");
  const staging = join(root, "staging");
  if (cycle) {
    for (const dir of ["cycles", "subjects", "courses", "shelf"]) {
      await mkdir(join(vault, "wiki", dir), { recursive: true });
    }
    await writeFile(join(vault, "wiki", "cycles", "c1.md"), CYCLE);
    await writeFile(join(vault, "wiki", "subjects", "x.md"), "# 离散\n\n## Courses\n\n- [[courses/epp|离散]]\n");
    await writeFile(join(vault, "wiki", "subjects", "y.md"), "# 范式\n\n## Courses\n\n- [[courses/plf|范式]]\n");
    await writeFile(join(vault, "wiki", "courses", "plf.md"), PLF);
    await writeFile(join(vault, "wiki", "courses", "epp.md"), PAGE());
    await writeFile(join(vault, "wiki", "courses", "extra.md"), `# 导读课\n\n## 计划表\n\n${SCHEDULE}\n`);
    await writeFile(join(vault, "wiki", "shelf", "epp-book.md"), BOOK);
  }
  return { root, vault, staging };
}

/** 把课程页与 records 写进暂存，返回 closeBrief 要的 manifest。 */
async function stage(f, text, records = {}) {
  const page = join(f.staging, "wiki", "courses", "epp.md");
  await mkdir(dirname(page), { recursive: true });
  await writeFile(page, text);
  for (const [name, body] of Object.entries(records)) {
    const file = join(f.staging, "wiki", "courses", "epp", "records", name);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, body);
  }
  return { kind: "close", vault: f.vault, slug: "epp", subject: "x", base: {} };
}

test("lesson/next：逾期没学的留在原日、lesson 取 defaultLesson；全完成或无排期 → null；plannedToday 另给", async (t) => {
  const f = await makeVault();
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const done1 = PAGE("### 2026-11-09-01\n\n- 完成：D1\n");
  const b = await closeBrief(f.staging, await stage(f, done1), "2026-11-16");
  assert.deepEqual(b.lesson, { id: "D3", date: "2026-11-16", content: "Ch3 §3.3–3.4：多重量词", material: "书 §3", doneWhen: "复述", done: false });
  assert.deepEqual(b.next, { id: "D4", date: "2026-11-18", content: "Ch3 §3.4：嵌套量词" });
  assert.deepEqual(b.plannedToday.map((item) => [item.id, item.done]), [["D3", false]]);
  assert.equal(b.reason, null);
  assert.equal(b.today, "2026-11-16");
  assert.equal(b.recordId, "2026-11-16-01");
  assert.deepEqual(b.records, { count: 1, archiveAfterThis: false });
  assert.equal(b.cycleWeek, null, "没有周期文件");
  assert.equal(b.afterRead, null);
  assert.deepEqual(
    [b.week.from, b.week.to, b.week.doneCount, b.week.plannedCount, b.week.cycleWeek],
    ["2026-11-16", "2026-11-22", 0, 2, null],
    "有排期表就用派生周（没有周期链接时是自然周）",
  );
  assert.deepEqual(b.concepts, { dir: "wiki/knowledge/concepts/x/", pages: [] });
  const overdue = await closeBrief(f.staging, await stage(f, done1), "2026-11-11");
  assert.deepEqual([overdue.lesson.id, overdue.next.id], ["D2", "D3"]);
  const again = await closeBrief(f.staging, await stage(f, PAGE("### 2026-11-16-01\n\n- 完成：D1、D2、D3\n")), "2026-11-16");
  assert.deepEqual(again.lesson, { id: "D4", date: "2026-11-18", content: "Ch3 §3.4：嵌套量词", material: "—", doneWhen: "—", done: false }, "今天那节已完成：lesson 给该学的下一节 D4");
  assert.deepEqual(again.next, { id: "D4", date: "2026-11-18", content: "Ch3 §3.4：嵌套量词" }, "原排晚于今天的第一节没学的");
  assert.deepEqual(again.plannedToday.map((item) => [item.id, item.done]), [["D3", true]], "今天排过且已完成的进 plannedToday");
  const done = await closeBrief(f.staging, await stage(f, PAGE("### 2026-11-09-01\n\n- 完成：D1、D2、D3、D4\n")), "2026-11-16");
  assert.deepEqual([done.lesson, done.next], [null, null]);
  const bare = await closeBrief(f.staging, await stage(f, PAGE("", "", "")), "2026-11-16");
  assert.equal(bare.lesson, null, "没有排期标记");
  assert.equal(bare.next, null);
  assert.deepEqual(bare.plannedToday, []);
});

test("plannedToday：今天排过、已写完成的课次只在这里出现，不再当「今天这节」", async (t) => {
  const f = await makeVault();
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const text = PAGE("### 2026-11-16-01\n\n- 完成：D1、D2\n");
  const b = await closeBrief(f.staging, await stage(f, text), "2026-11-16");
  assert.equal(b.lesson.id, "D3");
  assert.deepEqual(b.plannedToday.map((item) => [item.id, item.done]), [["D3", false]]);
});

test("停用：lesson / next 都为 null，reason 为「已停用」", async (t) => {
  const f = await makeVault();
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const text = PAGE().replace("## 计划表", "## Key Facts\n\n- 状态：停用（2026-11-20，换课）\n\n## 计划表");
  const b = await closeBrief(f.staging, await stage(f, text), "2026-11-16");
  assert.equal(b.lesson, null);
  assert.equal(b.next, null);
  assert.deepEqual(b.plannedToday, []);
  assert.equal(b.reason, "已停用");
});

test("recordId：课程页与 records 里今天的最大编号 + 1；两条记录 → archiveAfterThis", async (t) => {
  const f = await makeVault();
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const record = "### 2026-11-16-01\n\n- 完成：D3\n\n### 2026-11-09-01\n\n- 完成：D1\n";
  const m = await stage(f, PAGE(record), { "2026-11.md": "# 11 月\n\n### 2026-11-16-02\n\n- 归档旧记录\n" });
  const b = await closeBrief(f.staging, m, "2026-11-16");
  assert.equal(b.recordId, "2026-11-16-03");
  assert.deepEqual(b.records, { count: 2, archiveAfterThis: true });
});

test("周期：cycleWeek 与 afterRead——课后读给这节各小节页码候选，日期今天", async (t) => {
  const f = await makeVault({ cycle: true });
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const m = await stage(f, PAGE("### 2026-11-10-01\n\n- 完成：D1、D2\n\n"));
  assert.equal((await closeBrief(f.staging, m, "2026-11-16")).cycleWeek, 2);
  assert.deepEqual((await closeBrief(f.staging, m, "2026-11-16")).afterRead, {
    date: "2026-11-16",
    sections: [
      { label: "§3.3", pages: "108–122" },
      { label: "§3.4", pages: "123–136" },
    ],
    reason: "今天讲到哪几页就读哪几页",
  });
  const done = await stage(f, PAGE("### 2026-11-16-01\n\n- 完成：D1、D2、D3\n"));
  assert.deepEqual((await closeBrief(f.staging, done, "2026-11-19")).afterRead, {
    date: "2026-11-19",
    sections: [{ label: "§3.4", pages: "123–136" }],
    reason: "今天讲到哪几页就读哪几页",
  });
  assert.equal((await closeBrief(f.staging, done, "2026-11-21")).afterRead.date, "2026-11-21");
});

test("afterRead：没链书、目录缺这节给原因；不是主课 → null", async (t) => {
  const f = await makeVault({ cycle: true });
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const noBook = PAGE().replace("- [[shelf/epp-book|Epp 书页]]\n", "");
  const noBookBrief = await closeBrief(f.staging, await stage(f, noBook), "2026-11-16");
  assert.deepEqual(noBookBrief.afterRead, {
    date: "2026-11-16",
    sections: [],
    reason: "这门课没链书",
  });
  const noSection = PAGE().replace("Ch3 §3.3–3.4：多重量词", "第 3 课");
  const noSectionBrief = await closeBrief(f.staging, await stage(f, noSection), "2026-11-16");
  assert.deepEqual(noSectionBrief.afterRead, {
    date: "2026-11-16",
    sections: [],
    reason: "目录里没有这节的页码",
  });
  const extra = { kind: "close", vault: f.vault, slug: "extra", subject: "x", base: {} };
  assert.equal((await closeBrief(f.staging, extra, "2026-11-16")).afterRead, null);
});

test("afterRead：超过 20 页的节不拆、仍是一项，日期只给今天", async (t) => {
  const f = await makeVault({ cycle: true });
  t.after(() => rm(f.root, { recursive: true, force: true }));
  await writeFile(
    join(f.vault, "wiki", "shelf", "epp-book.md"),
    "# Epp 离散数学\n\n## 目录\n\n- Ch3 量化命题逻辑 · pp.108–159\n  - §3.3 量词 · pp.108–140\n",
  );
  assert.deepEqual((await closeBrief(f.staging, await stage(f, PAGE("### 2026-11-10-01\n\n- 完成：D1、D2\n\n")), "2026-11-16")).afterRead, {
    date: "2026-11-16",
    sections: [{ label: "§3.3", pages: "108–140" }],
    reason: "今天讲到哪几页就读哪几页",
  });
});

test("afterRead：今天没有要上的课 → 原因写今天没课，不再报目录缺页码", async (t) => {
  const f = await makeVault({ cycle: true });
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const allDone = await stage(f, PAGE("### 2026-11-16-01\n\n- 完成：D1、D2、D3、D4\n"));
  const b = await closeBrief(f.staging, allDone, "2026-11-21");
  assert.equal(b.lesson, null);
  assert.deepEqual(b.afterRead, {
    date: "2026-11-21",
    sections: [],
    reason: "今天没有要上的课",
  });
});

test("week 与 concepts：有排期表用派生周，没有排期表才退回手写 ### Wn 标题；概念页 zh-Hans-CN 排序去扩展名、subject 空 → null", async (t) => {
  const f = await makeVault();
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const dir = join(f.vault, "wiki", "knowledge", "concepts", "x");
  await mkdir(dir, { recursive: true });
  for (const [name, body] of [["200-b.md", "# b\n"], ["100-a.md", "# a\n"], ["not-md.txt", "x"]]) {
    await writeFile(join(dir, name), body);
  }
  const weeks = "### W1 — 命题逻辑｜2026-11-06 ~ 11-12\n\n### W2 — 量词（Ch3）｜2026-11-13 ~ 11-19\n";
  const m = await stage(f, PAGE("", weeks));
  const derived = await closeBrief(f.staging, m, "2026-11-16");
  assert.deepEqual([derived.week.from, derived.week.to], ["2026-11-16", "2026-11-22"], "不用手写标题的日期");
  assert.equal(derived.week.label, "11-16 ~ 11-22 · D3–D4");
  const handwritten = await stage(f, PAGE("", weeks, ""));
  assert.deepEqual((await closeBrief(f.staging, handwritten, "2026-11-16")).week, { label: "W2 — 量词（Ch3）", from: "2026-11-13", to: "2026-11-19" });
  assert.equal((await closeBrief(f.staging, handwritten, "2026-11-20")).week, null);
  assert.deepEqual((await closeBrief(f.staging, m, "2026-11-16")).concepts, { dir: "wiki/knowledge/concepts/x/", pages: ["100-a", "200-b"] });
  assert.equal((await closeBrief(f.staging, { ...m, subject: null }, "2026-11-16")).concepts, null);
});

// openBrief 读正式库：课程页、科目页、profile 一起放进 vault，不经暂存。
const OPEN_PAGE = (record = "") => `<!-- xuegen:course-state -->
# 离散数学（Epp）学习计划

## Key Facts

- 当前周：W2 · 量词
- 原书：讲后读（错开）

## Next Session

[[reading/epp|Epp]] §1.2。

## 计划表

${SCHEDULE}

## Learning Record

${record}## Relationships

- [[subjects/x|离散]]
- [[shelf/epp-book|Epp 书页]]
`;

async function makeOpenVault() {
  const f = await makeVault({ cycle: true });
  await writeFile(join(f.vault, "wiki", "courses", "epp.md"), OPEN_PAGE());
  await writeFile(
    join(f.vault, "wiki", "subjects", "x.md"),
    "# 离散\n\n## 讲解偏好\n\n- 先讲例子\n- 少用公式\n\n## Courses\n\n- [[courses/epp|离散]]\n",
  );
  return f;
}

test("openBrief：今天这节、下一节、角色、Key Facts、Next Session、最新记录、偏好、课后读、书", async (t) => {
  const f = await makeOpenVault();
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const records = "### 2026-11-09-01\n\n- 完成：D1\n\n### 2026-11-16-01\n\n- 完成：D2\n- 仍待验证：归纳法\n\n";
  await writeFile(join(f.vault, "wiki", "courses", "epp.md"), OPEN_PAGE(records));
  const profile = Array.from({ length: 50 }, (_, i) => `第 ${i + 1} 行`).join("\n");
  await writeFile(join(f.vault, "wiki", "profile.md"), `${profile}\n`);
  const b = await openBrief(f.vault, "epp", "2026-11-16");
  assert.equal(b.today, "2026-11-16");
  assert.deepEqual(b.lesson, { id: "D3", date: "2026-11-16", content: "Ch3 §3.3–3.4：多重量词", material: "书 §3", doneWhen: "复述", done: false });
  assert.deepEqual(b.next, { id: "D4", date: "2026-11-18", content: "Ch3 §3.4：嵌套量词" });
  assert.equal(b.role, "main");
  assert.equal(b.cycleWeek, 2);
  assert.deepEqual(b.keyFacts, ["- 当前周：W2 · 量词", "- 原书：讲后读（错开）"]);
  assert.equal(b.nextSession, "[[reading/epp|Epp]] §1.2。");
  assert.equal(b.lastRecord, "### 2026-11-16-01\n\n- 完成：D2\n- 仍待验证：归纳法");
  assert.equal(b.preferences.profile.split("\n").length, 40, "profile 只取前 40 行");
  assert.equal(b.preferences.subject, "- 先讲例子\n- 少用公式");
  assert.deepEqual(b.afterRead, {
    date: "2026-11-16",
    sections: [
      { label: "§3.3", pages: "108–122" },
      { label: "§3.4", pages: "123–136" },
    ],
    reason: "今天讲到哪几页就读哪几页",
  });
  assert.equal(b.book, "epp-book");
  assert.deepEqual(b.outline, { book: "epp-book", items: [], counts: null, reason: "书页没有 PDF 文件" });
});

test("openBrief：没有记录、profile、科目链接时对应字段为 null", async (t) => {
  const f = await makeVault();
  t.after(() => rm(f.root, { recursive: true, force: true }));
  await mkdir(join(f.vault, "wiki", "courses"), { recursive: true });
  await writeFile(
    join(f.vault, "wiki", "courses", "epp.md"),
    OPEN_PAGE().replace(/- \[\[subjects\/x\|离散\]\]\n/, "").replace(/- \[\[shelf\/epp-book\|Epp 书页\]\]\n/, ""),
  );
  const b = await openBrief(f.vault, "epp", "2026-11-16");
  assert.equal(b.lastRecord, null);
  assert.equal(b.preferences.profile, null);
  assert.equal(b.preferences.subject, null);
  assert.equal(b.role, null);
  assert.equal(b.cycleWeek, null);
  assert.equal(b.afterRead, null);
  assert.equal(b.book, null);
});

test("openBrief：Learning Record 新在上时 lastRecord 取日期最大的那条", async (t) => {
  const f = await makeOpenVault();
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const records = "### 2026-12-14-01（收课：D7）\n\n- 完成：D7\n\n### 2026-12-10-01（用户自报）\n\n- 完成：D3\n\n";
  await writeFile(join(f.vault, "wiki", "courses", "epp.md"), OPEN_PAGE(records));
  const b = await openBrief(f.vault, "epp", "2026-12-14");
  assert.ok(b.lastRecord.startsWith("### 2026-12-14-01"), b.lastRecord);
});

const BOOK_WITH_PDF = `---
kind: book
title: "Epp"
file: "raw/books/epp.pdf"
page_offset: 23
---

# Epp 离散数学

## 目录

- Ch3 量化命题逻辑 · pp.108–159
  - §3.3 量词 · pp.108–122
  - §3.4 嵌套量词 · pp.123–136
`;

const OUTLINE_XML = `<pdf2xml>
<page number="131" height="1000">
\t<fontspec id="0" size="15" family="TimesLTStd"/>
\t<fontspec id="1" size="22" family="KievitOT"/>
<text top="100" height="24" font="1">Quantifiers</text>
<text top="150" height="17" font="0">A body line long enough to make fifteen points the body font size.</text>
</page>
</pdf2xml>`;

test("openBrief / closeBrief：outline 注入 pdftohtml 抽清单，抛错时返回抽取失败", async (t) => {
  const f = await makeOpenVault();
  t.after(() => rm(f.root, { recursive: true, force: true }));
  await writeFile(join(f.vault, "wiki", "shelf", "epp-book.md"), BOOK_WITH_PDF);
  const doneBefore = "### 2026-11-10-01\n\n- 完成：D1、D2\n\n";
  await writeFile(join(f.vault, "wiki", "courses", "epp.md"), OPEN_PAGE(doneBefore));
  const calls = [];
  const runPdftohtml = async (...args) => {
    calls.push(args);
    return OUTLINE_XML;
  };
  const expected = {
    book: "epp-book",
    items: [{ page: 108, kind: "heading", title: "Quantifiers", section: "§3.3" }],
    counts: { headings: 1, examples: 0, theorems: 0, definitions: 0, pages: 29 },
    reason: null,
  };
  const opened = await openBrief(f.vault, "epp", "2026-11-16", { runPdftohtml });
  assert.deepEqual(opened.outline, expected);
  assert.equal(calls[0][1], 131);
  assert.equal(calls[0][2], 159);
  const closed = await closeBrief(f.staging, await stage(f, PAGE(doneBefore)), "2026-11-16", { runPdftohtml });
  assert.deepEqual(closed.outline, expected);
  const failed = await openBrief(f.vault, "epp", "2026-11-16", {
    runPdftohtml: async () => {
      throw new Error("炸了");
    },
  });
  assert.deepEqual(failed.outline, { items: [], counts: null, reason: "抽取失败：炸了" });
});

test("closeBrief --record：brief.lesson / outline / afterRead 按记录自己讲的那节取，next 是下一节，recordId 用原编号", async (t) => {
  const f = await makeVault({ cycle: true });
  t.after(() => rm(f.root, { recursive: true, force: true }));
  await writeFile(join(f.vault, "wiki", "shelf", "epp-book.md"), BOOK_WITH_PDF);
  const records = [
    "### 2026-11-10-01（收课：D1、D2）",
    "",
    "- 完成：D1、D2",
    "",
    "### 2026-11-16-01（下课：D3 · 小结待写）",
    "",
    "完成：D3",
    "",
    "- 课次：D3（Ch3 §3.3–3.4：多重量词）。14:05 点了学完了；小结和仍待验证由学根补写。",
    "",
  ].join("\n");
  const m = await stage(f, PAGE(records));
  const calls = [];
  const runPdftohtml = async (...args) => {
    calls.push(args);
    return OUTLINE_XML;
  };
  const b = await closeBrief(f.staging, { ...m, record: "2026-11-16-01" }, "2026-11-16", { runPdftohtml });
  assert.equal(b.lesson.id, "D3");
  assert.equal(b.lesson.done, true);
  assert.deepEqual(b.next, { id: "D4", date: "2026-11-18", content: "Ch3 §3.4：嵌套量词" });
  assert.equal(b.recordId, "2026-11-16-01");
  assert.deepEqual(b.records, { count: 2, archiveAfterThis: false });
  assert.deepEqual(b.record, {
    id: "2026-11-16-01",
    heading: "### 2026-11-16-01（下课：D3 · 小结待写）",
    done: true,
    unanswered: false,
    left: null,
  });
  assert.deepEqual(b.afterRead.sections, [
    { label: "§3.3", pages: "108–122" },
    { label: "§3.4", pages: "123–136" },
  ]);
  assert.equal(calls[0][1], 131, "讲课清单按 D3 的页取");
  const halfRecords = records.replace(
    "完成：D3\n\n- 课次：D3",
    "- 只学了一半：还没讲完 §5.2\n- 课次：D3",
  );
  const halfStage = await stage(f, PAGE(halfRecords));
  const halfBrief = await closeBrief(f.staging, { ...halfStage, record: "2026-11-16-01" }, "2026-11-16", { runPdftohtml });
  assert.equal(halfBrief.record.done, false);
  assert.equal(halfBrief.record.left, "还没讲完 §5.2");
  const archived = await stage(f, PAGE(records.replace(/### 2026-11-16-01[\s\S]*?\n\n## Relationships/, "## Relationships")), {
    "2026-11.md": `# 11 月\n\n### 2026-11-16-01（下课：D3 · 小结待写）\n\n完成：D3\n\n- 课次：D3（Ch3 §3.3–3.4：多重量词）。14:05 点了学完了；小结和仍待验证由学根补写。\n`,
  });
  const fromArchive = await closeBrief(f.staging, { ...archived, record: "2026-11-16-01" }, "2026-11-16", { runPdftohtml });
  assert.equal(fromArchive.lesson.id, "D3");
  assert.equal(fromArchive.recordId, "2026-11-16-01");
});

test("openBrief --lesson：点名那节作为 lesson，讲课清单与课后读候选按它取；已学过 done:true；不存在列出还没学的", async (t) => {
  const f = await makeOpenVault();
  t.after(() => rm(f.root, { recursive: true, force: true }));
  await writeFile(join(f.vault, "wiki", "shelf", "epp-book.md"), BOOK_WITH_PDF);
  const calls = [];
  const runPdftohtml = async (...args) => {
    calls.push(args);
    return OUTLINE_XML;
  };
  const named = await openBrief(f.vault, "epp", "2026-11-16", { lesson: "D4", runPdftohtml });
  assert.equal(named.lesson.id, "D4");
  assert.equal(named.lesson.done, false);
  assert.deepEqual(named.afterRead.sections, [{ label: "§3.4", pages: "123–136" }]);
  assert.equal(calls[0][1], 146, "讲课清单取 D4 那节的页（123 + 23）");
  assert.equal(calls[0][2], 159);

  await writeFile(
    join(f.vault, "wiki", "courses", "epp.md"),
    OPEN_PAGE("### 2026-11-09-01\n\n- 完成：D1\n\n"),
  );
  const learned = await openBrief(f.vault, "epp", "2026-11-16", { lesson: "D1" });
  assert.equal(learned.lesson.id, "D1");
  assert.equal(learned.lesson.done, true);
  await assert.rejects(
    () => openBrief(f.vault, "epp", "2026-11-16", { lesson: "D99" }),
    (error) => /D99/.test(error.message) && /D2/.test(error.message) && /D3/.test(error.message) && /D4/.test(error.message),
  );
});


test("openBrief：nextSession 只给 lessonToday 的 nextLesson，点名别的节或没有排期表的课照旧/清空", async (t) => {
  const f = await makeOpenVault();
  t.after(() => rm(f.root, { recursive: true, force: true }));
  const rows = (entries) =>
    [
      "<!-- xuegen:schedule:start rest=sun -->",
      "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
      "|---|---|---|---|---|",
      ...entries.map(([id, date], index) => `| ${id} | ${date}（周二） | 第 ${index + 1} 课 | — | — |`),
      "<!-- xuegen:schedule:end -->",
    ].join("\n");
  const write = async (page) => writeFile(join(f.vault, "wiki", "courses", "epp.md"), page);

  await write(OPEN_PAGE().replace(SCHEDULE, rows([["D6", "2026-12-10"], ["D8", "2026-12-15"]])));
  const namedD8 = await openBrief(f.vault, "epp", "2026-12-15", { lesson: "D8" });
  assert.equal(namedD8.lesson.id, "D8");
  assert.equal(namedD8.nextSession, "", "D6 先没学，写给 D6 的起点字不给 D8");
  const openedD6 = await openBrief(f.vault, "epp", "2026-12-15", { lesson: "D6" });
  assert.equal(openedD6.lesson.id, "D6");
  assert.equal(openedD6.nextSession, "[[reading/epp|Epp]] §1.2。");
  const defaultD8 = await openBrief(f.vault, "epp", "2026-12-15");
  assert.equal(defaultD8.lesson.id, "D8");
  assert.equal(defaultD8.nextSession, "");

  await write(
    OPEN_PAGE(
      "### 2026-12-14-01（收课：D7 · 前半）\n\n- 讲了 D7 的前半。\n\n",
    ).replace(SCHEDULE, rows([["D6", "2026-12-10"], ["D7", "2026-12-12"], ["D8", "2026-12-15"]])),
  );
  const partial = await openBrief(f.vault, "epp", "2026-12-15");
  assert.equal(partial.lesson.id, "D7");
  assert.equal(partial.nextSession, "[[reading/epp|Epp]] §1.2。", "讲了一半的 D7 是 nextLesson");

  await write(
    OPEN_PAGE(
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
    ).replace(SCHEDULE, rows([["D7", "2026-12-10"], ["D8", "2026-12-15"], ["D9", "2026-12-25"]])),
  );
  const d9 = await openBrief(f.vault, "epp", "2026-12-25");
  assert.equal(d9.lesson.id, "D9");
  assert.equal(d9.nextSession, "[[reading/epp|Epp]] §1.2。", "讲了一半的 D9 是 nextLesson，开场要补的事给 D9");
  const d8Named = await openBrief(f.vault, "epp", "2026-12-25", { lesson: "D8" });
  assert.equal(d8Named.lesson.id, "D8");
  assert.equal(d8Named.nextSession, "", "开 D8 时不带写给 D9 的补事");

  await write(OPEN_PAGE().replace(`## 计划表\n\n${SCHEDULE}\n\n`, ""));
  const noSchedule = await openBrief(f.vault, "epp", "2026-12-15");
  assert.equal(noSchedule.lesson, null);
  assert.equal(noSchedule.nextSession, "[[reading/epp|Epp]] §1.2。", "没有排期表的课照旧附");

  for (const [ids, nextId, otherId] of [
    [[["L2", "2026-12-10"], ["L3", "2026-12-15"]], "L2", "L3"],
    [[["第3讲", "2026-12-10"], ["第4讲", "2026-12-15"]], "第3讲", "第4讲"],
  ]) {
    await write(OPEN_PAGE().replace(SCHEDULE, rows(ids)));
    const yes = await openBrief(f.vault, "epp", "2026-12-15", { lesson: nextId });
    assert.equal(yes.nextSession, "[[reading/epp|Epp]] §1.2。");
    const no = await openBrief(f.vault, "epp", "2026-12-15", { lesson: otherId });
    assert.equal(no.nextSession, "");
  }
});
