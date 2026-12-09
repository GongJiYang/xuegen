#!/usr/bin/env node
// lectures.mjs list 的测试：node:test + node:assert，无第三方依赖。
// 在 os.tmpdir() 下建临时库夹具，不触碰真实库。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "lectures.mjs");

const SUBJECT = `# 离散数学

## Courses

- [[courses/discrete-math-epp|离散数学（Epp, 5th ed）]]
- [[courses/programming-paradigms|编程范式]]
`;

const COURSE = `# 离散数学（Epp, 5th ed）

## Relationships

- 科目：[[subjects/discrete-math]]

## 计划表

<!-- xuegen:schedule:start rest=sun days=mon,wed reviews=anki end=2026-12-31 -->
| 天 | 日期 | 内容 | 材料 | 完成条件 |
| --- | --- | --- | --- | --- |
| D1 | 2026-11-16 | 谓词、量词 | Ch3 §3.1 | 完成 |
| D5 | 2026-12-09 | 逻辑等价 | Ch3 §3.2 | 完成 |
| D6 | 2026-12-09 | 量词否定 | Ch3 §3.2 | 完成 |
<!-- xuegen:schedule:end -->

## Learning Record

### 2026-12-09-01

- 完成：D5、D6
- 证据：能列出等价律。

### 2026-12-10-01

- 完成：D6
- 证据：能写出量词否定。
`;

const OTHER_COURSE = `# 编程范式

## Relationships

- 科目：[[subjects/programming-paradigms]]

## Learning Record
`;

const RAW_OLD = `---
kind: lecture-raw
course: discrete-math-epp
date: 2026-12-08
session: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
---

# 离散数学 · 2026-12-08 上课原文
`;

const RAW_NEW = `---
kind: lecture-raw
course: discrete-math-epp
date: 2026-12-09
session: 0123456789abcdef0123456789abcdef
---

# 离散数学 · 2026-12-09 上课原文
`;

const NOTES = `---
kind: lecture-notes
title: 逻辑等价与量词
date: 2026-12-09
sources: ["2026-12-09-01234567.md", "2026-12-08-aaaaaaaa.md"]
---

# 逻辑等价与量词
`;

const NOTES_NO_SOURCES = `---
kind: lecture-notes
title: 旧讲义
date: 2026-12-08
---

# 旧讲义
`;

async function freshVault() {
  const vault = await mkdtemp(join(tmpdir(), "course-lectures-"));
  const put = async (rel, text) => {
    const file = join(vault, rel);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text, "utf8");
  };
  await put("wiki/subjects/discrete-math.md", SUBJECT);
  await put("wiki/courses/discrete-math-epp.md", COURSE);
  await put("wiki/courses/programming-paradigms.md", OTHER_COURSE);
  await put("wiki/courses/discrete-math-epp/lectures/raw/2026-12-08-aaaaaaaa.md", RAW_OLD);
  await put("wiki/courses/discrete-math-epp/lectures/raw/2026-12-09-01234567.md", RAW_NEW);
  await put("wiki/courses/discrete-math-epp/lectures/2026-12-09-equivalence.md", NOTES);
  await put("wiki/courses/discrete-math-epp/lectures/2026-12-08-old.md", NOTES_NO_SOURCES);
  return vault;
}

async function run(args) {
  const { stdout } = await exec(process.execPath, [SCRIPT, ...args]);
  return JSON.parse(stdout);
}

async function withVault(fn) {
  const vault = await freshVault();
  try {
    await fn(vault);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
}

test("list：只列属于这个科目的课，标题取课程页第一个 # 行", () =>
  withVault(async (vault) => {
    const result = await run(["list", vault, "discrete-math", "--json"]);
    assert.equal(result.subject, "discrete-math");
    assert.equal(result.courses.length, 1);
    assert.equal(result.courses[0].slug, "discrete-math-epp");
    assert.equal(result.courses[0].title, "离散数学（Epp, 5th ed）");
  }));

test("list：原文按日期倒序，读 frontmatter 的 date/session", () =>
  withVault(async (vault) => {
    const result = await run(["list", vault, "discrete-math", "--json"]);
    const raw = result.courses[0].raw;
    assert.deepEqual(
      raw.map((item) => item.path),
      [
        "wiki/courses/discrete-math-epp/lectures/raw/2026-12-09-01234567.md",
        "wiki/courses/discrete-math-epp/lectures/raw/2026-12-08-aaaaaaaa.md",
      ],
    );
    assert.equal(raw[0].date, "2026-12-09");
    assert.equal(raw[0].session, "0123456789abcdef0123456789abcdef");
  }));

test("list：同日学习记录配上课次，topic 取第一个课次在排期表里的内容", () =>
  withVault(async (vault) => {
    const result = await run(["list", vault, "discrete-math", "--json"]);
    const raw = result.courses[0].raw;
    assert.deepEqual(raw[0].lessons, ["D5", "D6"]);
    assert.equal(raw[0].topic, "逻辑等价");
    // 12-08 那天没有学习记录 → lessons []、topic null
    assert.deepEqual(raw[1].lessons, []);
    assert.equal(raw[1].topic, null);
  }));

test("list：notes 读 frontmatter 的 title/date/sources，缺 sources 记 []，按日期倒序", () =>
  withVault(async (vault) => {
    const result = await run(["list", vault, "discrete-math", "--json"]);
    const notes = result.courses[0].notes;
    assert.deepEqual(
      notes.map((item) => item.path),
      [
        "wiki/courses/discrete-math-epp/lectures/2026-12-09-equivalence.md",
        "wiki/courses/discrete-math-epp/lectures/2026-12-08-old.md",
      ],
    );
    assert.equal(notes[0].title, "逻辑等价与量词");
    assert.equal(notes[0].date, "2026-12-09");
    assert.deepEqual(notes[0].sources, ["2026-12-09-01234567.md", "2026-12-08-aaaaaaaa.md"]);
    assert.deepEqual(notes[1].sources, []);
  }));

test("list：记录也在 records 归档里时照样配上当天课次", () =>
  withVault(async (vault) => {
    const course = `# 离散数学（Epp, 5th ed）

## Relationships

- 科目：[[subjects/discrete-math]]

## 计划表

<!-- xuegen:schedule:start rest=sun days=mon,wed reviews=anki end=2026-12-31 -->
| 天 | 日期 | 内容 | 材料 | 完成条件 |
| --- | --- | --- | --- | --- |
| D5 | 2026-12-09 | 逻辑等价 | Ch3 §3.2 | 完成 |
<!-- xuegen:schedule:end -->

## Learning Record
`;
    await writeFile(join(vault, "wiki/courses/discrete-math-epp.md"), course, "utf8");
    const archived = `### 2026-12-09-01

- 完成：D5
- 证据：归档里的记录。
`;
    const file = join(vault, "wiki/courses/discrete-math-epp/records/2026-12.md");
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, archived, "utf8");
    const result = await run(["list", vault, "discrete-math", "--json"]);
    const raw = result.courses[0].raw;
    const newest = raw.find((item) => item.date === "2026-12-09");
    assert.deepEqual(newest.lessons, ["D5"]);
    assert.equal(newest.topic, "逻辑等价");
  }));

test("list：没有 lectures 目录 → raw/notes 都是空数组", () =>
  withVault(async (vault) => {
    const result = await run(["list", vault, "programming-paradigms", "--json"]);
    assert.equal(result.courses.length, 1);
    assert.deepEqual(result.courses[0].raw, []);
    assert.deepEqual(result.courses[0].notes, []);
  }));

test("list：没有这个科目 → courses 空数组", () =>
  withVault(async (vault) => {
    const result = await run(["list", vault, "missing", "--json"]);
    assert.equal(result.subject, "missing");
    assert.deepEqual(result.courses, []);
  }));
