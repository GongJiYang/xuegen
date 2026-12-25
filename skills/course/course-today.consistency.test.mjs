#!/usr/bin/env node
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { parseDays, parseRest, renderTable } from "./course-schedule.mjs";
import { openBrief } from "./close/brief.mjs";
import { endStaged } from "./close/end.mjs";

const exec = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const CYCLE_SCRIPT = join(ROOT, "skills", "cycle-plan", "cycle.mjs");
const DOMAIN_SCRIPT = join(ROOT, "skills", "domain", "domain.mjs");
const SUN = parseRest("sun");
const MW = parseDays("mon,wed", SUN);
const TODAY = "2026-11-25";

const ROWS = [
  { id: "D1", date: "2026-11-09", kind: "new", content: "Ch1 起点", material: "书 Ch1", doneWhen: "复述" },
  { id: "D2", date: "2026-11-11", kind: "new", content: "Ch2 推进", material: "书 Ch2", doneWhen: "复述" },
  { id: "D3", date: "2026-11-16", kind: "new", content: "Ch3 展开", material: "书 Ch3", doneWhen: "复述" },
  { id: "D4", date: "2026-11-18", kind: "new", content: "Ch4 收束", material: "书 Ch4", doneWhen: "复述" },
  { id: "D5", date: "2026-11-23", kind: "new", content: "Ch5 惰性求值", material: "书 Ch5", doneWhen: "复述" },
  { id: "D6", date: "2026-11-25", kind: "new", content: "Ch6 声明式并发", material: "书 Ch6", doneWhen: "复述" },
];

const COURSE = `<!-- xuegen:course-state -->
# 测试课（范式）

## 计划表

${renderTable(ROWS, SUN, MW, "anki")}

## Learning Record

### 2026-11-18-01（收课：D4）

- 完成：D1、D2、D3、D4

## Relationships

- [[subjects/x|离散]]
- [[shelf/epp|书页]]
`;

const CYCLE = `---
cycle: C1
start: 2026-11-06
end: 2026-12-24
---

# C1 · 测试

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

const BOOK = `---
kind: book
---

# Epp 书

## 目录

- Ch5 惰性求值 · pp.61–80
- Ch6 声明式并发 · pp.81–96
`;

async function makeFixture() {
  const root = await mkdtemp(join(tmpdir(), "course-today-consistency-"));
  const vault = join(root, "vault");
  const staging = join(root, ".close", "epp-20261125-090000");
  const put = async (rel, text) => {
    const file = join(vault, rel);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  };
  await put("wiki/cycles/c1.md", CYCLE);
  await put("wiki/subjects/x.md", "# 离散\n\n## Courses\n\n- [[courses/epp|离散]]\n");
  await put("wiki/courses/epp.md", COURSE);
  await put("wiki/shelf/epp.md", BOOK);
  const staged = join(staging, "wiki", "courses", "epp.md");
  await mkdir(dirname(staged), { recursive: true });
  await writeFile(staged, COURSE);
  await writeFile(
    join(staging, "manifest.json"),
    JSON.stringify({ version: 1, kind: "close", vault, slug: "epp", subject: "x", book: "epp", base: {} }),
  );
  return { root, vault, staging };
}

test("四处同口径：默认开哪节只有一处规则，今天排的 D6 优先于逾期没学的 D5", async () => {
  const f = await makeFixture();
  try {
    const brief = await openBrief(f.vault, "epp", TODAY);
    const ended = endStaged(f.staging, TODAY, "21:30");
    const day = JSON.parse(
      (await exec(process.execPath, [CYCLE_SCRIPT, "day", f.vault, "--date", TODAY, "--today", TODAY, "--json"])).stdout,
    );
    const structure = JSON.parse(
      (await exec(process.execPath, [DOMAIN_SCRIPT, "structure", f.vault, "x", "--today", TODAY, "--json"])).stdout,
    );

    assert.equal(brief.lesson.id, "D6");
    assert.equal(brief.lesson.date, "2026-11-25");
    assert.equal(brief.next, null);
    assert.deepEqual(brief.plannedToday.map((item) => item.id), ["D6"]);

    assert.equal(ended.lesson.id, "D6");
    assert.deepEqual(ended.next, { id: "D5", date: "2026-11-23" }, "下课后重新算的默认那节是还没学的 D5");

    assert.deepEqual(
      day.lessons.map((item) => [item.course, item.id, item.done]),
      [["epp", "D6", false]],
    );
    assert.deepEqual(
      day.overdue.map((item) => [item.course, item.id, item.date]),
      [["epp", "D5", "2026-11-23"]],
    );
    assert.equal([...day.lessons, ...day.overdue].find((item) => item.id === "D5").date, "2026-11-23");

    assert.equal(structure.today.lesson, "D6");
    assert.equal(structure.today.date, "2026-11-25");
    assert.equal(structure.today.content, "Ch6 声明式并发");
    assert.equal(structure.today.done, false);
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});

test("四处同口径：当天这节收课后，四处都不再把它当「今天这节」，今天排过的用 plannedToday", async () => {
  const f = await makeFixture();
  const day = "2026-11-23";
  try {
    await writeFile(
      join(f.vault, "wiki", "courses", "epp.md"),
      `${COURSE.replace("- 完成：D1、D2、D3、D4", "- 完成：D1、D2、D3、D4、D5")}\n### 2026-11-23-01（收课：D5）\n\n- 完成：D5\n`,
    );
    const brief = await openBrief(f.vault, "epp", day);
    const cycleDay = JSON.parse(
      (await exec(process.execPath, [CYCLE_SCRIPT, "day", f.vault, "--date", day, "--today", day, "--json"])).stdout,
    );
    const structure = JSON.parse(
      (await exec(process.execPath, [DOMAIN_SCRIPT, "structure", f.vault, "x", "--today", day, "--json"])).stdout,
    );

    assert.equal(brief.lesson.id, "D6", "今天的 D5 已学完，lesson 给下一节");
    assert.equal(brief.lesson.date, "2026-11-25");
    assert.deepEqual(brief.plannedToday.map((item) => [item.id, item.done]), [["D5", true]]);
    assert.deepEqual(cycleDay.lessons.map((item) => [item.id, item.done]), [["D5", true]]);
    assert.equal(structure.today.lesson, "D6");
    assert.equal(structure.today.date, "2026-11-25");
    assert.equal(structure.today.done, false);
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});
