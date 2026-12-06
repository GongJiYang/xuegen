#!/usr/bin/env node
// routine.mjs 的测试：node:test + node:assert，无第三方依赖。
// 每个测试在 os.tmpdir() 下建临时 Wiki，不触碰真实库；临时库不是 jj 仓库，committed 一律 false。
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "routine.mjs");
const TMP = [];

after(async () => {
  for (const dir of TMP.splice(0)) await rm(dir, { recursive: true, force: true });
});

async function makeVault() {
  const dir = await mkdtemp(join(tmpdir(), "routine-test-"));
  TMP.push(dir);
  await mkdir(join(dir, "wiki"), { recursive: true });
  return dir;
}

async function p(args, { expectFail = false } = {}) {
  let result;
  try {
    const { stdout } = await run("node", [SCRIPT, ...args], { encoding: "utf8" });
    result = { ok: true, code: 0, stdout, stderr: "" };
  } catch (error) {
    result = { ok: false, code: error.code ?? 1, stderr: error.stderr ?? "", stdout: error.stdout ?? "" };
  }
  const margin = result.ok ? result.stdout : result.stderr;
  if (expectFail && result.ok) assert.fail(`期望失败但成功：${args.join(" ")}\n${margin}`);
  if (!expectFail && !result.ok) assert.fail(`期望成功却失败：${args.join(" ")}\n${margin}`);
  if (expectFail) assert.ok(result.stderr.startsWith("routine: "), `stderr 缺 routine: 前缀：${result.stderr}`);
  return result;
}

async function json(args, opts = {}) {
  const { stdout } = await p([...args, "--json"], opts);
  return JSON.parse(stdout);
}

async function page(vault) {
  return readFile(join(vault, "wiki", "routine.md"), "utf8");
}

test("空库 list 全空", async () => {
  const vault = await makeVault();
  const view = await json(["list", vault, "--date", "2026-12-05"]);
  assert.deepEqual(view, {
    items: [],
    date: "2026-12-05",
    due: [],
    done: [],
    week: [
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
    ].map((date) => ({ date, due: [], done: [] })),
  });
});

test("add 建骨架并追加，默认每天", async () => {
  const vault = await makeVault();
  const view = await json(["add", vault, "--name", "背单词 30 个", "--date", "2026-12-05"]);
  assert.equal(view.items.length, 1);
  assert.deepEqual(view.items[0], { name: "背单词 30 个", days: [1, 2, 3, 4, 5, 6, 7] });
  assert.equal(view.committed, false);
  const text = await page(vault);
  assert.ok(text.startsWith("# 每日必做\n\n## 条目\n- 背单词 30 个 · 一二三四五六日\n"));
  assert.ok(text.includes("## 记录"));
});

test("add --days 取指定星期，重名 / 含分号 / 空名 fail", async () => {
  const vault = await makeVault();
  await json(["add", vault, "--name", "锻炼", "--days", "135"]);
  const view = await json(["list", vault, "--date", "2026-12-05"]);
  assert.deepEqual(view.items[0].days, [1, 3, 5]);
  await p(["add", vault, "--name", "锻炼"], { expectFail: true });
  await p(["add", vault, "--name", "读；书"], { expectFail: true });
  await p(["add", vault, "--name", "   "], { expectFail: true });
});

test("--json 失败时 stdout 输出 { error }", async () => {
  const vault = await makeVault();
  const { stdout } = await p(["add", vault, "--name", "读；书", "--json"], { expectFail: true });
  assert.deepEqual(JSON.parse(stdout), { error: "名字不得含 ； · ： 或换行：读；书" });
});

test("days --set 空串 fail", async () => {
  const vault = await makeVault();
  await json(["add", vault, "--name", "锻炼"]);
  await p(["days", vault, "--name", "锻炼", "--set", ""], { expectFail: true });
  const view = await json(["days", vault, "--name", "锻炼", "--set", "246"]);
  assert.deepEqual(view.items[0].days, [2, 4, 6]);
});

test("rename 连记录一起改", async () => {
  const vault = await makeVault();
  await json(["add", vault, "--name", "背单词"]);
  await json(["check", vault, "--name", "背单词", "--date", "2026-12-05"]);
  const view = await json(["rename", vault, "--name", "背单词", "--to", "背单词 30 个", "--date", "2026-12-05"]);
  assert.equal(view.items[0].name, "背单词 30 个");
  assert.deepEqual(view.done, ["背单词 30 个"]);
  const text = await page(vault);
  assert.ok(text.includes("- 2026-12-05：背单词 30 个"));
  assert.ok(!text.includes("：背单词\n"));
});

test("move 越界夹到首尾", async () => {
  const vault = await makeVault();
  await json(["add", vault, "--name", "甲"]);
  await json(["add", vault, "--name", "乙"]);
  await json(["add", vault, "--name", "丙"]);
  let view = await json(["move", vault, "--name", "甲", "--to", "99"]);
  assert.deepEqual(view.items.map((item) => item.name), ["乙", "丙", "甲"]);
  view = await json(["move", vault, "--name", "甲", "--to", "-5"]);
  assert.deepEqual(view.items.map((item) => item.name), ["甲", "乙", "丙"]);
});

test("remove 后记录保留但 done 不再列它", async () => {
  const vault = await makeVault();
  await json(["add", vault, "--name", "甲"]);
  await json(["add", vault, "--name", "乙"]);
  await json(["check", vault, "--name", "甲", "--date", "2026-12-05"]);
  await json(["check", vault, "--name", "乙", "--date", "2026-12-05"]);
  const view = await json(["remove", vault, "--name", "甲", "--date", "2026-12-05"]);
  assert.deepEqual(view.items.map((item) => item.name), ["乙"]);
  assert.deepEqual(view.done, ["乙"]);
  const text = await page(vault);
  assert.ok(text.includes("- 2026-12-05：甲；乙"));
});

test("check 两次只记一次；uncheck 到空删行", async () => {
  const vault = await makeVault();
  await json(["add", vault, "--name", "甲"]);
  await json(["check", vault, "--name", "甲", "--date", "2026-12-05"]);
  let view = await json(["check", vault, "--name", "甲", "--date", "2026-12-05"]);
  assert.deepEqual(view.done, ["甲"]);
  const text = await page(vault);
  assert.equal((text.match(/- 2026-12-05：甲/g) ?? []).length, 1);
  view = await json(["uncheck", vault, "--name", "甲", "--date", "2026-12-05"]);
  assert.deepEqual(view.done, []);
  assert.ok(!(await page(vault)).includes("2026-12-05"));
});

test("list 2026-12-05（周六）due 只含星期含六的条目，week 7 天升序", async () => {
  const vault = await makeVault();
  await json(["add", vault, "--name", "甲", "--days", "6"]);
  await json(["add", vault, "--name", "乙", "--days", "7"]);
  await json(["add", vault, "--name", "丙", "--days", "16"]);
  const view = await json(["list", vault, "--date", "2026-12-05"]);
  assert.deepEqual(view.due, ["甲", "丙"]);
  assert.equal(view.week.length, 7);
  assert.equal(view.week[0].date, "2026-11-29");
  assert.equal(view.week[6].date, "2026-12-05");
  for (let i = 1; i < view.week.length; i += 1) {
    assert.ok(view.week[i - 1].date < view.week[i].date);
  }
  assert.deepEqual(view.week[6], { date: "2026-12-05", due: ["甲", "丙"], done: [] });
});

test("写命令 --json 返回 list 结果 + committed", async () => {
  const vault = await makeVault();
  const view = await json(["add", vault, "--name", "甲", "--date", "2026-12-05"]);
  assert.deepEqual(
    Object.keys(view).sort(),
    ["committed", "date", "done", "due", "items", "week"].sort(),
  );
  assert.equal(view.date, "2026-12-05");
  assert.equal(view.committed, false);
});

test("已有页面的记录按日期升序写出", async () => {
  const vault = await makeVault();
  await writeFile(
    join(vault, "wiki", "routine.md"),
    [
      "# 每日必做",
      "",
      "## 条目",
      "- 甲 · 一二三四五六日",
      "",
      "## 记录",
      "- 2026-12-06：甲",
      "- 2026-12-05：甲",
      "",
    ].join("\n"),
    "utf8",
  );
  await json(["check", vault, "--name", "甲", "--date", "2026-12-05"]);
  const text = await page(vault);
  assert.ok(text.indexOf("- 2026-12-05：甲") < text.indexOf("- 2026-12-06：甲"));
});
