#!/usr/bin/env node
// domain.mjs outline 的测试：node:test + node:assert，无第三方依赖。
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
const SCRIPT = join(HERE, "domain.mjs");

const SUBJECT = `# 离散数学

## Courses

- [[courses/discrete-math-epp|离散数学（Epp, 5th ed）]]
`;

const EMPTY_SUBJECT = `# 无课科目

## Overview

没有 Courses 一节。
`;

const COURSE = `# 离散数学（Epp, 5th ed）

原书见 [[shelf/epp|Epp]]。

## 计划表

<!-- xuegen:schedule:start rest=sun days=mon,wed reviews=anki end=2026-12-31 -->
| 天 | 日期 | 内容 | 材料 | 完成条件 |
| --- | --- | --- | --- | --- |
| D1 | 2026-11-16 | 谓词、量词 | Ch3 §3.1 | 完成 |
| D2 | 2026-11-18 | 量词否定 | Ch3 §3.2 | 完成 |
| D3 | 2026-11-20 | 空真 | Ch3 §3.2 | 完成 |
<!-- xuegen:schedule:end -->

## Learning Record
`;

const BOOK = `---
kind: book
slot: planned
status: reading
title: "离散数学（Epp, 5th ed）"
short: "Epp"
started: 2026-11-16
position: 0
source: "[[knowledge/sources/epp-source|Epp]]"
---

# 离散数学（Epp, 5th ed）

## 分段

1. Ch3 §3.1–3.2 pp.108–130

## 目录

- Ch3 量化命题逻辑 · pp.108–159
  - §3.1 谓词与量词 · pp.108–121
  - §3.2 量化命题的否定 · pp.122–130
`;

const CONCEPTS = {
  "010-quantifier-order.md": `---
sources: ["[[knowledge/sources/epp-source]] §3.3 pp.131–139"]
---

# 多重量词与量词顺序

定义。
`,
  "020-empty.md": `---
sources: []
---

# 空来源

定义。
`,
};

async function freshVault() {
  const vault = await mkdtemp(join(tmpdir(), "domain-outline-"));
  const put = async (rel, text) => {
    const file = join(vault, rel);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text, "utf8");
  };
  await put("wiki/subjects/discrete-math.md", SUBJECT);
  await put("wiki/subjects/empty.md", EMPTY_SUBJECT);
  await put("wiki/courses/discrete-math-epp.md", COURSE);
  await put("wiki/shelf/epp.md", BOOK);
  for (const [name, text] of Object.entries(CONCEPTS)) {
    await put(`wiki/knowledge/concepts/discrete-math/${name}`, text);
  }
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

test("outline：科目 → 课程 → 课次 + 书页概览 + 概念页码", () =>
  withVault(async (vault) => {
    const result = await run(["outline", vault, "discrete-math", "--today", "2026-11-16", "--json"]);

    assert.deepEqual(result.subject, { id: "discrete-math", title: "离散数学" });
    assert.equal(result.courses.length, 1);
    const course = result.courses[0];
    assert.equal(course.slug, "discrete-math-epp");
    assert.equal(course.title, "离散数学（Epp, 5th ed）");
    assert.equal(course.book, "epp");
    assert.equal(course.lessons.length, 3);
    assert.deepEqual(course.lessons[0], {
      id: "D1",
      date: "2026-11-16",
      plannedDate: "2026-11-16",
      done: false,
      partial: false,
      content: "谓词、量词",
    });
    assert.deepEqual(
      course.lessons.map((lesson) => lesson.content),
      ["谓词、量词", "量词否定", "空真"],
    );
    assert.deepEqual(course.overview.toc, [
      {
        label: "Ch3",
        title: "量化命题逻辑",
        from: 108,
        to: 159,
        sections: [
          { label: "§3.1", title: "谓词与量词", from: 108, to: 121 },
          { label: "§3.2", title: "量化命题的否定", from: 122, to: 130 },
        ],
      },
    ]);

    assert.equal(result.concepts.length, 2);
    const [withPages, withoutPages] = result.concepts;
    assert.equal(withPages.title, "多重量词与量词顺序");
    assert.deepEqual(withPages.refs, [{ book: "epp", from: 131, to: 139 }]);
    assert.deepEqual(withPages.sources, ["[[knowledge/sources/epp-source]] §3.3 pp.131–139"]);
    assert.equal(withPages.noPages, false);
    assert.equal(withoutPages.title, "空来源");
    assert.deepEqual(withoutPages.refs, []);
    assert.equal(withoutPages.noPages, true);
  }));

function courseWithGaps(lines) {
  return COURSE.replace(
    "## Learning Record",
    ["### 明确缺口", "", ...lines, "", "## Learning Record"].join("\n"),
  );
}

test("outline：课程页「明确缺口」的 `- 不学：` 行 → skips", () =>
  withVault(async (vault) => {
    await writeFile(
      join(vault, "wiki/courses/discrete-math-epp.md"),
      courseWithGaps([
        "- 不学：Ch12（先不学）",
        "- 不学：§9.8–9.9",
        "- 不排：无。Ch12 用户说先不学。",
      ]),
      "utf8",
    );
    const result = await run(["outline", vault, "discrete-math", "--today", "2026-11-16", "--json"]);
    assert.deepEqual(result.courses[0].skips, [
      { title: "Ch12", chapters: [12], sections: [], reason: "先不学" },
      { title: "§9.8–9.9", chapters: [], sections: ["9.8", "9.9"], reason: "" },
    ]);
  }));

test("outline：没有 `### 明确缺口` 或没有 `- 不学：` 行 → skips []", () =>
  withVault(async (vault) => {
    const withoutGaps = await run([
      "outline",
      vault,
      "discrete-math",
      "--today",
      "2026-11-16",
      "--json",
    ]);
    assert.deepEqual(withoutGaps.courses[0].skips, []);
    await writeFile(
      join(vault, "wiki/courses/discrete-math-epp.md"),
      courseWithGaps(["- 不排：无。", "- Ch12 先不学"]),
      "utf8",
    );
    const withoutSkipLines = await run([
      "outline",
      vault,
      "discrete-math",
      "--today",
      "2026-11-16",
      "--json",
    ]);
    assert.deepEqual(withoutSkipLines.courses[0].skips, []);
  }));

test("outline：书页 `## 不读` 不进 skips（只认课程页「明确缺口」）", () =>
  withVault(async (vault) => {
    await writeFile(
      join(vault, "wiki/shelf/epp.md"),
      BOOK.replace(
        "## 目录",
        ["## 不读", "", "Ch9 §9.8–9.9 pp.400–420（后续周期 C6 概率论）", "", "## 目录"].join("\n"),
      ),
      "utf8",
    );
    const result = await run(["outline", vault, "discrete-math", "--today", "2026-11-16", "--json"]);
    assert.deepEqual(result.courses[0].skips, []);
    assert.equal("skips" in result.courses[0].overview, false);
  }));

test("outline：讲了一半的课次带 partial（只看学习记录标题里写的那节，勾选不算）", () =>
  withVault(async (vault) => {
    const text = COURSE.replace(
      "## Learning Record",
      [
        "## This Week",
        "",
        "- [x] 讲 D3（没讲完）",
        "",
        "## Learning Record",
        "### 2026-11-18-01（收课：D2）",
        "",
        "- 讲了半节，还差一个例子。",
        "",
      ].join("\n"),
    );
    await writeFile(join(vault, "wiki/courses/discrete-math-epp.md"), text, "utf8");
    const result = await run(["outline", vault, "discrete-math", "--today", "2026-11-16", "--json"]);
    assert.deepEqual(
      result.courses[0].lessons.map((lesson) => [lesson.id, lesson.partial]),
      [
        ["D1", false],
        ["D2", true],
        ["D3", false],
      ],
    );

    const closed = text.replace("- 讲了半节，还差一个例子。", "- 讲了半节。\n- 完成：D2");
    await writeFile(join(vault, "wiki/courses/discrete-math-epp.md"), closed, "utf8");
    const after = await run(["outline", vault, "discrete-math", "--today", "2026-11-16", "--json"]);
    assert.deepEqual(
      after.courses[0].lessons.map((lesson) => lesson.partial),
      [false, false, false],
    );
  }));

test("outline：D8 没讲过是普通课次，D9 讲了一半、正文提到 D8 不算 D8", () =>
  withVault(async (vault) => {
    const schedule = [
      "<!-- xuegen:schedule:start rest=sun days=mon,wed reviews=anki end=2026-12-31 -->",
      "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
      "| --- | --- | --- | --- | --- |",
      "| D8 | 2026-12-14 | 第八课 | Ch3 §3.1 | 完成 |",
      "| D9 | 2026-12-16 | 第九课 | Ch3 §3.2 | 完成 |",
      "<!-- xuegen:schedule:end -->",
    ].join("\n");
    const text = COURSE
      .replace(/<!-- xuegen:schedule:start[\s\S]*?<!-- xuegen:schedule:end -->/, schedule)
      .replace(
        "## Learning Record",
        [
          "## Learning Record",
          "### 2026-12-16-01（收课：D9）",
          "",
          "- 讲了 4/11 张卡，下一次先补 D8。",
          "",
        ].join("\n"),
      );
    await writeFile(join(vault, "wiki/courses/discrete-math-epp.md"), text, "utf8");
    const result = await run(["outline", vault, "discrete-math", "--today", "2026-12-16", "--json"]);
    assert.deepEqual(
      result.courses[0].lessons.map((lesson) => [lesson.id, lesson.partial]),
      [
        ["D8", false],
        ["D9", true],
      ],
    );
  }));

test("outline：没有 ## Courses → courses []", () =>
  withVault(async (vault) => {
    const result = await run(["outline", vault, "empty", "--today", "2026-11-16", "--json"]);
    assert.deepEqual(result.courses, []);
  }));

test("outline：未知科目退出码非 0 并在 stderr 说明", () =>
  withVault(async (vault) => {
    await assert.rejects(
      exec(process.execPath, [SCRIPT, "outline", vault, "missing", "--json"]),
      (error) => {
        assert.notEqual(error.code, 0);
        assert.match(error.stderr, /没有这个科目/);
        return true;
      },
    );
  }));
