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
import { completedIds } from "../course-schedule.mjs";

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

const DAY = "2026-12-29";
const TIME = "14:05";
const RECORD = "2026-12-29-01";
const ROWS = [
  { id: "D10", date: DAY, content: "第 10 课" },
  { id: "D11", date: "2026-12-30", content: "第 11 课" },
];
const INDEX = "# 索引\n\n## Courses\n\n- [[courses/epp|离散数学]]\n";
const LOG = "# 学习日志\n\n## 2026-12-28\n\n- 读了 §5.1\n";
const SUBJECT = "# 离散数学\n\n## 领域小结\n\n更新于 12-20 收课 · 离散 D1–D9\n\n- 旧的一句话。\n\n## 讲解偏好\n\n- 暂无。\n";
const BOARD_RELS = new Set(["wiki/_generated/courses.md", "wiki/_generated/courses.html", "wiki/shelf/index.md"]);

function coursePage({ rows = ROWS, record = "", title = "离散数学（Epp）学习计划", subject = "discrete-math" } = {}) {
  return [
    "<!-- xuegen:course-state -->",
    "",
    `# ${title}`,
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
    `日期：${DAY}`,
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
    `- [[subjects/${subject}|离散数学]]`,
    "",
  ].join("\n");
}

async function makeVault({ rows = ROWS, record = "", slug = "epp", title = "离散数学（Epp）学习计划" } = {}) {
  const root = await mkdtemp(join(tmpdir(), "course-unfinish-"));
  const vault = join(root, "vault");
  const ws = join(root, "ws");
  const home = join(root, "xuegen-home");
  await mkdir(join(vault, "wiki", "courses", slug, "records"), { recursive: true });
  await mkdir(join(vault, "wiki", "subjects"), { recursive: true });
  await mkdir(ws, { recursive: true });
  await mkdir(home, { recursive: true });
  const page = join(vault, "wiki", "courses", `${slug}.md`);
  await writeFile(page, coursePage({ rows, record, title }));
  await chmod(page, 0o444);
  await writeFile(join(vault, "wiki", "index.md"), INDEX);
  await writeFile(join(vault, "wiki", "log.md"), LOG);
  await writeFile(join(vault, "wiki", "subjects", "discrete-math.md"), SUBJECT);
  return { root, vault, ws, home, page, slug };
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

async function initJj(fixture) {
  const config = join(fixture.root, "jj-config.toml");
  await writeFile(config, 'user.name = "收课测试"\nuser.email = "test@example.com"\n');
  const env = { JJ_CONFIG: config };
  const jj = (args) =>
    execFileSync("jj", args, {
      cwd: fixture.vault,
      encoding: "utf8",
      env: { ...process.env, ...env },
    });
  jj(["git", "init"]);
  jj(["commit", "-m", "基线"]);
  return { env, jj };
}

async function vaultState(root) {
  const out = {};
  const walk = async (dir, rel) => {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (entry.name === ".jj" || entry.name === ".git") continue;
      const nextRel = rel === "" ? entry.name : `${rel}/${entry.name}`;
      const abs = join(dir, entry.name);
      if (entry.isDirectory()) await walk(abs, nextRel);
      else if (entry.isFile()) {
        if (BOARD_RELS.has(nextRel)) continue;
        out[nextRel] = {
          mode: (await stat(abs)).mode & 0o777,
          data: (await readFile(abs)).toString("base64"),
        };
      }
    }
  };
  await walk(root, "");
  return out;
}

function fileEntry(text, mode = 0o644) {
  return { mode, data: Buffer.from(text).toString("base64") };
}

function replaceRecord(text, record, block) {
  const pattern = new RegExp(`### ${record}[^\\n]*\\n[\\s\\S]*?(?=\\n(?:###|##) )`);
  const next = text.replace(pattern, `${block}\n`);
  assert.notEqual(next, text, `没找到记录 ${record}`);
  return next;
}

const finishArgs = (fixture, slug = fixture.slug, lesson = "D10") => [
  "finish",
  fixture.vault,
  slug,
  "--workspace",
  fixture.ws,
  "--lesson",
  lesson,
  "--today",
  DAY,
  "--time",
  TIME,
];

const unfinishArgs = (fixture, record = RECORD) => [
  "unfinish",
  fixture.vault,
  fixture.slug,
  "--workspace",
  fixture.ws,
  "--record",
  record,
];

async function stageAndCommit(fixture, env, slug, edit, add = []) {
  const { staging } = await cliJson(fixture, ["stage", fixture.vault, slug, "--workspace", fixture.ws], { env });
  for (const rel of add) await cliJson(fixture, ["add", staging, rel], { env });
  await edit(staging);
  const result = await cliJson(fixture, ["commit", staging], { env });
  return { staging, result };
}

const supplementBlock = (label, extra = "") =>
  [
    `### ${RECORD}（收课：D10 · ${label}）`,
    "",
    "完成：D10",
    "",
    "- 课次：D10（第 10 课）。14:05 点了学完了；小结和仍待验证由学根补写。",
    "- 学到哪：讲完了 · 第 10 课讲完",
    "- 还差什么：没有",
    "- 下次从哪开始：复习定义",
    extra,
  ]
    .filter((line) => line !== "")
    .join("\n");

async function editCoursePage(staging, slug, transform) {
  const file = join(staging, "wiki", "courses", `${slug}.md`);
  await writeFile(file, transform(await readFile(file, "utf8")));
}

const CONCEPT_TEXT = (title) =>
  `---\ntitle: ${title}\nsources:\n  - [[reading/epp|Epp]] §5.1\n---\n\n# ${title}\n\n定义。\n`;

const CARD_TEXT = "TARGET DECK\n离散\n\nSTART\nBasic\nQ\nBack: A\nEND\n";

jjTest("unfinish：只有 finish 一笔 → 逐字节回到点之前，D10 不在 completedIds", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture);
    const before = await vaultState(fixture.vault);
    const result = await cliJson(fixture, finishArgs(fixture), { env });
    assert.equal(result.record, RECORD);
    const recordsDir = join(fixture.vault, "wiki", "courses", "epp", "records");
    assert.ok(completedIds(await readFile(fixture.page, "utf8"), { recordsDir }).has("D10"));

    const out = await cliJson(fixture, unfinishArgs(fixture), { env });
    assert.equal(out.ok, true);
    assert.equal(out.slug, "epp");
    assert.equal(out.record, RECORD);
    assert.deepEqual(out.restored, ["wiki/courses/epp.md"]);
    assert.deepEqual(out.removed, []);
    assert.deepEqual(out.keptCards, []);
    assert.equal(out.jj, "ok");
    assert.equal(out.board, "ok");
    assert.deepEqual(await vaultState(fixture.vault), before);
    assert.equal(completedIds(await readFile(fixture.page, "utf8"), { recordsDir }).has("D10"), false);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("unfinish：finish + 补写 → 一次退干净，removed 列出新建的页", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture);
    const before = await vaultState(fixture.vault);
    await cliJson(fixture, finishArgs(fixture), { env });
    const conceptA = "wiki/knowledge/concepts/discrete-math/真值表.md";
    const conceptB = "wiki/knowledge/concepts/discrete-math/逻辑等价.md";
    const raw = "wiki/courses/epp/lectures/raw/2026-12-29.md";
    const subjectRel = "wiki/subjects/discrete-math.md";
    await stageAndCommit(
      fixture,
      env,
      "epp",
      async (staging) => {
        await editCoursePage(staging, "epp", (text) => replaceRecord(text, RECORD, supplementBlock("讲完了")));
        for (const [rel, title] of [
          [conceptA, "真值表"],
          [conceptB, "逻辑等价"],
        ]) {
          const abs = join(staging, rel);
          await mkdir(dirname(abs), { recursive: true });
          await writeFile(abs, CONCEPT_TEXT(title));
        }
        const rawAbs = join(staging, raw);
        await mkdir(dirname(rawAbs), { recursive: true });
        await writeFile(rawAbs, "# 讲课原文\n\n§5.1。\n");
        await writeFile(join(staging, "wiki", "log.md"), `${LOG}- wiki：补写两个概念页\n`);
        await writeFile(join(staging, "wiki", "index.md"), `${INDEX}- [[knowledge/concepts/discrete-math/真值表|真值表]]\n`);
        const subjectFile = join(staging, subjectRel);
        const subjectText = await readFile(subjectFile, "utf8");
        await writeFile(subjectFile, subjectText.replace("- 旧的一句话。", "- 到现在学了命题逻辑。"));
      },
      [subjectRel],
    );
    const out = await cliJson(fixture, unfinishArgs(fixture), { env });
    assert.deepEqual(out.restored, ["wiki/courses/epp.md", "wiki/index.md", "wiki/log.md", subjectRel]);
    assert.deepEqual(out.removed, [conceptA, conceptB, raw].sort());
    assert.deepEqual(out.keptCards, []);
    assert.deepEqual(await vaultState(fixture.vault), before);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("unfinish：finish + 两笔收课改同一条 → 一次退干净", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture);
    const before = await vaultState(fixture.vault);
    await cliJson(fixture, finishArgs(fixture), { env });
    const pageA = "wiki/knowledge/concepts/discrete-math/甲.md";
    const pageB = "wiki/knowledge/concepts/discrete-math/乙.md";
    await stageAndCommit(fixture, env, "epp", async (staging) => {
      await editCoursePage(staging, "epp", (text) => replaceRecord(text, RECORD, supplementBlock("第一次")));
      const abs = join(staging, pageA);
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, CONCEPT_TEXT("甲"));
    });
    await stageAndCommit(fixture, env, "epp", async (staging) => {
      await editCoursePage(staging, "epp", (text) => replaceRecord(text, RECORD, supplementBlock("第二次")));
      const abs = join(staging, pageB);
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, CONCEPT_TEXT("乙"));
    });
    const out = await cliJson(fixture, unfinishArgs(fixture), { env });
    assert.deepEqual(out.removed, [pageA, pageB].sort());
    assert.deepEqual(await vaultState(fixture.vault), before);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("unfinish：finish 时把旧记录挪进归档（归档原来有/没有）→ 归档与课程页回到原样", async () => {
  for (const hasArchive of [false, true]) {
    const oldRecords = "### 2026-11-20-01\n\n- 较新的旧记录。\n\n### 2026-11-01-01\n\n- 更早的旧记录。";
    const fixture = await makeVault({ record: oldRecords });
    try {
      const archiveRel = "wiki/courses/epp/records/2026-11.md";
      const archiveText = `# 离散数学（Epp）学习计划 · 2026 年 11 月收课记录\n\n> 由课程页 [[courses/epp]] 归档，原文不改。\n\n### 2026-11-15-01\n\n- 原有归档。\n`;
      if (hasArchive) {
        await writeFile(join(fixture.vault, archiveRel), archiveText);
        await chmod(join(fixture.vault, archiveRel), 0o444);
      }
      const { env } = await initJj(fixture);
      const before = await vaultState(fixture.vault);
      await cliJson(fixture, finishArgs(fixture), { env });
      assert.equal(existsSync(join(fixture.vault, archiveRel)), true);
      const out = await cliJson(fixture, unfinishArgs(fixture), { env });
      if (hasArchive) {
        assert.ok(out.restored.includes(archiveRel));
        assert.equal(out.removed.includes(archiveRel), false);
      } else {
        assert.ok(out.removed.includes(archiveRel));
        assert.equal(out.restored.includes(archiveRel), false);
      }
      assert.deepEqual(await vaultState(fixture.vault), before);
    } finally {
      await cleanup(fixture);
    }
  }
});

jjTest("unfinish：先有别的课次收课，再 finish D10 → 只退 D10", async () => {
  const rows = [
    { id: "D9", date: "2026-12-28", content: "第 9 课" },
    ...ROWS,
  ];
  const fixture = await makeVault({ rows });
  try {
    const { env } = await initJj(fixture);
    await stageAndCommit(fixture, env, "epp", async (staging) => {
      await editCoursePage(staging, "epp", (text) =>
        text.replace(
          "## Learning Record\n\n",
          "## Learning Record\n\n### 2026-12-28-01（收课：D9 · 讲完了）\n\n完成：D9\n\n- 学到哪：讲完了 · 第 9 课\n- 还差什么：没有\n- 下次从哪开始：讲第 10 课\n\n",
        ),
      );
    });
    const afterD9 = await vaultState(fixture.vault);
    await cliJson(fixture, finishArgs(fixture), { env });
    const out = await cliJson(fixture, unfinishArgs(fixture), { env });
    assert.deepEqual(out.restored, ["wiki/courses/epp.md"]);
    assert.deepEqual(await vaultState(fixture.vault), afterD9);
    const text = await readFile(fixture.page, "utf8");
    const recordsDir = join(fixture.vault, "wiki", "courses", "epp", "records");
    const done = completedIds(text, { recordsDir });
    assert.equal(done.has("D9"), true);
    assert.equal(done.has("D10"), false);
    assert.match(text, /### 2026-12-28-01（收课：D9/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("unfinish：中间有无关提交和没提交的手写改动 → 照样撤销，那些改动还在", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture);
    const before = await vaultState(fixture.vault);
    await cliJson(fixture, finishArgs(fixture), { env });
    const notesRel = "wiki/notes.md";
    const profileRel = "wiki/profile.md";
    await writeFile(join(fixture.vault, notesRel), "# 别的笔记\n");
    jj(["commit", "-m", "别人的提交", "--", `root-file:"${notesRel}"`]);
    await writeFile(join(fixture.vault, profileRel), "# 我的资料\n\n- 手写未提交\n");
    const out = await cliJson(fixture, unfinishArgs(fixture), { env });
    assert.equal(out.jj, "ok");
    assert.deepEqual(await vaultState(fixture.vault), {
      ...before,
      [notesRel]: fileEntry("# 别的笔记\n"),
      [profileRel]: fileEntry("# 我的资料\n\n- 手写未提交\n"),
    });
    assert.match(jj(["log", "--no-graph", "-T", 'description.first_line() ++ "\\n"']), /^别人的提交$/m);
    assert.match(jj(["st"]), /wiki\/profile\.md/);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("unfinish：之后别门课收课改了 log.md → 拒绝，库逐字节不变，报错有文件名", async () => {
  const fixture = await makeVault();
  try {
    const algoPage = join(fixture.vault, "wiki", "courses", "algo.md");
    await writeFile(algoPage, coursePage({ title: "算法学习计划", subject: "algorithms" }));
    await chmod(algoPage, 0o444);
    const { env } = await initJj(fixture);
    await cliJson(fixture, finishArgs(fixture), { env });
    await stageAndCommit(fixture, env, "epp", async (staging) => {
      await editCoursePage(staging, "epp", (text) => replaceRecord(text, RECORD, supplementBlock("讲完了")));
      await writeFile(join(staging, "wiki", "log.md"), `${LOG}- wiki：离散补写\n`);
    });
    await stageAndCommit(fixture, env, "algo", async (staging) => {
      await writeFile(join(staging, "wiki", "log.md"), `${LOG}- wiki：离散补写\n- wiki：算法收课\n`);
    });
    const before = await vaultState(fixture.vault);
    const failed = await cli(fixture, unfinishArgs(fixture), { expectFail: true, env });
    assert.match(
      failed.stderr,
      /「学完了」之后，wiki\/log\.md 又被别处改过，撤销会盖掉那次改动，所以没有动/,
    );
    assert.deepEqual(await vaultState(fixture.vault), before);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("unfinish：之后手工改了补写新建的知识点页 → 拒绝，库逐字节不变，报错有文件名", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture);
    await cliJson(fixture, finishArgs(fixture), { env });
    const conceptRel = "wiki/knowledge/concepts/discrete-math/真值表.md";
    await stageAndCommit(fixture, env, "epp", async (staging) => {
      await editCoursePage(staging, "epp", (text) => replaceRecord(text, RECORD, supplementBlock("讲完了")));
      const abs = join(staging, conceptRel);
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, CONCEPT_TEXT("真值表"));
    });
    await writeFile(join(fixture.vault, conceptRel), CONCEPT_TEXT("真值表").replace("定义。", "手改过。"));
    const before = await vaultState(fixture.vault);
    const failed = await cli(fixture, unfinishArgs(fixture), { expectFail: true, env });
    assert.match(failed.stderr, /「学完了」之后/);
    assert.ok(failed.stderr.includes(conceptRel));
    assert.match(failed.stderr, /撤销会盖掉那次改动，所以没有动/);
    assert.deepEqual(await vaultState(fixture.vault), before);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("unfinish：连撤两次 → 第二次报可能已经撤销过，库不变", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture);
    const before = await vaultState(fixture.vault);
    await cliJson(fixture, finishArgs(fixture), { env });
    const first = await cliJson(fixture, unfinishArgs(fixture), { env });
    assert.equal(first.ok, true);
    const afterFirst = await vaultState(fixture.vault);
    assert.deepEqual(afterFirst, before);
    const failed = await cli(fixture, unfinishArgs(fixture), { expectFail: true, env });
    assert.match(failed.stderr, /这条记录不在了，可能已经撤销过/);
    assert.deepEqual(await vaultState(fixture.vault), afterFirst);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("unfinish：撤销后再 finish 同一节 → 成功；再撤销 → 又回到原样", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture);
    const before = await vaultState(fixture.vault);
    await cliJson(fixture, finishArgs(fixture), { env });
    await cliJson(fixture, unfinishArgs(fixture), { env });
    assert.deepEqual(await vaultState(fixture.vault), before);
    const again = await cliJson(fixture, finishArgs(fixture), { env });
    assert.equal(again.ok, true);
    assert.equal(again.record, RECORD);
    const recordsDir = join(fixture.vault, "wiki", "courses", "epp", "records");
    assert.ok(completedIds(await readFile(fixture.page, "utf8"), { recordsDir }).has("D10"));
    const out = await cliJson(fixture, unfinishArgs(fixture), { env });
    assert.equal(out.ok, true);
    assert.deepEqual(await vaultState(fixture.vault), before);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("unfinish：记录是旧的 end 写的 → 拒绝，库不变", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture);
    await cliJson(
      fixture,
      ["end", fixture.vault, "epp", "--workspace", fixture.ws, "--today", DAY, "--time", "21:30", "--lesson", "D10"],
      { env },
    );
    const before = await vaultState(fixture.vault);
    const failed = await cli(fixture, unfinishArgs(fixture), { expectFail: true, env });
    assert.match(failed.stderr, /这条不是点「学完了」写的，用「撤销下课」/);
    assert.deepEqual(await vaultState(fixture.vault), before);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("unfinish：slug 前缀相同的另一门课（epp-advanced）不会被认错", async () => {
  const fixture = await makeVault();
  try {
    const advancedRel = "wiki/courses/epp-advanced.md";
    const advancedPage = join(fixture.vault, advancedRel);
    await writeFile(advancedPage, coursePage({ title: "离散数学（进阶）" }));
    await chmod(advancedPage, 0o444);
    const { env } = await initJj(fixture);
    const before = await vaultState(fixture.vault);
    await cliJson(fixture, finishArgs(fixture, "epp"), { env });
    await cliJson(fixture, finishArgs(fixture, "epp-advanced"), { env });
    const advancedAfter = await readFile(advancedPage, "utf8");
    const out = await cliJson(fixture, unfinishArgs(fixture), { env });
    assert.deepEqual(out.restored, ["wiki/courses/epp.md"]);
    assert.deepEqual(await vaultState(fixture.vault), {
      ...before,
      [advancedRel]: fileEntry(advancedAfter, 0o444),
    });
    const advancedRecords = join(fixture.vault, "wiki", "courses", "epp-advanced", "records");
    assert.equal(completedIds(advancedAfter, { recordsDir: advancedRecords }).has("D10"), true);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("unfinish：补写新建的 flashcards 页留着，列在 keptCards", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture);
    const before = await vaultState(fixture.vault);
    await cliJson(fixture, finishArgs(fixture), { env });
    const cardRel = "wiki/knowledge/flashcards/discrete-math/card.md";
    await stageAndCommit(fixture, env, "epp", async (staging) => {
      await editCoursePage(staging, "epp", (text) => replaceRecord(text, RECORD, supplementBlock("讲完了")));
      const abs = join(staging, cardRel);
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, CARD_TEXT);
    });
    const out = await cliJson(fixture, unfinishArgs(fixture), { env });
    assert.deepEqual(out.keptCards, [cardRel]);
    assert.equal(out.removed.includes(cardRel), false);
    assert.equal(out.restored.includes(cardRel), false);
    assert.equal(await readFile(join(fixture.vault, cardRel), "utf8"), CARD_TEXT);
    assert.deepEqual(await vaultState(fixture.vault), {
      ...before,
      [cardRel]: fileEntry(CARD_TEXT),
    });
  } finally {
    await cleanup(fixture);
  }
});

jjTest("unfinish：有未提交暂存时照样撤销；那个暂存再提交报 conflict，库不变", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture);
    const before = await vaultState(fixture.vault);
    await cliJson(fixture, finishArgs(fixture), { env });
    const { staging } = await cliJson(
      fixture,
      ["stage", fixture.vault, "epp", "--workspace", fixture.ws],
      { env },
    );
    await editCoursePage(staging, "epp", (text) => replaceRecord(text, RECORD, supplementBlock("后台")));
    const out = await cliJson(fixture, unfinishArgs(fixture), { env });
    assert.equal(out.ok, true);
    assert.deepEqual(await vaultState(fixture.vault), before);
    const afterUndo = await vaultState(fixture.vault);
    const conflicted = await cli(fixture, ["commit", staging], { expectFail: true, env });
    assert.match(conflicted.stderr, /conflict/);
    assert.deepEqual(await vaultState(fixture.vault), afterUndo);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("unfinish：--record 格式不对或记录不在 → 报错，库不变", async () => {
  const fixture = await makeVault();
  try {
    const { env } = await initJj(fixture);
    await cliJson(fixture, finishArgs(fixture), { env });
    const before = await vaultState(fixture.vault);
    const bad = await cli(
      fixture,
      ["unfinish", fixture.vault, "epp", "--workspace", fixture.ws, "--record", "2026-12-29"],
      { expectFail: true, env },
    );
    assert.match(bad.stderr, /--record/);
    const missing = await cli(fixture, unfinishArgs(fixture, "2026-12-28-01"), { expectFail: true, env });
    assert.match(missing.stderr, /这条记录不在了，可能已经撤销过/);
    assert.deepEqual(await vaultState(fixture.vault), before);
  } finally {
    await cleanup(fixture);
  }
});
