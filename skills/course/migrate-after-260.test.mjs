#!/usr/bin/env node
// migrate-after-260.mjs 的测试：把旧书页 `## 课后读` 搬进课程页，走计划暂存事务机。
// 全部在 os.tmpdir() 下建临时库与临时工作区，绝不触碰真实库、真实工作区或 ~/.xuegen。
// jj 用例在临时目录里 `jj git init` 建真仓库；本机没有 jj 时这些用例 skip 并说明。
import { test, skip } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "migrate-after-260.mjs");

const hasJj = (() => {
  try {
    execFileSync("jj", ["--version"], { encoding: "utf8" });
    return true;
  } catch {
    return false;
  }
})();
const jjTest = hasJj ? test : (name) => skip(`${name}（本机没有 jj，跳过）`);

// ---- 夹具 ----

const SCHEDULE = [
  "<!-- xuegen:schedule:start rest=sun -->",
  "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
  "|---|---|---|---|---|",
  "| D1 | 2026-11-09（周一） | 第 1 课 | — | — |",
  "| D2 | 2026-11-10（周二） | 第 2 课 | — | — |",
  "<!-- xuegen:schedule:end -->",
].join("\n");

const INDEX = "# 索引\n\n## Courses\n\n- [[courses/dm-a|离散]]\n- [[courses/dm-b|算法]]\n";
const LOG = "# 学习日志\n\n## 2026-11-08\n\n- 读了 §1.1\n";

/** 一份合法课程页；book 是课程页链着的书（第一个 [[shelf/<书>]]），padding 往文末加行。 */
function coursePage({ title, book, padding = 0 }) {
  const lines = [
    "<!-- xuegen:course-state -->",
    "",
    `# ${title}`,
    "",
    "## Key Facts",
    "",
    "- 当前周：W1 · 第 1 章",
    "",
    "## This Week",
    "",
    "W1 · 第 1 章",
    "",
    "- [ ] 讲 §1.1",
    "",
    "## Today",
    "",
    "日期：2026-11-09",
    "",
    "- [ ] 讲 §1.1",
    "",
    "## Next Session",
    "",
    "§1.2。",
    "",
    "## 计划表（参考）",
    "",
    SCHEDULE,
    "",
    "## Learning Record",
    "",
    "### 2026-11-09-01",
    "",
    "- 讲了 §1.1。",
    "",
    "## Relationships",
    "",
    "- [[subjects/demo|演示]]",
    "",
    `- [[shelf/${book}|书]]`,
    "",
  ];
  for (let i = 0; i < padding; i += 1) lines.push(`- 附注 ${i + 1}`);
  if (padding > 0) lines.push("");
  return lines.join("\n");
}

/** 书页：frontmatter kind: book、`## 排期`、`## 课后读`（rows 原样放进去）、摘录与读书记录。 */
function bookPage({ title, rows }) {
  return [
    "---",
    "kind: book",
    "status: reading",
    `title: "${title}"`,
    "---",
    "",
    `# ${title}`,
    "",
    "## 排期",
    "",
    "<!-- xuegen:shelf:start -->",
    "| 块 | 日期 | 读什么 |",
    "|---|---|---|",
    "| 1 | 2026-11-16 | Ch1 pp.1–20 |",
    "<!-- xuegen:shelf:end -->",
    "",
    "## 课后读",
    "",
    ...rows,
    "",
    "## 摘录",
    "",
    "## 读书记录",
    "",
  ].join("\n");
}

const HTSP_ROWS = [
  "- [ ] §1.1–1.2 · pp.1–20 · dm-a · 2026-11-17",
  "- [x] §2.1 · pp.21–30 · dm-a · 2026-11-18 · 读于 2026-11-20",
  "- [ ] §1.1 · pp.5–8 · dm-b · 2026-11-19",
];

const ALGO_ROWS = [
  "- [x] §1.2 · pp.21–40 · dm-b · 2026-11-19 · 读于 2026-11-21",
  "- [ ] §3.1 · pp.41–50 · dm-a · 2026-11-20",
];

/** 临时库：两本书、两门课（dm-a 链 how-to-solve-it，dm-b 链 algorithms-4e）。 */
async function makeVault({ padding = 0, courses = ["dm-a", "dm-b"] } = {}) {
  const root = await mkdtemp(join(tmpdir(), "migrate-after-260-"));
  const vault = join(root, "vault");
  const ws = join(root, "ws");
  await mkdir(join(vault, "wiki", "courses"), { recursive: true });
  await mkdir(join(vault, "wiki", "shelf"), { recursive: true });
  await mkdir(ws, { recursive: true });
  const page = (slug) => join(vault, "wiki", "courses", `${slug}.md`);
  if (courses.includes("dm-a")) {
    await writeFile(
      page("dm-a"),
      coursePage({ title: "离散数学", book: "how-to-solve-it", padding }),
    );
  }
  if (courses.includes("dm-b")) {
    await writeFile(page("dm-b"), coursePage({ title: "算法", book: "algorithms-4e" }));
  }
  await writeFile(
    join(vault, "wiki", "shelf", "how-to-solve-it.md"),
    bookPage({ title: "How to Solve It", rows: HTSP_ROWS }),
  );
  await writeFile(
    join(vault, "wiki", "shelf", "algorithms-4e.md"),
    bookPage({ title: "Algorithms", rows: ALGO_ROWS }),
  );
  await writeFile(join(vault, "wiki", "index.md"), INDEX);
  await writeFile(join(vault, "wiki", "log.md"), LOG);
  return { root, vault, ws, page };
}

async function cleanup(fixture) {
  try {
    execFileSync("chmod", ["-R", "u+rwX", fixture.root]);
  } catch {
    /* 已经没了 */
  }
  await rm(fixture.root, { recursive: true, force: true });
}

/** 在临时库里建 jj 仓库并把当前文件提交成基线（同 course-stop.test.mjs 的写法）。 */
async function initJj(vault, root) {
  const config = join(root, "jj-config.toml");
  await writeFile(config, 'user.name = "迁移测试"\nuser.email = "test@example.com"\n');
  const env = { JJ_CONFIG: config };
  const jj = (args) => execFileSync("jj", args, { cwd: vault, encoding: "utf8", env: { ...process.env, ...env } });
  jj(["git", "init"]);
  jj(["commit", "-m", "基线"]);
  return { env, jj };
}

async function cli(args, { expectFail = false, env = {} } = {}) {
  try {
    const { stdout, stderr } = await run(process.execPath, [SCRIPT, ...args], {
      encoding: "utf8",
      env: { ...process.env, ...env },
    });
    if (expectFail) assert.fail(`期望失败但成功：${args.join(" ")}\n${stdout}`);
    return { code: 0, stdout, stderr };
  } catch (error) {
    if (!expectFail) throw error;
    return { code: error.code ?? 1, stdout: error.stdout ?? "", stderr: error.stderr ?? "" };
  }
}

async function cliJson(args, opts) {
  const { stdout } = await cli([...args, "--json"], opts);
  return JSON.parse(stdout);
}

/** 库内这些文件的全文快照（课程页、书页、index、log），用来比对「没变」。 */
async function snapshot(vault) {
  const out = {};
  for (const rel of [
    "wiki/courses/dm-a.md",
    "wiki/courses/dm-b.md",
    "wiki/shelf/how-to-solve-it.md",
    "wiki/shelf/algorithms-4e.md",
    "wiki/index.md",
    "wiki/log.md",
  ]) {
    const file = join(vault, rel);
    if (existsSync(file)) out[rel] = await readFile(file, "utf8");
  }
  return out;
}

/** 课程页 `## 课后读` 一节的行（不含标题）。 */
function afterRows(text) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.trim() === "## 课后读");
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^##\s/.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).filter((line) => line.trim() !== "");
}

// ---- 迁移 ----

test("迁移：两本书两门课各出一节、已读行原样、链着的书页删行留标题、别的书提醒 leftIn", async () => {
  const fixture = await makeVault();
  try {
    const out = await cliJson([fixture.vault, "--workspace", fixture.ws]);
    assert.deepEqual(
      out.courses.map((row) => row.course),
      ["dm-a", "dm-b"],
      "按课程字母序",
    );

    // 行按来源书 slug 的字母序进来：algorithms-4e 的那条在前，链着的 how-to-solve-it 两条在后。
    const a = await readFile(fixture.page("dm-a"), "utf8");
    assert.deepEqual(afterRows(a), [
      "- [ ] §3.1 · pp.41–50 · dm-a · 2026-11-20",
      "- [ ] §1.1–1.2 · pp.1–20 · dm-a · 2026-11-17",
      "- [x] §2.1 · pp.21–30 · dm-a · 2026-11-18 · 读于 2026-11-20",
    ]);
    const b = await readFile(fixture.page("dm-b"), "utf8");
    assert.deepEqual(afterRows(b), [
      "- [x] §1.2 · pp.21–40 · dm-b · 2026-11-19 · 读于 2026-11-21",
      "- [ ] §1.1 · pp.5–8 · dm-b · 2026-11-19",
    ]);

    const h = await readFile(join(fixture.vault, "wiki", "shelf", "how-to-solve-it.md"), "utf8");
    assert.ok(h.includes("## 课后读"), "书页的 `## 课后读` 标题留着");
    assert.ok(!h.includes("dm-a"), "属于 dm-a 的行从书页删掉");
    assert.ok(h.includes("- [ ] §1.1 · pp.5–8 · dm-b · 2026-11-19"), "别的课的行留着");

    const algo = await readFile(join(fixture.vault, "wiki", "shelf", "algorithms-4e.md"), "utf8");
    assert.ok(!algo.includes("dm-b"), "属于 dm-b 的行从书页删掉");
    assert.ok(algo.includes("- [ ] §3.1 · pp.41–50 · dm-a · 2026-11-20"), "别的书的行留着");

    const byCourse = new Map(out.courses.map((row) => [row.course, row]));
    const aRow = byCourse.get("dm-a");
    assert.deepEqual(aRow.books, ["algorithms-4e", "how-to-solve-it"]);
    assert.deepEqual([aRow.open, aRow.done, aRow.added], [2, 1, 3]);
    assert.deepEqual(aRow.leftIn, ["algorithms-4e"]);
    const bRow = byCourse.get("dm-b");
    assert.deepEqual(bRow.books, ["algorithms-4e", "how-to-solve-it"]);
    assert.deepEqual([bRow.open, bRow.done, bRow.added], [1, 1, 2]);
    assert.deepEqual(bRow.leftIn, ["how-to-solve-it"]);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：每门课一次提交，描述是「迁移课后读 <slug> <日期>」；课程页重新上锁 0444", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    await cliJson([fixture.vault, "--workspace", fixture.ws], { env });
    const today = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const date = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    assert.equal(jj(["log", "-r", "@-", "--no-graph", "-T", "description.first_line()"]), `迁移课后读 dm-b ${date}`);
    assert.equal(jj(["log", "-r", "@--", "--no-graph", "-T", "description.first_line()"]), `迁移课后读 dm-a ${date}`);
    assert.equal((await stat(fixture.page("dm-a"))).mode & 0o777, 0o444);
  } finally {
    await cleanup(fixture);
  }
});

test("--dry-run：只算不写，输出 books/open/done，库里一个字节都不变、不留暂存", async () => {
  const fixture = await makeVault();
  try {
    const before = await snapshot(fixture.vault);
    const out = await cliJson([fixture.vault, "--workspace", fixture.ws, "--dry-run"]);
    assert.deepEqual(out.courses, [
      { course: "dm-a", books: ["algorithms-4e", "how-to-solve-it"], open: 2, done: 1 },
      { course: "dm-b", books: ["algorithms-4e", "how-to-solve-it"], open: 1, done: 1 },
    ]);
    assert.deepEqual(await snapshot(fixture.vault), before);
    assert.ok(!existsSync(join(fixture.ws, ".close")), "dry-run 不建暂存目录");
  } finally {
    await cleanup(fixture);
  }
});

test("再跑一次：什么都不变（逐字重复跳过、书页已经没行）", async () => {
  const fixture = await makeVault();
  try {
    await cliJson([fixture.vault, "--workspace", fixture.ws]);
    const after = await snapshot(fixture.vault);
    const again = await cliJson([fixture.vault, "--workspace", fixture.ws]);
    assert.deepEqual(await snapshot(fixture.vault), after, "第二次跑库不变");
    assert.deepEqual(
      again.courses.map((row) => row.added),
      [0, 0],
      "第二次没有新行可搬",
    );
  } finally {
    await cleanup(fixture);
  }
});

test("课程页不存在：那门课跳过不报错，别的课照常搬", async () => {
  const fixture = await makeVault();
  try {
    // 书页里多一条属于没有课程页的课的行。
    const file = join(fixture.vault, "wiki", "shelf", "how-to-solve-it.md");
    const text = await readFile(file, "utf8");
    await writeFile(
      file,
      text.replace(
        "## 课后读\n",
        "## 课后读\n\n- [ ] §9 · pp.99–100 · ghost-course · 2026-11-30\n",
      ),
    );
    const out = await cliJson([fixture.vault, "--workspace", fixture.ws]);
    const ghost = out.courses.find((row) => row.course === "ghost-course");
    assert.deepEqual(ghost, { course: "ghost-course", skipped: "没有课程页" });
    assert.ok(out.courses.some((row) => row.course === "dm-a" && row.added === 3));
    assert.ok(
      (await readFile(file, "utf8")).includes("ghost-course"),
      "没有课程页的课，书页那行不动",
    );
  } finally {
    await cleanup(fixture);
  }
});

test("课程页 199 行也能迁：`## 课后读` 不算课程页行数上限", async () => {
  const baseLines = coursePage({ title: "离散数学", book: "how-to-solve-it" }).split("\n").length;
  const fixture = await makeVault({ padding: 199 - baseLines - 1 });
  try {
    const before = await readFile(fixture.page("dm-a"), "utf8");
    assert.equal(before.split("\n").length, 199, "夹具课程页正好 199 行");
    const out = await cliJson([fixture.vault, "--workspace", fixture.ws]);
    assert.ok(out.courses.some((row) => row.course === "dm-a" && row.added === 3));
    const after = await readFile(fixture.page("dm-a"), "utf8");
    assert.ok(after.includes("## 课后读"), "新节插进去了");
    assert.ok(after.split("\n").length > 200, "文件总行数超过 200 也没被拦（课后读不算）");
  } finally {
    await cleanup(fixture);
  }
});

test("缺 --workspace、库路径不对都报中文错，退出码 1", async () => {
  const fixture = await makeVault();
  try {
    const missing = await cli([fixture.vault], { expectFail: true });
    assert.equal(missing.code, 1);
    assert.match(missing.stderr, /--workspace/);
    const notVault = await cli([join(fixture.root, "nope"), "--workspace", fixture.ws], { expectFail: true });
    assert.equal(notVault.code, 1);
    assert.match(notVault.stderr, /wiki/);
  } finally {
    await cleanup(fixture);
  }
});
