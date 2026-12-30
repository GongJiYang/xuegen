#!/usr/bin/env node
import { test, skip } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "..", "course-close.mjs");
const SUMMARY_SCRIPT = join(HERE, "..", "record-summary.mjs");

const hasJj = (() => {
  try {
    execFileSync("jj", ["--version"], { encoding: "utf8" });
    return true;
  } catch {
    return false;
  }
})();
const jjTest = hasJj ? test : (name) => skip(`${name}（本机没有 jj，跳过）`);

const ROWS = [
  { id: "D10", date: "2026-12-29", content: "第 10 课" },
  { id: "D11", date: "2026-12-30", content: "第 11 课" },
];
const INDEX = "# 索引\n\n## Courses\n\n- [[courses/epp|离散数学]]\n";
const LOG = "# 学习日志\n\n## 2026-12-28\n\n- 读了 §5.1\n";
const BOARD_RELS = new Set(["wiki/_generated/courses.md", "wiki/_generated/courses.html", "wiki/shelf/index.md"]);

function coursePage({ rows = ROWS, record = "" } = {}) {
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
    "- [ ] 讲 §5.1",
    "",
    "## Today",
    "",
    "日期：2026-12-29",
    "",
    "- [ ] 讲 §5.1",
    "",
    "## Next Session",
    "",
    "[[reading/epp|Epp]] §5.2。",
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
    ...(record === "" ? [] : [record, ""]),
    "## Relationships",
    "",
    "- [[subjects/discrete-math|离散数学]]",
    "",
  ].join("\n");
}

function formalRecord(id, lines = []) {
  return [
    `### ${id}（收课：D10 · 第 10 课）`,
    "",
    "完成：D10",
    "",
    "- 学到哪：讲完了 · 第 10 课讲完",
    "- 还差什么：没有",
    "- 下次从哪开始：先复习定义",
    ...lines,
  ].join("\n");
}

async function makeVault({ record = "", archive = null } = {}) {
  const root = await mkdtemp(join(tmpdir(), "course-feedback-"));
  const vault = join(root, "vault");
  const ws = join(root, "ws");
  const home = join(root, "xuegen-home");
  await mkdir(join(vault, "wiki", "courses", "epp", "records"), { recursive: true });
  await mkdir(ws, { recursive: true });
  await mkdir(home, { recursive: true });
  const page = join(vault, "wiki", "courses", "epp.md");
  await writeFile(page, coursePage({ record }));
  await chmod(page, 0o444);
  await chmod(join(vault, "wiki", "courses", "epp"), 0o755);
  await chmod(join(vault, "wiki", "courses"), 0o755);
  await writeFile(join(vault, "wiki", "index.md"), INDEX);
  await writeFile(join(vault, "wiki", "log.md"), LOG);
  if (archive !== null) {
    const file = join(vault, "wiki", "courses", "epp", "records", "2026-10.md");
    await writeFile(file, archive);
    await chmod(file, 0o444);
  }
  return { root, vault, ws, home, page };
}

async function cleanup(fixture) {
  try {
    execFileSync("chmod", ["-R", "u+rwX", fixture.root]);
  } catch {}
  await rm(fixture.root, { recursive: true, force: true });
}

async function cli(fixture, args, { expectFail = false, env = {} } = {}) {
  try {
    const { stdout, stderr } = await run(process.execPath, [SCRIPT, ...args], {
      encoding: "utf8",
      env: { ...process.env, XUEGEN_HOME: fixture.home, ...env },
    });
    if (expectFail) assert.fail(`期望失败但成功：${args.join(" ")}\n${stdout}`);
    return { code: 0, stdout, stderr };
  } catch (error) {
    if (!expectFail) throw error;
    return { code: error.code ?? 1, stdout: error.stdout ?? "", stderr: error.stderr ?? "" };
  }
}

async function cliJson(fixture, args, opts) {
  const { stdout } = await cli(fixture, [...args, "--json"], opts);
  return JSON.parse(stdout);
}

async function closeEntries(ws) {
  return existsSync(join(ws, ".close")) ? (await readdir(join(ws, ".close"))).sort() : [];
}

async function initJj(vault, root) {
  const config = join(root, "jj-config.toml");
  await writeFile(config, 'user.name = "收课测试"\nuser.email = "test@example.com"\n');
  const env = { JJ_CONFIG: config };
  const jj = (args) => execFileSync("jj", args, { cwd: vault, encoding: "utf8", env: { ...process.env, ...env } });
  jj(["git", "init"]);
  jj(["commit", "-m", "基线"]);
  return { env, jj };
}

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
      if (entry.name === ".jj" || entry.name === ".git") continue;
      const nextRel = rel === "" ? entry.name : `${rel}/${entry.name}`;
      const abs = join(current, entry.name);
      if (entry.isDirectory()) await walk(abs, nextRel);
      else if (entry.isFile()) {
        if (BOARD_RELS.has(nextRel)) continue;
        out[nextRel] = { mode: (await stat(abs)).mode & 0o777, data: (await readFile(abs)).toString("base64") };
      }
    }
  };
  await walk(dir, "");
  return out;
}

const feedbackArgs = (fixture, record, amount, level, extra = []) => [
  "feedback",
  fixture.vault,
  "epp",
  "--workspace",
  fixture.ws,
  "--record",
  record,
  "--amount",
  amount,
  "--level",
  level,
  ...extra,
];

test("feedback：加一行写在结尾截图之前，正文其余逐字节不变", async () => {
  const id = "2026-12-29-01";
  const initial = formalRecord(id, ["", "![[wiki/courses/epp/snapshots/shot.png|600]]"]);
  const fixture = await makeVault({ record: initial });
  try {
    const before = await readFile(fixture.page, "utf8");
    const out = await cliJson(fixture, feedbackArgs(fixture, id, "刚好", "吃力", ["--today", "2026-12-30"]));
    assert.equal(out.ok, true);
    assert.equal(out.changed, true);
    assert.equal(out.amount, "刚好");
    assert.equal(out.level, "吃力");
    const after = await readFile(fixture.page, "utf8");
    assert.ok(after.includes("- 反馈：量 刚好 · 难度 吃力\n\n![[wiki/courses/epp/snapshots/shot.png|600]]"));
    assert.equal(after.replace("- 反馈：量 刚好 · 难度 吃力\n", ""), before);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("feedback：已有反馈行替换；内容没变返回 changed:false 不提交、不留暂存", async () => {
  const id = "2026-12-29-01";
  const initial = formalRecord(id, ["- 反馈：量 偏少 · 难度 轻松"]);
  const fixture = await makeVault({ record: initial });
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const before = await readFile(fixture.page, "utf8");
    const first = await cliJson(fixture, feedbackArgs(fixture, id, "偏多", "正好"), { env });
    assert.equal(first.changed, true);
    const after = await readFile(fixture.page, "utf8");
    assert.ok(after.includes("- 反馈：量 偏多 · 难度 正好"));
    assert.ok(!after.includes("偏少"));
    assert.equal(after.replace("- 反馈：量 偏多 · 难度 正好", "- 反馈：量 偏少 · 难度 轻松"), before);

    const logBefore = jj(["log", "--no-graph", "-T", 'commit_id ++ "\\n"']);
    const bytesBefore = await readFile(fixture.page);
    const second = await cliJson(fixture, feedbackArgs(fixture, id, "偏多", "正好"), { env });
    assert.equal(second.ok, true);
    assert.equal(second.changed, false);
    assert.equal(second.undoable, false);
    assert.deepEqual(await readFile(fixture.page), bytesBefore);
    assert.equal(jj(["log", "--no-graph", "-T", 'commit_id ++ "\\n"']), logBefore);
  } finally {
    await cleanup(fixture);
  }
});

test("feedback：归档里的记录也能写，课程页一个字不动", async () => {
  const id = "2026-10-07-01";
  const archive = `# 记录\n\n${formalRecord(id)}\n\n`;
  const fixture = await makeVault({ archive });
  try {
    const pageBefore = await readFile(fixture.page);
    const out = await cliJson(fixture, feedbackArgs(fixture, id, "偏少", "轻松"));
    assert.equal(out.ok, true);
    assert.equal(out.changed, true);
    assert.deepEqual(await readFile(fixture.page), pageBefore);
    const archiveAfter = await readFile(join(fixture.vault, "wiki", "courses", "epp", "records", "2026-10.md"), "utf8");
    assert.equal(archiveAfter.replace("\n- 反馈：量 偏少 · 难度 轻松", ""), archive);
    assert.match(archiveAfter, /- 下次从哪开始：先复习定义\n- 反馈：量 偏少 · 难度 轻松/);
  } finally {
    await cleanup(fixture);
  }
});

test("feedback：小结待写报「学习记录还没写好」，找不到报「这条学习记录不在了」，库不变", async () => {
  const pendingId = "2026-12-29-01";
  const pending = `### ${pendingId}（下课：D10 · 小结待写）\n\n完成：D10\n\n- 课次：D10（第 10 课）。14:05 点了学完了；小结和仍待验证由学根补写。\n`;
  const fixture = await makeVault({ record: pending });
  try {
    const before = await treeSnapshot(fixture.vault);
    const notReady = await cli(fixture, feedbackArgs(fixture, pendingId, "刚好", "正好"), { expectFail: true });
    assert.equal(notReady.code, 1);
    assert.match(notReady.stderr, /学习记录还没写好/);
    const missing = await cli(fixture, feedbackArgs(fixture, "2026-12-29-09", "刚好", "正好"), { expectFail: true });
    assert.match(missing.stderr, /这条学习记录不在了/);
    const badAmount = await cli(fixture, feedbackArgs(fixture, pendingId, "很多", "正好"), { expectFail: true });
    assert.match(badAmount.stderr, /--amount/);
    const badLevel = await cli(fixture, feedbackArgs(fixture, pendingId, "刚好", "很难"), { expectFail: true });
    assert.match(badLevel.stderr, /--level/);
    assert.deepEqual(await treeSnapshot(fixture.vault), before);
    assert.deepEqual(await closeEntries(fixture.ws), []);
  } finally {
    await cleanup(fixture);
  }
});

test("feedback：同课已有未提交暂存 → 照 finish 不受影响也不碰它", async () => {
  const id = "2026-12-29-01";
  const fixture = await makeVault({ record: formalRecord(id) });
  try {
    const staged = await cliJson(fixture, ["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const background = staged.staging;
    const snapshotBefore = await treeSnapshot(background);
    const out = await cliJson(fixture, feedbackArgs(fixture, id, "刚好", "正好"));
    assert.equal(out.ok, true);
    assert.equal(out.changed, true);
    assert.deepEqual(await treeSnapshot(background), snapshotBefore);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：finish → 补写 → feedback → 再 feedback 改一次 → 一次 unfinish，库逐字节回到最初", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const before = await treeSnapshot(fixture.vault);
    const finished = await cliJson(
      fixture,
      ["finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D10", "--today", "2026-12-29", "--time", "14:05"],
      { env },
    );
    const recordId = finished.record;
    const staged = await cliJson(
      fixture,
      ["stage", fixture.vault, "epp", "--workspace", fixture.ws, "--record", recordId, "--today", "2026-12-29"],
      { env },
    );
    const stagedPage = join(staged.staging, "wiki", "courses", "epp.md");
    const text = await readFile(stagedPage, "utf8");
    const pattern = new RegExp(`### ${recordId}[^\\n]*\\n[\\s\\S]*?(?=\\n(?:###|##) )`);
    const replacement = `${formalRecord(recordId, ["", "- 课次：D10（第 10 课）。14:05 点了学完了；小结和仍待验证由学根补写。"])}\n`;
    await writeFile(stagedPage, text.replace(pattern, replacement));
    await cliJson(fixture, ["commit", staged.staging], { env });

    const first = await cliJson(fixture, feedbackArgs(fixture, recordId, "刚好", "正好", ["--today", "2026-12-29"]), { env });
    assert.equal(first.undoable, true);
    assert.equal(
      JSON.parse(jj(["log", "-r", "@-", "--no-graph", "-T", "json(description)"]).trim()).trim(),
      "收课 epp 2026-12-29",
    );
    const second = await cliJson(fixture, feedbackArgs(fixture, recordId, "偏多", "吃力", ["--today", "2026-12-30"]), { env });
    assert.equal(second.changed, true);
    const status = JSON.parse(
      (
        await run(
          process.execPath,
          [SUMMARY_SCRIPT, "--vault", fixture.vault, "--slug", "epp", "--id", recordId, "--status", "--json"],
          { encoding: "utf8", env: { ...process.env, XUEGEN_HOME: fixture.home } },
        )
      ).stdout,
    );
    assert.deepEqual(status.feedback, { amount: "偏多", level: "吃力" });

    const undone = await cliJson(
      fixture,
      ["unfinish", fixture.vault, "epp", "--workspace", fixture.ws, "--record", recordId],
      { env },
    );
    assert.equal(undone.ok, true);
    assert.deepEqual(await treeSnapshot(fixture.vault), before);
  } finally {
    await cleanup(fixture);
  }
});
