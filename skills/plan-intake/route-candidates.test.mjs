#!/usr/bin/env node
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { subjectCandidates } from "./route-candidates.mjs";

const TMP = [];
after(async () => {
  for (const dir of TMP.splice(0)) await rm(dir, { recursive: true, force: true });
});

async function makeVault() {
  const dir = await mkdtemp(join(tmpdir(), "route-candidates-test-"));
  TMP.push(dir);
  return dir;
}

const SUBJECT = "# 数据结构与算法\n";

const SHELF = `---
kind: book
title: "算法（第 4 版）"
subject: data-structures-algorithms
file: raw/library/data-structures-algorithms/A.pdf
---

# 算法（第 4 版）

## 目录

- Ch1 基础 · pp.1–120
  - §1.1 入门 · pp.1–60
  - §1.2 进阶 · pp.61–120
- Ch2 排序 · pp.121–240
  - §2.1 冒泡 · pp.121–180
  - §2.2 快排 · pp.181–240
`;

async function writeSubject(vault, slug, title) {
  await mkdir(join(vault, "wiki", "subjects"), { recursive: true });
  await writeFile(join(vault, "wiki", "subjects", `${slug}.md`), `# ${title}\n`, "utf8");
}

async function writeShelf(vault, slug, text) {
  await mkdir(join(vault, "wiki", "shelf"), { recursive: true });
  await writeFile(join(vault, "wiki", "shelf", `${slug}.md`), text, "utf8");
}

async function writeLibrary(vault, subjectId, name, text = "") {
  await mkdir(join(vault, "raw", "library", subjectId), { recursive: true });
  await writeFile(join(vault, "raw", "library", subjectId, name), text, "utf8");
}

test("subjectCandidates：书房按 frontmatter 认书、库里 PDF 跳过书房 file 指的、txt 不算", async () => {
  const vault = await makeVault();
  await writeSubject(vault, "data-structures-algorithms", "数据结构与算法");
  await writeShelf(vault, "algo", SHELF);
  await writeLibrary(vault, "data-structures-algorithms", "A.pdf");
  await writeLibrary(vault, "data-structures-algorithms", "B (z-library.sk).pdf");
  await writeLibrary(vault, "data-structures-algorithms", "c.txt");

  const found = await subjectCandidates(vault, "数据结构与算法");
  assert.equal(found.subject, "数据结构与算法");
  assert.equal(found.id, "data-structures-algorithms");
  assert.equal(found.reason, null);
  assert.deepEqual(found.items, [
    {
      title: "算法（第 4 版）",
      shelf: "algo",
      ref: null,
      registered: true,
      hasToc: true,
      lessons: 4,
    },
    {
      title: "B",
      shelf: null,
      ref: "raw/library/data-structures-algorithms/B (z-library.sk).pdf",
      registered: false,
      hasToc: false,
      lessons: null,
    },
  ]);
});

test("subjectCandidates：书房页没有 ## 目录 → hasToc false、lessons null", async () => {
  const vault = await makeVault();
  await writeSubject(vault, "data-structures-algorithms", "数据结构与算法");
  await writeShelf(vault, "algo", SHELF.split("## 目录")[0]);

  const found = await subjectCandidates(vault, "数据结构与算法");
  assert.equal(found.items.length, 1);
  assert.equal(found.items[0].hasToc, false);
  assert.equal(found.items[0].lessons, null);
  assert.equal(found.reason, null);
});

test("subjectCandidates：找不到科目页 → 还没有科目页", async () => {
  const vault = await makeVault();
  await writeSubject(vault, "data-structures-algorithms", "数据结构与算法");

  const found = await subjectCandidates(vault, "线性代数");
  assert.deepEqual(found, {
    subject: "线性代数",
    id: null,
    items: [],
    reason: "还没有科目页",
  });
});

test("subjectCandidates：有科目页但库里和书房都没有 → 对应 reason", async () => {
  const vault = await makeVault();
  await writeSubject(vault, "mathematical-analysis", "数学分析");

  const found = await subjectCandidates(vault, "数学分析");
  assert.equal(found.id, "mathematical-analysis");
  assert.deepEqual(found.items, []);
  assert.equal(found.reason, "库里和书房都没有这门的资料");
});
