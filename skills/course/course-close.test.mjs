#!/usr/bin/env node
// course-close.mjs 的测试：纯函数一组 + CLI 端到端一组。
// 全部在 os.tmpdir() 下建临时库与临时工作区，绝不触碰真实库、真实工作区或 ~/.xuegen。
// jj 相关用例在临时目录里 `jj git init` 建真仓库；本机没有 jj 时这些用例 skip 并说明。
import { test, skip } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { existsSync, statSync as statSyncSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { parseDiffEntries, withWritable } from "./course-close.mjs";
import { addDays, completedIds, partialLessonIds } from "./course-schedule.mjs";
import { insertRecord } from "./close/end.mjs";

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "course-close.mjs");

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
  "| R1-D1 | 2026-11-10（周二） | 复习：第 1 课 | 笔记 / 检查题 | 不看笔记复述要点 |",
  "<!-- xuegen:schedule:end -->",
].join("\n");

const INDEX = "# 索引\n\n## Courses\n\n- [[courses/epp|离散数学]]\n";
const LOG = "# 学习日志\n\n## 2026-11-08\n\n- 读了 §1.1\n";

/** 一份合法课程页。record 为额外的 Learning Record 段落、subject 为 Relationships 行、book 为链着的书页。 */
function coursePage({ record = "", subject = "- [[subjects/discrete-math|离散数学]]", tail = "", book = null } = {}) {
  return [
    "<!-- xuegen:course-state -->",
    "",
    "# 离散数学（Epp）学习计划",
    "",
    "## Key Facts",
    "",
    "- 当前周：W1 · 命题逻辑",
    "",
    "## This Week",
    "",
    "W1 · 命题逻辑",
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
    book === null ? "[[reading/epp|Epp]] §1.2。" : `[[reading/epp|Epp]] §1.2。[[shelf/${book}|Epp 书页]]`,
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
    "- 完成：D1",
    record,
    tail,
    "## Relationships",
    "",
    subject,
    "",
  ].join("\n");
}

/** 收课时在课程页里追加一条记录（在 ## Relationships 前插入）。 */
function withCloseRecord(text, id = "D1") {
  return text.replace(
    "## Relationships",
    `### 2026-11-09-02\n\n- 收课：讲了第二节。\n- 完成：${id}\n\n## Relationships`,
  );
}

const CONCEPT = (subject = "discrete-math", name = "truth-table") =>
  `---\ntitle: 真值表\nsources:\n  - [[reading/epp|Epp]] §1.1\n---\n\n# 真值表\n\n定义。\n`;

/** 一份带 `## 排期` 的书页；`## 课后读` 由 after-read 插在排期之后、摘录之前。 */
const BOOK = [
  "---",
  "title: Epp",
  "---",
  "",
  "# Epp",
  "",
  "## 排期",
  "",
  "<!-- xuegen:shelf:start -->",
  "| 块 | 日期 | 读什么 |",
  "|---|---|---|",
  "| 1 | 2026-11-09 | Ch1 pp.1–9 |",
  "<!-- xuegen:shelf:end -->",
  "",
  "## 摘录",
  "",
  "## 读书记录",
  "",
].join("\n");

/** 临时根目录：{root, vault, ws}，库里有课程页、index.md、log.md、records 目录、概念目录；book 为链着的书页。 */
async function makeVault({ slug = "epp", book = null } = {}) {
  const root = await mkdtemp(join(tmpdir(), "course-close-"));
  const vault = join(root, "vault");
  const ws = join(root, "ws");
  await mkdir(join(vault, "wiki", "courses", slug, "records"), { recursive: true });
  await mkdir(join(vault, "wiki", "knowledge", "concepts", "discrete-math"), { recursive: true });
  await mkdir(join(vault, "wiki", "knowledge", "flashcards", "discrete-math"), { recursive: true });
  await mkdir(ws, { recursive: true });
  if (book !== null) {
    await mkdir(join(vault, "wiki", "shelf"), { recursive: true });
    await writeFile(join(vault, "wiki", "shelf", `${book}.md`), BOOK);
  }
  const page = join(vault, "wiki", "courses", `${slug}.md`);
  await writeFile(page, coursePage({ book }));
  await chmod(page, 0o444);
  await chmod(join(vault, "wiki", "courses", slug), 0o755);
  await chmod(join(vault, "wiki", "courses"), 0o755);
  await writeFile(join(vault, "wiki", "index.md"), INDEX);
  await writeFile(join(vault, "wiki", "log.md"), LOG);
  return { root, vault, ws, page };
}

async function cleanup(fixture) {
  // 只读锁会挡住 rm -r 的某些实现，先尽量放开。
  try {
    execFileSync("chmod", ["-R", "u+rwX", fixture.root]);
  } catch {
    /* 已经没了 */
  }
  await rm(fixture.root, { recursive: true, force: true });
}

/** 跑 CLI；expectFail 时返回 { code, stdout, stderr } 而不是抛错。 */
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

const mode = async (path) => (await stat(path)).mode & 0o777;

/** `check --json` 的完整输出，即使 check 判不通过（退出码 1）也把 stdout 解析出来。 */
async function cliJsonAllowFail(staging, env) {
  try {
    const { stdout } = await cli(["check", staging, "--json"], { env });
    return JSON.parse(stdout);
  } catch (error) {
    return JSON.parse(error.stdout ?? "{}");
  }
}

// ══ 纯函数 ══

test("parseDiffEntries：状态词转单字母、重命名给两路径、JSON 转义的制表符与引号不乱", () => {
  assert.deepEqual(parseDiffEntries('modified\t"wiki/a.md"\t"wiki/a.md"\nadded\t"wiki/b.md"\t"wiki/b.md"\n'), [
    { status: "M", paths: ["wiki/a.md"] },
    { status: "A", paths: ["wiki/b.md"] },
  ]);
  assert.deepEqual(parseDiffEntries('renamed\t"wiki/a.md"\t"wiki/b.md"\n'), [
    { status: "R", paths: ["wiki/a.md", "wiki/b.md"] },
  ]);
  assert.deepEqual(parseDiffEntries('removed\t"wiki/a.md"\t"wiki/a.md"\n'), [{ status: "D", paths: ["wiki/a.md"] }]);
  // 路径里带制表符、引号、花括号都没问题：JSON 会转义掉
  assert.deepEqual(parseDiffEntries('modified\t"w/a\\tb.md"\t"w/a\\tb.md"\n')[0].paths, ["w/a\tb.md"]);
  assert.deepEqual(parseDiffEntries('modified\t"w/{a => b}.md"\t"w/{a => b}.md"\n')[0].paths, ["w/{a => b}.md"]);
  assert.deepEqual(parseDiffEntries("\n\n"), []);
});

test("withWritable：同步抛错也恢复 mode，返回 Promise 时等它结束再恢复", async () => {
  const root = await mkdtemp(join(tmpdir(), "course-close-writable-"));
  try {
    const dir = join(root, "locked");
    await mkdir(dir);
    await chmod(dir, 0o555);
    assert.equal(await mode(dir), 0o555);
    assert.throws(
      () =>
        withWritable(dir, () => {
          assert.equal(statSyncSync(dir).mode & 0o777, 0o755, "进去时临时放开写");
          throw new Error("炸");
        }),
      /炸/,
    );
    assert.equal(await mode(dir), 0o555, "同步抛错后仍恢复原 mode");
    await assert.rejects(
      withWritable(dir, async () => {
        assert.equal(await mode(dir), 0o755, "异步进同里临时放开写");
        throw new Error("炸异步");
      }),
      /炸异步/,
    );
    assert.equal(await mode(dir), 0o555, "异步失败后仍恢复原 mode");
    const value = await withWritable(dir, async () => 42);
    assert.equal(value, 42);
    assert.equal(await mode(dir), 0o555);
    assert.equal(withWritable(dir, () => "同步返回"), "同步返回");
    assert.equal(await mode(dir), 0o555);
  } finally {
    await cleanup({ root });
  }
});

// ══ CLI 端到端 ══

test("stage → 改 → check → commit：文件落盘、上锁、manifest 基线正确", async () => {
  const fixture = await makeVault();
  try {
    const staged = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const staging = staged.staging;
    assert.match(staging, /\/\.close\/epp-\d{8}-\d{6}$/);
    const manifest = JSON.parse(await readFile(join(staging, "manifest.json"), "utf8"));
    assert.equal(manifest.version, 1);
    assert.equal(manifest.slug, "epp");
    assert.equal(manifest.subject, "discrete-math");
    assert.deepEqual(Object.keys(manifest.base).sort(), [
      "wiki/courses/epp.md",
      "wiki/index.md",
      "wiki/log.md",
    ]);
    assert.equal(await mode(join(staging, "wiki", "courses", "epp.md")), 0o644, "镜像可写");

    // 未改动时 check 通过且没有待提交文件（warnings 始终带，空库没有要提醒的）
    const before = await cliJson(["check", staging]);
    assert.deepEqual(before, { ok: true, problems: [], changes: [], warnings: [] });

    await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage()));
    const concept = join(staging, "wiki", "knowledge", "concepts", "discrete-math", "truth-table.md");
    await mkdir(dirname(concept), { recursive: true });
    await writeFile(concept, CONCEPT());
    await writeFile(join(staging, "wiki", "log.md"), `${LOG}- 收课：epp D1\n`);

    const checked = await cliJson(["check", staging]);
    assert.equal(checked.ok, true, JSON.stringify(checked.problems));
    assert.deepEqual(
      checked.changes.map((change) => [change.path, change.action]).sort(),
      [
        ["wiki/courses/epp.md", "update"],
        ["wiki/knowledge/concepts/discrete-math/truth-table.md", "create"],
        ["wiki/log.md", "update"],
      ],
    );

    const committed = await cliJson(["commit", staging]);
    assert.equal(committed.committed, true);
    assert.equal(committed.jj, "skipped", "库不在 jj 下时跳过");
    assert.equal(await readFile(join(fixture.vault, "wiki", "courses", "epp.md"), "utf8"), withCloseRecord(coursePage()));
    assert.equal(await readFile(join(fixture.vault, "wiki", "log.md"), "utf8"), `${LOG}- 收课：epp D1\n`);
    assert.equal(await readFile(join(fixture.vault, "wiki", "knowledge", "concepts", "discrete-math", "truth-table.md"), "utf8"), CONCEPT());
    assert.equal(await readFile(join(fixture.vault, "wiki", "index.md"), "utf8"), INDEX, "没改的文件原样");

    // 锁：课程页与 records 目录只读，概念页与 index/log 保持 0644，wiki/courses 本身不动
    assert.equal(await mode(fixture.page), 0o444);
    assert.equal(await mode(join(fixture.vault, "wiki", "courses", "epp")), 0o555);
    assert.equal(await mode(join(fixture.vault, "wiki", "courses", "epp", "records")), 0o555);
    assert.equal(await mode(join(fixture.vault, "wiki", "courses")), 0o755);
    assert.equal(await mode(join(fixture.vault, "wiki", "knowledge", "concepts", "discrete-math", "truth-table.md")), 0o644);
    assert.equal(await mode(join(fixture.vault, "wiki", "log.md")), 0o644);
    assert.ok(existsSync(join(staging, "committed")));
    assert.ok(!existsSync(join(fixture.ws, ".close", "journal.json")));
    assert.deepEqual(
      (await readdir(join(fixture.vault, "wiki"))).filter((name) => name.includes("close-tmp")),
      [],
      "库里不留临时文件",
    );
  } finally {
    await cleanup(fixture);
  }
});

test("stage --json 返回 brief：recordId 是今天第几条、记录数与概念目录现成", async () => {
  const fixture = await makeVault();
  try {
    const staged = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-09"]);
    assert.match(staged.staging, /\/\.close\/epp-\d{8}-\d{6}$/);
    assert.equal(staged.brief.today, "2026-11-09");
    assert.equal(staged.brief.recordId, "2026-11-09-02", "课程页已有 2026-11-09-01");
    assert.deepEqual(staged.brief.records, { count: 1, archiveAfterThis: false });
    assert.equal(staged.brief.concepts.dir, "wiki/knowledge/concepts/discrete-math/");
  } finally {
    await cleanup(fixture);
  }
});

test("archive 端到端：第 3 条记录触发归档，check 过、commit 后 records 落库、页面只剩 2 条", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const three = coursePage().replace(
      "## Relationships",
      "### 2026-11-09-02\n\n- 记一笔。\n- 完成：D2\n\n### 2026-11-10-01\n\n- 记一笔。\n\n## Relationships",
    );
    await writeFile(join(staging, "wiki", "courses", "epp.md"), three);
    const archived = await cliJson(["archive", staging]);
    assert.deepEqual(archived.moved, ["2026-11-09-01"]);
    assert.deepEqual(archived.months, ["2026-11"]);
    const checked = await cliJson(["check", staging]);
    assert.equal(checked.ok, true, JSON.stringify(checked.problems));
    const committed = await cliJson(["commit", staging]);
    assert.equal(committed.committed, true);
    const nov = await readFile(join(fixture.vault, "wiki", "courses", "epp", "records", "2026-11.md"), "utf8");
    assert.match(nov, /### 2026-11-09-01\n\n- 讲了 §1.1。\n- 完成：D1\n/, "挪走的块原样落库");
    const page = await readFile(fixture.page, "utf8");
    assert.ok(!page.includes("### 2026-11-09-01"), "课程页只剩最新 2 条");
    assert.ok(page.includes("### 2026-11-09-02") && page.includes("### 2026-11-10-01"));
    assert.match(page, /- 归档：2026 年 11 月的收课记录见 \[\[courses\/epp\/records\/2026-11\]\] · 完成：D1/);
  } finally {
    await cleanup(fixture);
  }
});

test("check 不通过时 exit 1，--json 仍输出问题清单，库和暂存都不动", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    await writeFile(join(staging, "wiki", "log.md"), "# 学习日志\n\n- 换掉基线\n");
    const failed = await cli(["check", staging, "--json"], { expectFail: true });
    assert.equal(failed.code, 1);
    const result = JSON.parse(failed.stdout);
    assert.equal(result.ok, false);
    assert.equal(result.problems[0].kind, "append-only");
    assert.equal(await readFile(join(fixture.vault, "wiki", "log.md"), "utf8"), LOG, "库没变");
    const plain = await cli(["check", staging], { expectFail: true });
    assert.match(plain.stdout, /check: 未通过/);
  } finally {
    await cleanup(fixture);
  }
});

test("冲突：暂存后库里被改 → check 与 commit 都拒绝，commit 什么都不写", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    await writeFile(join(staging, "wiki", "log.md"), `${LOG}- 收课\n`);
    await chmod(fixture.page, 0o644);
    await writeFile(fixture.page, `${coursePage()}\n- 别人在外面改的一行\n`);
    const failed = await cli(["check", staging, "--json"], { expectFail: true });
    assert.equal(failed.code, 1);
    const parsed = JSON.parse(failed.stdout);
    assert.deepEqual(parsed.problems.map((p) => [p.path, p.kind]), [["wiki/courses/epp.md", "conflict"]]);

    const commitFailed = await cli(["commit", staging], { expectFail: true });
    assert.match(commitFailed.stderr, /校验未通过（什么都不写）/);
    assert.match(await readFile(join(fixture.vault, "wiki", "log.md"), "utf8"), /- 读了 §1\.1/, "库里 log 仍是基线");
    assert.ok(!existsSync(join(fixture.ws, ".close", "journal.json")));
  } finally {
    await cleanup(fixture);
  }
});

test("冲突：暂存里新加的文件库里已经有了 → 提示先 add", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const rel = "wiki/knowledge/concepts/discrete-math/existing.md";
    await mkdir(dirname(join(staging, rel)), { recursive: true });
    await writeFile(join(staging, rel), CONCEPT());
    await writeFile(join(fixture.vault, rel), "---\nsources: x\n---\n库里原有\n");
    const failed = await cli(["check", staging, "--json"], { expectFail: true });
    const parsed = JSON.parse(failed.stdout);
    assert.deepEqual(parsed.problems.map((p) => [p.path, p.kind]), [[rel, "conflict"]]);
    assert.match(parsed.problems[0].detail, /先用 add/);
  } finally {
    await cleanup(fixture);
  }
});

test("课程页：完成 id 不在排期、新增概念页缺 sources 被拒；超过 200 行只提醒不拦", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage(), "D9"));
    const badId = JSON.parse((await cli(["check", staging, "--json"], { expectFail: true })).stdout);
    assert.deepEqual(badId.problems.map((p) => p.kind), ["course-page"]);
    assert.match(badId.problems[0].detail, /不在排期表：D9/);

    await writeFile(join(staging, "wiki", "courses", "epp.md"), `${coursePage()}\n${"## 附注\n\n".repeat(120)}`);
    const tooLong = await cliJson(["check", staging]);
    assert.equal(tooLong.ok, true, JSON.stringify(tooLong.problems));
    assert.ok(tooLong.warnings.some((warning) => /超过 200 行/.test(warning)), JSON.stringify(tooLong.warnings));

    await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage()));
    const rel = "wiki/knowledge/concepts/discrete-math/no-sources.md";
    await mkdir(dirname(join(staging, rel)), { recursive: true });
    await writeFile(join(staging, rel), "---\ntitle: 没来源\n---\n\n# 没来源\n");
    const noSources = JSON.parse((await cli(["check", staging, "--json"], { expectFail: true })).stdout);
    assert.deepEqual(noSources.problems.map((p) => [p.path, p.kind]), [[rel, "concept-page"]]);
    assert.match(noSources.problems[0].detail, /sources/);
  } finally {
    await cleanup(fixture);
  }
});

test("超过 200 行同时「完成：」写了排期外的课次 → 照样被拒，只报课次这一条", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const longPage = `${withCloseRecord(coursePage(), "D9")}\n${"## 附注\n\n".repeat(120)}`;
    await writeFile(join(staging, "wiki", "courses", "epp.md"), longPage);
    const failed = await cli(["check", staging, "--json"], { expectFail: true });
    assert.equal(failed.code, 1);
    const parsed = JSON.parse(failed.stdout);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.problems.length, 1, JSON.stringify(parsed.problems));
    assert.match(parsed.problems[0].detail, /不在排期表：D9/);
    assert.ok(parsed.warnings.some((warning) => /超过 200 行/.test(warning)));
  } finally {
    await cleanup(fixture);
  }
});

test("暂存里出现指向库内的符号链接 → 报 owner 并拒绝提交", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    await mkdir(join(staging, "wiki", "courses", "epp"), { recursive: true });
    await symlink(join(fixture.vault, "wiki", "index.md"), join(staging, "wiki", "courses", "epp", "link.md"));
    const failed = await cli(["check", staging, "--json"], { expectFail: true });
    const parsed = JSON.parse(failed.stdout);
    assert.deepEqual(parsed.problems.map((p) => [p.path, p.kind]), [["wiki/courses/epp/link.md", "owner"]]);
    assert.match(parsed.problems[0].detail, /符号链接/);
    const commitFailed = await cli(["commit", staging], { expectFail: true });
    assert.match(commitFailed.stderr, /校验未通过/);
  } finally {
    await cleanup(fixture);
  }
});

test("暂存里出现不属于本课的路径（含符号链接目录）→ 报 owner", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    // 直接往暂存根放一个 wiki/profile.md（不在 courses/epp 下，也不在本科目概念目录下）
    await mkdir(join(staging, "wiki"), { recursive: true });
    await writeFile(join(staging, "wiki", "profile.md"), "# 资料\n");
    // 再放一个指向库里的符号链接目录（不跟随）
    await symlink(join(fixture.vault, "wiki", "knowledge"), join(staging, "wiki", "linked"));
    const failed = await cli(["check", staging, "--json"], { expectFail: true });
    const parsed = JSON.parse(failed.stdout);
    const byPath = Object.fromEntries(parsed.problems.map((p) => [p.path, p.kind]));
    assert.equal(byPath["wiki/profile.md"], "owner");
    assert.equal(byPath["wiki/linked"], "owner");
    assert.match(parsed.problems.find((p) => p.path === "wiki/linked").detail, /符号链接/);
    const commitFailed = await cli(["commit", staging], { expectFail: true });
    assert.match(commitFailed.stderr, /路径不属于这门课/);
  } finally {
    await cleanup(fixture);
  }
});

test("只追加与不删行：log.md 只能末尾追加、index.md 不得删基线行（端到端）", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    // log.md：把基线的一行改掉 → append-only
    await writeFile(join(staging, "wiki", "log.md"), LOG.replace("读了 §1.1", "读了 §1.2"));
    // index.md：删掉一行 → deleted-lines
    await writeFile(join(staging, "wiki", "index.md"), INDEX.replace("- [[courses/epp|离散数学]]\n", ""));
    const failed = await cli(["check", staging, "--json"], { expectFail: true });
    const parsed = JSON.parse(failed.stdout);
    assert.deepEqual(
      parsed.problems.map((p) => [p.path, p.kind]).sort(),
      [
        ["wiki/index.md", "deleted-lines"],
        ["wiki/log.md", "append-only"],
      ],
    );
    assert.match(parsed.problems.find((p) => p.kind === "append-only").detail, /第 \d+ 行/);
    assert.match(parsed.problems.find((p) => p.kind === "deleted-lines").detail, /courses\/epp/);

    // 改成合法的追加/只在末尾加行就能过
    await writeFile(join(staging, "wiki", "log.md"), `${LOG}- 追加一行\n`);
    await writeFile(join(staging, "wiki", "index.md"), `${INDEX}- [[courses/algo|算法]]\n`);
    const ok = await cliJson(["check", staging]);
    assert.equal(ok.ok, true, JSON.stringify(ok.problems));
    assert.deepEqual(
      ok.changes.map((change) => [change.path, change.action]).sort(),
      [
        ["wiki/index.md", "update"],
        ["wiki/log.md", "update"],
      ],
    );
  } finally {
    await cleanup(fixture);
  }
});

test("stage 半途失败（库里缺 index.md）不留空暂存目录，下次 stage 不被堵", async () => {
  const fixture = await makeVault();
  try {
    await chmod(join(fixture.vault, "wiki", "index.md"), 0o644);
    await rm(join(fixture.vault, "wiki", "index.md"));
    const failed = await cli(["stage", fixture.vault, "epp", "--workspace", fixture.ws], { expectFail: true });
    assert.match(failed.stderr, /库里缺少 wiki\/index\.md/);
    assert.ok(!existsSync(join(fixture.ws, ".close")) || (await readdir(join(fixture.ws, ".close"))).length === 0);

    await writeFile(join(fixture.vault, "wiki", "index.md"), INDEX);
    const ok = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    assert.ok(existsSync(join(ok.staging, "manifest.json")));
  } finally {
    await cleanup(fixture);
  }
});

test("什么都没改时 commit 也不报错：没有变更、不写库、不留 journal", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const result = await cliJson(["commit", staging]);
    assert.deepEqual(result, { committed: true, changes: [], jj: "skipped", board: "ok" });
    assert.equal(await mode(fixture.page), 0o444, "没变更也保持锁");
    assert.ok(!existsSync(join(fixture.ws, ".close", "journal.json")));
  } finally {
    await cleanup(fixture);
  }
});

test("讲义提交：只改 lectures/ 下的 .md 通过，库里有这份讲义", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const rel = "wiki/courses/epp/lectures/2026-12-09-d5.md";
    const abs = join(staging, rel);
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, "---\nkind: lecture-notes\n---\n\n# D5\n");

    const result = await cliJson(["commit", staging, "--label", "讲义"]);
    assert.equal(result.committed, true);
    assert.deepEqual(result.changes, [{ path: rel, action: "create" }]);
    assert.equal(await readFile(join(fixture.vault, rel), "utf8"), "---\nkind: lecture-notes\n---\n\n# D5\n");
  } finally {
    await cleanup(fixture);
  }
});

test("讲义提交：改 raw/ 下的原文或课程页都被拒，什么都不写", async () => {
  const fixture = await makeVault();
  try {
    const raw = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const rawRel = "wiki/courses/epp/lectures/raw/2026-12-09-01234567.md";
    const rawAbs = join(raw.staging, rawRel);
    await mkdir(dirname(rawAbs), { recursive: true });
    await writeFile(rawAbs, "原文\n");
    const rawFail = await cli(["commit", raw.staging, "--label", "讲义"], { expectFail: true });
    assert.match(rawFail.stderr, /讲义提交只能新增或改 wiki\/courses\/epp\/lectures\/ 下的讲义文件/);
    assert.ok(!existsSync(join(fixture.vault, rawRel)), "原文没写进库");
    await cli(["abort", raw.staging]);

    const page = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    await writeFile(join(page.staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage()));
    const pageFail = await cli(["commit", page.staging, "--label", "讲义"], { expectFail: true });
    assert.match(pageFail.stderr, /讲义提交只能新增或改 wiki\/courses\/epp\/lectures\/ 下的讲义文件/);
    assert.equal(await readFile(fixture.page, "utf8"), coursePage(), "课程页没动");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：讲义提交记「讲义 <slug> <日期>」，undo 找不到它", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    const rel = "wiki/courses/epp/lectures/2026-12-09-d5.md";
    const abs = join(staging, rel);
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, "---\nkind: lecture-notes\n---\n\n# D5\n");
    await cliJson(["commit", staging, "--label", "讲义"], { env });

    const description = execFileSync(
      "jj",
      ["log", "-r", 'description(glob:"讲义 epp *")', "--no-graph", "-T", "description", "--limit", "1"],
      { cwd: fixture.vault, encoding: "utf8", env: { ...process.env, ...env } },
    ).trim();
    assert.match(description, /^讲义 epp \d{4}-\d{2}-\d{2}$/);

    const failed = await cli(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { expectFail: true, env });
    assert.match(failed.stderr, /没有找到这门课的收课提交/);
  } finally {
    await cleanup(fixture);
  }
});

test("重复 stage 拒绝；commit 后可以再 stage；abort 删暂存；已提交不能 abort", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const dup = await cli(["stage", fixture.vault, "epp", "--workspace", fixture.ws], { expectFail: true });
    assert.match(dup.stderr, /这门课已有未提交的暂存/);

    await writeFile(join(staging, "wiki", "log.md"), `${LOG}- 追加\n`);
    await cliJson(["commit", staging]);
    const again = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    assert.notEqual(again.staging, staging);

    await cli(["abort", again.staging]);
    assert.ok(!existsSync(again.staging), "abort 后暂存目录没了");
    const abortCommitted = await cli(["abort", staging], { expectFail: true });
    assert.match(abortCommitted.stderr, /已提交，不能 abort/);
  } finally {
    await cleanup(fixture);
  }
});

test("add：越界路径、库里没有的文件、重复 add 都拒绝；合法 add 记进基线", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const rel = "wiki/knowledge/concepts/discrete-math/covered.md";
    await writeFile(join(fixture.vault, rel), CONCEPT());
    const added = await cliJson(["add", staging, rel]);
    assert.equal(added.added, rel);
    const manifest = JSON.parse(await readFile(join(staging, "manifest.json"), "utf8"));
    assert.ok(manifest.base[rel], "基线里记了新文件");
    assert.equal(await mode(join(staging, rel)), 0o644);

    assert.match(
      (await cli(["add", staging, rel], { expectFail: true })).stderr,
      /已在暂存清单里/,
    );
    assert.match(
      (await cli(["add", staging, "wiki/profile.md"], { expectFail: true })).stderr,
      /不属于本课/,
    );
    assert.match(
      (await cli(["add", staging, "wiki/courses/epp/../profile.md"], { expectFail: true })).stderr,
      /不属于本课/,
    );
    assert.match(
      (await cli(["add", staging, "wiki/index.md"], { expectFail: true })).stderr,
      /已在暂存清单里/,
    );
    assert.match(
      (await cli(["add", staging, "wiki/courses/epp/missing.md"], { expectFail: true })).stderr,
      /库里没有这个文件/,
    );
  } finally {
    await cleanup(fixture);
  }
});

test("recover：journal + 部分已 rename 时补完剩下文件，连跑两次第二次什么都不做", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const relPage = "wiki/courses/epp.md";
    const relLog = "wiki/log.md";
    const newPage = withCloseRecord(coursePage());
    const newLog = `${LOG}- 收课：epp D1\n`;
    await writeFile(join(staging, relPage), newPage);
    await writeFile(join(staging, relLog), newLog);

    // 手工模拟一次崩溃：两个临时文件都写好、日志已落盘，但只有一个 rename 完成。
    const tmpPage = join(fixture.vault, "wiki", "courses", ".epp.md.close-tmp-9999");
    const tmpLog = join(fixture.vault, "wiki", ".log.md.close-tmp-9999");
    await chmod(join(fixture.vault, "wiki", "courses"), 0o755);
    await chmod(fixture.page, 0o644);
    await writeFile(tmpPage, newPage);
    // 第一个 rename 已经完成：临时文件不在，目标已是新内容。
    await writeFile(tmpLog, newLog);
    const journal = {
      staging,
      vault: fixture.vault,
      slug: "epp",
      files: [
        { path: relPage, tmp: tmpPage },
        { path: relLog, tmp: tmpLog },
      ],
      startedAt: "2026-11-09T00:00:00.000Z",
    };
    await mkdir(join(fixture.ws, ".close"), { recursive: true });
    await writeFile(join(fixture.ws, ".close", "journal.json"), `${JSON.stringify(journal, null, 2)}\n`);

    const recovered = await cliJson(["recover", fixture.vault, "--workspace", fixture.ws]);
    assert.equal(recovered.recovered, "epp");
    assert.equal(await readFile(join(fixture.vault, relPage), "utf8"), newPage);
    assert.equal(await readFile(join(fixture.vault, relLog), "utf8"), newLog);
    assert.equal(await mode(fixture.page), 0o444, "补完后上锁");
    assert.equal(await mode(join(fixture.vault, "wiki", "courses", "epp")), 0o555);
    assert.ok(!existsSync(tmpLog));
    assert.ok(!existsSync(join(fixture.ws, ".close", "journal.json")));
    assert.ok(existsSync(join(staging, "committed")), "补完的暂存标记已提交");

    const second = await cliJson(["recover", fixture.vault, "--workspace", fixture.ws]);
    assert.equal(second.recovered, null);
    const plain = await cli(["recover", fixture.vault, "--workspace", fixture.ws]);
    assert.match(plain.stdout, /没有中断的收课/);
  } finally {
    await cleanup(fixture);
  }
});

test("recover 会由其它命令自动触发（check 前先补完上次中断的收课）", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const relLog = "wiki/log.md";
    const newLog = `${LOG}- 收课：epp D1\n`;
    await writeFile(join(staging, relLog), newLog);
    const tmpLog = join(fixture.vault, "wiki", ".log.md.close-tmp-8888");
    await writeFile(tmpLog, newLog);
    const journal = {
      staging,
      vault: fixture.vault,
      slug: "epp",
      files: [{ path: relLog, tmp: tmpLog }],
      startedAt: "2026-11-09T00:00:00.000Z",
    };
    await mkdir(join(fixture.ws, ".close"), { recursive: true });
    await writeFile(join(fixture.ws, ".close", "journal.json"), `${JSON.stringify(journal)}\n`);

    // 补完之后库里是新内容、manifest 基线是旧的，这份暂存已被标记提交，不该再 check；
    // 这里只验证「其它命令开头会自动补完」：stderr 有提示、文件已落盘。
    const checked = await cli(["check", staging, "--json"], { expectFail: true });
    assert.match(checked.stderr, /已补完上次中断的收课：epp/);
    assert.equal(await readFile(join(fixture.vault, relLog), "utf8"), newLog);
    assert.ok(!existsSync(join(fixture.ws, ".close", "journal.json")));
  } finally {
    await cleanup(fixture);
  }
});

test("commit 在 journal 之前失败：清掉临时文件、库不变、不留 journal", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    // 让库里的父路径是「文件」而不是目录：mkdir 会失败，发生在写 journal 之前。
    await writeFile(join(fixture.vault, "wiki", "knowledge", "concepts", "discrete-math", "blocker"), "我是文件\n");
    const rel = "wiki/knowledge/concepts/discrete-math/blocker/x.md";
    await mkdir(dirname(join(staging, rel)), { recursive: true });
    await writeFile(join(staging, rel), CONCEPT());
    await writeFile(join(staging, "wiki", "log.md"), `${LOG}- 收课\n`);

    assert.equal((await cliJson(["check", staging])).ok, true, "check 本身是过的");
    const failed = await cli(["commit", staging], { expectFail: true });
    assert.match(failed.stderr, /提交失败（journal 未写，临时文件已清理）/);
    assert.ok(!existsSync(join(fixture.ws, ".close", "journal.json")));
    assert.match(await readFile(join(fixture.vault, "wiki", "log.md"), "utf8"), /- 读了 §1\.1/, "库没变");
    const leftovers = (await readdir(join(fixture.vault, "wiki"))).filter((name) => name.includes("close-tmp"));
    assert.deepEqual(leftovers, [], "临时文件已清理");

    // 清掉障碍后重跑 commit：暂存目录仍可用（没被误标 committed）
    await rm(join(fixture.vault, "wiki", "knowledge", "concepts", "discrete-math", "blocker"));
    const retry = await cliJson(["commit", staging]);
    assert.equal(retry.committed, true);
    assert.match(await readFile(join(fixture.vault, "wiki", "log.md"), "utf8"), /- 收课/);
  } finally {
    await cleanup(fixture);
  }
});

test("commit 在 journal 之后失败（macOS 不可改名）→ 报提交中断，recover 补完", { skip: process.platform !== "darwin" }, async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const newPage = withCloseRecord(coursePage());
    await writeFile(join(staging, "wiki", "courses", "epp.md"), newPage);
    // 目标文件加 uchg（用户级不可变）：rename 覆盖它会 EPERM，正好卡在 journal 之后。
    execFileSync("chflags", ["uchg", fixture.page]);
    const failed = await cli(["commit", staging], { expectFail: true });
    assert.match(failed.stderr, /提交中断/);
    assert.match(failed.stderr, /会自动补完/);
    const journalFile = join(fixture.ws, ".close", "journal.json");
    assert.ok(existsSync(journalFile), "journal 留着给 recover");

    execFileSync("chflags", ["nouchg", fixture.page]);
    const recovered = await cliJson(["recover", fixture.vault, "--workspace", fixture.ws]);
    assert.equal(recovered.recovered, "epp");
    assert.equal(await readFile(fixture.page, "utf8"), newPage);
    assert.ok(!existsSync(journalFile));
  } finally {
    try {
      execFileSync("chflags", ["nouchg", fixture.page]);
    } catch {
      /* 已经没了 */
    }
    await cleanup(fixture);
  }
});

// ---- jj：A 节两条修复 ----

/** 在临时库里建 jj 仓库并把当前文件提交成基线。 */
async function initJj(vault, root) {
  const config = join(root, "jj-config.toml");
  await writeFile(config, 'user.name = "收课测试"\nuser.email = "test@example.com"\n');
  const env = { JJ_CONFIG: config };
  const jj = (args) => execFileSync("jj", args, { cwd: vault, encoding: "utf8", env: { ...process.env, ...env } });
  jj(["git", "init"]);
  jj(["commit", "-m", "基线"]);
  return { env, jj };
}

/** 走一遍 stage → 改 → commit，返回 { staging, result, id }。 */
async function closeCourse(fixture, env, slug, edit) {
  const { staging } = await cliJson(["stage", fixture.vault, slug, "--workspace", fixture.ws], { env });
  await edit(staging);
  const result = await cliJson(["commit", staging], { env });
  const id = execFileSync(
    "jj",
    ["log", "-r", `description(glob:"收课 ${slug} *")`, "--no-graph", "-T", "commit_id", "--limit", "1"],
    { cwd: fixture.vault, encoding: "utf8", env: { ...process.env, ...env } },
  ).trim();
  return { staging, result, id };
}

jjTest("jj：收课提交只收本次写入的文件，库里别的未提交改动留在工作副本", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture.vault, fixture.root);
    // 用户在 Obsidian 里刚改的东西：一个不相关的文件 + 一条没提交的笔记行。
    await writeFile(join(fixture.vault, "wiki", "profile.md"), "# 我的资料\n\n- 手写未提交\n");
    const jj = (args) => execFileSync("jj", args, { cwd: fixture.vault, encoding: "utf8", env: { ...process.env, ...env } });

    const { result, id } = await closeCourse(fixture, env, "epp", async (staging) => {
      await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage()));
      await writeFile(join(staging, "wiki", "log.md"), `${LOG}- 收课：epp D1\n`);
    });
    assert.equal(result.jj, "ok");

    const summary = jj(["diff", "-r", id, "--summary"])
      .trim()
      .split("\n")
      .map((line) => line.slice(1).trim())
      .sort();
    assert.deepEqual(
      summary,
      ["wiki/_generated/courses.html", "wiki/_generated/courses.md", "wiki/courses/epp.md", "wiki/log.md"],
      "收课提交里是本次文件加重画的两份看板",
    );
    const status = jj(["st"]);
    assert.match(status, /wiki\/profile\.md/, "无关改动仍在工作副本里未提交");
    assert.doesNotMatch(status, /wiki\/courses\/epp\.md/, "本次文件已被提交");
    assert.equal(await readFile(join(fixture.vault, "wiki", "profile.md"), "utf8"), "# 我的资料\n\n- 手写未提交\n");

    // 撤销这次收课也不会连带撤掉无关改动
    const undone = await cliJson(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    assert.equal(undone.undone, id);
    assert.match(jj(["st"]), /wiki\/profile\.md/);
    assert.equal(await readFile(join(fixture.vault, "wiki", "profile.md"), "utf8"), "# 我的资料\n\n- 手写未提交\n");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：收课之后同页又被改（工作副本）→ undo 拒绝且什么都不动", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture.vault, fixture.root);
    const closed = withCloseRecord(coursePage());
    await closeCourse(fixture, env, "epp", async (staging) => {
      await writeFile(join(staging, "wiki", "courses", "epp.md"), closed);
    });
    // 用户收课后又在 Obsidian 里改了同一页（还没提交）
    await chmod(fixture.page, 0o644);
    const later = `${closed}- 用户后来又改的一行\n`;
    await writeFile(fixture.page, later);

    const failed = await cli(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { expectFail: true, env });
    assert.match(failed.stderr, /这次收课之后 wiki\/courses\/epp\.md 又被改过，不能直接撤销/);
    assert.equal(await readFile(fixture.page, "utf8"), later, "用户的改动没被盖掉");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：收课之后同页又被改（已有提交）→ undo 拒绝且什么都不动", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture.vault, fixture.root);
    const closed = withCloseRecord(coursePage());
    await closeCourse(fixture, env, "epp", async (staging) => {
      await writeFile(join(staging, "wiki", "courses", "epp.md"), closed);
    });
    const jj = (args) => execFileSync("jj", args, { cwd: fixture.vault, encoding: "utf8", env: { ...process.env, ...env } });
    await chmod(fixture.page, 0o644);
    await writeFile(fixture.page, `${closed}- 手工又改一次\n`);
    jj(["commit", "-m", "手工改动", "--", '"wiki/courses/epp.md"']);

    const failed = await cli(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { expectFail: true, env });
    assert.match(failed.stderr, /又被改过，不能直接撤销/);
    assert.match(await readFile(fixture.page, "utf8"), /手工又改一次/);
    assert.doesNotMatch(jj(["log", "--no-graph", "-T", "description.first_line()"]), /撤销收课/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：收课之后只有无关改动 → undo 成功，课程页回到收课前并重新上锁", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture.vault, fixture.root);
    const before = await readFile(fixture.page, "utf8");
    const { id } = await closeCourse(fixture, env, "epp", async (staging) => {
      await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage()));
      await writeFile(join(staging, "wiki", "log.md"), `${LOG}- 收课：epp D1\n`);
    });
    assert.equal(await mode(fixture.page), 0o444, "收课后上锁");
    // 无关改动：另一个文件，另一次手工编辑
    await writeFile(join(fixture.vault, "wiki", "profile.md"), "# 我的资料\n\n- 手写未提交\n");

    const undone = await cliJson(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    assert.equal(undone.undone, id);
    assert.deepEqual(undone.restoreFiles.sort(), ["wiki/courses/epp.md", "wiki/log.md"]);
    assert.deepEqual(undone.keptNew, []);
    assert.deepEqual(undone.newCards, []);
    assert.equal(await readFile(fixture.page, "utf8"), before, "课程页回到收课前");
    assert.equal(await readFile(join(fixture.vault, "wiki", "log.md"), "utf8"), LOG, "log 也回到收课前");
    assert.equal(await mode(fixture.page), 0o444, "撤销后重新上锁");
    assert.equal(await mode(join(fixture.vault, "wiki", "courses", "epp")), 0o555);
    assert.equal(await readFile(join(fixture.vault, "wiki", "profile.md"), "utf8"), "# 我的资料\n\n- 手写未提交\n", "无关改动保留");
    const jj = (args) => execFileSync("jj", args, { cwd: fixture.vault, encoding: "utf8", env: { ...process.env, ...env } });
    assert.match(jj(["log", "--no-graph", "-T", "description.first_line()"]), /撤销收课 epp/);
    assert.match(jj(["st"]), /wiki\/profile\.md/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：两次收课改同一页 → 先撤最近一次成功；再撤前一次被拒（后一次已动过这些文件）", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture.vault, fixture.root);
    const before = await readFile(fixture.page, "utf8");
    const firstClose = withCloseRecord(coursePage());
    const a = await closeCourse(fixture, env, "epp", async (staging) => {
      await writeFile(join(staging, "wiki", "courses", "epp.md"), firstClose);
    });
    await chmod(fixture.page, 0o644);
    const secondClose = firstClose.replace("### 2026-11-09-02", "### 2026-11-09-03");
    await writeFile(fixture.page, secondClose);
    const b = await closeCourse(fixture, env, "epp", async (staging) => {
      await chmod(fixture.page, 0o644);
      await writeFile(join(staging, "wiki", "courses", "epp.md"), `${secondClose}- 第二轮收课。\n`);
    });
    assert.notEqual(a.id, b.id);

    // 第一次 undo 撤最近一次收课：回到第一轮收课后的内容
    const first = await cliJson(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    assert.equal(first.undone, b.id);

    // 第二次 undo 想撤第一轮：但后一轮收课与刚才的撤销都改过同一页，按设计拒绝
    const failed = await cli(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { expectFail: true, env });
    assert.match(failed.stderr, /这次收课之后 wiki\/courses\/epp\.md 又被改过/);
    assert.notEqual(await readFile(fixture.page, "utf8"), before, "拒绝时不把页面改回更早的状态");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：另一门课收课改了共享的 index.md → undo 拒绝（会盖掉那次改动）", async () => {
  const fixture = await makeVault();
  try {
    const algo = join(fixture.vault, "wiki", "courses", "algo.md");
    await writeFile(algo, coursePage({ subject: "- [[subjects/algorithms|算法]]" }).replace("离散数学", "算法"));
    const { env } = await initJj(fixture.vault, fixture.root);
    const eppClose = await closeCourse(fixture, env, "epp", async (staging) => {
      await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage()));
      await writeFile(join(staging, "wiki", "index.md"), `${INDEX}- [[courses/algo|算法]]\n`);
    });
    // 另一门课也收课，也改了 index.md
    await closeCourse(fixture, env, "algo", async (staging) => {
      await writeFile(join(staging, "wiki", "index.md"), `${INDEX}- [[courses/algo|算法]]\n- [[courses/epp|离散]]\n`);
    });

    const failed = await cli(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { expectFail: true, env });
    assert.match(failed.stderr, /wiki\/index\.md 又被改过，不能直接撤销/);
    assert.match(await readFile(join(fixture.vault, "wiki", "index.md"), "utf8"), /- \[\[courses\/epp\|离散\]\]/, "别的课的收课结果没被撤回");
    assert.ok(eppClose.id);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：undo 保留那次新增的卡片页（不自动从 Anki 删卡）并只读地报路径", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture.vault, fixture.root);
    const cardRel = "wiki/knowledge/flashcards/discrete-math/card.md";
    const cardText = "TARGET DECK\n离散\n\nSTART\nBasic\nQ\nBack: A\nEND\n";
    await closeCourse(fixture, env, "epp", async (staging) => {
      await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage()));
      await mkdir(dirname(join(staging, cardRel)), { recursive: true });
      await writeFile(join(staging, cardRel), cardText);
    });
    const undone = await cliJson(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    assert.deepEqual(undone.newCards, [cardRel]);
    assert.deepEqual(undone.keptNew, [cardRel]);
    assert.deepEqual(undone.restoreFiles, ["wiki/courses/epp.md"]);
    // 那次新建的卡片页留着不动，Anki 里的卡与库仍然对得上。
    assert.equal(existsSync(join(fixture.vault, cardRel)), true);
    assert.equal(await readFile(join(fixture.vault, cardRel), "utf8"), cardText, "新建的页内容不变");
    const plain = await cli(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { expectFail: true, env });
    assert.match(plain.stderr, /不能直接撤销|没有找到这门课的收课提交/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：undo 恢复改过的文件，那次新建的概念页与卡片页保留并列出", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture.vault, fixture.root);
    const before = await readFile(fixture.page, "utf8");
    const conceptRel = "wiki/knowledge/concepts/discrete-math/x.md";
    const cardRel = "wiki/knowledge/flashcards/discrete-math/y.md";
    const conceptText = "---\ntitle: x\nsources:\n  - [[reading/epp|Epp]] §1.1\n---\n\n# x\n\n定义。\n";
    const cardText = "TARGET DECK\n离散\n\nSTART\nBasic\nQ\nBack: A\nEND\n";
    const { id } = await closeCourse(fixture, env, "epp", async (staging) => {
      await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage()));
      await mkdir(dirname(join(staging, conceptRel)), { recursive: true });
      await writeFile(join(staging, conceptRel), conceptText);
      await mkdir(dirname(join(staging, cardRel)), { recursive: true });
      await writeFile(join(staging, cardRel), cardText);
    });
    const jj = (args) => execFileSync("jj", args, { cwd: fixture.vault, encoding: "utf8", env: { ...process.env, ...env } });

    const undone = await cliJson(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    assert.equal(undone.undone, id);
    assert.deepEqual(undone.restoreFiles, ["wiki/courses/epp.md"]);
    assert.deepEqual(undone.keptNew.sort(), [conceptRel, cardRel].sort());
    assert.deepEqual(undone.newCards, [cardRel]);
    assert.equal(await readFile(fixture.page, "utf8"), before, "课程页回到收课前");
    assert.equal(await readFile(join(fixture.vault, conceptRel), "utf8"), conceptText, "新建的概念页保留、内容不变");
    assert.equal(await readFile(join(fixture.vault, cardRel), "utf8"), cardText, "新建的卡片页保留、内容不变");

    const undoId = jj([
      "log",
      "-r",
      'description(glob:"撤销收课 epp *")',
      "--no-graph",
      "-T",
      "commit_id",
      "--limit",
      "1",
    ]).trim();
    assert.notEqual(undoId, "");
    const summary = jj(["diff", "-r", undoId, "--summary"])
      .trim()
      .split("\n")
      .map((line) => line.slice(1).trim())
      .sort();
    // 看板随撤销重画：这份课程页的 Markdown 看板重画后与提交前一致，没进 diff。
    assert.deepEqual(
      summary,
      ["wiki/_generated/courses.html", "wiki/courses/epp.md"],
      "「撤销收课」提交里是恢复的文件加有变化的重画看板",
    );
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：收课只新建了文件 → undo 不报错，没有可恢复的文件就不提交「撤销收课」", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture.vault, fixture.root);
    const conceptRel = "wiki/knowledge/concepts/discrete-math/x.md";
    const cardRel = "wiki/knowledge/flashcards/discrete-math/y.md";
    const conceptText = "---\ntitle: x\nsources:\n  - [[reading/epp|Epp]] §1.1\n---\n\n# x\n\n定义。\n";
    const cardText = "TARGET DECK\n离散\n\nSTART\nBasic\nQ\nBack: A\nEND\n";
    const { id } = await closeCourse(fixture, env, "epp", async (staging) => {
      await mkdir(dirname(join(staging, conceptRel)), { recursive: true });
      await writeFile(join(staging, conceptRel), conceptText);
      await mkdir(dirname(join(staging, cardRel)), { recursive: true });
      await writeFile(join(staging, cardRel), cardText);
    });
    const jj = (args) => execFileSync("jj", args, { cwd: fixture.vault, encoding: "utf8", env: { ...process.env, ...env } });
    const before = await readFile(fixture.page, "utf8");

    const plain = await cli(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    assert.ok(plain.stdout.includes(`已撤销收课提交 ${id}，恢复 0 个文件`), plain.stdout);
    assert.ok(plain.stdout.includes(`这次收课新建的页面（保留，可询问后删除）：${conceptRel}`), plain.stdout);
    assert.ok(plain.stdout.includes(`这次收课新建的页面（保留，可询问后删除）：${cardRel}`), plain.stdout);

    // 没有可恢复的文件，再跑一次也不会报错（什么都没变，可以重复跑）。
    const undone = await cliJson(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    assert.equal(undone.undone, id);
    assert.deepEqual(undone.restoreFiles, []);
    assert.deepEqual(undone.keptNew.sort(), [conceptRel, cardRel].sort());
    assert.deepEqual(undone.newCards, [cardRel]);
    assert.equal(await readFile(fixture.page, "utf8"), before, "课程页没被动过");
    assert.equal(await readFile(join(fixture.vault, conceptRel), "utf8"), conceptText);
    assert.equal(await readFile(join(fixture.vault, cardRel), "utf8"), cardText);
    assert.doesNotMatch(jj(["log", "--no-graph", "-T", "description.first_line()"]), /撤销收课/, "没有新增撤销提交");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：路径带空格与花括号时，提交只收这几个文件，undo 能把它们恢复回原样", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture.vault, fixture.root);
    const rel = "wiki/knowledge/concepts/discrete-math/真值 表 {v1}.md";
    const before = "---\nsources: [[reading/epp|Epp]] §1.1\n---\n\n# 真值表\n\n旧的。\n";
    await mkdir(dirname(join(fixture.vault, rel)), { recursive: true });
    await writeFile(join(fixture.vault, rel), before);
    const jj = (args) => execFileSync("jj", args, { cwd: fixture.vault, encoding: "utf8", env: { ...process.env, ...env } });
    jj(["commit", "-m", "基线加概念页"]);

    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    await cliJson(["add", staging, rel], { env });
    await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage()));
    await writeFile(join(staging, rel), before.replace("旧的。", "新的。"));
    const result = await cliJson(["commit", staging], { env });
    const id = jj([
      "log",
      "-r",
      'description(glob:"收课 epp *")',
      "--no-graph",
      "-T",
      "commit_id",
      "--limit",
      "1",
    ]).trim();
    assert.equal(result.jj, "ok", result.jj);
    // 提交里只有这两个文件（不能被当成模式误匹配或被当成路径不存在而漏掉）
    const inCommit = jj(["diff", "-r", id, "-T", 'json(target.path()) ++ "\\n"'])
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line))
      .sort();
    assert.deepEqual(inCommit, ["wiki/_generated/courses.html", "wiki/_generated/courses.md", "wiki/courses/epp.md", rel].sort());

    const undone = await cliJson(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    assert.equal(undone.undone, id);
    assert.equal(await readFile(join(fixture.vault, rel), "utf8"), before, "带空格花括号的页也恢复");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：slug 前缀相同的另一门课（epp-advanced）的收课不被当成自己的最近一次", async () => {
  const fixture = await makeVault();
  try {
    const advanced = join(fixture.vault, "wiki", "courses", "epp-advanced.md");
    await writeFile(advanced, coursePage({ subject: "- [[subjects/discrete-math|离散]]" }).replace("离散数学（Epp）", "离散数学（进阶）"));
    const { env } = await initJj(fixture.vault, fixture.root);
    const eppBefore = await readFile(fixture.page, "utf8");
    const advancedBefore = await readFile(advanced, "utf8");
    const epp = await closeCourse(fixture, env, "epp", async (staging) => {
      await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage()));
    });
    await closeCourse(fixture, env, "epp-advanced", async (staging) => {
      await writeFile(join(staging, "wiki", "courses", "epp-advanced.md"), `${advancedBefore}\n- 进阶课收课。\n`);
    });

    // 撤销 epp 不能去撤 epp-advanced 的提交
    const undone = await cliJson(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    assert.equal(undone.undone, epp.id);
    assert.deepEqual(undone.restoreFiles, ["wiki/courses/epp.md"]);
    assert.equal(await readFile(fixture.page, "utf8"), eppBefore, "epp 回到收课前");
    assert.match(await readFile(advanced, "utf8"), /进阶课收课/, "epp-advanced 的收课没被撤");
    assert.ok(advancedBefore.length > 0);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：undo 在非 jj 库里直接拒绝", async () => {
  const fixture = await makeVault();
  try {
    const failed = await cli(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { expectFail: true });
    assert.match(failed.stderr, /撤销需要库在 jj 下/);
  } finally {
    await cleanup(fixture);
  }
});

// ══ commit --label：存档点不叫「收课」，undo 也就撤不到它 ══

/** 把课程页 Next Session 改成 §1.3（存档点的典型改动）。 */
const checkpoint = (text) => text.replace("[[reading/epp|Epp]] §1.2。", "[[reading/epp|Epp]] §1.3。");

jjTest("jj：commit --label 存档点 → jj 记「存档点 <slug> <今天>」，之后 undo 说没有收课提交", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    const text = checkpoint(await readFile(fixture.page, "utf8"));
    await writeFile(join(staging, "wiki", "courses", "epp.md"), text);
    const result = await cliJson(["commit", staging, "--label", "存档点"], { env });
    assert.equal(result.jj, "ok");
    assert.equal(descriptionOf(jj), `存档点 epp ${localDate()}`, "jj 记的是存档点，不是收课");
    assert.equal(await readFile(fixture.page, "utf8"), text, "存档点写进库了");

    // 只有存档点时，undo 找不到这门课的「收课」提交，什么都不撤。
    const failed = await cli(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { expectFail: true, env });
    assert.match(failed.stderr, /没有找到这门课的收课提交/);
    assert.equal(await readFile(fixture.page, "utf8"), text, "undo 没动课程页");
    assert.doesNotMatch(jj(["log", "--no-graph", "-T", "description.first_line()"]), /撤销收课/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：收课 → 存档点改了课程页 → undo 被拒（之后又被改过），库和 jj 都不动", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const closed = withCloseRecord(coursePage());
    const { id } = await closeCourse(fixture, env, "epp", async (staging) => {
      await writeFile(join(staging, "wiki", "courses", "epp.md"), closed);
    });
    assert.equal(descriptionOf(jj), `收课 epp ${localDate()}`, "不给 --label 仍是收课");

    // 长会话中途：stage → 改 Next Session → commit --label 存档点
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    const text = checkpoint(closed);
    await writeFile(join(staging, "wiki", "courses", "epp.md"), text);
    const saved = await cliJson(["commit", staging, "--label", "存档点"], { env });
    assert.equal(saved.committed, true);
    assert.equal(descriptionOf(jj), `存档点 epp ${localDate()}`);
    const logBefore = jj(["log", "--no-graph", "-T", "commit_id"]);

    // undo 认的是那次收课，但存档点之后又改过课程页：拒绝，什么都不动。
    const failed = await cli(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { expectFail: true, env });
    assert.match(failed.stderr, /这次收课之后 wiki\/courses\/epp\.md 又被改过，不能直接撤销/);
    assert.ok(id);
    assert.equal(await readFile(fixture.page, "utf8"), text, "存档点写的内容没被盖掉");
    assert.equal(jj(["log", "--no-graph", "-T", "commit_id"]), logBefore, "jj 没多出撤销提交");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：commit --label 别的 → 非 0、中文报错，库、jj、暂存都不动", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const before = await readFile(fixture.page, "utf8");
    const logBefore = jj(["log", "--no-graph", "-T", "commit_id"]);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage()));

    const failed = await cli(["commit", staging, "--label", "收工"], { expectFail: true, env });
    assert.notEqual(failed.code, 0);
    assert.match(failed.stderr, /--label 只能是 收课、下课、存档点、偏好 或 讲义/);
    assert.equal(await readFile(fixture.page, "utf8"), before, "库不动");
    assert.equal(jj(["log", "--no-graph", "-T", "commit_id"]), logBefore, "jj 不多提交");
    assert.equal(existsSync(join(staging, "committed")), false, "暂存仍未提交");
    assert.equal(existsSync(join(staging, "manifest.json")), true, "暂存目录还在");
  } finally {
    await cleanup(fixture);
  }
});

// ══ commit --label 偏好：课上记「以后讲<科目>都…」（只改本科目页的「讲解偏好」节）══

/** 带「## 讲解偏好」与「## Materials」的科目页：收课暂存只许改前一节。 */
const PREF_SUBJECT_PAGE = [
  "# 离散数学",
  "",
  "## 资料登记",
  "",
  "- 教材：Epp",
  "",
  "## 讲解偏好",
  "",
  "- 例子要短（2026-11-08）",
  "",
  "## Materials",
  "",
  "- [[reading/epp|Epp]]",
  "",
].join("\n");

async function addPrefSubjectPage(vault) {
  await mkdir(join(vault, "wiki", "subjects"), { recursive: true });
  await writeFile(join(vault, "wiki", "subjects", "discrete-math.md"), PREF_SUBJECT_PAGE);
}

const SUBJECT_REL = "wiki/subjects/discrete-math.md";

jjTest("jj：收课暂存 add 本科目页 → 只改「讲解偏好」→ check ok → commit --label 偏好，jj 记「偏好 <slug> <今天>」", async () => {
  const fixture = await makeVault();
  try {
    await addPrefSubjectPage(fixture.vault);
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    // 科目页不随 stage 复制：要改先 add（顺带记进基线）。
    assert.equal(existsSync(join(staging, SUBJECT_REL)), false, "stage 不复制科目页");
    const added = await cliJson(["add", staging, SUBJECT_REL], { env });
    assert.equal(added.added, SUBJECT_REL);
    const manifest = JSON.parse(await readFile(join(staging, "manifest.json"), "utf8"));
    assert.ok(manifest.base[SUBJECT_REL], "add 把本科目页记进基线");

    const text = PREF_SUBJECT_PAGE.replace(
      "- 例子要短（2026-11-08）\n",
      `- 例子要短（2026-11-08）\n- 先给证明策略（${localDate()}）\n`,
    );
    await writeFile(join(staging, SUBJECT_REL), text);
    const checked = await cliJson(["check", staging], { env });
    assert.equal(checked.ok, true, JSON.stringify(checked.problems));
    assert.deepEqual(checked.changes, [{ path: SUBJECT_REL, action: "update" }]);

    const result = await cliJson(["commit", staging, "--label", "偏好"], { env });
    assert.equal(result.committed, true);
    assert.equal(result.jj, "ok");
    assert.equal(descriptionOf(jj), `偏好 epp ${localDate()}`);
    assert.equal(await readFile(join(fixture.vault, SUBJECT_REL), "utf8"), text, "科目页改进了库");
    // 科目页不在课程目录里，不上只读锁（同 index/log/概念页）。
    assert.equal(await mode(join(fixture.vault, SUBJECT_REL)), 0o644);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("收课暂存改科目页「讲解偏好」以外的行（## Materials）→ check 报 subject-scope，commit 被拒", async () => {
  const fixture = await makeVault();
  try {
    await addPrefSubjectPage(fixture.vault);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    await cliJson(["add", staging, SUBJECT_REL]);
    await writeFile(
      join(staging, SUBJECT_REL),
      PREF_SUBJECT_PAGE.replace("- [[reading/epp|Epp]]", "- [[reading/rosen|Rosen]]"),
    );
    const failed = await cli(["check", staging, "--json"], { expectFail: true });
    assert.equal(failed.code, 1);
    const problems = JSON.parse(failed.stdout).problems;
    assert.deepEqual(
      problems.map((p) => [p.path, p.kind, p.detail]),
      [[SUBJECT_REL, "subject-scope", "收课只能改本科目页的「讲解偏好」一节"]],
    );
    const rejected = await cli(["commit", staging], { expectFail: true });
    assert.match(rejected.stderr, /subject-scope/);
    assert.equal(await readFile(join(fixture.vault, SUBJECT_REL), "utf8"), PREF_SUBJECT_PAGE, "库不动");
    assert.equal(existsSync(join(staging, "committed")), false, "暂存仍未提交");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("收课暂存把「讲解偏好」改到 16 行 → check 报「讲解偏好不超过 15 行」", async () => {
  const fixture = await makeVault();
  try {
    await addPrefSubjectPage(fixture.vault);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    await cliJson(["add", staging, SUBJECT_REL]);
    const lines = Array.from({ length: 16 }, (_, i) => `- 偏好 ${i + 1}`).join("\n");
    const text = PREF_SUBJECT_PAGE.replace("- 例子要短（2026-11-08）\n", `${lines}\n`);
    await writeFile(join(staging, SUBJECT_REL), text);
    const failed = await cli(["check", staging, "--json"], { expectFail: true });
    const problems = JSON.parse(failed.stdout).problems;
    assert.deepEqual(problems.map((p) => [p.path, p.kind]), [[SUBJECT_REL, "subject-lines"]]);
    assert.match(problems[0].detail, /讲解偏好不超过 15 行/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("不收 add 就改本科目页 → 照旧报冲突（先 add 复制进来再改）", async () => {
  const fixture = await makeVault();
  try {
    await addPrefSubjectPage(fixture.vault);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    await mkdir(dirname(join(staging, SUBJECT_REL)), { recursive: true });
    await writeFile(join(staging, SUBJECT_REL), `${PREF_SUBJECT_PAGE}- 偏好：先例题\n`);
    const failed = await cli(["check", staging, "--json"], { expectFail: true });
    const problems = JSON.parse(failed.stdout).problems;
    assert.deepEqual(problems.map((p) => [p.path, p.kind]), [[SUBJECT_REL, "conflict"]]);
    assert.match(problems[0].detail, /先用 add 复制进来再改/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：commit --label 偏好 之后 undo 不撤它（只有偏好提交 → 找不到收课提交）", async () => {
  const fixture = await makeVault();
  try {
    await addPrefSubjectPage(fixture.vault);
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    await cliJson(["add", staging, SUBJECT_REL], { env });
    const text = PREF_SUBJECT_PAGE.replace(
      "- 例子要短（2026-11-08）\n",
      `- 例子要短（2026-11-08）\n- 先给证明策略（${localDate()}）\n`,
    );
    await writeFile(join(staging, SUBJECT_REL), text);
    const result = await cliJson(["commit", staging, "--label", "偏好"], { env });
    assert.equal(result.jj, "ok");
    assert.equal(descriptionOf(jj), `偏好 epp ${localDate()}`);

    const failed = await cli(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { expectFail: true, env });
    assert.match(failed.stderr, /没有找到这门课的收课提交/);
    assert.equal(await readFile(join(fixture.vault, SUBJECT_REL), "utf8"), text, "undo 没动科目页");
    assert.doesNotMatch(jj(["log", "--no-graph", "-T", "description.first_line()"]), /撤销收课/);
  } finally {
    await cleanup(fixture);
  }
});

// ══ shift：顺延走暂存 → 校验 → 提交（jj 记「顺延」） ══

/** CLI 用的本机今天（与 course-close.mjs 的 localDate 同一算法）。 */
function localDate() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** 排期：D1 在 2026-11-10 之前且没学，末节挨着结束日。 */
const SHIFT_ROWS = [
  { id: "D1", date: "2026-11-04", content: "第 1 课" },
  { id: "D2", date: "2026-11-09", content: "第 2 课" },
  { id: "D3", date: "2026-11-11", content: "第 3 课" },
  { id: "D4", date: "2026-11-16", content: "第 4 课" },
  { id: "D5", date: "2026-11-18", content: "第 5 课" },
];

/**
 * 可顺延的课程页：排期标记 `rest=sun days=mon,wed reviews=anki`（end 可选），
 * 计划表里有「### 留到下个周期」一节，且只有一行占位「- 无：…」。
 */
function shiftPage({ rows = SHIFT_ROWS, end = null, defer = "- 无：本周期还没挤出课次" } = {}) {
  return [
    "<!-- xuegen:course-state -->",
    "",
    "# 离散数学（Epp）学习计划",
    "",
    "## Key Facts",
    "",
    "- 当前周：W1 · 命题逻辑",
    "",
    "## This Week",
    "",
    "W1 · 命题逻辑",
    "",
    "- [ ] 讲 §1.1",
    "",
    "## Today",
    "",
    "日期：2026-11-10",
    "",
    "- [ ] 讲 §1.1",
    "",
    "## Next Session",
    "",
    "[[reading/epp|Epp]] §1.2。",
    "",
    "## 计划表（参考）",
    "",
    "### 留到下个周期",
    "",
    defer,
    "",
    `<!-- xuegen:schedule:start rest=sun days=mon,wed reviews=anki${end === null ? "" : ` end=${end}`} -->`,
    "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
    "|---|---|---|---|---|",
    ...rows.map((row) => `| ${row.id} | ${row.date} | ${row.content} | — | — |`),
    "<!-- xuegen:schedule:end -->",
    "",
    "## Learning Record",
    "",
    "## Relationships",
    "",
    "- [[subjects/discrete-math|离散数学]]",
    "",
  ].join("\n");
}

/** 用 shiftPage 覆盖课程页（仍保持 0444）。 */
async function makeShiftVault(options) {
  const fixture = await makeVault();
  await chmod(fixture.page, 0o644);
  await writeFile(fixture.page, shiftPage(options));
  await chmod(fixture.page, 0o444);
  return fixture;
}

/** 某次提交的描述（jj 存的是 commit message，末尾带一个换行，比较前去掉）。 */
function descriptionOf(jj, revset = "@-") {
  return JSON.parse(jj(["log", "-r", revset, "--no-graph", "-T", "json(description)"]).trim()).trim();
}

/** `<ws>/.close/` 下的条目（不存在时为空数组）。 */
async function closeEntries(ws) {
  return existsSync(join(ws, ".close")) ? (await readdir(join(ws, ".close"))).sort() : [];
}

jjTest("jj：shift 有变化 → 提交描述「顺延 <slug> <今天>」，只含课程页，课程页 0444，暂存带 committed", async () => {
  const fixture = await makeShiftVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const before = await readFile(fixture.page, "utf8");
    const result = await cliJson(
      ["shift", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10"],
      { env },
    );
    assert.equal(result.committed, true);
    assert.equal(result.jj, "ok");
    assert.equal(result.shiftedDays, 2, "D1 从 11-04 顺延到 11-11（周一/周三两个上课日）");
    assert.deepEqual(result.dropped, [], "标记里没有 end=，不挤出课次");

    // 最近一次提交（工作副本的父提交）就是这次的顺延，且只含课程页。
    assert.equal(descriptionOf(jj), `顺延 epp ${localDate()}`);
    const summary = jj(["diff", "-r", "@-", "--summary"])
      .trim()
      .split("\n")
      .map((line) => line.slice(1).trim())
      .sort();
    assert.deepEqual(
      summary,
      ["wiki/_generated/courses.html", "wiki/_generated/courses.md", "wiki/courses/epp.md"],
      "顺延提交里是课程页加重画的两份看板",
    );

    // 课程页 0444，内容确实顺延了。
    assert.equal(await mode(fixture.page), 0o444);
    const after = await readFile(fixture.page, "utf8");
    assert.notEqual(after, before);
    assert.match(after, /\| D1 \| 2026-11-11（周三） \|/, "D1 顺延到 2026-11-11");

    // 本次暂存留在 <ws>/.close/，且带 committed 标记。
    const entries = await closeEntries(fixture.ws);
    assert.equal(entries.length, 1, `暂存目录应只有一个：${entries.join("、")}`);
    assert.ok(existsSync(join(fixture.ws, ".close", entries[0], "committed")), "暂存带 committed");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：shift 有结束日、末节被挤出 → dropped 列出该课次，「留到下个周期」的「- 无：」被替换", async () => {
  const fixture = await makeShiftVault({ end: "2026-11-23" });
  try {
    const { env } = await initJj(fixture.vault, fixture.root);
    const result = await cliJson(["shift", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10"], {
      env,
    });
    assert.equal(result.committed, true);
    assert.equal(result.end, "2026-11-23", "没给 --end 时用排期标记里的 end=");
    assert.deepEqual(result.dropped.map((row) => row.id), ["D5"], "只有末节 D5 越过结束日");
    assert.equal(result.lastLesson, "2026-11-23");
    assert.equal(result.deferred, "1 节排不进本周期，已移到「留到下个周期」：D5");

    const page = await readFile(fixture.page, "utf8");
    const deferredSection = page.slice(page.indexOf("### 留到下个周期"), page.indexOf("<!-- xuegen:schedule:start"));
    assert.doesNotMatch(deferredSection, /-\s*无\s*[：:]/, "占位行被替换掉");
    assert.match(deferredSection, /- D5：第 5 课（—）/, "挤出的课次登记在「留到下个周期」");
    assert.match(page, /\| D4 \| 2026-11-23（周一） \|/, "末节之前的课次仍留在表里");
    assert.doesNotMatch(page, /\| D5 \|/, "挤出的课次不再出现在排期表里");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：shift 没有要顺延的 → {shifted:false}、退出 0、无新提交、.close 无残留", async () => {
  // 所有课次都在今天之后：没有过期的新课，也没有过期复习。
  const rows = [
    { id: "D1", date: "2026-11-16", content: "第 1 课" },
    { id: "D2", date: "2026-11-18", content: "第 2 课" },
  ];
  const fixture = await makeShiftVault({ rows });
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const before = await readFile(fixture.page, "utf8");
    const result = await cliJson(["shift", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10"], {
      env,
    });
    assert.equal(result.shifted, false);
    assert.ok(result.brief, "shift --json 也带开课 brief");
    assert.equal(result.brief.lesson.id, "D1", "今天还没到：lesson 给该学的下一节 D1");
    assert.equal(await readFile(fixture.page, "utf8"), before, "课程页没动");
    assert.deepEqual(await closeEntries(fixture.ws), [], "没有残留暂存目录");
    assert.equal(descriptionOf(jj), "基线", "jj 没有新提交");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：shift --json 没有要顺延也带 brief，lesson 取今天这节", async () => {
  const rows = [
    { id: "D1", date: "2026-11-16", content: "第 1 课" },
    { id: "D2", date: "2026-11-18", content: "第 2 课" },
  ];
  const fixture = await makeShiftVault({ rows });
  try {
    const { env } = await initJj(fixture.vault, fixture.root);
    const result = await cliJson(
      ["shift", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-16"],
      { env },
    );
    assert.equal(result.shifted, false);
    assert.equal(result.brief.today, "2026-11-16");
    assert.equal(result.brief.lesson.id, "D1");
    assert.equal(result.brief.lesson.content, "第 1 课");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：课程页没有排期标记 → 文本「这门课没有排期表，不用顺延」、无残留、无提交", async () => {
  const fixture = await makeShiftVault();
  try {
    // 去掉排期标记整段（标记外的计划表段照旧留着），也去掉「完成：」记录。
    await chmod(fixture.page, 0o644);
    const page = shiftPage()
      .replace(/<!-- xuegen:schedule:start[\s\S]*?<!-- xuegen:schedule:end -->\n/, "")
      .replace("| 天 | 日期 | 内容 | 材料 | 完成条件 |\n|---|---|---|---|---|\n", "");
    await writeFile(fixture.page, page);
    await chmod(fixture.page, 0o444);
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const before = await readFile(fixture.page, "utf8");
    const { stdout } = await cli(["shift", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10"], {
      env,
    });
    assert.match(stdout, /这门课没有排期表，不用顺延/);
    assert.equal(await readFile(fixture.page, "utf8"), before, "课程页没动");
    assert.deepEqual(await closeEntries(fixture.ws), [], "没有残留暂存目录");
    assert.equal(descriptionOf(jj), "基线", "jj 没有新提交");
  } finally {
    await cleanup(fixture);
  }
});

// ══ compact：排紧走暂存 → 校验 → 提交（jj 记「排紧」） ══

/** D5、D6 已学，D7 以后日期偏晚。 */
const COMPACT_ROWS = [
  { id: "D5", date: "2026-11-02", content: "第 5 课" },
  { id: "D6", date: "2026-11-04", content: "第 6 课" },
  { id: "D7", date: "2026-11-23", content: "第 7 课" },
  { id: "D8", date: "2026-11-25", content: "第 8 课" },
];

/** 可排紧的课程页：shiftPage 加 Learning Record 的「完成：D5、D6」。 */
function compactPage({ rows = COMPACT_ROWS } = {}) {
  return shiftPage({ rows }).replace("## Learning Record\n\n", "## Learning Record\n\n完成：D5、D6\n\n");
}

async function makeCompactVault(options) {
  const fixture = await makeVault();
  await chmod(fixture.page, 0o644);
  await writeFile(fixture.page, compactPage(options));
  await chmod(fixture.page, 0o444);
  return fixture;
}

jjTest("jj：compact 有变化 → 提交描述「排紧 <slug> <今天>」，只含课程页，课程页 0444，暂存带 committed", async () => {
  const fixture = await makeCompactVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const before = await readFile(fixture.page, "utf8");
    const result = await cliJson(
      ["compact", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10"],
      { env },
    );
    assert.equal(result.compacted, true);
    assert.equal(result.committed, true);
    assert.equal(result.jj, "ok");
    assert.ok(result.moves.length > 0, "moves 非空");
    assert.equal(result.endBefore, "2026-11-25");
    assert.equal(result.endAfter, "2026-11-16");

    assert.equal(descriptionOf(jj), `排紧 epp ${localDate()}`);
    const summary = jj(["diff", "-r", "@-", "--summary"])
      .trim()
      .split("\n")
      .map((line) => line.slice(1).trim())
      .sort();
    assert.deepEqual(
      summary,
      ["wiki/_generated/courses.html", "wiki/_generated/courses.md", "wiki/courses/epp.md"],
      "排紧提交里是课程页加重画的两份看板",
    );

    assert.equal(await mode(fixture.page), 0o444);
    const after = await readFile(fixture.page, "utf8");
    assert.notEqual(after, before);
    assert.match(after, /\| D7 \| 2026-11-11（周三） \|/, "D7 排到 2026-11-11");

    const entries = await closeEntries(fixture.ws);
    assert.equal(entries.length, 1, `暂存目录应只有一个：${entries.join("、")}`);
    assert.ok(existsSync(join(fixture.ws, ".close", entries[0], "committed")), "暂存带 committed");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：compact 没有要排紧的 → {compacted:false}、无新提交、.close 无残留", async () => {
  // D7、D8 已经是从今天往后最早的两个上课日：排紧没有可往前收的。
  const rows = [
    { id: "D5", date: "2026-11-02", content: "第 5 课" },
    { id: "D6", date: "2026-11-04", content: "第 6 课" },
    { id: "D7", date: "2026-11-11", content: "第 7 课" },
    { id: "D8", date: "2026-11-16", content: "第 8 课" },
  ];
  const fixture = await makeCompactVault({ rows });
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const before = await readFile(fixture.page, "utf8");
    const result = await cliJson(
      ["compact", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10"],
      { env },
    );
    assert.deepEqual(result, { compacted: false });
    assert.equal(await readFile(fixture.page, "utf8"), before, "课程页没动");
    assert.deepEqual(await closeEntries(fixture.ws), [], "没有残留暂存目录");
    assert.equal(descriptionOf(jj), "基线", "jj 没有新提交");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：compact --keep-dates → {compacted:false}（日期不动不写）、无提交、无残留", async () => {
  const fixture = await makeCompactVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const before = await readFile(fixture.page, "utf8");
    const result = await cliJson(
      ["compact", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10", "--keep-dates"],
      { env },
    );
    assert.deepEqual(result, { compacted: false });
    assert.equal(await readFile(fixture.page, "utf8"), before, "日期不动，课程页没写");
    assert.deepEqual(await closeEntries(fixture.ws), [], "没有残留暂存目录");
    assert.equal(descriptionOf(jj), "基线", "jj 没有新提交");
  } finally {
    await cleanup(fixture);
  }
});

test("compact：课程页超过 200 行也能排紧并提交", async () => {
  const fixture = await makeCompactVault();
  try {
    await chmod(fixture.page, 0o644);
    await writeFile(fixture.page, `${compactPage()}\n${"<!-- 填充 -->\n".repeat(180)}`);
    await chmod(fixture.page, 0o444);
    const result = await cliJson(
      ["compact", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10"],
    );
    assert.equal(result.compacted, true);
    assert.equal(result.committed, true);
    assert.ok((await readFile(fixture.page, "utf8")).split("\n").length > 200);
  } finally {
    await cleanup(fixture);
  }
});

test("计划暂存：课程页超过 200 行也能通过 check 并提交", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws]);
    await writeFile(
      join(staging, "wiki", "courses", "epp.md"),
      `${coursePage()}\n${"## 附注\n\n".repeat(120)}`,
    );
    const checked = await cliJson(["check", staging]);
    assert.equal(checked.ok, true, JSON.stringify(checked.problems));
    assert.deepEqual(checked.warnings, []);
    const committed = await cliJson(["commit", staging]);
    assert.equal(committed.committed, true);
  } finally {
    await cleanup(fixture);
  }
});

test("shift：--today / --end 不是 YYYY-MM-DD → 非 0 退出、中文报错、不建暂存", async () => {
  const fixture = await makeShiftVault();
  try {
    const badToday = await cli(
      ["shift", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "11/10", "--end", "2026/12/24"],
      { expectFail: true },
    );
    assert.notEqual(badToday.code, 0);
    assert.match(badToday.stderr, /--today 要写成 YYYY-MM-DD/);
    assert.equal(existsSync(join(fixture.ws, ".close")), false, "参数不合格时不建暂存目录");

    const badEnd = await cli(
      ["shift", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10", "--end", "2026/12/24"],
      { expectFail: true },
    );
    assert.notEqual(badEnd.code, 0);
    assert.match(badEnd.stderr, /--end 要写成 YYYY-MM-DD/);
    assert.equal(existsSync(join(fixture.ws, ".close")), false, "参数不合格时不建暂存目录");
  } finally {
    await cleanup(fixture);
  }
});

test("shift：已有本课未提交暂存 → 被拒（与 stage 一致），原暂存不动", async () => {
  const fixture = await makeShiftVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const staged = await readdir(staging);
    const manifestBefore = await readFile(join(staging, "manifest.json"), "utf8");
    const failed = await cli(
      ["shift", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10"],
      { expectFail: true },
    );
    assert.match(failed.stderr, /这门课已有未提交的暂存/);
    assert.deepEqual(await readdir(staging), staged, "原暂存目录内容不变");
    assert.equal(await readFile(join(staging, "manifest.json"), "utf8"), manifestBefore, "manifest 没被重写");
    assert.equal(existsSync(join(staging, "committed")), false, "仍算未提交暂存");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：shift 之后立刻 stage 同课能成功；收课再 undo 只撤「收课」，顺延提交还在", async () => {
  const fixture = await makeShiftVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const shifted = await cliJson(["shift", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10"], {
      env,
    });
    assert.equal(shifted.committed, true);
    const shiftedPage = await readFile(fixture.page, "utf8");
    const shiftId = jj(["log", "-r", 'description(glob:"顺延 epp *")', "--no-graph", "-T", "commit_id", "--limit", "1"]).trim();
    assert.notEqual(shiftId, "");

    // 顺延没留下未提交暂存：当天收课可以正常 stage。
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(shiftedPage));
    await writeFile(join(staging, "wiki", "log.md"), `${LOG}- 收课：epp D1\n`);
    const closed = await cliJson(["commit", staging], { env });
    assert.equal(closed.committed, true);
    const closeId = jj(["log", "-r", 'description(glob:"收课 epp *")', "--no-graph", "-T", "commit_id", "--limit", "1"]).trim();
    assert.notEqual(closeId, "");
    assert.notEqual(closeId, shiftId);

    const undone = await cliJson(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    assert.equal(undone.undone, closeId, "undo 撤的是「收课」提交，不是顺延");
    assert.equal(await readFile(fixture.page, "utf8"), shiftedPage, "课程页回到顺延后、收课前的样子");
    const descriptions = jj(["log", "--no-graph", "-T", 'json(description.first_line()) ++ "\\n"'])
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.ok(descriptions.includes(`顺延 epp ${localDate()}`), "顺延提交还在");
    assert.ok(descriptions.some((text) => text === `撤销收课 epp ${localDate()}`), "多了一条撤销收课");
  } finally {
    await cleanup(fixture);
  }
});

test("shift：排期标记损坏（缺 end 标记）→ 中文报错、不留未提交暂存", async () => {
  const fixture = await makeShiftVault();
  try {
    await chmod(fixture.page, 0o644);
    await writeFile(fixture.page, shiftPage().replace("<!-- xuegen:schedule:end -->\n", ""));
    await chmod(fixture.page, 0o444);
    const failed = await cli(["shift", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10"], {
      expectFail: true,
    });
    assert.match(failed.stderr, /排期标记不完整/);
    assert.deepEqual(await closeEntries(fixture.ws), [], "顺延中断也不留未提交暂存（否则挡住当天 stage）");
    // 残留暂存会挡住 stage：这里必须能正常开暂存。
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    assert.ok(staging.length > 0);
  } finally {
    await cleanup(fixture);
  }
});

const END_ROWS = [
  { id: "D1", date: "2026-11-09", content: "第 1 课" },
  { id: "D2", date: "2026-11-10", content: "第 2 课" },
  { id: "R1-D2", date: "2026-11-11", content: "复习：第 2 课" },
  { id: "D3", date: "2026-11-12", content: "第 3 课" },
  { id: "D4", date: "2026-11-13", content: "第 4 课" },
];

function endPage({ rows = END_ROWS, record = "### 2026-11-09-01\n\n- 讲了 §1.1。\n- 完成：D1\n\n" } = {}) {
  return [
    "<!-- xuegen:course-state -->",
    "",
    "# 离散数学（Epp）学习计划",
    "",
    "## This Week",
    "",
    "W1 · 命题逻辑",
    "",
    "- [ ] 讲 §1.1",
    "",
    "## Today",
    "",
    "日期：2026-11-10",
    "",
    "- [ ] 讲 §1.2",
    "",
    "## Next Session",
    "",
    "[[reading/epp|Epp]] §1.2。",
    "",
    "## 计划表（参考）",
    "",
    "<!-- xuegen:schedule:start rest=sun -->",
    "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
    "|---|---|---|---|---|",
    ...rows.map((row) => `| ${row.id} | ${row.date} | ${row.content} | — | — |`),
    "<!-- xuegen:schedule:end -->",
    "",
    "## Learning Record",
    "",
    `${record}`,
    "## Relationships",
    "",
    "- [[subjects/discrete-math|离散数学]]",
    "",
  ].join("\n");
}

async function makeEndVault(options) {
  const fixture = await makeVault();
  await chmod(fixture.page, 0o644);
  await writeFile(fixture.page, endPage(options));
  await chmod(fixture.page, 0o444);
  return fixture;
}

const END_L_ROWS = [
  { id: "L1", date: "2026-11-09", content: "第 1 课" },
  { id: "L2", date: "2026-11-10", content: "第 2 课" },
  { id: "L3", date: "2026-11-11", content: "第 3 课" },
  { id: "L4", date: "2026-11-12", content: "第 4 课" },
];
const END_OLDEST = "### 2026-11-09-01\n\n- 讲了 §1.1。\n- 完成：L1";
const END_NEWER = "### 2026-11-10-01\n\n- 讲了 §1.2。\n- 完成：L2";
const END_TWO_RECORDS = `${END_OLDEST}\n\n${END_NEWER}\n\n`;
const END_BODY = "- 课次：L3（第 3 课）。21:30 下课；完成判断、小结、仍待验证由学根补写。";

function padCourseLines(text, target) {
  const lines = text.split("\n");
  const need = target - lines.length;
  assert.ok(need >= 0, `课程页已经 ${lines.length} 行，超过目标 ${target}`);
  const at = lines.indexOf("## Relationships");
  lines.splice(at, 0, ...Array.from({ length: need }, (_, i) => `<!-- 填充 ${i + 1} -->`));
  return lines.join("\n");
}

async function setEndPage(fixture, text) {
  await chmod(fixture.page, 0o644);
  await writeFile(fixture.page, text);
  await chmod(fixture.page, 0o444);
}

test("end 归档：已有 2 条记录、页面正好 200 行 → 下课成功，最旧记录原样进 records，页面剩骨架和较新那条", async () => {
  const fixture = await makeEndVault({ rows: END_L_ROWS, record: END_TWO_RECORDS });
  try {
    await setEndPage(fixture, padCourseLines(endPage({ rows: END_L_ROWS, record: END_TWO_RECORDS }), 200));
    const result = await cliJson([
      "end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-11", "--time", "21:30", "--lesson", "L3",
    ]);
    assert.equal(result.ok, true);
    const after = await readFile(fixture.page, "utf8");
    assert.ok(after.includes(result.heading));
    assert.ok(after.includes(END_NEWER), "较新的旧记录还在课程页");
    assert.ok(!after.includes("### 2026-11-09-01"), "最旧那条已挪走");
    const nov = await readFile(join(fixture.vault, "wiki", "courses", "epp", "records", "2026-11.md"), "utf8");
    assert.ok(nov.includes(`${END_OLDEST}\n\n`), "最旧那条原文一字不差进 records");
    assert.match(after, /- 归档：2026 年 11 月的收课记录见 \[\[courses\/epp\/records\/2026-11\]\] · 完成：L1/);
  } finally {
    await cleanup(fixture);
  }
});

test("end 归档：被归档记录的「完成：」不丢，completedIds 前后完全相同", async () => {
  const fixture = await makeEndVault({ rows: END_L_ROWS, record: END_TWO_RECORDS });
  try {
    const recordsDir = join(fixture.vault, "wiki", "courses", "epp", "records");
    const before = [...completedIds(await readFile(fixture.page, "utf8"), { recordsDir })].sort();
    await cliJson([
      "end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-11", "--time", "21:30", "--lesson", "L3",
    ]);
    const after = [...completedIds(await readFile(fixture.page, "utf8"), { recordsDir })].sort();
    assert.deepEqual(after, before);
  } finally {
    await cleanup(fixture);
  }
});

test("end 归档：被归档的是「讲了一半」的记录 → 下课前后 partialLessonIds 仍认得这一节（刚下课那节除外）", async () => {
  const partialOldest = "### 2026-11-09-01（收课：L1 · 讲了一半）\n\n- 讲了开头，没写完。";
  const newer = "### 2026-11-10-01（收课：L2）\n\n- 完成：L2";
  const record = `${partialOldest}\n\n${newer}\n\n`;
  const fixture = await makeEndVault({ rows: END_L_ROWS, record });
  try {
    const recordsDir = join(fixture.vault, "wiki", "courses", "epp", "records");
    const before = [...partialLessonIds(await readFile(fixture.page, "utf8"), { recordsDir })].sort();
    assert.deepEqual(before, ["L1"]);
    const result = await cliJson([
      "end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-11", "--time", "21:30", "--lesson", "L3",
    ]);
    assert.deepEqual(result.lesson, { id: "L3", content: "第 3 课" });
    const after = [...partialLessonIds(await readFile(fixture.page, "utf8"), { recordsDir })]
      .filter((id) => id !== result.lesson.id)
      .sort();
    assert.deepEqual(after, before);
  } finally {
    await cleanup(fixture);
  }
});

test("end 归档：库里已有当月 records 文件和归档行 → 接在后面，原内容不丢", async () => {
  const today = localDate();
  const month = today.slice(0, 7);
  const [year, monthNum] = month.split("-");
  const oldArchived = `### ${month}-01-01\n\n- 旧记录一。\n- 完成：L1`;
  const oldKept = `### ${month}-02-01\n\n- 旧记录二。\n- 完成：L2`;
  const existing = `# 离散数学（Epp）学习计划 · ${year} 年 ${Number(monthNum)} 月收课记录\n\n> 由课程页 [[courses/epp]] 归档，原文不改。\n\n### ${month}-01-00\n\n- 原有归档内容。\n`;
  const preamble = `- 归档：${year} 年 ${Number(monthNum)} 月的收课记录见 [[courses/epp/records/${month}]] · 完成：L1\n\n`;
  const page = endPage({ rows: END_L_ROWS, record: `${oldArchived}\n\n${oldKept}\n\n` }).replace(
    "## Learning Record\n\n",
    `## Learning Record\n\n${preamble}`,
  );
  const fixture = await makeEndVault({ rows: END_L_ROWS, record: `${oldArchived}\n\n${oldKept}\n\n` });
  try {
    const recordsDir = join(fixture.vault, "wiki", "courses", "epp", "records");
    await writeFile(join(recordsDir, `${month}.md`), existing);
    await setEndPage(fixture, page);
    await cliJson([
      "end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", today, "--time", "21:30", "--lesson", "L3",
    ]);
    const records = await readFile(join(recordsDir, `${month}.md`), "utf8");
    assert.ok(records.startsWith(existing), "原有内容不丢");
    assert.ok(records.endsWith(`${oldArchived}\n\n`), "新归档接在后面");
    const after = await readFile(fixture.page, "utf8");
    assert.equal((after.match(/- 归档：/g) ?? []).length, 1, "归档行仍只有一行");
    assert.match(after, /- 归档：.*· 完成：L1/);
  } finally {
    await cleanup(fixture);
  }
});

test("end 归档：旧记录在更早月份、那个月 records 文件库里已有 → 接上不报冲突", async () => {
  const oldArchived = "### 2026-10-20-01\n\n- 旧记录。\n- 完成：L1";
  const oldKept = "### 2026-11-10-01\n\n- 较新记录。\n- 完成：L2";
  const existing = "# 离散数学（Epp）学习计划 · 2026 年 10 月收课记录\n\n> 由课程页 [[courses/epp]] 归档，原文不改。\n\n### 2026-10-19-01\n\n- 原有十月归档。\n";
  const fixture = await makeEndVault({ rows: END_L_ROWS, record: `${oldArchived}\n\n${oldKept}\n\n` });
  try {
    const recordsDir = join(fixture.vault, "wiki", "courses", "epp", "records");
    await writeFile(join(recordsDir, "2026-10.md"), existing);
    const result = await cliJson([
      "end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-11", "--time", "21:30", "--lesson", "L3",
    ]);
    assert.equal(result.ok, true);
    const oct = await readFile(join(recordsDir, "2026-10.md"), "utf8");
    assert.ok(oct.startsWith(existing), "原有十月内容不丢");
    assert.ok(oct.endsWith(`${oldArchived}\n\n`), "新归档接在后面");
  } finally {
    await cleanup(fixture);
  }
});

test("end：排期表很长，归档后仍超过 200 行 → 仍成功并已提交", async () => {
  const rows = Array.from({ length: 180 }, (_, i) => ({
    id: `L${i + 1}`,
    date: addDays("2026-11-01", i),
    content: `第 ${i + 1} 课`,
  }));
  const record = "### 2026-11-01-01\n\n- 讲了 §1.1。\n- 完成：L1\n\n### 2026-11-02-01\n\n- 讲了 §1.2。\n- 完成：L2\n\n";
  const fixture = await makeEndVault({ rows, record });
  try {
    const result = await cliJson([
      "end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-03", "--time", "21:30", "--lesson", "L3",
    ]);
    assert.equal(result.ok, true);
    const after = await readFile(fixture.page, "utf8");
    assert.ok(after.includes(result.heading));
    assert.ok(!after.includes("### 2026-11-01-01"), "旧记录已归档");
    assert.ok(after.split("\n").length > 200, `归档后仍应超过 200 行（实际 ${after.split("\n").length}）`);
    const entries = await closeEntries(fixture.ws);
    assert.equal(entries.length, 1);
    assert.ok(existsSync(join(fixture.ws, ".close", entries[0], "committed")), "已提交");
  } finally {
    await cleanup(fixture);
  }
});

test("end：只有 0 条或 1 条旧记录 → 不产生 records 文件，课程页结果和现在一样", async () => {
  for (const record of ["", `${END_OLDEST}\n\n`]) {
    const fixture = await makeEndVault({ rows: END_L_ROWS, record });
    try {
      const before = await readFile(fixture.page, "utf8");
      const result = await cliJson([
        "end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-11", "--time", "21:30", "--lesson", "L3",
      ]);
      assert.equal(result.ok, true);
      const after = await readFile(fixture.page, "utf8");
      assert.equal(after, insertRecord(before, result.heading, END_BODY), "课程页只有插入的骨架，没有归档改动");
      assert.ok(!after.includes("- 归档："));
      assert.deepEqual(await readdir(join(fixture.vault, "wiki", "courses", "epp", "records")), []);
    } finally {
      await cleanup(fixture);
    }
  }
});

jjTest("jj：归档过的下课再 undo → 课程页和 records 都回到下课前，原来没有 records 文件撤销后也没有", async () => {
  const fixture = await makeEndVault({ rows: END_L_ROWS, record: END_TWO_RECORDS });
  try {
    const { env } = await initJj(fixture.vault, fixture.root);
    const before = await readFile(fixture.page, "utf8");
    const recordRel = "wiki/courses/epp/records/2026-11.md";
    await cliJson([
      "end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-11", "--time", "21:30", "--lesson", "L3",
    ], { env });
    assert.ok(existsSync(join(fixture.vault, recordRel)));
    const undone = await cliJson(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    assert.equal(await readFile(fixture.page, "utf8"), before);
    assert.equal(existsSync(join(fixture.vault, recordRel)), false, "原来没有的 records 文件撤销后也没有");
    assert.ok(undone.restoreFiles.includes(recordRel));
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：归档过的下课再 undo → 库里已有的 records 文件也回到下课前", async () => {
  const oldArchived = "### 2026-10-20-01\n\n- 旧记录。\n- 完成：L1";
  const oldKept = "### 2026-11-10-01\n\n- 较新记录。\n- 完成：L2";
  const existing = "# 离散数学（Epp）学习计划 · 2026 年 10 月收课记录\n\n> 由课程页 [[courses/epp]] 归档，原文不改。\n\n### 2026-10-19-01\n\n- 原有十月归档。\n";
  const fixture = await makeEndVault({ rows: END_L_ROWS, record: `${oldArchived}\n\n${oldKept}\n\n` });
  try {
    const recordsDir = join(fixture.vault, "wiki", "courses", "epp", "records");
    await writeFile(join(recordsDir, "2026-10.md"), existing);
    const { env } = await initJj(fixture.vault, fixture.root);
    const before = await readFile(fixture.page, "utf8");
    await cliJson([
      "end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-11", "--time", "21:30", "--lesson", "L3",
    ], { env });
    assert.notEqual(await readFile(join(recordsDir, "2026-10.md"), "utf8"), existing);
    await cliJson(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    assert.equal(await readFile(fixture.page, "utf8"), before);
    assert.equal(await readFile(join(recordsDir, "2026-10.md"), "utf8"), existing);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：end 今天有课次 → 骨架插在第一条记录前、jj 记「下课」、勾与排期一个都没动", async () => {
  const fixture = await makeEndVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const before = await readFile(fixture.page, "utf8");
    const result = await cliJson(
      ["end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10", "--time", "21:30"],
      { env },
    );
    assert.equal(result.ok, true);
    assert.equal(result.slug, "epp");
    assert.deepEqual(result.lesson, { id: "D2", content: "第 2 课" });
    assert.equal(result.heading, "### 2026-11-10-01（下课：D2 · 小结待写）");
    assert.deepEqual(result.next, { id: "D3", date: "2026-11-12" }, "next 跳过复习行");
    assert.equal(descriptionOf(jj), "下课 epp 2026-11-10", "jj 记「下课 <slug> <today>」");

    const after = await readFile(fixture.page, "utf8");
    assert.match(
      after,
      /## Learning Record\n\n### 2026-11-10-01（下课：D2 · 小结待写）\n\n- 课次：D2（第 2 课）。21:30 下课；完成判断、小结、仍待验证由学根补写。\n\n### 2026-11-09-01/,
      "骨架在第一条记录之前，归档行之后空一行",
    );
    assert.equal(await mode(fixture.page), 0o444, "课程页重新上锁");
    const stripped = after.replace(
      "### 2026-11-10-01（下课：D2 · 小结待写）\n\n- 课次：D2（第 2 课）。21:30 下课；完成判断、小结、仍待验证由学根补写。\n\n",
      "",
    );
    assert.equal(stripped, before, "This Week / Today / 计划表原样");
    assert.match(stripped, /- \[ \] 讲 §1\.2/, "Today 的勾没被打上");
    const entries = await closeEntries(fixture.ws);
    assert.equal(entries.length, 1);
    assert.ok(existsSync(join(fixture.ws, ".close", entries[0], "committed")));
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：end 当天已有 -01 → 新标题 -02；今天没课 → 取第一个未完成课次", async () => {
  const fixture = await makeEndVault({
    record: "### 2026-11-10-01\n\n- 早上一笔。\n\n### 2026-11-09-01\n\n- 讲了 §1.1。\n- 完成：D1\n\n",
  });
  try {
    const { env } = await initJj(fixture.vault, fixture.root);
    const first = await cliJson(
      ["end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10", "--time", "09:05"],
      { env },
    );
    assert.equal(first.heading, "### 2026-11-10-02（下课：D2 · 小结待写）");

    const later = await cliJson(
      ["end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-20", "--time", "10:00"],
      { env },
    );
    assert.deepEqual(later.lesson, { id: "D2", content: "第 2 课" });
    assert.match(await readFile(fixture.page, "utf8"), /### 2026-11-20-01（下课：D2 · 小结待写）/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：end 没有可下课的课次 → 退出码 1、中文报错、库与 jj 都不动、不留暂存", async () => {
  const fixture = await makeEndVault({
    record: "### 2026-11-09-01\n\n- 全学完了。\n- 完成：D1、D2、D3、D4\n\n",
  });
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const before = await readFile(fixture.page, "utf8");
    const logBefore = jj(["log", "--no-graph", "-T", "commit_id"]);
    const failed = await cli(
      ["end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-20"],
      { expectFail: true, env },
    );
    assert.equal(failed.code, 1);
    assert.match(failed.stderr, /这门课没有可下课的课次/);
    assert.equal(await readFile(fixture.page, "utf8"), before, "课程页没动");
    assert.equal(jj(["log", "--no-graph", "-T", "commit_id"]), logBefore, "jj 没有新提交");
    assert.deepEqual(await closeEntries(fixture.ws), [], "不留未提交暂存");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：end 文本输出一行「已下课…下一节…」", async () => {
  const fixture = await makeEndVault();
  try {
    const { env } = await initJj(fixture.vault, fixture.root);
    const { stdout } = await cli(
      ["end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10", "--time", "21:30"],
      { env },
    );
    assert.equal(stdout, "已下课：D2，记录骨架已写；下一节 D3 11-12\n");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：undo 认「下课」→ 撤掉最近一条下课，课程页回到下课前的样子", async () => {
  const fixture = await makeEndVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const before = await readFile(fixture.page, "utf8");
    await cliJson(
      ["end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10", "--time", "21:30"],
      { env },
    );
    const endId = jj(["log", "-r", 'description(glob:"下课 epp *")', "--no-graph", "-T", "commit_id", "--limit", "1"]).trim();
    assert.notEqual(endId, "");
    const undone = await cliJson(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    assert.equal(undone.undone, endId);
    assert.deepEqual(undone.restoreFiles, ["wiki/courses/epp.md"]);
    assert.equal(await readFile(fixture.page, "utf8"), before, "骨架被撤掉");
    assert.equal(await mode(fixture.page), 0o444);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：commit --label 下课 → jj 记「下课 <slug> <今天>」，undo 能撤它", async () => {
  const fixture = await makeEndVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    const text = (await readFile(fixture.page, "utf8")).replace("[[reading/epp|Epp]] §1.2。", "[[reading/epp|Epp]] §1.3。");
    await writeFile(join(staging, "wiki", "courses", "epp.md"), text);
    const result = await cliJson(["commit", staging, "--label", "下课"], { env });
    assert.equal(result.committed, true);
    assert.equal(descriptionOf(jj), `下课 epp ${localDate()}`);
    const undone = await cliJson(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    assert.deepEqual(undone.restoreFiles, ["wiki/courses/epp.md"]);
  } finally {
    await cleanup(fixture);
  }
});

test("end：--time 不是 HH:MM → 非 0 退出、中文报错、不建暂存", async () => {
  const fixture = await makeEndVault();
  try {
    const failed = await cli(
      ["end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10", "--time", "9点"],
      { expectFail: true },
    );
    assert.notEqual(failed.code, 0);
    assert.match(failed.stderr, /--time 要写成 HH:MM/);
    assert.deepEqual(await closeEntries(fixture.ws), []);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：commitInternal 抽出后提交信息仍是「收课 <slug> <日期>」", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage()));
    await cliJson(["commit", staging], { env });
    assert.equal(descriptionOf(jj), `收课 epp ${localDate()}`);
  } finally {
    await cleanup(fixture);
  }
});

test("上锁只限本课：别的课与 wiki/courses 本身不动，records 里旧文件也上锁", async () => {
  const fixture = await makeVault();
  try {
    const otherPage = join(fixture.vault, "wiki", "courses", "algo.md");
    await writeFile(otherPage, coursePage({ subject: "- [[subjects/algorithms|算法]]" }));
    const oldRecord = join(fixture.vault, "wiki", "courses", "epp", "records", "2026-10.md");
    await writeFile(oldRecord, "## 旧记录\n");
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    await writeFile(join(staging, "wiki", "log.md"), `${LOG}- 收课\n`);
    await cliJson(["commit", staging]);
    assert.equal(await mode(oldRecord), 0o444, "records 里没动的旧文件也上锁");
    assert.equal(await mode(otherPage), 0o644, "别的课不动");
    assert.equal(await mode(join(fixture.vault, "wiki", "courses")), 0o755, "wiki/courses 本身保持原 mode");
    assert.equal(await mode(join(fixture.vault, "wiki", "courses", "algo.md")), 0o644);
  } finally {
    await cleanup(fixture);
  }
});

test("上锁后再次收课：新建 records 目录时临时放开 wiki/courses，结束后恢复原 mode", async () => {
  const fixture = await makeVault();
  try {
    // 先收一次课，让 wiki/courses 与课程目录带上锁
    const first = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    await writeFile(join(first.staging, "wiki", "log.md"), `${LOG}- 第一次收课\n`);
    await cliJson(["commit", first.staging]);
    assert.equal(await mode(join(fixture.vault, "wiki", "courses", "epp")), 0o555);
    // 人为把 wiki/courses 收紧成 0555（模拟更严的库），再新建一个当月 records 页
    await chmod(join(fixture.vault, "wiki", "courses"), 0o555);

    const second = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const recordRel = `wiki/courses/epp/records/${new Date().toISOString().slice(0, 7)}.md`;
    await mkdir(dirname(join(second.staging, recordRel)), { recursive: true });
    await writeFile(join(second.staging, recordRel), "## 记录\n");
    const result = await cliJson(["commit", second.staging]);
    assert.equal(result.committed, true);
    assert.equal(await mode(join(fixture.vault, "wiki", "courses")), 0o555, "wiki/courses 恢复原 mode");
    assert.equal(await mode(join(fixture.vault, recordRel)), 0o444, "新记录上锁");
  } finally {
    await cleanup(fixture);
  }
});

test("slug 前缀相同的别门课暂存不阻止 stage", async () => {
  const fixture = await makeVault();
  try {
    await writeFile(
      join(fixture.vault, "wiki", "courses", "epp-advanced.md"),
      coursePage({ subject: "- [[subjects/discrete-math|离散]]" }),
    );
    const first = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const second = await cliJson(["stage", fixture.vault, "epp-advanced", "--workspace", fixture.ws]);
    assert.notEqual(first.staging, second.staging);
    // 同一门课第二次仍然拒绝
    const dup = await cli(["stage", fixture.vault, "epp", "--workspace", fixture.ws], { expectFail: true });
    assert.match(dup.stderr, /这门课已有未提交的暂存/);
  } finally {
    await cleanup(fixture);
  }
});

test("提交日志损坏时 recover 报中文原因，不静默丢文件", async () => {
  const fixture = await makeVault();
  try {
    await mkdir(join(fixture.ws, ".close"), { recursive: true });
    await writeFile(join(fixture.ws, ".close", "journal.json"), "{ 这不是 json");
    const failed = await cli(["recover", fixture.vault, "--workspace", fixture.ws], { expectFail: true });
    assert.match(failed.stderr, /提交日志损坏/);
    assert.ok(existsSync(join(fixture.ws, ".close", "journal.json")));
  } finally {
    await cleanup(fixture);
  }
});

test("course-close --help 打印用法并以 0 退出", async () => {
  const { stdout } = await cli(["--help"]);
  assert.match(stdout, /stage/);
  assert.match(stdout, /commit/);
  assert.match(stdout, /undo/);
});

// ---- 阶段 4a-i1：提交前重画看板，与本次改动一起进 jj ----

jjTest("jj：收课提交带上重画的两份看板，board 为 ok", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { result, id } = await closeCourse(fixture, env, "epp", async (staging) => {
      await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage()));
    });
    assert.equal(result.board, "ok", result.board);
    const inCommit = jj(["diff", "-r", id, "-T", 'json(target.path()) ++ "\\n"'])
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line))
      .sort();
    assert.deepEqual(inCommit, ["wiki/_generated/courses.html", "wiki/_generated/courses.md", "wiki/courses/epp.md"]);
    const dash = join(fixture.vault, "wiki", "_generated", "courses.md");
    const html = join(fixture.vault, "wiki", "_generated", "courses.html");
    assert.ok(existsSync(dash), "Markdown 看板已生成");
    assert.ok(existsSync(html), "网页看板已生成");
    assert.equal(await mode(dash), 0o444, "看板只读");
    assert.equal(await mode(html), 0o444, "网页看板只读");
    assert.match(await readFile(html, "utf8"), /课程看板/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：看板始终写进 wiki/_generated/，不进 wiki/ 根", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { result, id } = await closeCourse(fixture, env, "epp", async (staging) => {
      await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage()));
    });
    assert.equal(result.board, "ok", result.board);
    const inCommit = jj(["diff", "-r", id, "-T", 'json(target.path()) ++ "\\n"'])
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line))
      .sort();
    assert.deepEqual(inCommit, [
      "wiki/_generated/courses.html",
      "wiki/_generated/courses.md",
      "wiki/courses/epp.md",
    ]);
    assert.ok(existsSync(join(fixture.vault, "wiki", "_generated", "courses.md")));
    assert.ok(existsSync(join(fixture.vault, "wiki", "_generated", "courses.html")));
    assert.equal(existsSync(join(fixture.vault, "wiki", "courses.md")), false, "看板不进 wiki/ 根");
    assert.equal(existsSync(join(fixture.vault, "wiki", "courses.html")), false);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：别门课收课只动到看板 → 本课 undo 不被挡，keptNew 里没有看板文件", async () => {
  const fixture = await makeVault();
  try {
    await writeFile(
      join(fixture.vault, "wiki", "courses", "algo.md"),
      coursePage({ subject: "- [[subjects/algorithms|算法]]" }).replace("离散数学", "算法"),
    );
    const { env } = await initJj(fixture.vault, fixture.root);
    const before = await readFile(fixture.page, "utf8");
    const eppClose = await closeCourse(fixture, env, "epp", async (staging) => {
      await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage()));
    });
    assert.equal(eppClose.result.board, "ok", eppClose.result.board);
    // 另一门课收课：只改自己的课程页（外加自动重画的共享看板）。
    const algoClose = await closeCourse(fixture, env, "algo", async (staging) => {
      await writeFile(join(staging, "wiki", "courses", "algo.md"), `${coursePage().replace("离散数学", "算法")}\n- 收课：algo。\n`);
    });
    assert.equal(algoClose.result.board, "ok", algoClose.result.board);

    const undone = await cliJson(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    assert.equal(undone.undone, eppClose.id);
    for (const path of ["wiki/_generated/courses.md", "wiki/_generated/courses.html"]) {
      assert.equal(undone.keptNew.includes(path), false, `keptNew 里不该有看板：${path}`);
      assert.equal(undone.restoreFiles.includes(path), false, `restoreFiles 里不该有看板：${path}`);
    }
    assert.deepEqual(undone.restoreFiles, ["wiki/courses/epp.md"]);
    assert.deepEqual(undone.keptNew, []);
    assert.equal(await readFile(fixture.page, "utf8"), before, "课程页回到收课前");
    assert.equal(await mode(fixture.page), 0o444, "撤销后重新上锁");
    // 别门课的收课结果没被这次撤销带走。
    assert.match(await readFile(join(fixture.vault, "wiki", "courses", "algo.md"), "utf8"), /收课：algo/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：看板重画失败 → commit 仍 committed、board 是中文错误、课程页已落盘", async () => {
  const fixture = await makeVault();
  try {
    // 课程目录里放一个「解析会报错」的课程页：同名目录，读它会 EISDIR。
    await mkdir(join(fixture.vault, "wiki", "courses", "broken.md"), { recursive: true });
    const { env } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    const closed = withCloseRecord(coursePage());
    await writeFile(join(staging, "wiki", "courses", "epp.md"), closed);
    const result = await cliJson(["commit", staging], { env });

    assert.equal(result.committed, true, "看板坏了不影响已落盘的收课");
    assert.notEqual(result.board, "ok");
    assert.match(result.board, /重画/, "board 是中文错误说明");
    assert.equal(await readFile(fixture.page, "utf8"), closed, "课程页已落盘");
    assert.equal(await mode(fixture.page), 0o444, "照常上锁");
    assert.ok(existsSync(join(staging, "committed")));
    assert.equal(existsSync(join(fixture.vault, "wiki", "_generated", "courses.md")), false, "看板没写成半成品");
    assert.equal(result.jj, "ok", `只提交本次改动：${result.jj}`);
  } finally {
    await cleanup(fixture);
  }
});

// ══ snapshot（收课第 9 步截图：在沙盒外由 course_close 跑 render-snapshot.mjs） ══

const SNAP_REPORT_REL = ".snapshot.json";
const SNAP_PNG_REL = "wiki/courses/epp/snapshots/2026-11-09-01.png";

/** 合法的截图报告（render-snapshot 要求的字段都在）；source 指向库里已保存的课程页。 */
function snapReport(source) {
  return {
    title: "离散数学 · 收课记录",
    date: "2026-11-09",
    source,
    goal: "读完 Epp 前三章",
    week: { label: "W1 · 命题逻辑", tasks: [{ label: "讲 §1.1", done: true, detail: "已作答" }] },
    overall: { label: "全程里程碑", tasks: [{ label: "命题逻辑", done: false }] },
    evidence: ["§1.1 作答：真值表写对了"],
    next: "§1.2 量词",
    note: "测试夹具",
  };
}

/** 一个会立刻退出的假 Chrome：render-snapshot 在它身上会报 "Chrome exited before becoming ready"。 */
async function fakeChrome(root) {
  const file = join(root, "fake-chrome");
  await writeFile(file, "#!/bin/sh\nexit 1\n");
  await chmod(file, 0o755);
  return file;
}

const CHROME_FOUND = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
].some((candidate) => candidate && existsSync(candidate));

test("snapshot 路径校验：绝对、..、非 .png、别课、不在 snapshots 下、报告缺失 → 非 0、中文、不写任何文件", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    await writeFile(join(staging, SNAP_REPORT_REL), JSON.stringify(snapReport(fixture.page)));
    const cases = [
      [["snapshot", staging, SNAP_REPORT_REL, "/tmp/x.png"], /不安全/],
      [["snapshot", staging, SNAP_REPORT_REL, "wiki/courses/epp/../epp/snapshots/a.png"], /不安全/],
      [["snapshot", staging, SNAP_REPORT_REL, "wiki/courses/epp/snapshots/a.jpg"], /\.png/],
      [["snapshot", staging, SNAP_REPORT_REL, "wiki/courses/other/snapshots/a.png"], /不属于本课/],
      [["snapshot", staging, SNAP_REPORT_REL, "wiki/courses/epp/a.png"], /snapshots\//],
      [["snapshot", staging, "../x.json", SNAP_PNG_REL], /不安全/],
      [["snapshot", staging, ".missing.json", SNAP_PNG_REL], /报告文件不存在/],
    ];
    for (const [args, expected] of cases) {
      const { code, stderr } = await cli([...args, "--json"], { expectFail: true });
      assert.notEqual(code, 0, args.join(" "));
      assert.match(stderr, expected, args.join(" "));
      assert.equal(existsSync(join(staging, "wiki", "courses", "epp", "snapshots")), false, `什么都不写：${args.join(" ")}`);
      assert.equal(existsSync(join(staging, "wiki", "courses", "other")), false, `什么都不写：${args.join(" ")}`);
    }
    assert.equal(await readFile(fixture.page, "utf8"), coursePage(), "库不动");
  } finally {
    await cleanup(fixture);
  }
});

test("snapshot 渲染失败（CHROME_PATH 指向立即退出的假程序）→ 中文报错、暂存里不留半张图、暂存可 abort", async () => {
  const fixture = await makeVault();
  try {
    const chrome = await fakeChrome(fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    await writeFile(join(staging, SNAP_REPORT_REL), JSON.stringify(snapReport(fixture.page)));
    const { code, stderr } = await cli(["snapshot", staging, SNAP_REPORT_REL, SNAP_PNG_REL, "--json"], {
      expectFail: true,
      env: { CHROME_PATH: chrome },
    });
    assert.equal(code, 1);
    assert.match(stderr, /截图失败：.*Chrome exited before becoming ready/);
    assert.equal(existsSync(join(staging, SNAP_PNG_REL)), false, "没有半张图");
    assert.equal(existsSync(join(staging, "wiki", "courses", "epp", "snapshots")), false, "没有建 snapshots 目录");
    assert.equal(existsSync(join(staging, "wiki", "courses", "epp")), false, "建的父目录也一并撤掉");
    await cli(["abort", staging]);
    assert.equal(existsSync(staging), false);
  } finally {
    await cleanup(fixture);
  }
});

test("snapshot：库里已有同名截图 → 拒绝（不覆盖），库和暂存都不动", async () => {
  const fixture = await makeVault();
  try {
    const chrome = await fakeChrome(fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    await writeFile(join(staging, SNAP_REPORT_REL), JSON.stringify(snapReport(fixture.page)));
    await mkdir(join(fixture.vault, "wiki", "courses", "epp", "snapshots"), { recursive: true });
    await writeFile(join(fixture.vault, SNAP_PNG_REL), "old");
    const taken = await cli(["snapshot", staging, SNAP_REPORT_REL, SNAP_PNG_REL, "--json"], {
      expectFail: true,
      env: { CHROME_PATH: chrome },
    });
    assert.notEqual(taken.code, 0);
    assert.match(taken.stderr, /库里已有这张截图/);
    assert.equal(await readFile(join(fixture.vault, SNAP_PNG_REL), "utf8"), "old", "库里的旧图不动");
    assert.equal(existsSync(join(staging, SNAP_PNG_REL)), false);
  } finally {
    await cleanup(fixture);
  }
});

jjTest(
  "jj 真渲染：stage → 写报告 → snapshot → check → commit，png 作为新文件进提交（需要本机 Chrome）",
  { skip: CHROME_FOUND ? false : "本机没有 Chrome，跳过真渲染" },
  async () => {
    const fixture = await makeVault();
    try {
      const { env } = await initJj(fixture.vault, fixture.root);
      const jj = (args) => execFileSync("jj", args, { cwd: fixture.vault, encoding: "utf8", env: { ...process.env, ...env } });
      const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws], { env });
      await writeFile(join(staging, SNAP_REPORT_REL), JSON.stringify(snapReport(fixture.page)));

      const shot = await cliJson(["snapshot", staging, SNAP_REPORT_REL, SNAP_PNG_REL], { env });
      assert.deepEqual(shot, { snapshot: SNAP_PNG_REL });
      const png = await readFile(join(staging, SNAP_PNG_REL));
      assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "确实是 PNG");

      const checked = await cliJson(["check", staging], { env });
      assert.equal(checked.ok, true, JSON.stringify(checked.problems));
      assert.ok(checked.changes.some((c) => c.path === SNAP_PNG_REL && c.action === "create"));

      const result = await cliJson(["commit", staging], { env });
      assert.equal(result.committed, true);
      assert.equal(result.jj, "ok");
      const summary = jj(["diff", "-r", 'description(glob:"收课 epp *")', "--summary"]);
      assert.match(summary, new RegExp(`A ${SNAP_PNG_REL.replace(/[.\/]/g, (c) => `\\${c}`)}`));
      assert.equal(await mode(join(fixture.vault, SNAP_PNG_REL)), 0o444, "截图随课程目录上锁");
    } finally {
      await cleanup(fixture);
    }
  },
);

// ---- 计划事务（kind: plan）----

const SUBJECT_PAGE = "# 离散数学\n\n- 资料登记：Epp\n";

/** 在 makeVault 的库上补一份科目页（计划暂存会复制它）。 */
async function addSubjectPage(vault) {
  await mkdir(join(vault, "wiki", "subjects"), { recursive: true });
  await writeFile(join(vault, "wiki", "subjects", "discrete-math.md"), SUBJECT_PAGE);
}

/** 当前 jj 最新提交（@-）的描述首行，用来断言提交名。 */
function latestDescription(jj) {
  return descriptionOf(jj).split("\n")[0];
}

jjTest("计划暂存：改课程页 + 科目页 → commit → jj「计划 <slug> <日期>」，两个文件都进提交，课程页 0444", async () => {
  const fixture = await makeVault();
  try {
    await addSubjectPage(fixture.vault);
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws], { env });
    const page = coursePage({ tail: "" }).replace("## Relationships", "## Relationships");
    await writeFile(join(staging, "wiki", "courses", "epp.md"), page.replace("讲 §1.1", "讲 §1.2"));
    await writeFile(join(staging, "wiki", "subjects", "discrete-math.md"), `${SUBJECT_PAGE}- 偏好：先例题\n`);
    const result = await cliJson(["commit", staging], { env });
    assert.equal(result.committed, true);
    assert.equal(result.jj, "ok");
    assert.equal(latestDescription(jj), `计划 epp ${localDate()}`);
    // 提交里还会带上重画的看板（wiki/_generated/courses.md 等）；这里只断言两个暂存文件都在。
    const files = jj(["diff", "-r", "@-", "--name-only"]).trim().split("\n").sort();
    assert.ok(files.includes("wiki/courses/epp.md"), "课程页进提交");
    assert.ok(files.includes("wiki/subjects/discrete-math.md"), "科目页进提交");
    assert.equal(await mode(fixture.page), 0o444, "课程页上锁");
    assert.equal(await readFile(join(fixture.vault, "wiki", "subjects", "discrete-math.md"), "utf8"), `${SUBJECT_PAGE}- 偏好：先例题\n`);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("计划暂存写概念页或卡片页 → check 报 owner；收课暂存写别科目的页 → owner", async () => {
  const fixture = await makeVault();
  try {
    await addSubjectPage(fixture.vault);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws]);
    const concept = join(staging, "wiki", "knowledge", "concepts", "discrete-math", "truth-table.md");
    await mkdir(dirname(concept), { recursive: true });
    await writeFile(concept, CONCEPT());
    const card = join(staging, "wiki", "knowledge", "flashcards", "discrete-math", "cards.md");
    await mkdir(dirname(card), { recursive: true });
    await writeFile(card, "# 卡片\n");
    const planCheck = await cli(["check", staging, "--json"], { expectFail: true });
    const planProblems = JSON.parse(planCheck.stdout).problems.map((p) => [p.path, p.kind]).sort();
    assert.deepEqual(planProblems, [
      ["wiki/knowledge/concepts/discrete-math/truth-table.md", "owner"],
      ["wiki/knowledge/flashcards/discrete-math/cards.md", "owner"],
    ]);

    // 收课暂存带本科目页，但只限本科目：写别的科目的页仍然报 owner。
    await cli(["abort", staging]);
    const closeStage = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const otherSubjectRel = "wiki/subjects/algorithms.md";
    await mkdir(join(closeStage.staging, "wiki", "subjects"), { recursive: true });
    await writeFile(join(closeStage.staging, otherSubjectRel), "# 算法\n");
    const closeCheck = await cli(["check", closeStage.staging, "--json"], { expectFail: true });
    const closeProblems = JSON.parse(closeCheck.stdout).problems.map((p) => [p.path, p.kind]);
    assert.deepEqual(closeProblems, [[otherSubjectRel, "owner"]]);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("计划 --new：没写课程页就 check → 报「新建课程必须写课程页」；写了合格课程页 → commit，课程页 0444", async () => {
  const fixture = await makeVault();
  try {
    await addSubjectPage(fixture.vault);
    // 新课 slug 用 newcourse：库里还没有它的课程页
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(
      ["stage", fixture.vault, "newcourse", "--kind", "plan", "--new", "--subject", "discrete-math", "--workspace", fixture.ws],
      { env },
    );
    const missing = await cli(["check", staging, "--json"], { expectFail: true, env });
    const problems = JSON.parse(missing.stdout).problems;
    assert.deepEqual(
      problems.map((p) => [p.path, p.kind, p.detail]),
      [["wiki/courses/newcourse.md", "course-page", "新建课程必须写课程页"]],
    );
    const newPage = join(fixture.vault, "wiki", "courses", "newcourse.md");

    // 写一份合格课程页（标记、排期段、Relationships 指向科目）。新建课程不该带已勾课次：
    // 夹具去掉「完成：D1」一行，否则按自报规则这次 commit 要带 --label 自报。
    const text = coursePage().replace("epp", "newcourse").replace("\n- 完成：D1", "");
    await mkdir(join(staging, "wiki", "courses"), { recursive: true });
    await writeFile(join(staging, "wiki", "courses", "newcourse.md"), text);
    const result = await cliJson(["commit", staging], { env });
    assert.equal(result.committed, true);
    assert.equal(result.jj, "ok");
    assert.equal(latestDescription(jj), `计划 newcourse ${localDate()}`);
    assert.equal(await readFile(newPage, "utf8"), text);
    assert.equal(await mode(newPage), 0o444, "新课程页上锁");
  } finally {
    await cleanup(fixture);
  }
});

test("--new 的边界：课程已存在拒绝；不带 --kind plan 或 --subject 拒绝，什么都不写", async () => {
  const fixture = await makeVault();
  try {
    const exists = await cli(
      ["stage", fixture.vault, "epp", "--kind", "plan", "--new", "--subject", "discrete-math", "--workspace", fixture.ws],
      { expectFail: true },
    );
    assert.match(exists.stderr, /这门课已存在/);
    const noPlan = await cli(["stage", fixture.vault, "newcourse", "--new", "--subject", "discrete-math", "--workspace", fixture.ws], { expectFail: true });
    assert.match(noPlan.stderr, /--new 只能和 --kind plan 一起用/);
    const noSubject = await cli(["stage", fixture.vault, "newcourse", "--kind", "plan", "--new", "--workspace", fixture.ws], { expectFail: true });
    assert.match(noSubject.stderr, /--new 需要 --subject/);
    assert.deepEqual(await closeEntries(fixture.ws), [], "被拒的 stage 不留暂存");
  } finally {
    await cleanup(fixture);
  }
});

test("计划暂存：commit 不接受「自报」以外的 --label；check 通过后 abort 可删", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws]);
    const rejected = await cli(["commit", staging, "--label", "存档点"], { expectFail: true });
    assert.match(rejected.stderr, /计划暂存的提交只能不带 --label（记「计划」）或 --label 自报/);
    assert.equal(existsSync(join(staging, "committed")), false, "被拒的 commit 不标 committed");
    await cli(["abort", staging]);
  } finally {
    await cleanup(fixture);
  }
});

test("schedule：相对 --lessons 按暂存解析成功，暂存课程页写入排期；课次过多 → 原样返回中文错误、课程页不变", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws]);
    const pageInStaging = join(staging, "wiki", "courses", "epp.md");
    const before = await readFile(pageInStaging, "utf8");

    // 课次 3 个，只有 2 个上课日（周一、周二）→ 脚本报错，课程页不动
    const many = JSON.stringify([{ content: "第一课" }, { content: "第二课" }, { content: "第三课" }]);
    await writeFile(join(staging, "lessons-many.json"), many);
    const failed = await cli(
      ["schedule", staging, "--lessons", "lessons-many.json", "--start", "2026-11-09", "--end", "2026-11-10", "--rest", "sun"],
      { expectFail: true },
    );
    assert.match(failed.stderr, /排期失败：/);
    assert.equal(await readFile(pageInStaging, "utf8"), before, "失败时暂存课程页不变");

    // 相对路径（暂存里的 lessons.json）解析成功
    const ok = JSON.stringify([{ content: "第一课" }, { content: "第二课" }]);
    await writeFile(join(staging, "lessons.json"), ok);
    const done = await cli(
      ["schedule", staging, "--lessons", "lessons.json", "--start", "2026-11-09", "--end", "2026-11-10", "--rest", "sun"],
    );
    assert.match(done.stdout, /已把排期写进暂存课程页/);
    const after = await readFile(pageInStaging, "utf8");
    assert.notEqual(after, before, "暂存课程页被排期改写");
    assert.match(after, /\| D2 \| 2026-11-10（周二） \| 第二课/);
    assert.equal(await readFile(join(fixture.vault, "wiki", "courses", "epp.md"), "utf8"), coursePage(), "库不动");
  } finally {
    await cleanup(fixture);
  }
});

test("schedule：在收课暂存上跑被拒（只允许计划暂存）", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    await writeFile(join(staging, "lessons.json"), JSON.stringify([{ content: "x" }]));
    const rejected = await cli(["schedule", staging, "--lessons", "lessons.json", "--start", "2026-11-09", "--end", "2026-11-10"], { expectFail: true });
    assert.match(rejected.stderr, /schedule 只能用在计划暂存/);
  } finally {
    await cleanup(fixture);
  }
});

test("schedule：--elastic 照 --end 铺课，但暂存课程页标记不写 end=；不带时照旧写", async () => {
  const fixture = await makeVault();
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws]);
    const pageInStaging = join(staging, "wiki", "courses", "epp.md");
    await writeFile(join(staging, "lessons.json"), JSON.stringify([{ content: "第一课" }, { content: "第二课" }]));
    const mark = (text) => text.match(/<!-- xuegen:schedule:start[^\n]*-->/)[0];

    // 不带 --elastic：标记照旧写 end=（辅助课行为不变）。
    await cli(["schedule", staging, "--lessons", "lessons.json", "--start", "2026-11-09", "--end", "2026-11-10", "--rest", "sun"]);
    assert.match(mark(await readFile(pageInStaging, "utf8")), /end=2026-11-10/);

    // 带 --elastic（夹在别的标志中间也要按开关解析）：重排后标记没有 end=。
    await cli(["schedule", staging, "--lessons", "lessons.json", "--start", "2026-11-09", "--end", "2026-11-10", "--elastic", "--rest", "sun"]);
    const after = await readFile(pageInStaging, "utf8");
    assert.doesNotMatch(mark(after), /end=/);
    assert.match(after, /\| D2 \| 2026-11-10（周二） \| 第二课/, "课次照样按 --end 铺");
    assert.equal(await readFile(join(fixture.vault, "wiki", "courses", "epp.md"), "utf8"), coursePage(), "库不动");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("计划提交之后 undo 不撤它：只有计划没有收课 → 找不到收课提交，库与 jj 都不动", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    await addSubjectPage(fixture.vault);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws], { env });
    await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage()));
    await cliJson(["commit", staging], { env });
    assert.equal(latestDescription(jj), `计划 epp ${localDate()}`);
    const logBefore = jj(["log", "--no-graph", "-T", "commit_id"]);
    const failed = await cli(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { expectFail: true, env });
    assert.match(failed.stderr, /没有找到这门课的收课提交/);
    assert.equal(jj(["log", "--no-graph", "-T", "commit_id"]), logBefore, "jj 没多出撤销提交");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("收课 → 计划改了课程页 → undo 被拒（计划之后又改过），库与 jj 都不动", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    await closeCourse(fixture, env, "epp", async (staging) => {
      await writeFile(join(staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage()));
    });
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws], { env });
    const planned = withCloseRecord(coursePage()).replace("讲 §1.1", "讲 §1.3");
    await writeFile(join(staging, "wiki", "courses", "epp.md"), planned);
    await cliJson(["commit", staging], { env });
    assert.equal(latestDescription(jj), `计划 epp ${localDate()}`);
    const logBefore = jj(["log", "--no-graph", "-T", "commit_id"]);
    const failed = await cli(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { expectFail: true, env });
    assert.match(failed.stderr, /这次收课之后 wiki\/courses\/epp\.md 又被改过，不能直接撤销/);
    assert.equal(await readFile(fixture.page, "utf8"), planned, "计划改的内容没被盖掉");
    assert.equal(jj(["log", "--no-graph", "-T", "commit_id"]), logBefore);
  } finally {
    await cleanup(fixture);
  }
});

// ---- 计划暂存的崩溃恢复：提交名取 journal.label ----

jjTest("recover：journal 带 label「计划」→ 补完后 jj 最新描述是「计划 …」", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws], { env });
    const newPage = withCloseRecord(coursePage());
    const tmp = join(fixture.vault, "wiki", "courses", ".epp.md.close-tmp-9999");
    await chmod(join(fixture.vault, "wiki", "courses"), 0o755);
    await chmod(fixture.page, 0o644);
    await writeFile(tmp, newPage);
    const journal = {
      staging,
      vault: fixture.vault,
      slug: "epp",
      label: "计划",
      files: [{ path: "wiki/courses/epp.md", tmp }],
      startedAt: "2026-11-09T00:00:00.000Z",
    };
    await writeFile(join(fixture.ws, ".close", "journal.json"), `${JSON.stringify(journal, null, 2)}\n`);
    const recovered = await cliJson(["recover", fixture.vault, "--workspace", fixture.ws], { env });
    assert.equal(recovered.recovered, "epp");
    assert.equal(await readFile(fixture.page, "utf8"), newPage);
    assert.equal(latestDescription(jj), `计划 epp ${localDate()}`);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("recover：没有 label 的旧 journal → 补完后仍记「收课 …」", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    const newPage = withCloseRecord(coursePage());
    const tmp = join(fixture.vault, "wiki", "courses", ".epp.md.close-tmp-9998");
    await chmod(join(fixture.vault, "wiki", "courses"), 0o755);
    await chmod(fixture.page, 0o644);
    await writeFile(tmp, newPage);
    const journal = {
      staging,
      vault: fixture.vault,
      slug: "epp",
      files: [{ path: "wiki/courses/epp.md", tmp }],
      startedAt: "2026-11-09T00:00:00.000Z",
    };
    await writeFile(join(fixture.ws, ".close", "journal.json"), `${JSON.stringify(journal, null, 2)}\n`);
    await cliJson(["recover", fixture.vault, "--workspace", fixture.ws], { env });
    assert.equal(latestDescription(jj), `收课 epp ${localDate()}`);
  } finally {
    await cleanup(fixture);
  }
});

// ---- 计划暂存的「自报」提交：用户说学过、直接勾课次（jj 记「自报 <slug> <日期>」）----

/** 在暂存课程页的 ## Relationships 前插一条自报记录并勾掉课次。 */
function withSelfReport(text, { heading = `### ${localDate()}-02（用户自报）`, done = "D2" } = {}) {
  return text.replace(
    "## Relationships",
    `${heading}\n\n- 用户说学过，直接勾掉。\n- 完成：${done}\n\n## Relationships`,
  );
}

jjTest("计划暂存勾了课次不带 label → 拒绝且库、jj、暂存都不动", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws], { env });
    await writeFile(join(staging, "wiki", "courses", "epp.md"), withSelfReport(coursePage()));
    const logBefore = jj(["log", "--no-graph", "-T", "commit_id"]);
    const rejected = await cli(["commit", staging], { expectFail: true, env });
    assert.match(rejected.stderr, /这次改动勾掉了课次 D2：按用户自报勾选要用 --label 自报，并写一条自报记录/);
    assert.equal(await readFile(fixture.page, "utf8"), coursePage(), "库不变");
    assert.equal(jj(["log", "--no-graph", "-T", "commit_id"]), logBefore, "jj 不多提交");
    assert.equal(existsSync(join(staging, "committed")), false, "暂存留着，改了还能再提交");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("计划暂存 --label 自报：没写自报记录、没新勾课次分别被拒，什么都不写", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws], { env });
    // 勾了 D2 但新记录的标题不含「自报」
    await writeFile(
      join(staging, "wiki", "courses", "epp.md"),
      withSelfReport(coursePage(), { heading: `### ${localDate()}-02` }),
    );
    const noRecord = await cli(["commit", staging, "--label", "自报"], { expectFail: true, env });
    assert.match(noRecord.stderr, /自报勾选要在学习记录里加一条标题含「自报」的记录/);
    // 写了自报记录但「完成：」没有新 id（D1 早已勾过）
    await writeFile(join(staging, "wiki", "courses", "epp.md"), withSelfReport(coursePage(), { done: "D1" }));
    const noId = await cli(["commit", staging, "--label", "自报"], { expectFail: true, env });
    assert.match(noId.stderr, /自报提交没有新勾掉的课次（完成：行没变）/);
    assert.equal(await readFile(fixture.page, "utf8"), coursePage(), "库不变");
    assert.doesNotMatch(jj(["log", "--no-graph", "-T", "description.first_line()"]), /自报/, "jj 没有自报提交");
    assert.equal(existsSync(join(staging, "committed")), false);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("计划暂存里没有课程页时 --label 自报 → 拒绝，库、jj、暂存都不动", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws], { env });
    // 只改 log 的暂存（暂存里没有课程页）：自报无从证明「新勾了课次」，不能记成自报。
    await rm(join(staging, "wiki", "courses"), { recursive: true });
    await writeFile(join(staging, "wiki", "log.md"), `${LOG}- 只改了 log\n`);
    const logBefore = jj(["log", "--no-graph", "-T", "commit_id"]);
    const rejected = await cli(["commit", staging, "--label", "自报"], { expectFail: true, env });
    assert.match(rejected.stderr, /自报要改课程页：暂存里没有课程页/);
    assert.equal(await readFile(fixture.page, "utf8"), coursePage(), "库不变");
    assert.equal(await readFile(join(fixture.vault, "wiki", "log.md"), "utf8"), LOG, "log 不变");
    assert.equal(jj(["log", "--no-graph", "-T", "commit_id"]), logBefore, "jj 不多提交");
    assert.equal(existsSync(join(staging, "committed")), false, "暂存留着");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("计划暂存给归档记录新加「完成：」行 → check 报 archive-record；收课暂存搬记录不被这条拦", async () => {
  const fixture = await makeVault();
  try {
    const recordRel = `wiki/courses/epp/records/${localDate().slice(0, 7)}.md`;
    const recordBase = "# 2026-11\n\n### 2026-11-09-01\n\n- 讲了 §1.1。\n";
    await writeFile(join(fixture.vault, recordRel), recordBase);
    const plan = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws]);
    await writeFile(join(plan.staging, recordRel), `${recordBase}- 完成：D2\n`);
    const rejected = await cli(["check", plan.staging, "--json"], { expectFail: true });
    assert.deepEqual(JSON.parse(rejected.stdout).problems.map((p) => [p.path, p.kind, p.detail]), [
      [recordRel, "archive-record", "归档记录只能原样搬进来，不能新加完成行"],
    ]);
    await cli(["abort", plan.staging]);

    // 收课暂存：收课时归档记录连「完成：」行一起搬进库里是正常行为。
    const close = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    await writeFile(join(close.staging, recordRel), `${recordBase}- 完成：D2\n`);
    await writeFile(join(close.staging, "wiki", "courses", "epp.md"), withCloseRecord(coursePage(), "D2"));
    const passed = await cliJson(["check", close.staging, "--json"]);
    assert.equal(passed.ok, true, JSON.stringify(passed.problems));
    await cli(["abort", close.staging]);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("计划暂存完整自报 → jj 记「自报 <slug> <日期>」，课程页 0444、看板重画", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws], { env });
    const selfReported = withSelfReport(coursePage());
    await writeFile(join(staging, "wiki", "courses", "epp.md"), selfReported);
    const result = await cliJson(["commit", staging, "--label", "自报"], { env });
    assert.equal(result.committed, true);
    assert.equal(result.jj, "ok");
    assert.equal(result.board, "ok");
    assert.equal(latestDescription(jj), `自报 epp ${localDate()}`);
    assert.equal(await readFile(fixture.page, "utf8"), selfReported, "课程页落盘");
    assert.equal(await mode(fixture.page), 0o444, "课程页上锁");
    assert.ok(existsSync(join(fixture.vault, "wiki", "_generated", "courses.md")), "看板已重画");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("计划暂存自报时把最早一条记录原样挪进当月 records → commit 通过；records 里改字或没搬 → 拒", async () => {
  const fixture = await makeVault();
  try {
    const month = localDate().slice(0, 7);
    const recordRel = `wiki/courses/epp/records/${month}.md`;
    // 课程页最早的那条记录（stage 会把它当基线旧块）。
    const oldBlock = "### 2026-11-09-01\n\n- 讲了 §1.1。\n- 完成：D1\n";
    const archiveHead = `# ${month.slice(0, 4)} 年 ${Number(month.slice(5, 7))} 月收课记录\n\n`;
    // 技能规定的自报写法：最早那条整块删掉、改写成一行「- 归档：…」，再加一条自报记录勾 D2。
    const pageAfterMove = withSelfReport(coursePage()).replace(
      oldBlock,
      "- 归档：2026 年 11 月的收课记录见 [[courses/epp/records/2026-11]]\n",
    );
    assert.ok(!pageAfterMove.includes("### 2026-11-09-01"), "夹具：旧块确实从课程页删掉了");
    // 库里还没有这个月的 records：在暂存里新建（照真实做法，目录要自己建）。
    const putRecord = async (staging, text) => {
      await mkdir(dirname(join(staging, recordRel)), { recursive: true });
      await writeFile(join(staging, recordRel), text);
    };
    /** stage 一份「旧块挪走 + 自报」的计划暂存，records 内容由调用方给。 */
    const stageMoved = async (env, recordText) => {
      const { staging } = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws], { env });
      await writeFile(join(staging, "wiki", "courses", "epp.md"), pageAfterMove);
      await putRecord(staging, recordText);
      return staging;
    };

    const { env, jj } = await initJj(fixture.vault, fixture.root);

    // ① 应拒：被删的那一块根本没进 records（只有一句摘要）。
    const missingStaging = await stageMoved(env, `${archiveHead}- 只有一句摘要\n`);
    const missing = await cli(["commit", missingStaging, "--label", "自报"], { expectFail: true, env });
    assert.match(missing.stderr, /自报不能改旧记录：### 2026-11-09-01/);
    assert.equal(existsSync(join(missingStaging, "committed")), false, "被拒的 commit 不标 committed");
    assert.equal(await readFile(fixture.page, "utf8"), coursePage(), "库不变");
    await cli(["abort", missingStaging], { env });

    // ② 应拒：进了 records，但那一块被改了一个字。
    const editedStaging = await stageMoved(env, `${archiveHead}${oldBlock.replace("- 讲了 §1.1。", "- 讲了 §1.1。补")}`);
    const edited = await cli(["commit", editedStaging, "--label", "自报"], { expectFail: true, env });
    assert.match(edited.stderr, /自报不能改旧记录：### 2026-11-09-01/);
    assert.equal(existsSync(join(editedStaging, "committed")), false, "被拒的 commit 不标 committed");
    assert.equal(await readFile(fixture.page, "utf8"), coursePage(), "库不变");
    await cli(["abort", editedStaging], { env });

    // ③ 合法：旧块原样追加在当月 records 末尾。块自带的完成行跟着搬，也不算「给归档新加完成行」。
    const okStaging = await stageMoved(env, `${archiveHead}${oldBlock}`);
    // 不管过不过都先把 problems 读出来：红了也能看见是哪个 kind 拦的。
    const check = await cliJsonAllowFail(okStaging, env);
    assert.equal(check.ok, true, JSON.stringify(check.problems));
    const result = await cliJson(["commit", okStaging, "--label", "自报"], { env });
    assert.equal(result.committed, true);
    assert.equal(latestDescription(jj), `自报 epp ${localDate()}`);
    assert.equal(await readFile(fixture.page, "utf8"), pageAfterMove, "课程页落盘");
    assert.equal(await readFile(join(fixture.vault, recordRel), "utf8"), `${archiveHead}${oldBlock}`, "归档落盘");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("label 的错配两边都拦：计划暂存 --label 收课、收课暂存 --label 自报 都拒绝", async () => {
  const fixture = await makeVault();
  try {
    const plan = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws]);
    const badPlan = await cli(["commit", plan.staging, "--label", "收课"], { expectFail: true });
    assert.match(badPlan.stderr, /计划暂存的提交只能不带 --label（记「计划」）或 --label 自报/);
    await cli(["abort", plan.staging]);

    const close = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const badClose = await cli(["commit", close.staging, "--label", "自报"], { expectFail: true });
    assert.match(badClose.stderr, /--label 只能是 收课、下课、存档点、偏好 或 讲义/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("recover：journal 带 label「自报」→ 补完后 jj 最新描述是「自报 …」", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws], { env });
    const newPage = withSelfReport(coursePage());
    const tmp = join(fixture.vault, "wiki", "courses", ".epp.md.close-tmp-9997");
    await chmod(join(fixture.vault, "wiki", "courses"), 0o755);
    await chmod(fixture.page, 0o644);
    await writeFile(tmp, newPage);
    const journal = {
      staging,
      vault: fixture.vault,
      slug: "epp",
      label: "自报",
      files: [{ path: "wiki/courses/epp.md", tmp }],
      startedAt: "2026-11-15T00:00:00.000Z",
    };
    await writeFile(join(fixture.ws, ".close", "journal.json"), `${JSON.stringify(journal, null, 2)}\n`);
    const recovered = await cli(["recover", fixture.vault, "--workspace", fixture.ws, "--json"], { env });
    assert.equal(JSON.parse(recovered.stdout).recovered, "epp");
    assert.match(recovered.stderr, /已补完上次中断的自报：epp/, "提示用的是实际 label，不是「收课」");
    assert.equal(await readFile(fixture.page, "utf8"), newPage);
    assert.equal(latestDescription(jj), `自报 epp ${localDate()}`);
  } finally {
    await cleanup(fixture);
  }
});

// ---- 课后读进书页（收敛 A2） ----

test("stage：课程页链着书时书页一起进暂存并记基线，manifest 记 book；没链书记 null", async () => {
  const fixture = await makeVault({ book: "epp-text" });
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const manifest = JSON.parse(await readFile(join(staging, "manifest.json"), "utf8"));
    assert.equal(manifest.book, "epp-text");
    assert.ok(manifest.base["wiki/shelf/epp-text.md"], "书页记进基线");
    assert.equal(await readFile(join(staging, "wiki", "shelf", "epp-text.md"), "utf8"), BOOK);
    assert.equal(await mode(join(staging, "wiki", "shelf", "epp-text.md")), 0o644, "镜像可写");
  } finally {
    await cleanup(fixture);
  }

  const bare = await makeVault();
  try {
    const { staging } = await cliJson(["stage", bare.vault, "epp", "--workspace", bare.ws]);
    const manifest = JSON.parse(await readFile(join(staging, "manifest.json"), "utf8"));
    assert.equal(manifest.book, null);
    assert.ok(!existsSync(join(staging, "wiki", "shelf")));
  } finally {
    await cleanup(bare);
  }

  // 链了书但库里还没有这一页：book 照记、文件跳过（同科目页「存在才复制」的写法）。
  const missing = await makeVault();
  try {
    await chmod(missing.page, 0o644);
    await writeFile(missing.page, coursePage({ book: "epp-text" }));
    const { staging } = await cliJson(["stage", missing.vault, "epp", "--workspace", missing.ws]);
    const manifest = JSON.parse(await readFile(join(staging, "manifest.json"), "utf8"));
    assert.equal(manifest.book, "epp-text");
    assert.ok(!existsSync(join(staging, "wiki", "shelf", "epp-text.md")));
    assert.ok(!("wiki/shelf/epp-text.md" in manifest.base));
  } finally {
    await cleanup(missing);
  }
});

test("after-read：写进暂存课程页「## 课后读」（计划表之前）；同标签再跑只改不重复加；书页不变", async () => {
  const fixture = await makeVault({ book: "epp-text" });
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const first = await cliJson(["after-read", staging, "--label", "§1.1", "--pages", "1–5", "--date", "2026-11-10"]);
    assert.deepEqual(first, { course: "epp", index: 1, updated: false });
    const second = await cliJson(["after-read", staging, "--label", "§1.1", "--pages", "1–5、7", "--date", "2026-11-11"]);
    assert.deepEqual(second, { course: "epp", index: 1, updated: true });
    const text = await readFile(join(staging, "wiki", "courses", "epp.md"), "utf8");
    const rows = text.split("\n").filter((line) => line.includes("· pp."));
    assert.deepEqual(rows, ["- [ ] §1.1 · pp.1–5、7 · epp · 2026-11-11"]);
    assert.match(text, /## 课后读\n\n- \[ \] §1\.1 · pp\.1–5、7 · epp · 2026-11-11\n\n## 计划表（参考）/);
    assert.equal(await readFile(join(staging, "wiki", "shelf", "epp-text.md"), "utf8"), BOOK);
    assert.equal(await readFile(join(fixture.vault, "wiki", "shelf", "epp-text.md"), "utf8"), BOOK);
    const checked = await cliJson(["check", staging]);
    assert.equal(checked.ok, true, JSON.stringify(checked.problems));
    const committed = await cliJson(["commit", staging]);
    assert.equal(committed.committed, true);
    assert.match(
      await readFile(join(fixture.vault, "wiki", "courses", "epp.md"), "utf8"),
      /## 课后读\n\n- \[ \] §1\.1 · pp\.1–5、7 · epp · 2026-11-11/,
    );
  } finally {
    await cleanup(fixture);
  }
});

test("after-read：缺参数、暂存里没有课程页都报中文错；没链书的课也能写", async () => {
  const fixture = await makeVault({ book: "epp-text" });
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    for (const [args, pattern] of [
      [["after-read", staging, "--pages", "1–5", "--date", "2026-11-10"], /--label/],
      [["after-read", staging, "--label", "§1.1", "--date", "2026-11-10"], /--pages/],
      [["after-read", staging, "--label", "§1.1", "--pages", "1–5"], /--date/],
      [["after-read", staging, "--label", "§1.1", "--pages", "abc", "--date", "2026-11-10"], /页码列表非法/],
    ]) {
      assert.match((await cli(args, { expectFail: true })).stderr, pattern, args.join(" "));
    }
    await rm(join(staging, "wiki", "courses", "epp.md"));
    const gone = await cli(["after-read", staging, "--label", "§1.1", "--pages", "1–5", "--date", "2026-11-10"], {
      expectFail: true,
    });
    assert.match(gone.stderr, /暂存里没有课程页：先 stage/);
  } finally {
    await cleanup(fixture);
  }

  const bare = await makeVault();
  try {
    const { staging } = await cliJson(["stage", bare.vault, "epp", "--workspace", bare.ws]);
    const written = await cliJson(["after-read", staging, "--label", "§1.1", "--pages", "1–5", "--date", "2026-11-10"]);
    assert.deepEqual(written, { course: "epp", index: 1, updated: false });
    assert.match(await readFile(join(staging, "wiki", "courses", "epp.md"), "utf8"), /## 课后读/);
  } finally {
    await cleanup(bare);
  }
});

test("check：暂存课程页里手写「讲后读」待办行被拒；书页只能改「课后读」一节、且不再新写", async () => {
  const fixture = await makeVault({ book: "epp-text" });
  try {
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const bad = coursePage({ book: "epp-text" }).replace(
      "- [ ] 讲 §1.1",
      "- [ ] 讲 §1.1\n- [ ] 讲后读 §1.1 pp.1–5（11-10）",
    );
    await writeFile(join(staging, "wiki", "courses", "epp.md"), bad);
    const failed = JSON.parse((await cli(["check", staging, "--json"], { expectFail: true })).stdout);
    assert.deepEqual(
      failed.problems.map((p) => [p.path, p.kind, p.detail]),
      [
        [
          "wiki/courses/epp.md",
          "course-page",
          "课程页里旧式的课后读待办行不再写，用 course_close after-read 写进课程页的「## 课后读」",
        ],
      ],
    );
    // 书页改动在「课后读」节之外 → shelf-scope
    await writeFile(join(staging, "wiki", "courses", "epp.md"), coursePage({ book: "epp-text" }));
    await writeFile(
      join(staging, "wiki", "shelf", "epp-text.md"),
      BOOK.replace("Ch1 pp.1–9", "Ch1 pp.1–10"),
    );
    const shelf = JSON.parse((await cli(["check", staging, "--json"], { expectFail: true })).stdout);
    assert.deepEqual(
      shelf.problems.map((p) => [p.path, p.kind]),
      [["wiki/shelf/epp-text.md", "shelf-scope"]],
    );
    await writeFile(
      join(staging, "wiki", "shelf", "epp-text.md"),
      BOOK.replace("## 摘录", "## 课后读\n\n- [ ] §1.1 · pp.1–5 · epp · 2026-11-10\n\n## 摘录"),
    );
    const added = JSON.parse((await cli(["check", staging, "--json"], { expectFail: true })).stdout);
    assert.deepEqual(
      added.problems.map((p) => [p.path, p.kind, p.detail]),
      [
        [
          "wiki/shelf/epp-text.md",
          "shelf-scope",
          "课后读改写进课程页的「## 课后读」（course_close after-read），书页不再写",
        ],
      ],
    );
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：收课把课后读写进课程页，与课程页同一笔提交；undo 连课程页一起恢复", async () => {
  const fixture = await makeVault({ book: "epp-text" });
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    const newPage = withCloseRecord(coursePage({ book: "epp-text" }));
    await writeFile(join(staging, "wiki", "courses", "epp.md"), newPage);
    await writeFile(join(staging, "wiki", "log.md"), `${LOG}- 收课：epp D1\n`);
    const added = await cliJson(["after-read", staging, "--label", "§1.1", "--pages", "1–5", "--date", "2026-11-10"], {
      env,
    });
    assert.deepEqual(added, { course: "epp", index: 1, updated: false });
    const checked = await cliJson(["check", staging], { env });
    assert.equal(checked.ok, true, JSON.stringify(checked.problems));
    const committed = await cliJson(["commit", staging], { env });
    assert.equal(committed.jj, "ok");
    const id = jj(["log", "-r", 'description(glob:"收课 epp *")', "--no-graph", "-T", "commit_id", "--limit", "1"]).trim();
    assert.notEqual(id, "");
    const summary = jj(["diff", "-r", id, "--summary"])
      .trim()
      .split("\n")
      .map((line) => line.slice(1).trim())
      .sort();
    assert.deepEqual(summary, [
      "wiki/_generated/courses.html",
      "wiki/_generated/courses.md",
      "wiki/courses/epp.md",
      "wiki/log.md",
      "wiki/shelf/index.md",
    ]);
    const pageText = await readFile(join(fixture.vault, "wiki", "courses", "epp.md"), "utf8");
    assert.match(pageText, /## 课后读\n\n- \[ \] §1\.1 · pp\.1–5 · epp · 2026-11-10/);
    assert.doesNotMatch(pageText, /讲后读/, "课程页不写旧式课后读行");
    assert.equal(await readFile(join(fixture.vault, "wiki", "shelf", "epp-text.md"), "utf8"), BOOK, "书页不变");

    const undone = await cliJson(["undo", fixture.vault, "epp", "--workspace", fixture.ws], { env });
    assert.equal(undone.undone, id);
    assert.ok(undone.restoreFiles.includes("wiki/courses/epp.md"), "课程页在恢复清单里");
    assert.equal(await readFile(join(fixture.vault, "wiki", "shelf", "epp-text.md"), "utf8"), BOOK, "书页始终不变");
    assert.equal(await readFile(join(fixture.vault, "wiki", "courses", "epp.md"), "utf8"), coursePage({ book: "epp-text" }));
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：计划暂存也带书页（manifest.book），after-read 写进暂存课程页", async () => {
  const fixture = await makeVault({ book: "epp-text" });
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const { staging } = await cliJson(["stage", fixture.vault, "epp", "--kind", "plan", "--workspace", fixture.ws], { env });
    const manifest = JSON.parse(await readFile(join(staging, "manifest.json"), "utf8"));
    assert.equal(manifest.book, "epp-text");
    assert.equal(await readFile(join(staging, "wiki", "shelf", "epp-text.md"), "utf8"), BOOK);
    await cliJson(["after-read", staging, "--label", "§1.1", "--pages", "1–5", "--date", "2026-11-10"], { env });
    const committed = await cliJson(["commit", staging], { env });
    assert.equal(committed.jj, "ok");
    const summary = jj(["diff", "-r", "@-", "--summary"])
      .trim()
      .split("\n")
      .map((line) => line.slice(1).trim())
      .sort();
    assert.ok(summary.includes("wiki/courses/epp.md"), "计划提交含课程页");
    assert.match(
      await readFile(join(fixture.vault, "wiki", "courses", "epp.md"), "utf8"),
      /## 课后读\n\n- \[ \] §1\.1 · pp\.1–5 · epp · 2026-11-10/,
    );
    assert.equal(await readFile(join(fixture.vault, "wiki", "shelf", "epp-text.md"), "utf8"), BOOK, "书页不变");
  } finally {
    await cleanup(fixture);
  }
});

async function treeSnapshot(dir) {
  const out = {};
  const walk = async (current, rel) => {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const nextRel = rel === "" ? entry.name : `${rel}/${entry.name}`;
      const abs = join(current, entry.name);
      if (entry.isDirectory()) {
        out[`${nextRel}/`] = (await stat(abs)).mode & 0o777;
        await walk(abs, nextRel);
      } else if (entry.isFile()) {
        out[nextRel] = { mode: (await stat(abs)).mode & 0o777, data: (await readFile(abs)).toString("base64") };
      }
    }
  };
  await walk(dir, "");
  return out;
}

test("brief：只读返回 { brief }，默认课次用 defaultLesson，不建暂存、不改库", async () => {
  const fixture = await makeShiftVault();
  try {
    const before = await treeSnapshot(fixture.vault);
    const result = await cliJson([
      "brief",
      fixture.vault,
      "epp",
      "--workspace",
      fixture.ws,
      "--today",
      "2026-11-10",
    ]);
    assert.equal(result.brief.today, "2026-11-10");
    assert.equal(result.brief.lesson.id, "D1");
    assert.equal(result.brief.lesson.done, false);
    assert.equal(result.briefError, undefined);
    assert.deepEqual(await treeSnapshot(fixture.vault), before, "库逐字节不变");
    assert.deepEqual(await closeEntries(fixture.ws), [], "不建暂存");
  } finally {
    await cleanup(fixture);
  }
});

test("brief --lesson：点名未学那节；学过 done:true；编号不存在报错并列出还没学的编号", async () => {
  const fixture = await makeShiftVault();
  try {
    const withRecord = shiftPage().replace(
      "## Learning Record\n\n",
      "## Learning Record\n\n### 2026-11-04-01\n\n- 完成：D1\n\n",
    );
    await chmod(fixture.page, 0o644);
    await writeFile(fixture.page, withRecord);
    await chmod(fixture.page, 0o444);
    const before = await treeSnapshot(fixture.vault);

    const named = await cliJson([
      "brief",
      fixture.vault,
      "epp",
      "--workspace",
      fixture.ws,
      "--today",
      "2026-11-10",
      "--lesson",
      "D4",
    ]);
    assert.equal(named.brief.lesson.id, "D4");
    assert.equal(named.brief.lesson.done, false);

    const learned = await cliJson([
      "brief",
      fixture.vault,
      "epp",
      "--workspace",
      fixture.ws,
      "--today",
      "2026-11-10",
      "--lesson",
      "D1",
    ]);
    assert.equal(learned.brief.lesson.id, "D1");
    assert.equal(learned.brief.lesson.done, true);

    const failed = await cli(
      ["brief", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-10", "--lesson", "D99", "--json"],
      { expectFail: true },
    );
    assert.equal(failed.code, 1);
    assert.match(failed.stderr, /D99/);
    assert.match(failed.stderr, /D2/);
    assert.match(failed.stderr, /D3/);
    assert.equal(JSON.parse(failed.stdout).brief, null);
    assert.match(JSON.parse(failed.stdout).briefError, /D99/);
    assert.deepEqual(await treeSnapshot(fixture.vault), before, "库逐字节不变");
    assert.deepEqual(await closeEntries(fixture.ws), [], "不建暂存");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：end --lesson 点名课次写骨架；编号不存在报错、什么都不写", async () => {
  const fixture = await makeEndVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const named = await cliJson(
      ["end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-20", "--time", "21:30", "--lesson", "D3"],
      { env },
    );
    assert.deepEqual(named.lesson, { id: "D3", content: "第 3 课" });
    assert.match(await readFile(fixture.page, "utf8"), /（下课：D3 · 小结待写）/);
    const logBefore = jj(["log", "--no-graph", "-T", "commit_id"]);
    const pageBefore = await readFile(fixture.page, "utf8");
    const failed = await cli(
      ["end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-11-20", "--lesson", "D99"],
      { expectFail: true, env },
    );
    assert.equal(failed.code, 1);
    assert.match(failed.stderr, /D99/);
    assert.equal(await readFile(fixture.page, "utf8"), pageBefore, "课程页没动");
    assert.equal(jj(["log", "--no-graph", "-T", "commit_id"]), logBefore, "jj 没有新提交");
  } finally {
    await cleanup(fixture);
  }
});
