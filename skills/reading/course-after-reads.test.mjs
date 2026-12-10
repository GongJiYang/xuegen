#!/usr/bin/env node
// course-after-reads.mjs 的测试：node:test + node:assert，无第三方依赖。
// 每个测试在 os.tmpdir() 下建临时 Wiki，不触碰真实库。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bookAfterReads, courseAfterReads } from "./course-after-reads.mjs";

async function makeVault() {
  const dir = await mkdtemp(join(tmpdir(), "course-after-reads-test-"));
  await mkdir(join(dir, "wiki"), { recursive: true });
  return dir;
}

async function writeCourse(vault, slug, text) {
  const dir = join(vault, "wiki", "courses");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${slug}.md`), `${text}\n`, "utf8");
}

test("courseAfterReads：两门课各几行（含已勾），带课程 H1 与链着的书；按课程、序号排", async () => {
  const vault = await makeVault();
  await writeCourse(
    vault,
    "mono",
    [
      "# 单子",
      "",
      "原书见 [[shelf/epp|Epp]]。",
      "",
      "## 课后读",
      "",
      "- [ ] §1.1–1.4 · pp.1–5、7–12 · mono · 2026-11-10",
      "- [x] §0 · pp.1–2 · mono · 2026-11-09 · 读于 2026-11-11",
      "",
    ].join("\n"),
  );
  await writeCourse(
    vault,
    "discrete",
    [
      "# 离散数学",
      "",
      "不链书。",
      "",
      "## 课后读",
      "",
      "- [ ] §2.1 · pp.20–22 · discrete · 2026-11-12",
      "",
    ].join("\n"),
  );

  const rows = await courseAfterReads(vault);
  assert.deepEqual(rows, [
    {
      course: "discrete",
      title: "离散数学",
      book: null,
      entry: {
        index: 1,
        label: "§2.1",
        pages: "20–22",
        course: "discrete",
        date: "2026-11-12",
        done: false,
        readOn: null,
      },
    },
    {
      course: "mono",
      title: "单子",
      book: "epp",
      entry: {
        index: 1,
        label: "§1.1–1.4",
        pages: "1–5、7–12",
        course: "mono",
        date: "2026-11-10",
        done: false,
        readOn: null,
      },
    },
    {
      course: "mono",
      title: "单子",
      book: "epp",
      entry: {
        index: 2,
        label: "§0",
        pages: "1–2",
        course: "mono",
        date: "2026-11-09",
        done: true,
        readOn: "2026-11-11",
      },
    },
  ]);
  await rm(vault, { recursive: true, force: true });
});

test("bookAfterReads：只取链着这本书的行，形状同 parseAfterReads 的元素", async () => {
  const vault = await makeVault();
  await writeCourse(
    vault,
    "mono",
    ["原书见 [[shelf/epp|Epp]]。", "", "## 课后读", "", "- [ ] §1.1 · pp.1–5 · mono · 2026-11-10", ""].join(
      "\n",
    ),
  );
  await writeCourse(
    vault,
    "other",
    ["原书见 [[shelf/ctm|CTM]]。", "", "## 课后读", "", "- [ ] §3.1 · pp.30–31 · other · 2026-11-12", ""].join(
      "\n",
    ),
  );

  assert.deepEqual(await bookAfterReads(vault, "epp"), [
    {
      index: 1,
      label: "§1.1",
      pages: "1–5",
      course: "mono",
      date: "2026-11-10",
      done: false,
      readOn: null,
    },
  ]);
  assert.deepEqual(await bookAfterReads(vault, "no-such-book"), []);
  await rm(vault, { recursive: true, force: true });
});

test("没有 courses 目录：两个函数都返回 []", async () => {
  const vault = await makeVault();
  assert.deepEqual(await courseAfterReads(vault), []);
  assert.deepEqual(await bookAfterReads(vault, "epp"), []);
  await rm(vault, { recursive: true, force: true });
});

test("课程页没有 `## 课后读`：不出行；没有 H1 时 title 用 slug；`.md` 以外与 . 开头的文件跳过", async () => {
  const vault = await makeVault();
  await writeCourse(vault, "plain", ["## 计划表", "", "| 天 |", ""].join("\n"));
  await writeCourse(
    vault,
    "untitled",
    ["## 课后读", "", "- [ ] §1 · pp.1–5 · untitled · 2026-11-10", ""].join("\n"),
  );
  const dir = join(vault, "wiki", "courses");
  await writeFile(join(dir, "notes.txt"), "- [ ] §1 · pp.1–5 · notes · 2026-11-10\n", "utf8");
  await writeFile(
    join(dir, ".hidden.md"),
    "# hidden\n\n## 课后读\n\n- [ ] §1 · pp.1–5 · hidden · 2026-11-10\n",
    "utf8",
  );

  const rows = await courseAfterReads(vault);
  assert.deepEqual(
    rows.map((row) => [row.course, row.title, row.entry.label]),
    [["untitled", "untitled", "§1"]],
  );
  assert.deepEqual(await bookAfterReads(vault, "epp"), []);
  await rm(vault, { recursive: true, force: true });
});
