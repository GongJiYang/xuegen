#!/usr/bin/env node
// plan-undo.mjs 的测试：临时目录里 jj git init 建真仓库（本机没有 jj 时 skip），
// 不碰真实库、真实工作区或 ~/.xuegen。计划提交直接用 jj commit -m「计划/顺延 …」
// 造出来（总控那条写路的产物），再跑 list / undo。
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
const SCRIPT = join(HERE, "plan-undo.mjs");

const hasJj = (() => {
  try {
    execFileSync("jj", ["--version"], { encoding: "utf8" });
    return true;
  } catch {
    return false;
  }
})();
const jjTest = hasJj ? test : (name) => skip(`${name}（本机没有 jj，跳过）`);

const PAGE_V1 = [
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
  "## Learning Record",
  "",
  "### 2026-11-09-01",
  "",
  "- 讲了 §1.1。",
  "",
].join("\n");

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

/** 临时 jj 库：{ root, vault, ws, env, jj }，epp 课程页已提交成「基线」。 */
async function makeRepo() {
  const root = await mkdtemp(join(tmpdir(), "plan-undo-"));
  const vault = join(root, "vault");
  const ws = join(root, "ws");
  const config = join(root, "jj-config.toml");
  await writeFile(config, 'user.name = "计划撤销测试"\nuser.email = "test@example.com"\n');
  await mkdir(join(vault, "wiki", "courses", "epp"), { recursive: true });
  await mkdir(ws, { recursive: true });
  const env = { ...process.env, JJ_CONFIG: config };
  const jj = (args) => execFileSync("jj", args, { cwd: vault, encoding: "utf8", env });
  jj(["git", "init"]);
  await writeFile(join(vault, "wiki", "courses", "epp.md"), PAGE_V1);
  await writeFile(join(vault, "wiki", "index.md"), "# 索引\n");
  jj(["commit", "-m", "基线"]);
  return { root, vault, ws, env, jj };
}

async function cleanup(fixture) {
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

const cliJson = async (args, opts) => JSON.parse((await cli([...args, "--json"], opts)).stdout);

/** 把 rel 改成 content 并提交为 message（默认「计划 epp …」），返回 commit_id。 */
async function commitAs(fixture, rel, content, message = "计划 epp 2026-11-14") {
  const abs = join(fixture.vault, rel);
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, content);
  fixture.jj(["commit", "-m", message, "--", `root-file:"${rel}"`]);
  return fixture.jj(["log", "-r", "@-", "--no-graph", "-T", "commit_id"]).trim();
}

const SINCE = () => new Date().toISOString();
const undoArgs = (fixture, since) => ["undo", fixture.vault, "--since", since, "--workspace", fixture.ws];

/** 一次写多个文件并整体提交为 message（周期事务是一笔多文件提交），返回 commit_id。 */
async function commitFiles(fixture, files, message) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(fixture.vault, rel);
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, content);
  }
  fixture.jj(["commit", "-m", message]);
  return fixture.jj(["log", "-r", "@-", "--no-graph", "-T", "commit_id"]).trim();
}

jjTest("list：输出 commits（id/kind/slug/date，从旧到新），空库是空数组", async () => {
  const fixture = await makeRepo();
  try {
    const before = await cliJson(["list", fixture.vault, "--since", SINCE()], { env: fixture.env });
    assert.deepEqual(before, { commits: [] });
    // since 要在提交之前取：jj 提交时间只存到秒，先提交再取可能跨过一秒边界把它漏掉。
    const since = SINCE();
    const id = await commitAs(fixture, "wiki/courses/epp.md", `${PAGE_V1}- v2\n`);
    const after = await cliJson(["list", fixture.vault, "--since", since], { env: fixture.env });
    assert.deepEqual(after.commits, [{ id, kind: "计划", slug: "epp", date: "2026-11-14" }]);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("list：--since 之前的计划提交不算，「收课 …」提交也不算", async () => {
  const fixture = await makeRepo();
  try {
    await commitAs(fixture, "wiki/courses/epp.md", `${PAGE_V1}- 旧计划\n`, "计划 epp 2026-11-13");
    await commitAs(fixture, "wiki/log.md", "# 日志\n- 收课痕迹\n", "收课 epp 2026-11-14");
    await sleep(1100); // jj 提交时间只有秒精度，隔开一秒保证 since 落在两次提交之间
    const since = SINCE();
    await commitAs(fixture, "wiki/courses/epp.md", `${PAGE_V1}- 新计划\n`, "计划 epp 2026-11-14");
    const out = await cliJson(["list", fixture.vault, "--since", since], { env: fixture.env });
    assert.equal(out.commits.length, 1, "只算 since 之后的那次计划");
    assert.equal(out.commits[0].date, "2026-11-14");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("undo：一轮两个提交改同一文件，一起撤回到最早那次之前", async () => {
  const fixture = await makeRepo();
  try {
    const since = SINCE();
    const first = await commitAs(fixture, "wiki/courses/epp.md", `${PAGE_V1}- v2\n`, "计划 epp 2026-11-14");
    const second = await commitAs(fixture, "wiki/courses/epp.md", `${PAGE_V1}- v3\n`, "顺延 epp 2026-11-14");
    const out = await cliJson(undoArgs(fixture, since), { env: fixture.env });
    assert.deepEqual(out.undone.sort(), [first, second].sort());
    assert.deepEqual(out.restoreFiles, ["wiki/courses/epp.md"]);
    assert.deepEqual(out.keptNew, []);
    assert.equal(out.jj, "ok");
    assert.equal(await readFile(join(fixture.vault, "wiki", "courses", "epp.md"), "utf8"), PAGE_V1);
    assert.match(fixture.jj(["log", "--no-graph", "-T", "description.first_line()"]), /撤销计划 epp/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("undo：这一轮新建的页保留进 keptNew，不恢复也不提交", async () => {
  const fixture = await makeRepo();
  try {
    const since = SINCE();
    await commitAs(fixture, "wiki/courses/linear.md", "# 线性代数\n");
    const out = await cliJson(undoArgs(fixture, since), { env: fixture.env });
    assert.deepEqual(out.keptNew, ["wiki/courses/linear.md"]);
    assert.deepEqual(out.restoreFiles, []);
    assert.equal(out.jj, "skipped");
    assert.equal(out.board, "skipped");
    assert.ok(existsSync(join(fixture.vault, "wiki", "courses", "linear.md")), "新页留着");
    const log = fixture.jj(["log", "--no-graph", "-T", "description.first_line()"]);
    assert.doesNotMatch(log, /撤销计划/, "没有可恢复的东西就不新增撤销提交");
  } finally {
    await cleanup(fixture);
  }
});

jjTest("undo：这一轮之后同页被别的提交改过 → 拒绝且什么都不动", async () => {
  const fixture = await makeRepo();
  try {
    const since = SINCE();
    await commitAs(fixture, "wiki/courses/epp.md", `${PAGE_V1}- v2\n`);
    await commitAs(fixture, "wiki/courses/epp.md", `${PAGE_V1}- 手工\n`, "手工改动");
    const failed = await cli(undoArgs(fixture, since), { expectFail: true, env: fixture.env });
    assert.match(failed.stderr, /这一轮之后 wiki\/courses\/epp\.md 又被改过，不能直接撤销/);
    assert.equal(await readFile(join(fixture.vault, "wiki", "courses", "epp.md"), "utf8"), `${PAGE_V1}- 手工\n`);
    assert.doesNotMatch(fixture.jj(["log", "--no-graph", "-T", "description.first_line()"]), /撤销计划/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("undo：这一轮之后同页在工作副本里改过 → 拒绝且什么都不动", async () => {
  const fixture = await makeRepo();
  try {
    const since = SINCE();
    await commitAs(fixture, "wiki/courses/epp.md", `${PAGE_V1}- v2\n`);
    await writeFile(join(fixture.vault, "wiki", "courses", "epp.md"), `${PAGE_V1}- 未提交的改动\n`);
    const failed = await cli(undoArgs(fixture, since), { expectFail: true, env: fixture.env });
    assert.match(failed.stderr, /又被改过，不能直接撤销/);
    assert.equal(await readFile(join(fixture.vault, "wiki", "courses", "epp.md"), "utf8"), `${PAGE_V1}- 未提交的改动\n`);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("undo：撤过一次再撤 → 第二次被「撤销计划」那次提交挡下", async () => {
  const fixture = await makeRepo();
  try {
    const since = SINCE();
    await commitAs(fixture, "wiki/courses/epp.md", `${PAGE_V1}- v2\n`);
    const first = await cliJson(undoArgs(fixture, since), { env: fixture.env });
    assert.equal(first.jj, "ok");
    const failed = await cli(undoArgs(fixture, since), { expectFail: true, env: fixture.env });
    assert.match(failed.stderr, /又被改过，不能直接撤销/);
    assert.equal(await readFile(join(fixture.vault, "wiki", "courses", "epp.md"), "utf8"), PAGE_V1);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("undo：since 之后没有计划提交 → 报「没有可撤销的」", async () => {
  const fixture = await makeRepo();
  try {
    const failed = await cli(undoArgs(fixture, SINCE()), { expectFail: true, env: fixture.env });
    assert.match(failed.stderr, /这一轮没有提交过计划改动，没有可撤销的/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("undo：库不在 jj 下 → 报「撤销需要库在 jj 下」", async () => {
  const root = await mkdtemp(join(tmpdir(), "plan-undo-nojj-"));
  try {
    const vault = join(root, "vault");
    const ws = join(root, "ws");
    await mkdir(vault, { recursive: true });
    await mkdir(ws, { recursive: true });
    const failed = await cli(["undo", vault, "--since", SINCE(), "--workspace", ws], { expectFail: true });
    assert.match(failed.stderr, /撤销需要库在 jj 下/);
    const listFailed = await cli(["list", vault, "--since", SINCE()], { expectFail: true });
    assert.match(listFailed.stderr, /撤销需要库在 jj 下/);
  } finally {
    await cleanup({ root });
  }
});

jjTest("undo：一轮里一笔开周期 + 一笔计划，一起撤回；周期文件不锁只读", async () => {
  const fixture = await makeRepo();
  try {
    await commitFiles(
      fixture,
      { "wiki/log.md": "# 日志\n", "wiki/cycles/route.md": "# 路线\n" },
      "基线补充",
    );
    const since = SINCE();
    const cycleCommit = await commitFiles(
      fixture,
      {
        "wiki/cycles/c2.md": "# C2\n",
        "wiki/log.md": "# 日志\n- 开 C2\n",
        "wiki/cycles/route.md": "# 路线\n- C2\n",
      },
      "开周期 C2 2026-11-14",
    );
    const planCommit = await commitAs(fixture, "wiki/courses/epp.md", `${PAGE_V1}- v2\n`, "计划 epp 2026-11-14");
    const out = await cliJson(undoArgs(fixture, since), { env: fixture.env });
    assert.deepEqual(out.undone.sort(), [cycleCommit, planCommit].sort());
    assert.deepEqual(
      [...out.restoreFiles].sort(),
      ["wiki/courses/epp.md", "wiki/cycles/route.md", "wiki/log.md"].sort(),
    );
    assert.deepEqual(out.keptNew, ["wiki/cycles/c2.md"]);
    assert.equal(out.jj, "ok");
    assert.equal(await readFile(join(fixture.vault, "wiki", "courses", "epp.md"), "utf8"), PAGE_V1);
    assert.equal(await readFile(join(fixture.vault, "wiki", "log.md"), "utf8"), "# 日志\n");
    assert.equal(await readFile(join(fixture.vault, "wiki", "cycles", "route.md"), "utf8"), "# 路线\n");
    assert.ok(existsSync(join(fixture.vault, "wiki", "cycles", "c2.md")), "新建的周期页保留");
    const mode = async (path) => (await stat(path)).mode & 0o777;
    assert.equal(await mode(join(fixture.vault, "wiki", "courses", "epp.md")), 0o444, "课程页锁回");
    assert.equal(await mode(join(fixture.vault, "wiki", "cycles", "route.md")), 0o644, "周期文件不锁");
    assert.match(fixture.jj(["log", "--no-graph", "-T", "description.first_line()"]), /撤销计划.*epp/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("undo：一轮只有开周期提交也能撤（cN 不是课程 slug，不碰 lockCourse）", async () => {
  const fixture = await makeRepo();
  try {
    await commitAs(fixture, "wiki/log.md", "# 日志\n", "基线补充");
    const since = SINCE();
    await commitFiles(
      fixture,
      { "wiki/cycles/c2.md": "# C2\n", "wiki/log.md": "# 日志\n- 开 C2\n" },
      "开周期 C2 2026-11-14",
    );
    const listed = await cliJson(["list", fixture.vault, "--since", since], { env: fixture.env });
    assert.deepEqual(listed.commits.map((commit) => commit.kind), ["开周期"]);
    assert.equal(listed.commits[0].slug, "C2");
    const out = await cliJson(undoArgs(fixture, since), { env: fixture.env });
    assert.deepEqual(out.restoreFiles, ["wiki/log.md"]);
    assert.deepEqual(out.keptNew, ["wiki/cycles/c2.md"]);
    assert.equal(out.jj, "ok");
    assert.equal(await readFile(join(fixture.vault, "wiki", "log.md"), "utf8"), "# 日志\n");
    assert.match(fixture.jj(["log", "--no-graph", "-T", "description.first_line()"]), /撤销计划 C2/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("undo：一轮里「自报」提交也能撤（完成行回到原样、课程页锁回 0444）", async () => {
  const fixture = await makeRepo();
  try {
    const since = SINCE();
    const id = await commitAs(fixture, "wiki/courses/epp.md", `${PAGE_V1}- 完成：D1\n`, "自报 epp 2026-11-14");
    const listed = await cliJson(["list", fixture.vault, "--since", since], { env: fixture.env });
    assert.deepEqual(listed.commits, [{ id, kind: "自报", slug: "epp", date: "2026-11-14" }]);
    const out = await cliJson(undoArgs(fixture, since), { env: fixture.env });
    assert.deepEqual(out.undone, [id]);
    assert.deepEqual(out.restoreFiles, ["wiki/courses/epp.md"]);
    assert.equal(out.jj, "ok");
    assert.equal(await readFile(join(fixture.vault, "wiki", "courses", "epp.md"), "utf8"), PAGE_V1, "完成行回到原样");
    const mode = async (path) => (await stat(path)).mode & 0o777;
    assert.equal(await mode(join(fixture.vault, "wiki", "courses", "epp.md")), 0o444, "课程页锁回");
    assert.match(fixture.jj(["log", "--no-graph", "-T", "description.first_line()"]), /撤销计划.*epp/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("undo：一轮里「排紧」提交也能撤（课程页锁回 0444）", async () => {
  const fixture = await makeRepo();
  try {
    const since = SINCE();
    const id = await commitAs(fixture, "wiki/courses/epp.md", `${PAGE_V1}- 排紧后\n`, "排紧 epp 2026-11-14");
    const listed = await cliJson(["list", fixture.vault, "--since", since], { env: fixture.env });
    assert.deepEqual(listed.commits, [{ id, kind: "排紧", slug: "epp", date: "2026-11-14" }]);
    const out = await cliJson(undoArgs(fixture, since), { env: fixture.env });
    assert.deepEqual(out.undone, [id]);
    assert.deepEqual(out.restoreFiles, ["wiki/courses/epp.md"]);
    assert.equal(out.jj, "ok");
    assert.equal(await readFile(join(fixture.vault, "wiki", "courses", "epp.md"), "utf8"), PAGE_V1, "排紧改动回到原样");
    const mode = async (path) => (await stat(path)).mode & 0o777;
    assert.equal(await mode(join(fixture.vault, "wiki", "courses", "epp.md")), 0o444, "课程页锁回");
    assert.match(fixture.jj(["log", "--no-graph", "-T", "description.first_line()"]), /撤销计划.*epp/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("undo：一轮里「计划」与「自报」一起撤（两个都回到原样、课程页锁回 0444）", async () => {
  const fixture = await makeRepo();
  try {
    const since = SINCE();
    // 同一轮里先一次计划提交（改安排）、再一次自报提交（勾课次）。
    const planned = await commitAs(fixture, "wiki/courses/epp.md", `${PAGE_V1}- v2\n`, "计划 epp 2026-11-14");
    const reported = await commitAs(
      fixture,
      "wiki/courses/epp.md",
      `${PAGE_V1}- v2\n- 完成：D1\n`,
      "自报 epp 2026-11-14",
    );
    const listed = await cliJson(["list", fixture.vault, "--since", since], { env: fixture.env });
    assert.deepEqual(listed.commits.map((commit) => commit.kind), ["计划", "自报"]);
    const out = await cliJson(undoArgs(fixture, since), { env: fixture.env });
    assert.deepEqual(out.undone.sort(), [planned, reported].sort());
    assert.deepEqual(out.restoreFiles, ["wiki/courses/epp.md"]);
    assert.deepEqual(out.keptNew, []);
    assert.equal(out.jj, "ok");
    assert.equal(await readFile(join(fixture.vault, "wiki", "courses", "epp.md"), "utf8"), PAGE_V1, "两条一起回到原样");
    const mode = async (path) => (await stat(path)).mode & 0o777;
    assert.equal(await mode(join(fixture.vault, "wiki", "courses", "epp.md")), 0o444, "课程页锁回");
    assert.match(fixture.jj(["log", "--no-graph", "-T", "description.first_line()"]), /撤销计划.*epp/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("撤销后课程页重新上锁（0444），目录 0555", async () => {
  const fixture = await makeRepo();
  try {
    const since = SINCE();
    await commitAs(fixture, "wiki/courses/epp.md", `${PAGE_V1}- v2\n`);
    const out = await cliJson(undoArgs(fixture, since), { env: fixture.env });
    assert.equal(out.jj, "ok");
    const mode = async (path) => (await stat(path)).mode & 0o777;
    assert.equal(await mode(join(fixture.vault, "wiki", "courses", "epp.md")), 0o444);
    assert.equal(await mode(join(fixture.vault, "wiki", "courses", "epp")), 0o555);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("undo：这一轮的计划提交改过书页「课后读」一节 → 书页一起恢复（收课/计划暂存都带书页）", async () => {
  const fixture = await makeRepo();
  try {
    // 书页先进基线，再让这一轮的计划提交改它 `## 课后读` 里的日期（收课事务经
    // 计划暂存写书页的形状），undo 必须把它恢复到这轮之前。
    const BOOK_V1 = "# Epp\n\n## 课后读\n\n- [ ] §1.1 · pp.1–5 · epp · 2026-11-10\n";
    const BOOK_V2 = BOOK_V1.replace("2026-11-10", "2026-11-11");
    await commitAs(fixture, "wiki/shelf/epp-text.md", BOOK_V1, "书房基线");
    const since = SINCE();
    await commitAs(fixture, "wiki/shelf/epp-text.md", BOOK_V2, "计划 epp 2026-11-14");
    const out = await cliJson(undoArgs(fixture, since), { env: fixture.env });
    assert.deepEqual(out.restoreFiles, ["wiki/shelf/epp-text.md"]);
    assert.deepEqual(out.keptNew, []);
    assert.equal(await readFile(join(fixture.vault, "wiki", "shelf", "epp-text.md"), "utf8"), BOOK_V1, "书页回到这轮之前");
  } finally {
    await cleanup(fixture);
  }
});
