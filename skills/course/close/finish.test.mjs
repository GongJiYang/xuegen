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
import { completedIds, partialLessonIds } from "../course-schedule.mjs";
import { summaryOf } from "../record-summary.mjs";
import { recordBlocks } from "./rules.mjs";

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "..", "course-close.mjs");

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

async function makeVault({ slug = "epp", rows = ROWS, record = "" } = {}) {
  const root = await mkdtemp(join(tmpdir(), "course-finish-"));
  const vault = join(root, "vault");
  const ws = join(root, "ws");
  const home = join(root, "xuegen-home");
  await mkdir(join(vault, "wiki", "courses", slug, "records"), { recursive: true });
  await mkdir(ws, { recursive: true });
  await mkdir(home, { recursive: true });
  const page = join(vault, "wiki", "courses", `${slug}.md`);
  await writeFile(page, coursePage({ rows, record }));
  await chmod(page, 0o444);
  await chmod(join(vault, "wiki", "courses", slug), 0o755);
  await chmod(join(vault, "wiki", "courses"), 0o755);
  await writeFile(join(vault, "wiki", "index.md"), INDEX);
  await writeFile(join(vault, "wiki", "log.md"), LOG);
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

function descriptionOf(jj, revset = "@-") {
  return JSON.parse(jj(["log", "-r", revset, "--no-graph", "-T", "json(description)"]).trim()).trim();
}

function scheduleOf(text) {
  const match = /<!-- xuegen:schedule:start[\s\S]*?<!-- xuegen:schedule:end -->/.exec(text);
  return match === null ? null : match[0];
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

test("finish：学完 D10 → 课程页多一条记录、打勾、next 换下一节", async () => {
  const fixture = await makeVault();
  try {
    const result = await cliJson(fixture, [
      "finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D10", "--today", "2026-12-29", "--time", "14:05",
    ]);
    assert.equal(result.ok, true);
    assert.equal(result.slug, "epp");
    assert.equal(result.record, "2026-12-29-01");
    assert.equal(result.heading, "### 2026-12-29-01（下课：D10 · 小结待写）");
    assert.deepEqual(result.lesson, { id: "D10", content: "第 10 课" });
    assert.equal(result.done, true);
    assert.equal(result.existing, false);
    assert.deepEqual(result.next, { id: "D11", date: "2026-12-30" });
    assert.equal(result.undoable, false);

    const after = await readFile(fixture.page, "utf8");
    assert.match(
      after,
      /## Learning Record\n+### 2026-12-29-01（下课：D10 · 小结待写）\n\n完成：D10\n\n- 课次：D10（第 10 课）。14:05 点了学完了；小结和仍待验证由学根补写。\n\n/,
    );
    assert.doesNotMatch(after, /作答：/);
    assert.ok(completedIds(after, { recordsDir: join(fixture.vault, "wiki", "courses", "epp", "records") }).has("D10"));
    assert.equal(scheduleOf(after), scheduleOf(coursePage()));
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：finish 学完 D10 → 只多一笔「下课 <slug> <日期>」，排期表不变", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const beforeSchedule = scheduleOf(await readFile(fixture.page, "utf8"));
    const beforeLog = jj(["log", "--no-graph", "-T", "commit_id ++ \"\\n\""]).trim().split("\n");
    const result = await cliJson(
      fixture,
      ["finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D10", "--today", "2026-12-29", "--time", "14:05"],
      { env },
    );
    assert.equal(result.undoable, true);
    assert.equal(result.existing, false);
    assert.equal(descriptionOf(jj), "下课 epp 2026-12-29");
    const afterLog = jj(["log", "--no-graph", "-T", "commit_id ++ \"\\n\""]).trim().split("\n");
    assert.equal(afterLog.length, beforeLog.length + 1);
    assert.equal(scheduleOf(await readFile(fixture.page, "utf8")), beforeSchedule);
  } finally {
    await cleanup(fixture);
  }
});

test("finish --unanswered：写「作答：没有，还没验证」，补上三句后 summaryOf 是 done 且 verified:false", async () => {
  const fixture = await makeVault();
  try {
    const result = await cliJson(fixture, [
      "finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D10", "--unanswered", "--today", "2026-12-29", "--time", "14:05",
    ]);
    assert.equal(result.done, true);
    const after = await readFile(fixture.page, "utf8");
    assert.match(
      after,
      /### 2026-12-29-01（下课：D10 · 小结待写）\n\n完成：D10\n\n- 课次：D10（第 10 课）。14:05 点了学完了；小结和仍待验证由学根补写。\n- 作答：没有，还没验证\n/,
    );
    const block = recordBlocks(after).find((item) => item.heading.includes("2026-12-29-01"));
    assert.ok(block);
    const summary = summaryOf(
      {
        heading: block.heading,
        lines: [
          ...block.body,
          "- 学到哪：讲完了 · 第 10 课讲完",
          "- 还差什么：没有",
          "- 下次从哪开始：先复习定义",
        ],
      },
      new Set(ROWS.map((row) => row.id)),
    );
    assert.equal(summary.state, "done");
    assert.equal(summary.verified, false);
  } finally {
    await cleanup(fixture);
  }
});

test("finish --left：只算学了一半不打勾，partialLessonIds 认得，next 是它自己；再 finish 才打勾", async () => {
  const fixture = await makeVault();
  try {
    const recordsDir = join(fixture.vault, "wiki", "courses", "epp", "records");
    const first = await cliJson(fixture, [
      "finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D10", "--left", "§5.2", "--unanswered", "--today", "2026-12-29", "--time", "14:05",
    ]);
    assert.equal(first.done, false);
    assert.equal(first.existing, false);
    assert.deepEqual(first.next, { id: "D10", date: "2026-12-29" });
    const afterFirst = await readFile(fixture.page, "utf8");
    assert.match(
      afterFirst,
      /### 2026-12-29-01（下课：D10 · 小结待写）\n\n- 课次：D10（第 10 课）。14:05 点了学完了；小结和仍待验证由学根补写。\n- 只学了一半：还没讲完 §5\.2\n- 作答：没有，还没验证\n/,
    );
    assert.doesNotMatch(afterFirst, /完成：D10/);
    assert.equal(completedIds(afterFirst, { recordsDir }).has("D10"), false);
    assert.equal(partialLessonIds(afterFirst, { recordsDir }).has("D10"), true);

    const second = await cliJson(fixture, [
      "finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D10", "--today", "2026-12-29", "--time", "15:00",
    ]);
    assert.equal(second.done, true);
    assert.equal(second.existing, false);
    assert.notEqual(second.record, first.record);
    const afterSecond = await readFile(fixture.page, "utf8");
    assert.ok(afterSecond.includes("### 2026-12-29-01（下课：D10 · 小结待写）"));
    assert.ok(afterSecond.includes(`### ${second.record}（下课：D10 · 小结待写）`));
    assert.ok(completedIds(afterSecond, { recordsDir }).has("D10"));
    assert.equal(partialLessonIds(afterSecond, { recordsDir }).has("D10"), false);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：连着 finish 两次同一节 → 第二次 existing:true，课程页字节不变，jj 不多提交", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    const first = await cliJson(
      fixture,
      ["finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D10", "--today", "2026-12-29", "--time", "14:05"],
      { env },
    );
    const pageBefore = await readFile(fixture.page);
    const logBefore = jj(["log", "--no-graph", "-T", "commit_id ++ \"\\n\""]);
    const entriesBefore = await closeEntries(fixture.ws);
    const second = await cliJson(
      fixture,
      ["finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D10", "--today", "2026-12-29", "--time", "16:00", "--unanswered"],
      { env },
    );
    assert.equal(second.ok, true);
    assert.equal(second.existing, true);
    assert.equal(second.record, first.record);
    assert.equal(second.heading, first.heading);
    assert.equal(second.done, true);
    assert.deepEqual(second.lesson, first.lesson);
    assert.deepEqual(second.next, first.next);
    assert.equal(second.undoable, true);
    assert.deepEqual(await readFile(fixture.page), pageBefore);
    assert.equal(jj(["log", "--no-graph", "-T", "commit_id ++ \"\\n\""]), logBefore);
    assert.deepEqual(await closeEntries(fixture.ws), entriesBefore);
  } finally {
    await cleanup(fixture);
  }
});

test("finish：同课已有未提交暂存 → finish 成功且不碰那个暂存；直接 stage 仍被拒；再提交旧暂存报 conflict 课程页不变", async () => {
  const fixture = await makeVault();
  try {
    const staged = await cliJson(fixture, ["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const background = staged.staging;
    await writeFile(join(background, "wiki", "courses", "epp.md"), coursePage({ record: "### 2026-12-28-01（收课：D10）\n\n- 后台草稿。\n" }));
    await writeFile(join(background, "wiki", "log.md"), `${LOG}- 后台补写\n`);
    const snapshotBefore = await treeSnapshot(background);

    const rejected = await cli(fixture, ["stage", fixture.vault, "epp", "--workspace", fixture.ws], { expectFail: true });
    assert.match(rejected.stderr, /已有未提交的暂存/);
    assert.deepEqual(await treeSnapshot(background), snapshotBefore);

    const result = await cliJson(fixture, [
      "finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D10", "--today", "2026-12-29", "--time", "14:05",
    ]);
    assert.equal(result.ok, true);
    assert.equal(result.existing, false);
    assert.deepEqual(await treeSnapshot(background), snapshotBefore);
    const pageAfterFinish = await readFile(fixture.page);

    const conflicted = await cli(fixture, ["commit", background], { expectFail: true });
    assert.match(conflicted.stderr, /conflict/);
    assert.deepEqual(await readFile(fixture.page), pageAfterFinish);
  } finally {
    await cleanup(fixture);
  }
});

test("finish：编号不存在、没给 --lesson、--left 为空或含换行 → 报错，库逐字节不变，.close 不留新目录", async () => {
  const fixture = await makeVault();
  try {
    const before = await treeSnapshot(fixture.vault);
    const cases = [
      [["finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D99", "--today", "2026-12-29"], /排期表里没有课次 D99/],
      [["finish", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-12-29"], /--lesson/],
      [["finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D10", "--left", ""], /--left/],
      [["finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D10", "--left", "   "], /--left/],
      [["finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D10", "--left", "§5.2\n§5.3"], /--left/],
    ];
    for (const [args, pattern] of cases) {
      const failed = await cli(fixture, args, { expectFail: true });
      assert.equal(failed.code, 1, args.join(" "));
      assert.match(failed.stderr, pattern, args.join(" "));
      assert.deepEqual(await treeSnapshot(fixture.vault), before, `库不变：${args.join(" ")}`);
      assert.deepEqual(await closeEntries(fixture.ws), [], `不留暂存：${args.join(" ")}`);
    }
  } finally {
    await cleanup(fixture);
  }
});

test("finish：W3-2、第4讲 这类课次编号与没有 [[shelf/…]] 的课一样能用", async () => {
  for (const id of ["W3-2", "第4讲"]) {
    const rows = [
      { id, date: "2026-12-29", content: `${id} 的内容` },
      { id: "D11", date: "2026-12-30", content: "第 11 课" },
    ];
    const fixture = await makeVault({ rows });
    try {
      assert.ok(!(await readFile(fixture.page, "utf8")).includes("[[shelf/"));
      const result = await cliJson(fixture, [
        "finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", id, "--today", "2026-12-29", "--time", "14:05",
      ]);
      assert.equal(result.ok, true);
      assert.deepEqual(result.lesson, { id, content: `${id} 的内容` });
      assert.match(result.heading, new RegExp(`（下课：${id} · 小结待写）`));
      assert.deepEqual(result.next, { id: "D11", date: "2026-12-30" });
      const after = await readFile(fixture.page, "utf8");
      assert.ok(completedIds(after, { recordsDir: join(fixture.vault, "wiki", "courses", "epp", "records") }).has(id));
    } finally {
      await cleanup(fixture);
    }
  }
});

function replaceRecordBlock(text, id, replacement) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.startsWith(`### ${id}`));
  if (start === -1) return null;
  let end = start + 1;
  while (end < lines.length && !/^#{2,3} /.test(lines[end])) end += 1;
  while (end > start + 1 && lines[end - 1].trim() === "") end -= 1;
  return [...lines.slice(0, start), ...replacement.split("\n"), ...lines.slice(end)].join("\n");
}

function recordBlockOf(text, id) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.startsWith(`### ${id}`));
  if (start === -1) return null;
  let end = start + 1;
  while (end < lines.length && !/^#{2,3} /.test(lines[end])) end += 1;
  while (end > start + 1 && lines[end - 1].trim() === "") end -= 1;
  return lines.slice(start, end).join("\n");
}

function formalRecord(id, lessonId, extra = []) {
  return [
    `### ${id}（收课：${lessonId} · 第 10 课）`,
    "",
    `完成：${lessonId}`,
    "",
    "- 学到哪：讲完了 · 第 10 课讲完",
    "- 还差什么：没有",
    "- 下次从哪开始：先复习定义",
    ...extra,
  ].join("\n");
}

async function statusOf(fixture, id) {
  const summaryScript = join(HERE, "..", "record-summary.mjs");
  const { stdout } = await run(
    process.execPath,
    [summaryScript, "--vault", fixture.vault, "--slug", "epp", "--id", id, "--status", "--json"],
    { encoding: "utf8", env: { ...process.env, XUEGEN_HOME: fixture.home } },
  );
  return JSON.parse(stdout);
}

test("stage --record：finish D10 后 brief 对准 D10 那条，下一节、原编号、不新增记录的归档判断", async () => {
  const fixture = await makeVault({
    record: "### 2026-12-28-01（收课：D10 · 开头）\n\n- 讲了开头。\n",
  });
  try {
    const finished = await cliJson(fixture, [
      "finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D10", "--today", "2026-12-29", "--time", "14:05",
    ]);
    const recordId = finished.record;
    const staged = await cliJson(fixture, [
      "stage", fixture.vault, "epp", "--workspace", fixture.ws, "--record", recordId, "--today", "2026-12-29",
    ]);
    const manifest = JSON.parse(await readFile(join(staged.staging, "manifest.json"), "utf8"));
    assert.equal(manifest.record, recordId);
    assert.equal(staged.brief.lesson.id, "D10");
    assert.equal(staged.brief.lesson.done, true);
    assert.equal(staged.brief.next.id, "D11");
    assert.equal(staged.brief.recordId, recordId);
    assert.deepEqual(staged.brief.records, { count: 2, archiveAfterThis: false });
    assert.deepEqual(staged.brief.record, {
      id: recordId,
      heading: `### ${recordId}（下课：D10 · 小结待写）`,
      done: true,
      unanswered: false,
      left: null,
    });

    await cli(fixture, ["abort", staged.staging]);
    const normal = await cliJson(fixture, [
      "stage", fixture.vault, "epp", "--workspace", fixture.ws, "--today", "2026-12-29",
    ]);
    assert.equal(normal.brief.lesson.id, "D11");
    assert.equal(normal.brief.next.id, "D11");
    assert.equal(normal.brief.recordId, "2026-12-29-02");
    assert.equal("record" in normal.brief, false);
    assert.deepEqual(normal.brief.records, { count: 2, archiveAfterThis: true });
  } finally {
    await cleanup(fixture);
  }
});

test("stage --record：只学了一半 → record.done false、left 有内容", async () => {
  const fixture = await makeVault();
  try {
    const finished = await cliJson(fixture, [
      "finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D10", "--left", "§5.2", "--unanswered", "--today", "2026-12-29", "--time", "14:05",
    ]);
    const staged = await cliJson(fixture, [
      "stage", fixture.vault, "epp", "--workspace", fixture.ws, "--record", finished.record, "--today", "2026-12-29",
    ]);
    assert.equal(staged.brief.lesson.id, "D10");
    assert.equal(staged.brief.record.done, false);
    assert.equal(staged.brief.record.unanswered, true);
    assert.match(staged.brief.record.left, /§5\.2/);
    assert.equal(staged.brief.next.id, "D10");
  } finally {
    await cleanup(fixture);
  }
});

test("stage --record：编号不存在、已补写、配 --kind plan、已有未提交暂存 → 报错且不留新目录", async () => {
  const fixture = await makeVault({
    record: "### 2026-12-29-01（下课：D10 · 小结待写）\n\n完成：D10\n\n- 课次：D10（第 10 课）。14:05 点了学完了；小结和仍待验证由学根补写。\n",
  });
  try {
    const before = await treeSnapshot(fixture.vault);
    const cases = [
      [["stage", fixture.vault, "epp", "--workspace", fixture.ws, "--record", "2026-12-29-09"], /没有这条学习记录/],
      [["stage", fixture.vault, "epp", "--workspace", fixture.ws, "--kind", "plan", "--record", "2026-12-29-01"], /--record 只能和 --kind close/],
      [["stage", fixture.vault, "epp", "--workspace", fixture.ws, "--record", "2026-12-29-1"], /--record 要写成 YYYY-MM-DD-NN/],
    ];
    for (const [args, pattern] of cases) {
      const failed = await cli(fixture, args, { expectFail: true });
      assert.match(failed.stderr, pattern, args.join(" "));
      assert.deepEqual(await treeSnapshot(fixture.vault), before);
      assert.deepEqual(await closeEntries(fixture.ws), [], args.join(" "));
    }

    const pending = await cliJson(fixture, ["stage", fixture.vault, "epp", "--workspace", fixture.ws]);
    const blocked = await cli(fixture, ["stage", fixture.vault, "epp", "--workspace", fixture.ws, "--record", "2026-12-29-01"], { expectFail: true });
    assert.match(blocked.stderr, /已有未提交的暂存/);
    await cli(fixture, ["abort", pending.staging]);

    await chmod(fixture.page, 0o644);
    await writeFile(fixture.page, coursePage({ record: "### 2026-12-29-01（收课：D10 · 讲完）\n\n- 完成：D10\n" }));
    const already = await cli(fixture, ["stage", fixture.vault, "epp", "--workspace", fixture.ws, "--record", "2026-12-29-01"], { expectFail: true });
    assert.match(already.stderr, /已经不是「小结待写」/);
    assert.deepEqual(await closeEntries(fixture.ws), []);
  } finally {
    await cleanup(fixture);
  }
});

test("check finish-record：整段替换通过、commit 后 --status 不再是待写；另加记录或骨架没动各报 finish-record", async () => {
  const fixture = await makeVault();
  try {
    const finished = await cliJson(fixture, [
      "finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D10", "--today", "2026-12-29", "--time", "14:05",
    ]);
    const recordId = finished.record;

    const untouched = await cliJson(fixture, [
      "stage", fixture.vault, "epp", "--workspace", fixture.ws, "--record", recordId, "--today", "2026-12-29",
    ]);
    const untouchedCheck = JSON.parse((await cli(fixture, ["check", untouched.staging, "--json"], { expectFail: true })).stdout);
    const untouchedProblems = untouchedCheck.problems.filter((problem) => problem.kind === "finish-record");
    assert.equal(untouchedProblems.length, 1);
    assert.match(untouchedProblems[0].detail, /小结待写/);
    await cli(fixture, ["abort", untouched.staging]);

    const extra = await cliJson(fixture, [
      "stage", fixture.vault, "epp", "--workspace", fixture.ws, "--record", recordId, "--today", "2026-12-29",
    ]);
    const extraPage = join(extra.staging, "wiki", "courses", "epp.md");
    const extraOriginal = await readFile(extraPage, "utf8");
    const extraText = replaceRecordBlock(extraOriginal, recordId, formalRecord(recordId, "D10"))
      .replace(
        "## Relationships",
        "### 2026-12-29-09（收课：D11 · 新加的）\n\n- 学到哪：讲完了 · 多写一条\n- 还差什么：没有\n- 下次从哪开始：先复习\n\n## Relationships",
      );
    await writeFile(extraPage, extraText);
    const extraCheck = JSON.parse((await cli(fixture, ["check", extra.staging, "--json"], { expectFail: true })).stdout);
    const extraProblems = extraCheck.problems.filter((problem) => problem.kind === "finish-record");
    assert.equal(extraProblems.length, 1);
    assert.match(extraProblems[0].detail, /不能新加记录/);
    await cli(fixture, ["abort", extra.staging]);

    const valid = await cliJson(fixture, [
      "stage", fixture.vault, "epp", "--workspace", fixture.ws, "--record", recordId, "--today", "2026-12-29",
    ]);
    const validPage = join(valid.staging, "wiki", "courses", "epp.md");
    const validOriginal = await readFile(validPage, "utf8");
    await writeFile(validPage, replaceRecordBlock(validOriginal, recordId, formalRecord(recordId, "D10")));
    const checked = await cliJson(fixture, ["check", valid.staging]);
    assert.equal(checked.ok, true, JSON.stringify(checked.problems));
    const committed = await cliJson(fixture, ["commit", valid.staging]);
    assert.equal(committed.committed, true);
    const status = await statusOf(fixture, recordId);
    assert.equal(status.exists, true);
    assert.equal(status.pending, false);
    assert.equal(status.done, true);
    assert.equal(status.left, null);
    assert.equal(status.summary.state, "done");
  } finally {
    await cleanup(fixture);
  }
});

test("stage --record：同一天先学完 D10 再学完 D8，补写 D10 不误报、D8 骨架一个字不变", async () => {
  const rows = [
    { id: "D10", date: "2026-12-29", content: "第 10 课" },
    { id: "D8", date: "2026-12-29", content: "第 8 课" },
    { id: "D11", date: "2026-12-30", content: "第 11 课" },
  ];
  const fixture = await makeVault({ rows });
  try {
    const d10 = await cliJson(fixture, [
      "finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D10", "--today", "2026-12-29", "--time", "14:05",
    ]);
    const d8 = await cliJson(fixture, [
      "finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", "D8", "--today", "2026-12-29", "--time", "15:00",
    ]);
    const before = await readFile(fixture.page, "utf8");
    const d8Before = recordBlockOf(before, d8.record);
    assert.ok(d8Before.includes("小结待写"));
    const staged = await cliJson(fixture, [
      "stage", fixture.vault, "epp", "--workspace", fixture.ws, "--record", d10.record, "--today", "2026-12-29",
    ]);
    const stagedPage = join(staged.staging, "wiki", "courses", "epp.md");
    const original = await readFile(stagedPage, "utf8");
    assert.equal(recordBlockOf(original, d8.record), d8Before);
    await writeFile(stagedPage, replaceRecordBlock(original, d10.record, formalRecord(d10.record, "D10")));
    const checked = await cliJson(fixture, ["check", staged.staging]);
    assert.equal(checked.ok, true, JSON.stringify(checked.problems));
    await cliJson(fixture, ["commit", staged.staging]);
    const after = await readFile(fixture.page, "utf8");
    assert.equal(recordBlockOf(after, d8.record), d8Before);
    assert.match(after, new RegExp(`### ${d10.record}（收课：D10`));
  } finally {
    await cleanup(fixture);
  }
});

test("stage --record：已被归档挪走的骨架也能找到，在归档文件里替换并通过 check", async () => {
  const rows = [
    { id: "D10", date: "2026-12-29", content: "第 10 课" },
    { id: "D11", date: "2026-12-30", content: "第 11 课" },
    { id: "D12", date: "2026-12-31", content: "第 12 课" },
  ];
  const fixture = await makeVault({ rows });
  try {
    for (const id of ["D10", "D11", "D12"]) {
      await cliJson(fixture, [
        "finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", id, "--today", "2026-12-29", "--time", "14:05",
      ]);
    }
    const pageBefore = await readFile(fixture.page, "utf8");
    const archivedBefore = await readFile(join(fixture.vault, "wiki", "courses", "epp", "records", "2026-12.md"), "utf8");
    const recordId = "2026-12-29-01";
    assert.ok(archivedBefore.includes(`### ${recordId}（下课：D10 · 小结待写）`));
    assert.ok(!pageBefore.includes(`### ${recordId}`));
    const staged = await cliJson(fixture, [
      "stage", fixture.vault, "epp", "--workspace", fixture.ws, "--record", recordId, "--today", "2026-12-29",
    ]);
    assert.equal(staged.brief.lesson.id, "D10");
    const manifest = JSON.parse(await readFile(join(staged.staging, "manifest.json"), "utf8"));
    assert.equal(manifest.record, recordId);
    const archiveRel = "wiki/courses/epp/records/2026-12.md";
    assert.ok(manifest.base[archiveRel], "归档文件进了基线");
    const stagedArchive = join(staged.staging, archiveRel);
    const archiveText = await readFile(stagedArchive, "utf8");
    await writeFile(stagedArchive, replaceRecordBlock(archiveText, recordId, formalRecord(recordId, "D10")));
    const checked = await cliJson(fixture, ["check", staged.staging]);
    assert.equal(checked.ok, true, JSON.stringify(checked.problems));
    await cliJson(fixture, ["commit", staged.staging]);
    const archiveAfter = await readFile(join(fixture.vault, archiveRel), "utf8");
    assert.match(archiveAfter, new RegExp(`### ${recordId}（收课：D10`));
    assert.equal(await readFile(fixture.page, "utf8"), pageBefore);
  } finally {
    await cleanup(fixture);
  }
});

test("stage --record：W3-2、第4讲 这类课次编号与没有 [[shelf/…]] 的课一样能用", async () => {
  for (const id of ["W3-2", "第4讲"]) {
    const rows = [
      { id, date: "2026-12-29", content: `${id} 的内容` },
      { id: "D11", date: "2026-12-30", content: "第 11 课" },
    ];
    const fixture = await makeVault({ rows });
    try {
      const finished = await cliJson(fixture, [
        "finish", fixture.vault, "epp", "--workspace", fixture.ws, "--lesson", id, "--today", "2026-12-29", "--time", "14:05",
      ]);
      const staged = await cliJson(fixture, [
        "stage", fixture.vault, "epp", "--workspace", fixture.ws, "--record", finished.record, "--today", "2026-12-29",
      ]);
      assert.equal(staged.brief.lesson.id, id);
      assert.equal(staged.brief.recordId, finished.record);
      assert.equal(staged.brief.next.id, "D11");
      const stagedPage = join(staged.staging, "wiki", "courses", "epp.md");
      const text = await readFile(stagedPage, "utf8");
      await writeFile(stagedPage, replaceRecordBlock(text, finished.record, formalRecord(finished.record, id)));
      const checked = await cliJson(fixture, ["check", staged.staging]);
      assert.equal(checked.ok, true, JSON.stringify(checked.problems));
    } finally {
      await cleanup(fixture);
    }
  }
});
