#!/usr/bin/env node
import { test, skip } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "reschedule-after-456.mjs");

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
  "| D1 | 2026-12-01（周一） | 第 1 课 | — | — |",
  "| D2 | 2026-12-02（周二） | 第 2 课 | — | — |",
  "<!-- xuegen:schedule:end -->",
].join("\n");

const INDEX = "# 索引\n\n## Courses\n\n- [[courses/dm-a|离散]]\n- [[courses/dm-b|算法]]\n";
const LOG = "# 学习日志\n\n## 2026-12-01\n\n- 读了 §3.3\n";

const HTSP_TOC = [
  "- Ch3 计数 · pp.101–129",
  "",
  "  - §3.3 排列 · pp.101–120",
  "  - §3.4 组合 · pp.121–129",
];

const ALGO_TOC = ["- Ch1 基础 · pp.1–40", "", "  - §1.1 入门 · pp.1–20", "  - §1.2 分析 · pp.21–40"];

const CTM_TOC = [
  "- Ch1 基础 · pp.1–40",
  "",
  "  - §1.1 入门 · pp.1–20",
  "  - §1.2 分析 · pp.21–40",
  "- Ch2 进阶 · pp.41–120",
  "",
  "  - §2.1 甲 · pp.41–50",
  "  - §2.4 丁 · pp.71–90",
  "  - §2.7 庚 · pp.101–120",
];

const DM_A_ROWS = [
  "- [ ] §3.3–3.4 · pp.101–129 · dm-a · 2026-12-01",
  "- [x] §2.1 · pp.21–30 · dm-a · 2026-12-02 · 读于 2026-12-05",
];

const DM_B_ROWS = [
  "- [ ] §9.9 · pp.201–205 · dm-b · 2026-12-03",
  "- [x] §1.2 · pp.21–40 · dm-b · 2026-12-04 · 读于 2026-12-06",
];

function coursePage({ title, book, rows }) {
  return [
    "<!-- xuegen:course-state -->",
    "",
    `# ${title}`,
    "",
    "## Key Facts",
    "",
    "- 当前周：W1 · 第 3 章",
    "",
    "## This Week",
    "",
    "W1 · 第 3 章",
    "",
    "- [ ] 讲 §3.3",
    "",
    "## Today",
    "",
    "日期：2026-12-01",
    "",
    "- [ ] 讲 §3.3",
    "",
    "## Next Session",
    "",
    "§3.4。",
    "",
    "## 课后读",
    "",
    ...rows,
    "",
    "## 计划表（参考）",
    "",
    SCHEDULE,
    "",
    "## Learning Record",
    "",
    "### 2026-12-01-01",
    "",
    "- 讲了 §3.3。",
    "",
    "## Relationships",
    "",
    "- [[subjects/demo|演示]]",
    "",
    `- [[shelf/${book}|书]]`,
    "",
  ].join("\n");
}

function bookPage({ title, toc }) {
  return [
    "---",
    "kind: book",
    "status: reading",
    `title: "${title}"`,
    "---",
    "",
    `# ${title}`,
    "",
    "## 目录",
    "",
    ...toc,
    "",
    "## 课后读",
    "",
    "## 摘录",
    "",
    "## 读书记录",
    "",
  ].join("\n");
}

async function makeVault() {
  const root = await mkdtemp(join(tmpdir(), "reschedule-after-456-"));
  const vault = join(root, "vault");
  const ws = join(root, "ws");
  await mkdir(join(vault, "wiki", "courses"), { recursive: true });
  await mkdir(join(vault, "wiki", "shelf"), { recursive: true });
  await mkdir(ws, { recursive: true });
  const page = (slug) => join(vault, "wiki", "courses", `${slug}.md`);
  await writeFile(page("dm-a"), coursePage({ title: "离散数学", book: "how-to-solve-it", rows: DM_A_ROWS }));
  await writeFile(page("dm-b"), coursePage({ title: "算法", book: "algorithms-4e", rows: DM_B_ROWS }));
  await writeFile(
    join(vault, "wiki", "shelf", "how-to-solve-it.md"),
    bookPage({ title: "How to Solve It", toc: HTSP_TOC }),
  );
  await writeFile(
    join(vault, "wiki", "shelf", "algorithms-4e.md"),
    bookPage({ title: "Algorithms", toc: ALGO_TOC }),
  );
  await writeFile(join(vault, "wiki", "index.md"), INDEX);
  await writeFile(join(vault, "wiki", "log.md"), LOG);
  return { root, vault, ws, page };
}

async function rewriteCourse(fixture, slug, { book, rows, toc }) {
  await writeFile(fixture.page(slug), coursePage({ title: slug, book, rows }));
  await writeFile(join(fixture.vault, "wiki", "shelf", `${book}.md`), bookPage({ title: book, toc }));
}

async function cleanup(fixture) {
  try {
    execFileSync("chmod", ["-R", "u+rwX", fixture.root]);
  } catch {}
  await rm(fixture.root, { recursive: true, force: true });
}

async function initJj(vault, root) {
  const config = join(root, "jj-config.toml");
  await writeFile(config, 'user.name = "重排测试"\nuser.email = "test@example.com"\n');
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

function afterRows(text) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.trim() === "## 课后读");
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^##\s/.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).filter((line) => line.trim() !== "");
}

function pendingStagings(ws) {
  const dir = join(ws, ".close");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => !existsSync(join(dir, name, "committed")))
    .sort();
}

function localDate() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

test("--dry-run：按原日期排序、§3.3–3.4 拆两天、目录缺的页码不变、库里一个字节都不变", async () => {
  const fixture = await makeVault();
  try {
    const before = await snapshot(fixture.vault);
    const out = await cliJson([fixture.vault, "--workspace", fixture.ws, "--today", "2026-12-10", "--dry-run"]);
    assert.deepEqual(out.rows, [
      {
        course: "dm-a",
        from: { label: "§3.3–3.4", pages: "101–129", date: "2026-12-01" },
        to: [
          { label: "§3.3", pages: "101–120", date: "2026-12-11" },
          { label: "§3.4", pages: "121–129", date: "2026-12-12" },
        ],
      },
      {
        course: "dm-b",
        from: { label: "§9.9", pages: "201–205", date: "2026-12-03" },
        to: [{ label: "§9.9", pages: "201–205", date: "2026-12-13" }],
      },
    ]);
    assert.deepEqual(await snapshot(fixture.vault), before, "dry-run 不写库");
    assert.ok(!existsSync(join(fixture.ws, ".close")), "dry-run 不建暂存目录");
  } finally {
    await cleanup(fixture);
  }
});

test("--dry-run 文字输出：拆成几份就几行，每行写清原标签页码日期和新标签页码日期", async () => {
  const fixture = await makeVault();
  try {
    const { stdout } = await cli([
      fixture.vault,
      "--workspace",
      fixture.ws,
      "--today",
      "2026-12-10",
      "--dry-run",
    ]);
    assert.deepEqual(stdout.trim().split("\n"), [
      "dm-a §3.3–3.4 pp.101–129 2026-12-01 → §3.3 pp.101–120 2026-12-11",
      "dm-a §3.3–3.4 pp.101–129 2026-12-01 → §3.4 pp.121–129 2026-12-12",
      "dm-b §9.9 pp.201–205 2026-12-03 → §9.9 pp.201–205 2026-12-13",
    ]);
  } finally {
    await cleanup(fixture);
  }
});

test("正式跑：整节拆两天、目录缺的页码不变、已勾行原样、两门课一天一份、课程页重新上锁、不留暂存", async () => {
  const fixture = await makeVault();
  try {
    const before = await snapshot(fixture.vault);
    await cliJson([fixture.vault, "--workspace", fixture.ws, "--today", "2026-12-10"]);

    const a = await readFile(fixture.page("dm-a"), "utf8");
    assert.deepEqual(afterRows(a), [
      "- [x] §2.1 · pp.21–30 · dm-a · 2026-12-02 · 读于 2026-12-05",
      "- [ ] §3.3 · pp.101–120 · dm-a · 2026-12-11",
      "- [ ] §3.4 · pp.121–129 · dm-a · 2026-12-12",
    ]);
    const b = await readFile(fixture.page("dm-b"), "utf8");
    assert.deepEqual(afterRows(b), [
      "- [x] §1.2 · pp.21–40 · dm-b · 2026-12-04 · 读于 2026-12-06",
      "- [ ] §9.9 · pp.201–205 · dm-b · 2026-12-13",
    ]);

    assert.equal((await stat(fixture.page("dm-a"))).mode & 0o777, 0o444);
    assert.equal((await stat(fixture.page("dm-b"))).mode & 0o777, 0o444);
    assert.deepEqual(pendingStagings(fixture.ws), [], "没有未提交的暂存");

    const after = await snapshot(fixture.vault);
    for (const rel of [
      "wiki/shelf/how-to-solve-it.md",
      "wiki/shelf/algorithms-4e.md",
      "wiki/index.md",
      "wiki/log.md",
    ]) {
      assert.equal(after[rel], before[rel], `${rel} 不动`);
    }
  } finally {
    await cleanup(fixture);
  }
});

test("同一门课排过的节不再排：后面的旧行只排没排过的节", async () => {
  const fixture = await makeVault();
  try {
    await rewriteCourse(fixture, "dm-a", {
      book: "how-to-solve-it",
      toc: CTM_TOC,
      rows: [
        "- [ ] §1.1–1.2 · pp.1–40 · dm-a · 2026-12-01",
        "- [ ] §1.2–2.4 · pp.21–90 · dm-a · 2026-12-02",
      ],
    });
    const out = await cliJson([fixture.vault, "--workspace", fixture.ws, "--today", "2026-12-10", "--dry-run"]);
    assert.deepEqual(
      out.rows.filter((row) => row.course === "dm-a"),
      [
        {
          course: "dm-a",
          from: { label: "§1.1–1.2", pages: "1–40", date: "2026-12-01" },
          to: [
            { label: "§1.1", pages: "1–20", date: "2026-12-11" },
            { label: "§1.2", pages: "21–40", date: "2026-12-12" },
          ],
        },
        {
          course: "dm-a",
          from: { label: "§1.2–2.4", pages: "21–90", date: "2026-12-02" },
          to: [
            { label: "§2.1", pages: "41–50", date: "2026-12-13" },
            { label: "§2.4", pages: "71–90", date: "2026-12-14" },
          ],
        },
      ],
    );
  } finally {
    await cleanup(fixture);
  }
});

test("完全被包含的旧行：不生成新行，dry-run 写（已含在前面，删掉），正式跑删掉旧行", async () => {
  const fixture = await makeVault();
  try {
    await rewriteCourse(fixture, "dm-a", {
      book: "how-to-solve-it",
      toc: CTM_TOC,
      rows: [
        "- [ ] Ch1–Ch2 · pp.1–120 · dm-a · 2026-12-01",
        "- [x] §2.1 · pp.21–30 · dm-a · 2026-12-02 · 读于 2026-12-05",
        "- [ ] §2.4、§2.7 · pp.71–120 · dm-a · 2026-12-03",
      ],
    });
    const args = [fixture.vault, "--workspace", fixture.ws, "--today", "2026-12-10"];
    const out = await cliJson([...args, "--dry-run"]);
    const dmA = out.rows.filter((row) => row.course === "dm-a");
    assert.equal(dmA.length, 2);
    assert.deepEqual(dmA[1].to, []);
    const { stdout } = await cli([...args, "--dry-run"]);
    assert.ok(
      stdout.includes("dm-a §2.4、§2.7 pp.71–120 2026-12-03 → （已含在前面，删掉）"),
      stdout,
    );
    assert.ok(!stdout.includes("§2.4、§2.7 pp.71–120 2026-12-03 → §2.4"), stdout);

    await cliJson(args);
    assert.deepEqual(afterRows(await readFile(fixture.page("dm-a"), "utf8")), [
      "- [x] §2.1 · pp.21–30 · dm-a · 2026-12-02 · 读于 2026-12-05",
      "- [ ] §1.1 · pp.1–20 · dm-a · 2026-12-11",
      "- [ ] §1.2 · pp.21–40 · dm-a · 2026-12-12",
      "- [ ] §2.1 · pp.41–50 · dm-a · 2026-12-13",
      "- [ ] §2.4 · pp.71–90 · dm-a · 2026-12-14",
      "- [ ] §2.7 · pp.101–120 · dm-a · 2026-12-15",
    ]);
  } finally {
    await cleanup(fixture);
  }
});

test("目录缺这节时原页码按页拆：1–45 → 20/20/5 三份，日期递增", async () => {
  const fixture = await makeVault();
  try {
    await rewriteCourse(fixture, "dm-b", {
      book: "algorithms-4e",
      toc: ALGO_TOC,
      rows: [
        "- [x] §1.2 · pp.21–40 · dm-b · 2026-12-04 · 读于 2026-12-06",
        "- [ ] §9.9 · pp.1–45 · dm-b · 2026-12-03",
      ],
    });
    const args = [fixture.vault, "--workspace", fixture.ws, "--today", "2026-12-10"];
    const out = await cliJson([...args, "--dry-run"]);
    const dmB = out.rows.filter((row) => row.course === "dm-b");
    assert.deepEqual(dmB, [
      {
        course: "dm-b",
        from: { label: "§9.9", pages: "1–45", date: "2026-12-03" },
        to: [
          { label: "§9.9（1/3）", pages: "1–20", date: "2026-12-13" },
          { label: "§9.9（2/3）", pages: "21–40", date: "2026-12-14" },
          { label: "§9.9（3/3）", pages: "41–45", date: "2026-12-15" },
        ],
      },
    ]);

    await cliJson(args);
    assert.deepEqual(afterRows(await readFile(fixture.page("dm-b"), "utf8")), [
      "- [x] §1.2 · pp.21–40 · dm-b · 2026-12-04 · 读于 2026-12-06",
      "- [ ] §9.9（1/3） · pp.1–20 · dm-b · 2026-12-13",
      "- [ ] §9.9（2/3） · pp.21–40 · dm-b · 2026-12-14",
      "- [ ] §9.9（3/3） · pp.41–45 · dm-b · 2026-12-15",
    ]);
  } finally {
    await cleanup(fixture);
  }
});

jjTest("jj：每门课一次提交，描述是「重排课后读 <课> <日期>」", async () => {
  const fixture = await makeVault();
  try {
    const { env, jj } = await initJj(fixture.vault, fixture.root);
    await cliJson([fixture.vault, "--workspace", fixture.ws, "--today", "2026-12-10"], { env });
    const date = localDate();
    assert.equal(
      jj(["log", "-r", "@-", "--no-graph", "-T", "description.first_line()"]),
      `重排课后读 dm-b ${date}`,
    );
    assert.equal(
      jj(["log", "-r", "@--", "--no-graph", "-T", "description.first_line()"]),
      `重排课后读 dm-a ${date}`,
    );
  } finally {
    await cleanup(fixture);
  }
});

test("没有没勾的课后读：输出「没有要重排的」，退出 0，不写文件、不留暂存", async () => {
  const fixture = await makeVault();
  try {
    for (const slug of ["dm-a", "dm-b"]) {
      const text = await readFile(fixture.page(slug), "utf8");
      await writeFile(fixture.page(slug), text.replace(/^- \[ \] .*\n/gm, ""));
    }
    const before = await snapshot(fixture.vault);
    const { stdout } = await cli([fixture.vault, "--workspace", fixture.ws]);
    assert.equal(stdout.trim(), "没有要重排的");
    assert.deepEqual(await snapshot(fixture.vault), before);
    assert.ok(!existsSync(join(fixture.ws, ".close")));
  } finally {
    await cleanup(fixture);
  }
});

test("缺 --workspace、--today 不是日期都报中文错，退出码 1", async () => {
  const fixture = await makeVault();
  try {
    const missing = await cli([fixture.vault], { expectFail: true });
    assert.equal(missing.code, 1);
    assert.match(missing.stderr, /--workspace/);
    const badDate = await cli(
      [fixture.vault, "--workspace", fixture.ws, "--today", "2026-13-01"],
      { expectFail: true },
    );
    assert.equal(badDate.code, 1);
    assert.match(badDate.stderr, /today/);
  } finally {
    await cleanup(fixture);
  }
});
