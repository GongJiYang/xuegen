#!/usr/bin/env node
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

- [[courses/plain|无书课]]
- [[courses/discrete-math-epp|离散数学（Epp, 5th ed）]]
`;

const PLAIN_COURSE = `# 无书课

## 计划表

<!-- xuegen:schedule:start rest=sun days=mon,wed reviews=anki end=2026-12-31 -->
| 天 | 日期 | 内容 | 材料 | 完成条件 |
| --- | --- | --- | --- | --- |
| P1 | 2026-11-16 | 无书的一节 | 无 | 完成 |
<!-- xuegen:schedule:end -->

## Learning Record
`;

function courseText(done = [], rows = null) {
  const schedule = rows ?? [
    "| D1 | 2026-11-16 | Ch4 §4.5–4.6：分情况证明、反证与逆否 | Ch4 §4.5–4.6 | 完成 |",
    "| D2 | 2026-11-18 | Ch5 §5.1–5.2：数列、归纳法、递归 | Ch5 §5.1–5.2 | 完成 |",
  ];
  return [
    "# 离散数学（Epp, 5th ed）",
    "",
    "原书见 [[shelf/epp|Epp]]。",
    "",
    "## 计划表",
    "",
    "<!-- xuegen:schedule:start rest=sun days=mon,wed reviews=anki end=2026-12-31 -->",
    "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
    "| --- | --- | --- | --- | --- |",
    ...schedule,
    "<!-- xuegen:schedule:end -->",
    "",
    "## Learning Record",
    "",
    "### 2026-11-16-01（收课：D0 · 分情况证明与逆否）",
    "",
    "- 课次：D0（上一门课的最后一节）。",
    ...done.map((id) => `- 完成：${id}`),
    "- 存库：[[knowledge/concepts/discrete-math/010-case-proof|分情况证明]]、[[knowledge/concepts/discrete-math/020-contrapositive|反证与逆否]]",
    "",
    "- 未验证：分情况证明还不熟；逆否的方向仍写反；判真假前先清点定义域",
    "- 未验证：逆否再练；逆否的逆命题；逆否的否命题；逆否的方向",
    "",
  ].join("\n");
}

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

1. Ch4 §4.5–4.6 pp.1–20
2. Ch5 §5.1–5.2 pp.41–60

## 目录

- Ch4 Elementary Number Theory · pp.1–40
  - §4.5 Division into Cases · pp.1–10
  - §4.6 Indirect Argument · pp.11–20
- Ch5 Sequences and Induction · pp.41–80
  - §5.1 Sequences · pp.41–50
  - §5.2 Mathematical Induction · pp.51–60
`;

const CONCEPTS = {
  "010-case-proof.md": `---
sources: ["[[knowledge/sources/epp-source]] Ch4 §4.5 pp.1–10"]
---

# 分情况证明

## Definition

按商余定理把整数分成几种情况，每种各证一遍。

## How It Works

- 情况要盖全，且两两不重。
`,
  "020-contrapositive.md": `---
sources: ["[[knowledge/sources/epp-source]] Ch4 §4.6 pp.11–20"]
chapter: 证明方法
section: 反证与逆否
---

# 反证与逆否

## Definition

本页讲**逆否**（contrapositive）：把条件和结论都否定并交换位置得到的命题。

## Related Concepts

- [[knowledge/concepts/discrete-math/010-case-proof|分情况证明]]
- [[knowledge/concepts/discrete-math/010-case-proof|分情况证明（重复）]]
- [[knowledge/concepts/other-subject/900-x|跨科的概念]]
- [[knowledge/concepts/discrete-math/020-contrapositive|自己]]
`,
  "030-induction.md": `---
sources: ["[[knowledge/sources/epp-source]] Ch5 §5.2 pp.51–60"]
---

# 归纳法

## Definition

归纳步里假定的那条命题叫**归纳假设**（inductive hypothesis）。
`,
};

const FLASHCARDS = `# 反证与逆否 闪卡（3张）

## 定义类

START
Basic
逆否命题怎么来的？
Back: 条件和结论都否定，再交换位置。
END

START
Basic
反证法第一步做什么？
Back: 假定结论不成立。
END

START
Basic
逆否和逆否命题的区别？
Back: 逆否是一个命题，逆否命题是它的写法。
END
`;

async function freshVault(done = [], rows = null) {
  const vault = await mkdtemp(join(tmpdir(), "domain-structure-"));
  const put = async (rel, text) => {
    const file = join(vault, rel);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text, "utf8");
  };
  await put("wiki/subjects/discrete-math.md", SUBJECT);
  await put("wiki/courses/plain.md", PLAIN_COURSE);
  await put("wiki/courses/discrete-math-epp.md", courseText(done, rows));
  await put("wiki/shelf/epp.md", BOOK);
  for (const [name, text] of Object.entries(CONCEPTS)) {
    await put(`wiki/knowledge/concepts/discrete-math/${name}`, text);
  }
  await put("wiki/knowledge/concepts/other-subject/900-x.md", "# 跨科的概念\n\n定义。\n");
  await put("wiki/knowledge/flashcards/discrete-math/020-contrapositive.md", FLASHCARDS);
  return vault;
}

async function run(args) {
  const { stdout } = await exec(process.execPath, [SCRIPT, ...args]);
  return JSON.parse(stdout);
}

async function withVault(fn, done = [], rows = null) {
  const vault = await freshVault(done, rows);
  try {
    await fn(vault);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
}

function sectionsOf(result) {
  return result.chapters.flatMap((chapter) => chapter.sections);
}

test("structure：科目 → 章 → 节 → 课次，今天这节 now", () =>
  withVault(async (vault) => {
    const result = await run(["structure", vault, "discrete-math", "--today", "2026-11-16", "--json"]);

    assert.deepEqual(result.subject, { id: "discrete-math", title: "离散数学" });
    assert.deepEqual(result.course, {
      slug: "discrete-math-epp",
      title: "离散数学（Epp, 5th ed）",
      book: "epp",
    });
    assert.deepEqual(result.today, {
      lesson: "D1",
      date: "2026-11-16",
      content: "Ch4 §4.5–4.6：分情况证明、反证与逆否",
      plan: ["分情况证明", "反证与逆否"],
      done: false,
    });

    assert.deepEqual(
      result.chapters.map((chapter) => [chapter.label, chapter.title, chapter.titleZh, chapter.state]),
      [
        ["Ch4", "Elementary Number Theory", "证明方法", "now"],
        ["Ch5", "Sequences and Induction", null, "todo"],
      ],
    );

    const ch4 = result.chapters[0];
    assert.deepEqual(
      ch4.sections.map((section) => [section.label, section.title, section.state]),
      [
        ["§4.5", "Division into Cases", "now"],
        ["§4.6", "Indirect Argument", "now"],
      ],
    );
    assert.deepEqual(ch4.sections[0].lessons, [{ id: "D1", date: "2026-11-16", done: false }]);
    assert.deepEqual(ch4.sections[0].concepts, [join(vault, "wiki/knowledge/concepts/discrete-math/010-case-proof.md")]);
    assert.deepEqual(ch4.sections[1].concepts, [join(vault, "wiki/knowledge/concepts/discrete-math/020-contrapositive.md")]);

    const ch5 = result.chapters[1];
    assert.deepEqual(
      ch5.sections.map((section) => [section.label, section.lessons, section.plan]),
      [
        ["§5.1", [{ id: "D2", date: "2026-11-18", done: false }], []],
        ["§5.2", [{ id: "D2", date: "2026-11-18", done: false }], []],
      ],
    );
    assert.deepEqual(ch5.sections[0].concepts, []);
    assert.deepEqual(ch5.sections[1].concepts, [join(vault, "wiki/knowledge/concepts/discrete-math/030-induction.md")]);
  }));

test("structure：今天这节收课后 today 改取 nextLesson D2", () =>
  withVault(
    async (vault) => {
      const result = await run(["structure", vault, "discrete-math", "--today", "2026-11-16", "--json"]);

      assert.deepEqual(result.today, {
        lesson: "D2",
        date: "2026-11-18",
        content: "Ch5 §5.1–5.2：数列、归纳法、递归",
        plan: ["数列", "归纳法", "递归"],
        done: false,
      });

      assert.deepEqual(
        result.chapters[0].sections.map((section) => [section.label, section.state]),
        [
          ["§4.5", "done"],
          ["§4.6", "done"],
        ],
      );
    },
    ["D1"],
  ));

test("structure：没有 frontmatter section: 时 titleZh 为 null，即使内容项数和节数相等", () =>
  withVault(async (vault) => {
    const result = await run(["structure", vault, "discrete-math", "--today", "2026-11-16", "--json"]);
    const [ch4, ch5] = result.chapters;
    const [s45, s46] = ch4.sections;
    const [s51, s52] = ch5.sections;

    assert.equal(s46.titleZh, "反证与逆否");
    assert.equal(s45.titleZh, null);
    assert.equal(s51.titleZh, null);
    assert.equal(s52.titleZh, null);

    assert.deepEqual(s45.plan, []);
    assert.deepEqual(s46.plan, ["反证", "逆否"]);
  }));

test("structure：today.plan 从课次内容冒号后按「、」切出", () =>
  withVault(async (vault) => {
    const result = await run(["structure", vault, "discrete-math", "--today", "2026-11-16", "--json"]);
    assert.deepEqual(result.today.plan, ["分情况证明", "反证与逆否"]);
  }));

test("structure：课次内容没有冒号时 today.plan 为空", () =>
  withVault(
    async (vault) => {
      const result = await run(["structure", vault, "discrete-math", "--today", "2026-11-16", "--json"]);
      assert.deepEqual(result.today, {
        lesson: "D1",
        date: "2026-11-16",
        content: "Ch4 §4.5–4.6 分情况证明与逆否",
        plan: [],
        done: false,
      });
    },
    [],
    [
      "| D1 | 2026-11-16 | Ch4 §4.5–4.6 分情况证明与逆否 | Ch4 §4.5–4.6 | 完成 |",
      "| D2 | 2026-11-18 | Ch5 §5.1–5.2：数列、归纳法、递归 | Ch5 §5.1–5.2 | 完成 |",
    ],
  ));

test("structure：now 节没有 frontmatter section: 时 plan 为 []", () =>
  withVault(async (vault) => {
    const result = await run(["structure", vault, "discrete-math", "--today", "2026-11-18", "--json"]);
    const now = sectionsOf(result).filter((section) => section.state === "now");
    assert.deepEqual(
      now.map((section) => [section.label, section.titleZh, section.plan]),
      [
        ["§5.1", null, []],
        ["§5.2", null, []],
      ],
    );
  }, ["D1"]));

test("structure：概念页细节（definition、terms、pages、learned、cards、pending、deps）", () =>
  withVault(async (vault) => {
    const result = await run(["structure", vault, "discrete-math", "--today", "2026-11-16", "--json"]);
    const dir = join(vault, "wiki/knowledge/concepts/discrete-math");
    assert.deepEqual(Object.keys(result.concepts).sort(), [
      join(dir, "010-case-proof.md"),
      join(dir, "020-contrapositive.md"),
      join(dir, "030-induction.md"),
    ]);

    const contra = result.concepts[join(dir, "020-contrapositive.md")];
    assert.equal(contra.title, "反证与逆否");
    assert.equal(contra.definition, "本页讲逆否（contrapositive）：把条件和结论都否定并交换位置得到的命题");
    assert.equal(contra.pages, "pp.11–20");
    assert.deepEqual(contra.learned, { lesson: "D0", date: "2026-11-16" });
    assert.deepEqual(contra.terms, [{ term: "逆否", en: "contrapositive" }]);
    assert.equal(contra.cards, 3);
    assert.deepEqual(contra.pending, ["逆否的方向仍写反", "逆否再练", "逆否的逆命题"]);
    assert.deepEqual(contra.deps, [join(dir, "010-case-proof.md")]);

    const cases = result.concepts[join(dir, "010-case-proof.md")];
    assert.equal(cases.definition, "按商余定理把整数分成几种情况，每种各证一遍");
    assert.deepEqual(cases.terms, []);
    assert.equal(cases.cards, 0);
    assert.deepEqual(cases.pending, ["分情况证明还不熟"]);
    assert.deepEqual(cases.deps, []);
  }));

test("structure：--today 换天后 now 跟着变", () =>
  withVault(async (vault) => {
    const before = await run(["structure", vault, "discrete-math", "--today", "2026-11-16", "--json"]);
    assert.deepEqual(
      sectionsOf(before).map((section) => section.state),
      ["done", "done", "todo", "todo"],
    );
    assert.equal(before.today?.lesson, "D2");
    assert.equal(before.today?.done, false);

    const after = await run(["structure", vault, "discrete-math", "--today", "2026-11-18", "--json"]);
    assert.deepEqual(
      sectionsOf(after).map((section) => section.state),
      ["done", "done", "now", "now"],
    );
    assert.deepEqual(
      after.chapters.map((chapter) => chapter.state),
      ["done", "now"],
    );
    assert.deepEqual(after.today, {
      lesson: "D2",
      date: "2026-11-18",
      content: "Ch5 §5.1–5.2：数列、归纳法、递归",
      plan: ["数列", "归纳法", "递归"],
      done: false,
    });
    assert.deepEqual(after.chapters[1].sections[0].plan, []);
  }, ["D1"]));

test("structure：未知科目退出码非 0 并在 stderr 说明", () =>
  withVault(async (vault) => {
    await assert.rejects(
      exec(process.execPath, [SCRIPT, "structure", vault, "missing", "--json"]),
      (error) => {
        assert.notEqual(error.code, 0);
        assert.match(error.stderr, /没有这个科目/);
        return true;
      },
    );
  }));
