#!/usr/bin/env node
import { test, skip } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "course-after.mjs");

const hasJj = (() => {
  try {
    execFileSync("jj", ["--version"], { encoding: "utf8" });
    return true;
  } catch {
    return false;
  }
})();
const jjTest = hasJj ? test : (name) => skip(`${name}（本机没有 jj，跳过）`);

const SCHEDULE = [
  "<!-- xuegen:schedule:start rest=sun -->",
  "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
  "|---|---|---|---|---|",
  "| D1 | 2026-11-09（周一） | 第 1 课 | — | — |",
  "| D2 | 2026-11-10（周二） | 第 2 课 | — | — |",
  "<!-- xuegen:schedule:end -->",
].join("\n");

const INDEX = "# 索引\n\n## Courses\n\n- [[courses/epp|离散数学]]\n";
const LOG = "# 学习日志\n\n## 2026-11-08\n\n- 读了 §1.1\n";

function coursePage() {
  return [
    "<!-- xuegen:course-state -->",
    "",
    "# 离散数学学习计划",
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
    "[[reading/epp|Epp]] §1.2。",
    "",
    "## 课后读",
    "",
    "- [ ] §1.1–1.4 · pp.1–5、7–12 · epp · 2026-11-10",
    "- [ ] §2.1–2.2 · pp.40–48 · epp · 2026-11-12",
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
    "",
    "## Relationships",
    "",
    "- [[subjects/demo|离散数学]]",
    "",
  ].join("\n");
}

async function makeVault() {
  const root = await mkdtemp(join(tmpdir(), "course-after-"));
  const vault = join(root, "vault");
  const ws = join(root, "ws");
  await mkdir(join(vault, "wiki", "courses"), { recursive: true });
  await mkdir(ws, { recursive: true });
  const page = join(vault, "wiki", "courses", "epp.md");
  await writeFile(page, coursePage());
  await chmod(page, 0o444);
  await writeFile(join(vault, "wiki", "index.md"), INDEX);
  await writeFile(join(vault, "wiki", "log.md"), LOG);
  return { root, vault, ws, page };
}

async function cleanup(fixture) {
  try {
    execFileSync("chmod", ["-R", "u+rwX", fixture.root]);
  } catch {}
  await rm(fixture.root, { recursive: true, force: true });
}

async function initJj(vault, root) {
  const config = join(root, "jj-config.toml");
  await writeFile(config, 'user.name = "课后读测试"\nuser.email = "test@example.com"\n');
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

const mode = async (path) => (await stat(path)).mode & 0o777;

function localDate() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function uncommittedStaging(ws, slug) {
  const closeDir = join(ws, ".close");
  if (!existsSync(closeDir)) return [];
  return readdirSync(closeDir).filter(
    (name) => name.startsWith(`${slug}-`) && !existsSync(join(closeDir, name, "committed")),
  );
}

async function afterRows(fixture) {
  return (await readFile(fixture.page, "utf8")).split("\n").filter((line) => line.includes("· pp."));
}

jjTest("jj：done 勾第 1 条、课程页仍 444、jj 记「课后读 epp <日期>」、不留未提交暂存", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const today = localDate();
    const out = await cliJson(
      ["done", fixture.vault, "epp", "--index", "1", "--workspace", fixture.ws],
      { env },
    );
    assert.deepEqual(out, {
      course: "epp",
      index: 1,
      label: "§1.1–1.4",
      pages: "1–5、7–12",
      readOn: today,
      jj: "ok",
    });

    assert.deepEqual(await afterRows(fixture), [
      `- [x] §1.1–1.4 · pp.1–5、7–12 · epp · 2026-11-10 · 读于 ${today}`,
      "- [ ] §2.1–2.2 · pp.40–48 · epp · 2026-11-12",
    ]);
    assert.equal(await mode(fixture.page), 0o444, "课程页应重新上锁 0444");
    assert.equal(
      jj(["log", "-r", "@-", "--no-graph", "-T", "description.first_line()"]),
      `课后读 epp ${today}`,
    );
    assert.deepEqual(uncommittedStaging(fixture.ws, "epp"), [], "提交后不该留未提交暂存");
  } finally {
    await cleanup(fixture);
  }
});

test("done：不带 jj 也能勾（jj 是 skipped），--today 写进「读于」，其他行不变", async () => {
  const fixture = await makeVault();
  try {
    const out = await cliJson([
      "done",
      fixture.vault,
      "epp",
      "--index",
      "2",
      "--workspace",
      fixture.ws,
      "--today",
      "2026-12-10",
    ]);
    assert.equal(out.jj, "skipped");
    assert.equal(out.readOn, "2026-12-10");
    assert.equal(out.label, "§2.1–2.2");
    assert.equal(out.pages, "40–48");
    assert.deepEqual(await afterRows(fixture), [
      "- [ ] §1.1–1.4 · pp.1–5、7–12 · epp · 2026-11-10",
      "- [x] §2.1–2.2 · pp.40–48 · epp · 2026-11-12 · 读于 2026-12-10",
    ]);
  } finally {
    await cleanup(fixture);
  }
});

test("done：已勾的再勾报错、课程页不变、没留暂存", async () => {
  const fixture = await makeVault();
  try {
    await cliJson([
      "done",
      fixture.vault,
      "epp",
      "--index",
      "1",
      "--workspace",
      fixture.ws,
      "--today",
      "2026-12-10",
    ]);
    const before = await readFile(fixture.page, "utf8");
    const failed = await cli(
      ["done", fixture.vault, "epp", "--index", "1", "--workspace", fixture.ws],
      { expectFail: true },
    );
    assert.equal(failed.code, 1);
    assert.match(failed.stderr, /这条课后读已经记过/);
    assert.equal(await readFile(fixture.page, "utf8"), before, "课程页不动");
    assert.deepEqual(uncommittedStaging(fixture.ws, "epp"), [], "失败后不留暂存");
  } finally {
    await cleanup(fixture);
  }
});

test("done：index 越界报「没有第 n 条课后读」、课程页不变、没留暂存", async () => {
  const fixture = await makeVault();
  try {
    const before = await readFile(fixture.page, "utf8");
    const failed = await cli(
      ["done", fixture.vault, "epp", "--index", "9", "--workspace", fixture.ws],
      { expectFail: true },
    );
    assert.equal(failed.code, 1);
    assert.match(failed.stderr, /没有第 9 条课后读/);
    assert.equal(await readFile(fixture.page, "utf8"), before, "课程页不动");
    assert.deepEqual(uncommittedStaging(fixture.ws, "epp"), [], "失败后不留暂存");
  } finally {
    await cleanup(fixture);
  }
});

test("done：缺 --workspace、--index 不是正整数都报中文错", async () => {
  const fixture = await makeVault();
  try {
    const missing = await cli(["done", fixture.vault, "epp", "--index", "1"], { expectFail: true });
    assert.equal(missing.code, 1);
    assert.match(missing.stderr, /--workspace/);

    for (const index of ["0", "1.5", "abc"]) {
      const bad = await cli(
        ["done", fixture.vault, "epp", "--index", index, "--workspace", fixture.ws],
        { expectFail: true },
      );
      assert.equal(bad.code, 1, index);
      assert.match(bad.stderr, /--index 要是正整数/, index);
    }
  } finally {
    await cleanup(fixture);
  }
});
