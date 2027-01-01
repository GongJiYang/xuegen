import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir, chmod, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { deriveSubjectShort, parseSubject, renameSubject } from "./subjects.mjs";
import { parseDays, parseRest, planSchedule, renderTable } from "../course/course-schedule.mjs";

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const SUBJECTS = join(HERE, "subjects.mjs");
const MAP = join(HERE, "map.mjs");
const CYCLE = join(HERE, "cycle.mjs");
const OPEN = join(HERE, "cycle-open.mjs");
const LINT = join(HERE, "..", "wiki-save", "vault-lint.mjs");
const SUN = parseRest("sun");

const C1 = `---
cycle: C1
start: 2026-11-02
end: 2026-12-27
---

# C1 · C 与系统编程 + 离散数学

## Overview
旧名 C 与系统编程 在正文里保持原样。

## Weekly Template

| 星期 | 类型 | 主项 | 辅助 |
|---|---|---|---|
| 周一 | 深度 | [[subjects/systems\\|系统]] | [[subjects/aux\\|算法]] |
| 周二 | 深度 | [[subjects/discrete\\|离散]] | — |
| 周三 | 深度 | [[subjects/systems\\|系统]] | [[subjects/aux\\|算法]] |
| 周四 | 深度 | [[subjects/discrete\\|离散]] | — |
| 周五 | 整合 | — | — |
| 周六 | 低强度 | — | — |
| 周日 | 休息 | — | — |

## Log
- 2026-11-02: 旧名 C 与系统编程 不改
`;

const C2 = `---
cycle: C2
start: 2026-12-28
end: 2027-02-21
---

# C2 · 离散数学 + 算法

## Weekly Template

| 星期 | 类型 | 主项 | 辅助 |
|---|---|---|---|
| 周一 | 深度 | [[subjects/discrete\\|离散]] | [[subjects/systems\\|C系]] |
| 周二 | 深度 | [[subjects/aux\\|算法]] | — |
| 周三 | 深度 | [[subjects/discrete\\|离散]] | [[subjects/systems\\|C系]] |
| 周四 | 深度 | [[subjects/aux\\|算法]] | — |
| 周五 | 整合 | — | — |
| 周六 | 低强度 | — | — |
| 周日 | 休息 | — | — |

## Log
- 2026-12-28: 旧名 C 与系统编程 不改
`;

const ROUTE = `---
route: 测试路线
start: 2026-11-02
end: 2027-02-21
buffer_weeks: 0
---

# 测试路线

## 分层
- A 数学与计算：离散数学、C 与系统编程、计算理论、体系结构

## Cycles

| 周期 | 开始 | 结束 | 主项 | 辅助（下周期主项） | 状态 |
|---|---|---|---|---|---|
| C1 | 2026-11-02 | 2026-12-27 | C 与系统编程、离散数学 | — | 进行中 |
| C2 | 2026-12-28 | 2027-02-21 | 离散数学、算法 | C 与系统编程 | 未开始 |

## 资料

| 科目 | 周期 | 主线 | 练习 | 课次 |
|---|---|---|---|---|
| C 与系统编程 | C1 | 系统书 · raw/a.pdf | — | 约 2 次课 |
| 离散数学 | C1 | 离散书 | — | 约 2 次课 |

## Log
- 2026-11-02: 旧名 C 与系统编程 不改
`;

const SUBJECTS_MD = `# 科目

## 当前周期
- C1 · C 与系统编程 + 离散数学

## 全部
- [[subjects/systems|C 与系统编程]] · C1 主项
- [[subjects/discrete|离散数学]] · C1 主项
- [[subjects/aux|算法]] · 辅助
`;

const INDEX_MD = `# 索引

## 科目
- [[subjects/systems]] - C 与系统编程
- [[subjects/systems|C 与系统编程]] - 系统
- [[subjects/discrete]] - 离散数学
- [[subjects/aux]] - 算法

## 其他
- [[subjects/systems]] - 旧名 C 与系统编程 是另一行
`;

const SUBJECT_SYSTEMS = `---
layer: A 数学与计算
route: C1 主项
related: [discrete]
---

# C 与系统编程

## Materials

### 书籍
- ● 学习中 · 主线 · [[book-a|系统书]] → [[courses/sys|系统课短名]]

## Courses
- [[courses/sys|系统课短名]]

## 领域小结
旧名 C 与系统编程 在这里不改。
`;

const SUBJECT_DISCRETE = `---
layer: A 数学与计算
route: C1 主项
related: []
---

# 离散数学

## Courses
- [[courses/discrete|离散课短名]]
`;

const SUBJECT_AUX = `---
layer: B 其他
route: 路线外
related: []
---

# 算法

## Courses
- [[courses/aux|算法课短名]]
`;

const SUBJECT_THEORY = `---
layer: A 数学与计算
route: 路线外
related: []
---

# 计算理论

## Overview
与 C 与系统编程 不同的一科。
`;

function courseText(title, lessons, days, record = "") {
  const rows = planSchedule(lessons, {
    start: "2026-11-02",
    end: "2026-12-27",
    rest: SUN,
    days,
    reviews: "anki",
  });
  return [
    `# ${title}`,
    "",
    "## 计划表",
    "",
    renderTable(rows, SUN, days, "anki"),
    "",
    "## Learning Record",
    record,
    "",
  ].join("\n");
}

async function makeVault() {
  const vault = await mkdtemp(join(tmpdir(), "subject-rename-"));
  const put = async (rel, text) => {
    const file = join(vault, rel);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  };
  await put("wiki/cycles/c1.md", C1);
  await put("wiki/cycles/c2.md", C2);
  await put("wiki/cycles/route.md", ROUTE);
  await put("wiki/subjects.md", SUBJECTS_MD);
  await put("wiki/index.md", INDEX_MD);
  await put("wiki/subjects/systems.md", SUBJECT_SYSTEMS);
  await put("wiki/subjects/discrete.md", SUBJECT_DISCRETE);
  await put("wiki/subjects/aux.md", SUBJECT_AUX);
  await put("wiki/subjects/theory.md", SUBJECT_THEORY);
  await put("wiki/courses/sys.md", courseText("系统课", [{ content: "第一课" }, { content: "第二课" }], parseDays("mon,wed", SUN), "### 2026-11-02-01\n完成：D1\n"));
  await put("wiki/courses/discrete.md", courseText("离散课", [{ content: "第一课" }, { content: "第二课" }], parseDays("tue,thu", SUN)));
  await put("wiki/courses/aux.md", courseText("算法课", [{ content: "第一课" }], parseDays("mon", SUN)));
  await put("wiki/log.md", "# 日志\n\n- 2026-11-02: 旧名 C 与系统编程 不改\n");
  await put("wiki/canvases/2026-11-01-01.canvas", JSON.stringify({ nodes: [], edges: [], xuegen: { version: 1, title: "C 与系统编程", subject: "systems", home: true, created: "2026-11-01T00:00:00.000Z", updated: "2026-11-01T00:00:00.000Z", worked: "2026-11-01T00:00:00.000Z" } }));
  return vault;
}

async function snapshot(vault) {
  const files = new Map();
  async function walk(dir, rel = "") {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.name === ".jj") continue;
      const next = rel === "" ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) await walk(join(dir, entry.name), next);
      else files.set(next, await readFile(join(dir, entry.name)));
    }
  }
  await walk(vault);
  return files;
}

function sameSnapshot(before, after) {
  const keys = [...new Set([...before.keys(), ...after.keys()])].sort();
  for (const key of keys) {
    const left = before.get(key);
    const right = after.get(key);
    assert.ok(left !== undefined && right !== undefined, `missing ${key}`);
    assert.ok(left.equals(right), `bytes differ: ${key}`);
  }
}

async function renameCli(vault, args) {
  const { stdout } = await run("node", [SUBJECTS, "rename", vault, ...args, "--json"]);
  return JSON.parse(stdout);
}

async function renameFail(vault, args, pattern) {
  let failure = null;
  try {
    await run("node", [SUBJECTS, "rename", vault, ...args, "--json"]);
  } catch (error) {
    failure = error;
  }
  assert.ok(failure, "expected rename to fail");
  if (pattern) assert.match(failure.stderr, pattern);
  return failure;
}

async function jsonCli(script, args) {
  return JSON.parse((await run("node", [script, ...args, "--json"])).stdout);
}

test("deriveSubjectShort 规则表：显式优先、包含旧短名不动、旧名换新名、去空白不超过 6 字、第一个分隔前 1-12 字、否则前 4 字", () => {
  assert.equal(deriveSubjectShort("旧", "旧短", "新名", "指定"), "指定");
  assert.equal(deriveSubjectShort("离散数学", "离散", "离散数学进阶", null), "离散");
  assert.equal(deriveSubjectShort("离散数学", "离散数学", "线性代数与几何", null), "线性代数与几何");
  assert.equal(deriveSubjectShort("离散数学", "离散", "集合", null), "集合");
  assert.equal(deriveSubjectShort("离散数学", "离散", "抽象代数入门", null), "抽象代数入门");
  assert.equal(deriveSubjectShort("证明", "证明", "证明与组合", null), "证明与组合");
  assert.equal(deriveSubjectShort("程序设计", "设计", "编程语言与编程范式", null), "编程语言");
  assert.equal(deriveSubjectShort("English", "旧短", "Observability Engineering", null), "Observability");
  assert.equal(deriveSubjectShort("C 与系统编程", "C系", "C 与系统编程进阶", null), "C");
  assert.equal(deriveSubjectShort("旧", "旧短", "操作系统（第二版）", null), "操作系统");
  assert.equal(deriveSubjectShort("旧", "旧短", "数据库系统：原理与实现", null), "数据库系统");
  assert.equal(deriveSubjectShort("旧", "旧短", "一二三四五六七八九十甲乙丙与某", null), "一二三四");
});

test("改名：只改该改的文件与行，周期、短名、路线、分层、资料、索引都对，日志和正文不改", async () => {
  const vault = await makeVault();
  const backup = join(await mkdtemp(join(tmpdir(), "subject-rename-bak-")), "b");
  try {
    const before = await snapshot(vault);
    const result = await renameCli(vault, ["--id", "systems", "--title", "计算机系统基础", "--backup", backup]);
    assert.equal(result.ok, true);
    assert.equal(result.changed, true);
    assert.equal(result.before.title, "C 与系统编程");
    assert.equal(result.after.title, "计算机系统基础");
    assert.equal(result.before.short, "系统");
    assert.equal(result.after.short, "系统");
    assert.equal(result.jj, "skipped");
    assert.deepEqual(result.files, [
      "wiki/subjects/systems.md",
      "wiki/subjects.md",
      "wiki/index.md",
      "wiki/cycles/c1.md",
      "wiki/cycles/c2.md",
      "wiki/cycles/route.md",
    ]);
    const after = await snapshot(vault);
    for (const rel of before.keys()) {
      if (result.files.includes(rel)) continue;
      assert.ok(before.get(rel).equals(after.get(rel)), `unchanged file changed: ${rel}`);
    }
    const page = await readFile(join(vault, "wiki/subjects/systems.md"), "utf8");
    assert.match(page, /^# 计算机系统基础$/m);
    assert.match(page, /旧名 C 与系统编程 在这里不改。/);
    assert.match(page, /\[\[courses\/sys\|系统课短名\]\]/);
    const board = await readFile(join(vault, "wiki/subjects.md"), "utf8");
    assert.match(board, /C1 · 计算机系统基础 \+ 离散数学/);
    assert.match(board, /\[\[subjects\/systems\|计算机系统基础\]\]/);
    assert.match(board, /\[\[subjects\/discrete\|离散数学\]\]/);
    const index = await readFile(join(vault, "wiki/index.md"), "utf8");
    assert.match(index, /- \[\[subjects\/systems\]\] - 计算机系统基础\n/);
    assert.match(index, /- \[\[subjects\/systems\|计算机系统基础\]\] - 系统\n/);
    assert.match(index, /- \[\[subjects\/systems\]\] - 旧名 C 与系统编程 是另一行\n/);
    const c1 = await readFile(join(vault, "wiki/cycles/c1.md"), "utf8");
    assert.match(c1, /^# C1 · 计算机系统基础 \+ 离散数学$/m);
    assert.match(c1, /\| 周一 \| 深度 \| \[\[subjects\/systems\\\|系统\]\] \|/);
    assert.match(c1, /旧名 C 与系统编程 在正文里保持原样/);
    assert.match(c1, /## Log\n- 2026-11-02: 旧名 C 与系统编程 不改/);
    const c2 = await readFile(join(vault, "wiki/cycles/c2.md"), "utf8");
    assert.match(c2, /\| 周一 \| 深度 \| \[\[subjects\/discrete\\\|离散\]\] \| \[\[subjects\/systems\\\|计算机系\]\] \|/);
    const route = await readFile(join(vault, "wiki/cycles/route.md"), "utf8");
    assert.match(route, /- A 数学与计算：离散数学、计算机系统基础、计算理论/);
    assert.match(route, /\| C1 \| 2026-11-02 \| 2026-12-27 \| 计算机系统基础、离散数学 \|/);
    assert.match(route, /\| C2 \| 2026-12-28 \| 2027-02-21 \| 离散数学、算法 \| 计算机系统基础 \|/);
    assert.match(route, /\| 计算机系统基础 \| C1 \| 系统书/);
    assert.match(route, /## Log\n- 2026-11-02: 旧名 C 与系统编程 不改/);
    const log = await readFile(join(vault, "wiki/log.md"), "utf8");
    assert.match(log, /旧名 C 与系统编程 不改/);
    assert.equal((await readFile(join(vault, "wiki/courses/sys.md"), "utf8")).includes("# 系统课"), true);
    assert.equal(existsSync(join(backup, "manifest.json")), true);
    const manifest = JSON.parse(await readFile(join(backup, "manifest.json"), "utf8"));
    assert.equal(manifest.id, "systems");
    assert.equal(manifest.oldTitle, "C 与系统编程");
    assert.equal(manifest.newTitle, "计算机系统基础");
    assert.equal(manifest.oldShort, "系统");
    assert.equal(manifest.newShort, "系统");
    assert.equal(manifest.files.length, result.files.length);
    assert.equal(Object.keys(manifest.checksums).length, result.files.length);
    assert.ok(Object.values(manifest.checksums).every((value) => /^[0-9a-f]{64}$/.test(value)));
    assert.equal(manifest.entries, undefined);
    assert.equal(manifest.at, undefined);
    assert.equal(typeof manifest.time, "string");
    assert.ok((await readFile(join(backup, "wiki/subjects/systems.md"))).equals(before.get("wiki/subjects/systems.md")));

    const day = await jsonCli(CYCLE, ["day", vault, "--date", "2026-11-02", "--json"]);
    assert.deepEqual(day.subjects, { systems: "系统", discrete: "离散", aux: "算法" });
    assert.equal(day.names.sys, "系统课短名");
    assert.equal(day.course, "sys");
    assert.ok(day.lessons.some((item) => item.course === "sys" && item.id === "D1"));
    const month = await jsonCli(CYCLE, ["month", vault, "2026-11", "--json"]);
    assert.equal(month.subjects.systems, "系统");
    assert.equal(month.names.sys, "系统课短名");
    const week = await jsonCli(CYCLE, ["week", vault, "--date", "2026-11-02", "--json"]);
    assert.equal(week.days[0].subjects.systems, "系统");
    const accept = await jsonCli(CYCLE, ["accept", vault, "C1", "--json"]);
    assert.equal(accept.next.mains[0], "discrete");
    assert.equal(accept.next.mains[1], "aux");
    const preview = await jsonCli(CYCLE, ["preview", vault, "--from", "C1", "--start", "2026-12-28", "--main", "discrete,aux", "--json"]);
    assert.equal(preview.days.length, 7);
    const map = await jsonCli(MAP, ["subjects", vault, "--date", "2026-11-02", "--json"]);
    const renamedLayer = map.layers.find((layer) => layer.subjects.some((subject) => subject.id === "systems"));
    const renamed = renamedLayer.subjects.find((subject) => subject.id === "systems");
    assert.equal(renamedLayer.name, "A 数学与计算");
    assert.equal(renamed.name, "计算机系统基础");
    assert.equal(renamed.lessons.total, 2);
    assert.equal(renamed.lessons.done, 1);
    const mapRoute = await jsonCli(MAP, ["route", vault, "--date", "2026-11-02", "--json"]);
    assert.equal(mapRoute.rows[0].main[0].name, "计算机系统基础");
    assert.equal(mapRoute.rows[0].main[0].lessons, 2);
    const subjects = await jsonCli(SUBJECTS, ["list", vault, "--date", "2026-11-02", "--json"]);
    assert.equal(subjects.subjects.find((item) => item.slug === "systems").title, "计算机系统基础");
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(dirname(backup), { recursive: true, force: true });
  }
});

test("改名再撤销逐字节一样；多个周期的不同短名各自还原；中间的用户改动保留", async () => {
  const vault = await makeVault();
  const backupRoot = await mkdtemp(join(tmpdir(), "subject-rename-undo-"));
  try {
    const before = await snapshot(vault);
    const first = await renameCli(vault, ["--id", "systems", "--title", "计算机系统基础", "--backup", join(backupRoot, "1")]);
    const c2After = await readFile(join(vault, "wiki/cycles/c2.md"), "utf8");
    assert.match(c2After, /\[\[subjects\/systems\\\|计算机系\]\]/);
    const restored = await renameCli(vault, [
      "--id", "systems",
      "--title", first.before.title,
      "--backup", join(backupRoot, "2"),
      "--restore", JSON.stringify(first.before),
    ]);
    assert.equal(restored.after.title, first.before.title);
    assert.equal(restored.after.short, first.before.short);
    sameSnapshot(before, await snapshot(vault));

    const second = await renameCli(vault, ["--id", "systems", "--title", "计算机系统基础", "--backup", join(backupRoot, "3")]);
    const pageFile = join(vault, "wiki/subjects/systems.md");
    const page = await readFile(pageFile, "utf8");
    await writeFile(pageFile, `${page}\n用户新加的一行。\n`);
    const boardFile = join(vault, "wiki/subjects.md");
    const board = await readFile(boardFile, "utf8");
    await writeFile(boardFile, `${board}\n- 用户的备注\n`);
    const cycleFile = join(vault, "wiki/cycles/c1.md");
    const cycle = await readFile(cycleFile, "utf8");
    await writeFile(cycleFile, cycle.replace("## Overview\n", "## Overview\n用户补充。\n"));
    await renameCli(vault, [
      "--id", "systems",
      "--title", second.before.title,
      "--backup", join(backupRoot, "4"),
      "--restore", JSON.stringify(second.before),
    ]);
    assert.match(await readFile(pageFile, "utf8"), /^# C 与系统编程$/m);
    assert.match(await readFile(pageFile, "utf8"), /用户新加的一行。/);
    assert.match(await readFile(boardFile, "utf8"), /- 用户的备注/);
    assert.match(await readFile(cycleFile, "utf8"), /用户补充。/);
    assert.match(await readFile(cycleFile, "utf8"), /\[\[subjects\/systems\\\|系统\]\]/);
    assert.match(await readFile(join(vault, "wiki/cycles/c2.md"), "utf8"), /\[\[subjects\/systems\\\|C系\]\]/);
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(backupRoot, { recursive: true, force: true });
  }
});

test("旧名是别的名字的一部分时不误伤；名字含空格、英文、$&、反斜杠、括号照字面写", async () => {
  const vault = await makeVault();
  const backupRoot = await mkdtemp(join(tmpdir(), "subject-rename-partial-"));
  try {
    await writeFile(join(vault, "wiki/subjects/calc.md"), "---\nroute: 路线外\nrelated: []\n---\n\n# 计算\n\n## Materials\n");
    await writeFile(join(vault, "wiki/subjects/math.md"), "---\nroute: 路线外\nrelated: []\n---\n\n# 计算理论\n\n## Courses\n");
    const route = (await readFile(join(vault, "wiki/cycles/route.md"), "utf8"))
      .replace("计算理论", "计算、计算理论");
    await writeFile(join(vault, "wiki/cycles/route.md"), route);
    const board = (await readFile(join(vault, "wiki/subjects.md"), "utf8"))
      .replace("## 全部\n", "## 全部\n- [[subjects/calc|计算]] · 计算理论 的邻居\n");
    await writeFile(join(vault, "wiki/subjects.md"), board);
    const result = await renameCli(vault, ["--id", "calc", "--title", "算术", "--backup", join(backupRoot, "1")]);
    assert.equal(result.changed, true);
    const page = await readFile(join(vault, "wiki/subjects/math.md"), "utf8");
    assert.match(page, /^# 计算理论$/m);
    const boardAfter = await readFile(join(vault, "wiki/subjects.md"), "utf8");
    assert.match(boardAfter, /\[\[subjects\/calc\|算术\]\] · 计算理论 的邻居/);
    const routeAfter = await readFile(join(vault, "wiki/cycles/route.md"), "utf8");
    assert.match(routeAfter, /离散数学、C 与系统编程、算术、计算理论/);

    const special = "C $& \\1 (测试) .*?^$ 系统";
    const specialResult = await renameCli(vault, [
      "--id", "calc",
      "--title", special,
      "--backup", join(backupRoot, "2"),
    ]);
    assert.equal(specialResult.after.title, special);
    const specialPage = await readFile(join(vault, "wiki/subjects/calc.md"), "utf8");
    assert.ok(specialPage.includes(`# ${special}\n`));
    const specialBoard = await readFile(join(vault, "wiki/subjects.md"), "utf8");
    assert.ok(specialBoard.includes(`|${special}]]`));
    const restored = await renameCli(vault, [
      "--id", "calc",
      "--title", "计算",
      "--backup", join(backupRoot, "3"),
      "--restore", JSON.stringify(result.before),
    ]);
    assert.equal(restored.after.title, "计算");
    assert.match(await readFile(join(vault, "wiki/subjects/calc.md"), "utf8"), /^# 计算$/m);
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(backupRoot, { recursive: true, force: true });
  }
});

test("重名、路线里没建页的名字、坏字符、+ 和 、都拒绝，一个文件都不写也不留空备份", async () => {
  const vault = await makeVault();
  const backup = join(await mkdtemp(join(tmpdir(), "subject-rename-reject-")), "b");
  try {
    const before = await snapshot(vault);
    await renameFail(vault, ["--id", "systems", "--title", "离散数学", "--backup", backup], /已经有一个科目叫「离散数学」了/);
    await renameFail(vault, ["--id", "systems", "--title", "体系结构", "--backup", backup], /路线里有一科叫「体系结构」，还没建页，换个名字/);
    await renameFail(vault, ["--id", "systems", "--title", "甲+乙", "--backup", backup], /「、」或「\+」/);
    await renameFail(vault, ["--id", "systems", "--title", "甲、乙", "--backup", backup], /「、」或「\+」/);
    await renameFail(vault, ["--id", "systems", "--title", "甲[乙]", "--backup", backup], /不能有 \[、\] 或 \|/);
    await renameFail(vault, ["--id", "systems", "--title", "  ", "--backup", backup], /不能为空/);
    await renameFail(vault, ["--id", "systems", "--title", "长".repeat(61), "--backup", backup], /60/);
    assert.equal(existsSync(backup), false);
    sameSnapshot(before, await snapshot(vault));

    const unchanged = await renameCli(vault, ["--id", "systems", "--title", "C 与系统编程", "--backup", join(backup, "unused")]);
    assert.equal(unchanged.changed, false);
    assert.equal(existsSync(join(backup, "unused")), false);
    sameSnapshot(before, await snapshot(vault));
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(dirname(backup), { recursive: true, force: true });
  }
});

test("没排期的科目、不在路线里的科目、缺少 index/subjects.md/cycles 的库照样改名", async () => {
  const vault = await mkdtemp(join(tmpdir(), "subject-rename-min-"));
  const backupRoot = await mkdtemp(join(tmpdir(), "subject-rename-min-bak-"));
  try {
    await mkdir(join(vault, "wiki", "subjects"), { recursive: true });
    await writeFile(join(vault, "wiki/subjects/loose.md"), "---\nroute: 路线外\nrelated: []\n---\n\n# 独学科\n\n## Materials\n");
    const result = await renameCli(vault, ["--id", "loose", "--title", "改名后的独学科", "--backup", join(backupRoot, "1")]);
    assert.equal(result.changed, true);
    assert.deepEqual(result.files, ["wiki/subjects/loose.md"]);
    assert.equal(result.before.short, null);
    assert.equal(result.after.short, null);
    assert.match(await readFile(join(vault, "wiki/subjects/loose.md"), "utf8"), /^# 改名后的独学科$/m);
    const restored = await renameCli(vault, ["--id", "loose", "--title", "独学科", "--backup", join(backupRoot, "2"), "--restore", JSON.stringify(result.before)]);
    assert.equal(restored.changed, true);
    assert.match(await readFile(join(vault, "wiki/subjects/loose.md"), "utf8"), /^# 独学科$/m);
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(backupRoot, { recursive: true, force: true });
  }
});

test("写到一半失败：已写的全部放回原样；备份留着", async () => {
  const vault = await makeVault();
  const backup = join(await mkdtemp(join(tmpdir(), "subject-rename-fail-")), "b");
  try {
    const before = await snapshot(vault);
    const cyclesDir = join(vault, "wiki", "cycles");
    const mode = (await stat(cyclesDir)).mode & 0o777;
    await chmod(cyclesDir, 0o555);
    let failed = null;
    try {
      await renameSubject(vault, { id: "systems", title: "写不进去的名字", backup });
    } catch (error) {
      failed = error;
    } finally {
      await chmod(cyclesDir, mode);
    }
    const after = await snapshot(vault);
    for (const rel of before.keys()) {
      if (rel.startsWith("wiki/subjects.md") || rel === "wiki/index.md" || rel === "wiki/subjects/systems.md") {
        assert.ok(before.get(rel).equals(after.get(rel)), `not rolled back: ${rel}`);
      }
    }
    assert.equal(existsSync(cyclesDir), true);
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(dirname(backup), { recursive: true, force: true });
  }
});

test("两科短名撞上时用新名全称", async () => {
  const vault = await makeVault();
  const backupRoot = await mkdtemp(join(tmpdir(), "subject-rename-collide-"));
  try {
    const c1 = await readFile(join(vault, "wiki/cycles/c1.md"), "utf8");
    await writeFile(join(vault, "wiki/cycles/c1.md"), c1.replace("[[subjects/aux\\|算法]]", "[[subjects/aux\\|数据结构]]"));
    const result = await renameCli(vault, ["--id", "systems", "--title", "数据结构与算法", "--backup", join(backupRoot, "1")]);
    assert.equal(result.after.short, "数据结构与算法");
    const c1After = await readFile(join(vault, "wiki/cycles/c1.md"), "utf8");
    assert.match(c1After, /\[\[subjects\/systems\\\|数据结构与算法\]\]/);
    const c2 = await readFile(join(vault, "wiki/cycles/c2.md"), "utf8");
    assert.match(c2, /\[\[subjects\/systems\\\|数据结构\]\]/);
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(backupRoot, { recursive: true, force: true });
  }
});

test("随机生成 200 组名字，改名再撤销逐字节一样", async () => {
  const vault = await makeVault();
  const backupRoot = await mkdtemp(join(tmpdir(), "subject-rename-random-"));
  try {
    const indexFile = join(vault, "wiki/index.md");
    const boardFile = join(vault, "wiki/subjects.md");
    const routeFile = join(vault, "wiki/cycles/route.md");
    const baseIndex = await readFile(indexFile, "utf8");
    const baseBoard = await readFile(boardFile, "utf8");
    const baseRoute = await readFile(routeFile, "utf8");
    let before = await snapshot(vault);
    let seed = 20270101;
    const next = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed;
    };
    const alphabet = ["甲", "乙", "丙", "丁", "A", "b", " ", "$&", "\\", ".*", "(", ")", ", ", "理论", "123"];
    let currentTitle = "C 与系统编程";
    for (let round = 0; round < 200; round += 1) {
      const parts = [];
      const count = 1 + (next() % 5);
      for (let i = 0; i < count; i += 1) parts.push(alphabet[next() % alphabet.length]);
      let title = parts.join("").trim().replace(/"/g, "q");
      if (title === "" || title.length > 60) title = `名字${round}`;
      if (/[、+\[\]|]/.test(title)) title = `名字${round}`;
      if (title === "离散数学" || title === "计算理论" || title === "算法") title += `${round}`;
      await writeFile(indexFile, `${baseIndex}\n- [[knowledge/concepts/x]] - ${title} · 说明\n`);
      await writeFile(boardFile, `${baseBoard}\n- 别的行：${title}\n`);
      await writeFile(routeFile, baseRoute.replace("## Cycles", `- Z 层：${title}附科\n\n## Cycles`));
      before = await snapshot(vault);
      const result = await renameSubject(vault, { id: "systems", title, backup: join(backupRoot, `r${round}-a`) });
      assert.equal(result.ok, true, `round ${round}`);
      currentTitle = title;
      await renameSubject(vault, {
        id: "systems",
        title: currentTitle,
        backup: join(backupRoot, `r${round}-b`),
        restore: result.before,
      });
      const now = await snapshot(vault);
      for (const key of before.keys()) {
        if (key.startsWith("wiki/canvases/")) continue;
        assert.ok(before.get(key).equals(now.get(key)), `round ${round} differs: ${key}`);
      }
      await writeFile(indexFile, baseIndex);
      await writeFile(boardFile, baseBoard);
      await writeFile(routeFile, baseRoute);
    }
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(backupRoot, { recursive: true, force: true });
  }
});

test("撤销只动这一科的行、周期标题和周期表，知识页和课程行不误伤", async () => {
  const vault = await mkdtemp(join(tmpdir(), "subject-rename-lines-"));
  const backupRoot = await mkdtemp(join(tmpdir(), "subject-rename-lines-bak-"));
  try {
    const put = async (rel, text) => {
      const file = join(vault, rel);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, text);
    };
    await put("wiki/subjects/a.md", "---\nroute: 路线外\nrelated: []\n---\n\n# 甲科\n\n## Courses\n- [[courses/foo|甲科]]\n");
    await put(
      "wiki/index.md",
      "# 索引\n\n- [[subjects/a]] - 甲科\n- [[knowledge/concepts/x]] - 乙名 · 说明\n- [[courses/foo]] - 某某（甲科）\n- [[cycles/c1|c1]] - C1 · 甲科 + 别的\n",
    );
    await put(
      "wiki/subjects.md",
      "# 科目\n\n## 当前周期\n- [[cycles/c1]] - C1 · 甲科 + 别的\n- 乙名 · 说明\n\n| 周期 | 主项 | 辅助 |\n|---|---|---|\n| [[cycles/c1\\|C1]] | 甲科、别的 | 甲科（辅助） |\n\n- [[courses/foo]] - 某某（甲科）\n",
    );
    const before = await snapshot(vault);
    const result = await renameCli(vault, ["--id", "a", "--title", "乙名", "--backup", join(backupRoot, "1")]);
    assert.equal(result.changed, true);
    const index = await readFile(join(vault, "wiki/index.md"), "utf8");
    assert.match(index, /- \[\[subjects\/a\]\] - 乙名\n/);
    assert.match(index, /- \[\[knowledge\/concepts\/x\]\] - 乙名 · 说明\n/);
    assert.match(index, /- \[\[courses\/foo\]\] - 某某（甲科）\n/);
    assert.match(index, /- \[\[cycles\/c1\|c1\]\] - C1 · 乙名 \+ 别的\n/);
    const board = await readFile(join(vault, "wiki/subjects.md"), "utf8");
    assert.match(board, /- \[\[cycles\/c1\]\] - C1 · 乙名 \+ 别的\n/);
    assert.match(board, /- 乙名 · 说明\n/);
    assert.match(board, /\| \[\[cycles\/c1\\\|C1\]\] \| 乙名、别的 \| 乙名（辅助） \|/);
    assert.match(board, /- \[\[courses\/foo\]\] - 某某（甲科）\n/);
    await renameCli(vault, [
      "--id", "a",
      "--title", "甲科",
      "--backup", join(backupRoot, "2"),
      "--restore", JSON.stringify(result.before),
    ]);
    sameSnapshot(before, await snapshot(vault));
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(backupRoot, { recursive: true, force: true });
  }
});

test("名字比对先切开再整项相等：C、C/C++、C-语言、C（主项）只改 C，表格和标题都按项切", async () => {
  const vault = await mkdtemp(join(tmpdir(), "subject-rename-split-"));
  const backupRoot = await mkdtemp(join(tmpdir(), "subject-rename-split-bak-"));
  try {
    const put = async (rel, text) => {
      const file = join(vault, rel);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, text);
    };
    await put("wiki/subjects/c.md", "---\nroute: 路线外\nrelated: []\n---\n\n# C\n");
    await put(
      "wiki/cycles/route.md",
      "---\nroute: 路线\nstart: 2026-11-02\nend: 2026-12-27\nbuffer_weeks: 0\n---\n\n# 路线\n\n## 分层\n- A 层：C、C/C++、C-语言、C（主项）\n\n## Cycles\n\n| 周期 | 开始 | 结束 | 主项 | 辅助 | 状态 |\n|---|---|---|---|---|---|\n| C1 | 2026-11-02 | 2026-12-27 | C、C/C++ | C-语言 | 进行中 |\n",
    );
    await put("wiki/index.md", "# 索引\n\n- [[subjects/c]] - C · C/C++ · C-语言 · C（说明）\n");
    await put(
      "wiki/cycles/c1.md",
      "---\ncycle: C1\nstart: 2026-11-02\nend: 2026-12-27\n---\n\n# C1 · C + C/C++\n\n## Weekly Template\n\n| 星期 | 类型 | 主项 | 辅助 |\n|---|---|---|---|\n| 周一 | 深度 | [[subjects/c\\|C]] | — |\n| 周二 | 深度 | [[subjects/c\\|C]] | — |\n| 周三 | 深度 | [[subjects/c\\|C]] | — |\n| 周四 | 深度 | [[subjects/c\\|C]] | — |\n| 周五 | 整合 | — | — |\n| 周六 | 低强度 | — | — |\n| 周日 | 休息 | — | — |\n",
    );
    const before = await snapshot(vault);
    const result = await renameCli(vault, ["--id", "c", "--title", "C改", "--backup", join(backupRoot, "1")]);
    assert.equal(result.changed, true);
    const route = await readFile(join(vault, "wiki/cycles/route.md"), "utf8");
    assert.match(route, /- A 层：C改、C\/C\+\+、C-语言、C改（主项）/);
    assert.match(route, /\| C1 \| 2026-11-02 \| 2026-12-27 \| C改、C\/C\+\+ \| C-语言 \|/);
    const cycle = await readFile(join(vault, "wiki/cycles/c1.md"), "utf8");
    assert.match(cycle, /^# C1 · C改 \+ C\/C\+\+$/m);
    const index = await readFile(join(vault, "wiki/index.md"), "utf8");
    assert.match(index, /- \[\[subjects\/c\]\] - C改 · C\/C\+\+ · C-语言 · C改（说明）\n/);
    await renameCli(vault, [
      "--id", "c",
      "--title", "C",
      "--backup", join(backupRoot, "2"),
      "--restore", JSON.stringify(result.before),
    ]);
    sameSnapshot(before, await snapshot(vault));
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(backupRoot, { recursive: true, force: true });
  }
});

test("课程别名等于旧短名或旧名跟着改，课程自己的名字不动；day / month / overview 的课次名一起变；撤销逐字节一样", async () => {
  const vault = await makeVault();
  const backupRoot = await mkdtemp(join(tmpdir(), "subject-rename-courses-"));
  try {
    const append = async (rel, text) => {
      const file = join(vault, rel);
      await writeFile(file, `${await readFile(file, "utf8")}${text}`);
    };
    const systemsPage = join(vault, "wiki/subjects/systems.md");
    const systemsText = await readFile(systemsPage, "utf8");
    await writeFile(
      systemsPage,
      systemsText.replace("## 领域小结", "- [[courses/plan|系统]]\n- [[courses/title|C 与系统编程]]\n- [[courses/self|系统课短名]]\n\n## 领域小结"),
    );
    await append("wiki/subjects/discrete.md", "\n相关：[[courses/sys|系统]] 和 [[courses/sys|系统课短名]]\n");
    await append("wiki/cycles/c1.md", "\n## Notes\n- 链课程：[[courses/sys|系统]] · [[courses/sys|系统课短名]]\n");
    await writeFile(join(vault, "wiki/courses/plan.md"), courseText("计划课", [{ content: "计划一" }, { content: "计划二" }], parseDays("mon,wed", SUN)));
    await writeFile(join(vault, "wiki/courses/title.md"), courseText("标题课", [{ content: "标题一" }], parseDays("mon", SUN)));
    await writeFile(join(vault, "wiki/courses/self.md"), courseText("自己名课", [{ content: "自己一" }], parseDays("wed", SUN)));
    const before = await snapshot(vault);
    const result = await renameCli(vault, ["--id", "systems", "--title", "计算机体系架构与结构", "--backup", join(backupRoot, "1")]);
    assert.equal(result.after.short, "计算机体系架构");
    assert.ok(result.before.courseAliases.some((item) => item.file === "wiki/subjects/systems.md" && item.course === "plan"));
    const page = await readFile(join(vault, "wiki/subjects/systems.md"), "utf8");
    assert.match(page, /\[\[courses\/plan\|计算机体系架构\]\]/);
    assert.match(page, /\[\[courses\/title\|计算机体系架构与结构\]\]/);
    assert.match(page, /\[\[courses\/self\|系统课短名\]\]/);
    assert.match(page, /\[\[courses\/sys\|系统课短名\]\]/);
    const other = await readFile(join(vault, "wiki/subjects/discrete.md"), "utf8");
    assert.match(other, /\[\[courses\/sys\|计算机体系架构\]\] 和 \[\[courses\/sys\|系统课短名\]\]/);
    const cycle = await readFile(join(vault, "wiki/cycles/c1.md"), "utf8");
    assert.match(cycle, /\[\[courses\/sys\|计算机体系架构\]\] · \[\[courses\/sys\|系统课短名\]\]/);
    const day = await jsonCli(CYCLE, ["day", vault, "--date", "2026-11-02", "--json"]);
    assert.equal(day.names.plan, "计算机体系架构");
    assert.equal(day.names.title, "计算机体系架构与结构");
    assert.equal(day.names.self, "系统课短名");
    const month = await jsonCli(CYCLE, ["month", vault, "2026-11", "--json"]);
    assert.equal(month.names.plan, "计算机体系架构");
    assert.equal(month.names.title, "计算机体系架构与结构");
    assert.equal(month.names.self, "系统课短名");
    const overview = await jsonCli(CYCLE, ["overview", vault, "--date", "2026-11-02", "--json"]);
    assert.equal(overview.courses.find((course) => course.slug === "plan").name, "计算机体系架构");
    assert.equal(overview.courses.find((course) => course.slug === "title").name, "计算机体系架构与结构");
    assert.equal(overview.courses.find((course) => course.slug === "self").name, "系统课短名");
    assert.equal(overview.courses.find((course) => course.slug === "sys").name, "系统课短名");
    await renameCli(vault, [
      "--id", "systems",
      "--title", result.before.title,
      "--backup", join(backupRoot, "2"),
      "--restore", JSON.stringify(result.before),
    ]);
    sameSnapshot(before, await snapshot(vault));
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(backupRoot, { recursive: true, force: true });
  }
});

test("撤销只还原改过的课程别名：新短名和同页另一条本来就一样的别名不能误伤", async () => {
  const vault = await mkdtemp(join(tmpdir(), "subject-rename-alias-undo-"));
  const backupRoot = await mkdtemp(join(tmpdir(), "subject-rename-alias-undo-bak-"));
  try {
    const put = async (rel, text) => {
      const file = join(vault, rel);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, text);
    };
    await put(
      "wiki/subjects/old.md",
      "---\nroute: 路线外\nrelated: []\n---\n\n# 旧科\n\n## Materials\n- [[courses/a|旧短]]\n- [[courses/b|新名]]\n- [[courses/c|自己的名字]]\n",
    );
    await put(
      "wiki/cycles/c1.md",
      "---\ncycle: C1\nstart: 2026-11-02\nend: 2026-12-27\n---\n\n# C1 · 旧短\n\n## Weekly Template\n\n| 星期 | 类型 | 主项 | 辅助 |\n|---|---|---|---|\n| 周一 | 深度 | [[subjects/old\\|旧短]] | — |\n| 周二 | 深度 | [[subjects/old\\|旧短]] | — |\n| 周三 | 深度 | [[subjects/old\\|旧短]] | — |\n| 周四 | 深度 | [[subjects/old\\|旧短]] | — |\n| 周五 | 整合 | — | — |\n| 周六 | 低强度 | — | — |\n| 周日 | 休息 | — | — |\n",
    );
    const before = await snapshot(vault);
    const result = await renameCli(vault, ["--id", "old", "--title", "新名", "--backup", join(backupRoot, "1")]);
    assert.equal(result.after.short, "新名");
    const page = await readFile(join(vault, "wiki/subjects/old.md"), "utf8");
    assert.match(page, /\[\[courses\/a\|新名\]\]/);
    assert.match(page, /\[\[courses\/b\|新名\]\]/);
    assert.match(page, /\[\[courses\/c\|自己的名字\]\]/);
    const aliases = result.before.courseAliases;
    assert.ok(aliases.some((item) => item.file === "wiki/subjects/old.md" && item.course === "a"));
    assert.ok(!aliases.some((item) => item.course === "b"));
    await renameCli(vault, [
      "--id", "old",
      "--title", "旧科",
      "--backup", join(backupRoot, "2"),
      "--restore", JSON.stringify(result.before),
    ]);
    sameSnapshot(before, await snapshot(vault));
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(backupRoot, { recursive: true, force: true });
  }
});
test("former：改名把旧短名和旧名按顺序记进去，改两次累积，改回以前的名字就从 former 去掉", async () => {
  const vault = await makeVault();
  const backupRoot = await mkdtemp(join(tmpdir(), "subject-rename-former-"));
  try {
    const pageOf = async () => parseSubject(await readFile(join(vault, "wiki/subjects/discrete.md"), "utf8"), "discrete");
    const first = await renameCli(vault, ["--id", "discrete", "--title", "证明", "--short", "证明", "--backup", join(backupRoot, "1")]);
    assert.deepEqual((await pageOf()).former, ["离散", "离散数学"]);
    assert.ok(first.before.former);
    await renameCli(vault, ["--id", "discrete", "--title", "几何", "--short", "几何", "--backup", join(backupRoot, "2")]);
    assert.deepEqual((await pageOf()).former, ["离散", "离散数学", "证明"]);
    await renameCli(vault, ["--id", "discrete", "--title", "离散数学", "--short", "离散", "--backup", join(backupRoot, "3")]);
    assert.deepEqual((await pageOf()).former, ["证明", "几何"]);
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(backupRoot, { recursive: true, force: true });
  }
});

test("former：撤销只去掉这次加的，改完马上撤销逐字节一样（无 frontmatter / 有 frontmatter / 已有 former）", async () => {
  const backupRoot = await mkdtemp(join(tmpdir(), "subject-rename-former-undo-"));
  const cases = [
    { name: "no-frontmatter", page: "# 离散数学\n\n## Courses\n- [[courses/discrete|离散课短名]]\n" },
    {
      name: "frontmatter",
      page: "---\nlayer: A 数学与计算\nroute: C1 主项\nrelated: []\n---\n\n# 离散数学\n\n## Courses\n- [[courses/discrete|离散课短名]]\n",
    },
    {
      name: "has-former",
      page: "---\nlayer: A 数学与计算\nroute: C1 主项\nrelated: []\nformer: [老短, 老名]\n---\n\n# 离散数学\n\n## Courses\n- [[courses/discrete|离散课短名]]\n",
    },
  ];
  try {
    for (const [index, item] of cases.entries()) {
      const vault = await makeVault();
      try {
        await writeFile(join(vault, "wiki/subjects/discrete.md"), item.page);
        const before = await snapshot(vault);
        const renamed = await renameCli(vault, [
          "--id", "discrete", "--title", "证明", "--short", "证明", "--backup", join(backupRoot, index + "-a"),
        ]);
        const after = parseSubject(await readFile(join(vault, "wiki/subjects/discrete.md"), "utf8"), "discrete");
        assert.ok(after.former.includes("离散"));
        assert.ok(after.former.includes("离散数学"));
        if (item.name === "has-former") {
          assert.ok(after.former.includes("老短"));
          assert.ok(after.former.includes("老名"));
        }
        await renameCli(vault, [
          "--id", "discrete", "--title", renamed.before.title, "--backup", join(backupRoot, index + "-b"),
          "--restore", JSON.stringify(renamed.before),
        ]);
        sameSnapshot(before, await snapshot(vault));
      } finally {
        await rm(vault, { recursive: true, force: true });
      }
    }
  } finally {
    await rm(backupRoot, { recursive: true, force: true });
  }
});

test("former：map / cycle / cycle-open / vault-lint 都认 former，不报错", async () => {
  const vault = await makeVault();
  const backupRoot = await mkdtemp(join(tmpdir(), "subject-rename-former-tools-"));
  const workspace = await mkdtemp(join(tmpdir(), "subject-rename-former-open-"));
  try {
    await renameCli(vault, ["--id", "discrete", "--title", "证明", "--short", "证明", "--backup", join(backupRoot, "1")]);
    assert.match(await readFile(join(vault, "wiki/subjects/discrete.md"), "utf8"), /^former: \[离散, 离散数学\]$/m);
    const map = await jsonCli(MAP, ["subjects", vault, "--date", "2026-11-02", "--json"]);
    const nodes = map.layers.flatMap((layer) => layer.subjects);
    assert.ok(nodes.some((node) => node.id === "discrete" && node.name === "证明"));
    const overview = await jsonCli(CYCLE, ["overview", vault, "--date", "2026-11-02", "--json"]);
    assert.ok(overview.courses.length > 0);
    const lint = await jsonCli(LINT, [vault, "--json"]);
    assert.ok(Array.isArray(lint.problems));
    assert.equal(lint.problems.some((item) => item.kind === "frontmatter"), false);
    const staged = await jsonCli(OPEN, ["stage", vault, "C2", "--workspace", workspace, "--json"]);
    const opened = await jsonCli(OPEN, ["check", staged.staging, "--json"]);
    assert.equal(opened.ok, true);
  } finally {
    await rm(vault, { recursive: true, force: true });
    await rm(backupRoot, { recursive: true, force: true });
    await rm(workspace, { recursive: true, force: true });
  }
});
