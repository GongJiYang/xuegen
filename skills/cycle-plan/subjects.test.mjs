// subjects.mjs 的测试：资料行解析、科目页解析、当前周期与主项判断、CLI。全部在临时目录。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { listSubjects, parseDefaultStyle, parseList, parseMaterial, parseSubject, stripLinks } from "./subjects.mjs";

const run = promisify(execFile);
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "subjects.mjs");
const DOMAIN = join(dirname(fileURLToPath(import.meta.url)), "..", "domain", "domain.mjs");

const CYCLE = `---
cycle: C1
start: 2026-11-06
end: 2026-12-24
---

# C1

## Overview
- 主项：离散、范式
- 辅助：（空）；（空）——路线原定数据结构与算法、C 与系统编程

## Weekly Template

| 星期 | 类型 | 课程 |
|---|---|---|
| 周一 | 深度 | [[subjects/discrete-math\\|离散]] |
| 周二 | 深度 | [[subjects/programming-paradigms\\|CTM]] |
| 周三 | 深度 | [[subjects/discrete-math\\|离散]] |
| 周四 | 深度 | [[subjects/programming-paradigms\\|CTM]] |
| 周五 | 整合 | — |
| 周六 | 低强度 | — |
| 周日 | 休息 | — |
`;

const DISCRETE = `---
layer: A 数学与理论基础
route: C1 主项
related: [algorithms]
---

# 离散数学

## Overview
逻辑与证明。

## Materials

### 书籍
- ● 学习中 · 主线 · [[2026-11-05-epp|Epp · Discrete Mathematics]] → [[courses/epp]]
- ◌ 未制定计划 · 预习 · [[2026-11-05-cool-brisk-walk|A Cool Brisk Walk]]

### 在线书籍
- （暂无）

### 公开课
- ✓ 已摄取 · 参考 · [[2026-05-15-MIT-6.1200J-Lec01|MIT 6.1200J 第 1 讲]]（仅第 1 讲）

## Topics
- [[concepts/math/000-谓词集合与证明]] - 谓词

## Courses
- [[courses/epp]] - Epp 主线课程

## Sources
- [[2026-11-05-计算机知识体系]]
`;

const AI = `---
layer: C 计算方法与交互
route: 路线外（专项方向：AI 与数据）
---

# 人工智能与机器学习

## Materials

### 论文
- ○ 已排期 · 主线 · 阅读路线 29 篇（链接在 [[courses/mi]] 的 Sources）→ [[courses/mi]]

## Courses
- [[courses/mi]] - 多义神经元
- [[courses/di]] - DeepInfer
`;

test("stripLinks keeps aliases and last path segments", () => {
  assert.equal(stripLinks("[[a/b/c|别名]] 和 [[x/y]]"), "别名 和 y");
});

test("parseMaterial reads mark, status, role, title and the linked course", () => {
  assert.deepEqual(parseMaterial("- ● 学习中 · 主线 · [[2026-11-05-epp|Epp · Discrete Mathematics]] → [[courses/epp]]", "书籍"), {
    type: "书籍",
    mark: "now",
    status: "学习中",
    role: "主线",
    title: "Epp · Discrete Mathematics",
    course: "epp",
  });
  assert.deepEqual(parseMaterial("- ✓ 已摄取 · 参考 · [[2026-05-15-MIT|MIT 第 1 讲]]（仅第 1 讲）", "公开课"), {
    type: "公开课",
    mark: "done",
    status: "已摄取",
    role: "参考",
    title: "MIT 第 1 讲（仅第 1 讲）",
    course: null,
  });
  assert.equal(parseMaterial("- （暂无）", "书籍"), null);
  assert.equal(parseMaterial("- ● 只有一段", "书籍"), null);
});

test("parseSubject reads frontmatter, materials by type and courses", () => {
  const subject = parseSubject(DISCRETE, "discrete-math");
  assert.equal(subject.title, "离散数学");
  assert.equal(subject.layer, "A 数学与理论基础");
  assert.equal(subject.route, "C1 主项");
  assert.deepEqual(subject.related, ["algorithms"]);
  assert.deepEqual(subject.courses, ["epp"]);
  assert.deepEqual(subject.materials.map((item) => [item.type, item.mark, item.title]), [
    ["书籍", "now", "Epp · Discrete Mathematics"],
    ["书籍", "none", "A Cool Brisk Walk"],
    ["公开课", "done", "MIT 6.1200J 第 1 讲（仅第 1 讲）"],
  ]);
  const ai = parseSubject(AI, "ai-ml");
  assert.deepEqual(ai.courses, ["mi", "di"]);
  assert.equal(ai.materials[0]?.course, "mi");
});

test("parseList reads [a, b] or a, b; a missing related line is []", () => {
  assert.deepEqual(parseList("[algorithms, theory-of-computation]"), ["algorithms", "theory-of-computation"]);
  assert.deepEqual(parseList("algorithms, theory-of-computation"), ["algorithms", "theory-of-computation"]);
  assert.deepEqual(parseList(""), []);
  const two = DISCRETE.replace("related: [algorithms]", "related: [algorithms, theory-of-computation]");
  assert.deepEqual(parseSubject(two, "discrete-math").related, ["algorithms", "theory-of-computation"]);
  assert.deepEqual(parseSubject(AI, "ai-ml").related, []);
});

test("parseDefaultStyle reads 「## 讲解偏好」的 - 默认风格 行", () => {
  const withStyle = `${DISCRETE}\n## 讲解偏好\n- 默认风格：细讲（迁移自课程页「讲解风格」）\n- 例子要短\n`;
  assert.equal(parseDefaultStyle(withStyle), "detailed");
  assert.equal(parseSubject(withStyle, "discrete-math").defaultStyle, "detailed");
  assert.equal(parseDefaultStyle(DISCRETE), null);
  assert.equal(parseSubject(DISCRETE, "discrete-math").defaultStyle, null);
  assert.equal(parseDefaultStyle("## 讲解偏好\n- 例子要短\n"), null);
});

test("listSubjects finds the current cycle, its aux line and the main subjects", async () => {
  const vault = await mkdtemp(join(tmpdir(), "subjects-"));
  try {
    await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
    await mkdir(join(vault, "wiki", "subjects"), { recursive: true });
    await writeFile(join(vault, "wiki", "cycles", "c1.md"), CYCLE);
    await writeFile(join(vault, "wiki", "subjects", "discrete-math.md"), DISCRETE);
    await writeFile(join(vault, "wiki", "subjects", "ai-ml.md"), AI);

    const inside = await listSubjects(vault, "2026-11-13");
    assert.deepEqual(inside.cycle, { cycle: "C1", week: 2, weeks: 7, aux: "（空）；（空）——路线原定数据结构与算法、C 与系统编程" });
    assert.deepEqual(inside.subjects.map((subject) => [subject.slug, subject.main]), [
      ["ai-ml", false],
      ["discrete-math", true],
    ]);

    const outside = await listSubjects(vault, "2027-01-05");
    assert.equal(outside.cycle, null);
    assert.ok(outside.subjects.every((subject) => subject.main === false));

    const cli = JSON.parse((await run("node", [SCRIPT, "list", vault, "--date", "2026-11-06", "--json"])).stdout);
    assert.equal(cli.cycle.week, 1);
    assert.equal(cli.subjects.length, 2);
    const text = (await run("node", [SCRIPT, "list", vault, "--date", "2026-11-06"])).stdout;
    assert.match(text, /^C1 · 第 1 \/ 7 周/);
    const noDate = JSON.parse((await run("node", [SCRIPT, "list", vault, "--json"])).stdout);
    assert.equal(noDate.subjects.length, 2);
    await assert.rejects(run("node", [SCRIPT, "list", vault, "--date", "11-06"]), (error) => /YYYY-MM-DD/.test(error.stderr));
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("a vault without subjects or cycles gives an empty list", async () => {
  const vault = await mkdtemp(join(tmpdir(), "subjects-empty-"));
  try {
    assert.deepEqual(await listSubjects(vault, "2026-11-06"), { date: "2026-11-06", cycle: null, subjects: [] });
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});


async function createCli(vault, title, extra = [], env = process.env) {
  const { stdout } = await run("node", [SCRIPT, "create", vault, "--title", title, ...extra, "--json"], { env });
  return JSON.parse(stdout);
}

async function createFail(vault, title, extra = []) {
  let failure = null;
  try {
    await run("node", [SCRIPT, "create", vault, "--title", title, ...extra, "--json"]);
  } catch (error) {
    failure = error;
  }
  assert.ok(failure, `expected create to fail for ${JSON.stringify(title)}`);
  return failure;
}

test("create：空库建中文、英文、中英混写科目，页面、id、索引都对，domain 也读得出", async () => {
  const vault = await mkdtemp(join(tmpdir(), "subjects-create-"));
  try {
    await mkdir(join(vault, "wiki"), { recursive: true });
    await writeFile(join(vault, "wiki", "index.md"), "# 索引\n\n## 科目\n\n- [[subjects/old]] - 旧科目\n\n## 其他\n\n- [[x]] - X\n");
    const zh = await createCli(vault, "  操作系统  ", ["--today", "2026-12-30"]);
    assert.deepEqual(zh, { ok: true, id: "subject-20261230-1", title: "操作系统", created: true, jj: "skipped" });
    const page = await readFile(join(vault, "wiki", "subjects", "subject-20261230-1.md"), "utf8");
    assert.equal(page, "---\nroute: 路线外\nrelated: []\n---\n\n# 操作系统\n\n## Materials\n\n## Courses\n");
    assert.doesNotMatch(page, /^layer:/m);
    const parsed = parseSubject(page, zh.id);
    assert.equal(parsed.title, "操作系统");
    assert.equal(parsed.route, "路线外");
    assert.deepEqual(parsed.related, []);
    const index = await readFile(join(vault, "wiki", "index.md"), "utf8");
    assert.match(index, /- \[\[subjects\/old\]\] - 旧科目\n- \[\[subjects\/subject-20261230-1\]\] - 操作系统\n\n## 其他/);

    const en = await createCli(vault, "Operating Systems", ["--today", "2026-12-30"]);
    assert.equal(en.id, "operating-systems");
    assert.equal(en.title, "Operating Systems");
    assert.equal(en.created, true);
    const mixed = await createCli(vault, "操作系统 Linux", ["--today", "2026-12-30"]);
    assert.equal(mixed.id, "subject-20261230-2");
    const normalized = await createCli(vault, "  Line\n\tBreak  ", ["--today", "2026-12-30"]);
    assert.equal(normalized.title, "Line Break");
    assert.equal(normalized.id, "line-break");

    const list = JSON.parse((await run("node", [SCRIPT, "list", vault, "--date", "2026-12-30", "--json"])).stdout);
    assert.deepEqual(list.subjects.map((s) => s.slug).sort(), [
      "line-break",
      "operating-systems",
      "subject-20261230-1",
      "subject-20261230-2",
    ]);
    const domainSubjects = JSON.parse((await run("node", [DOMAIN, "subjects", vault, "--json"])).stdout);
    assert.ok(domainSubjects.some((row) => row.id === en.id && row.title === "Operating Systems"));
    const outline = JSON.parse((await run("node", [DOMAIN, "outline", vault, en.id, "--today", "2026-12-30", "--json"])).stdout);
    assert.equal(outline.subject.title, "Operating Systems");
    const structure = JSON.parse((await run("node", [DOMAIN, "structure", vault, en.id, "--today", "2026-12-30", "--json"])).stdout);
    assert.equal(structure.subject.title, "Operating Systems");
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("create：同名科目返回 created:false，不写任何文件；去空白、不分大小写", async () => {
  const vault = await mkdtemp(join(tmpdir(), "subjects-dup-"));
  try {
    await mkdir(join(vault, "wiki"), { recursive: true });
    await writeFile(join(vault, "wiki", "index.md"), "# 索引\n\n## 科目\n");
    const first = await createCli(vault, "Operating Systems", ["--today", "2026-12-30"]);
    const page = join(vault, "wiki", "subjects", `${first.id}.md`);
    const before = await readFile(page, "utf8");
    const indexBefore = await readFile(join(vault, "wiki", "index.md"), "utf8");
    const again = await createCli(vault, "  operating   SYSTEMS  ", ["--today", "2026-12-31"]);
    assert.deepEqual(again, { ok: true, id: first.id, title: "Operating Systems", created: false });
    assert.equal(await readFile(page, "utf8"), before);
    assert.equal(await readFile(join(vault, "wiki", "index.md"), "utf8"), indexBefore);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("create：id 撞名往后加数字，英文加 -2，中文 fallback 递增", async () => {
  const vault = await mkdtemp(join(tmpdir(), "subjects-collide-"));
  try {
    const a = await createCli(vault, "Operating Systems", ["--today", "2026-12-30"]);
    assert.equal(a.id, "operating-systems");
    const b = await createCli(vault, "operating-systems", ["--today", "2026-12-30"]);
    assert.equal(b.id, "operating-systems-2");
    const c = await createCli(vault, "计算机系统", ["--today", "2026-12-30"]);
    assert.equal(c.id, "subject-20261230-1");
    const d = await createCli(vault, "操作系统", ["--today", "2026-12-30"]);
    assert.equal(d.id, "subject-20261230-2");
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("create：没有 index.md 或没有「## 科目」照样建成，不登记", async () => {
  const noIndex = await mkdtemp(join(tmpdir(), "subjects-noindex-"));
  try {
    const out = await createCli(noIndex, "操作系统", ["--today", "2026-12-30"]);
    assert.equal(out.created, true);
    assert.equal(existsSync(join(noIndex, "wiki", "subjects", `${out.id}.md`)), true);
    assert.equal(existsSync(join(noIndex, "wiki", "index.md")), false);
  } finally {
    await rm(noIndex, { recursive: true, force: true });
  }
  const noHeading = await mkdtemp(join(tmpdir(), "subjects-noheading-"));
  try {
    await mkdir(join(noHeading, "wiki"), { recursive: true });
    const before = "# 索引\n\n- [[x]] - X\n";
    await writeFile(join(noHeading, "wiki", "index.md"), before);
    const out = await createCli(noHeading, "操作系统", ["--today", "2026-12-30"]);
    assert.equal(out.created, true);
    assert.equal(await readFile(join(noHeading, "wiki", "index.md"), "utf8"), before);
  } finally {
    await rm(noHeading, { recursive: true, force: true });
  }
});

test("create：「## 科目」下面还是空的，登记后和下一个标题之间留一行空行", async () => {
  const vault = await mkdtemp(join(tmpdir(), "subjects-gap-"));
  try {
    await mkdir(join(vault, "wiki"), { recursive: true });
    await writeFile(join(vault, "wiki", "index.md"), "# 目录\n\n## 科目\n\n## 课程\n");
    const out = await createCli(vault, "操作系统", ["--today", "2026-12-30"]);
    const text = await readFile(join(vault, "wiki", "index.md"), "utf8");
    assert.equal(text, `# 目录\n\n## 科目\n\n- [[subjects/${out.id}]] - 操作系统\n\n## 课程\n`);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("create：空名、超长名、坏字符报错且不写文件", async () => {
  const vault = await mkdtemp(join(tmpdir(), "subjects-bad-"));
  try {
    await mkdir(join(vault, "wiki"), { recursive: true });
    const indexText = "# 索引\n\n## 科目\n";
    await writeFile(join(vault, "wiki", "index.md"), indexText);
    const empty = await createFail(vault, "   \n ");
    assert.match(empty.stderr, /不能为空/);
    const long = await createFail(vault, "长".repeat(61));
    assert.match(long.stderr, /60/);
    for (const bad of ["C[[1]]", "A|B", "C[1]", "C]1"]) {
      const failure = await createFail(vault, bad);
      assert.match(failure.stderr, /科目名里不能有 \[、\] 或 \|/);
    }
    assert.equal(existsSync(join(vault, "wiki", "subjects")), false);
    assert.equal(await readFile(join(vault, "wiki", "index.md"), "utf8"), indexText);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("create：目录或目标是链接、指向库外时拒绝写入", async () => {
  const outside = await mkdtemp(join(tmpdir(), "subjects-outside-"));
  const vault = await mkdtemp(join(tmpdir(), "subjects-link-"));
  try {
    await mkdir(join(vault, "wiki"), { recursive: true });
    await symlink(outside, join(vault, "wiki", "subjects"));
    const dirFail = await createFail(vault, "操作系统", ["--today", "2026-12-30"]);
    assert.match(dirFail.stderr, /链接/);
    assert.equal(existsSync(join(outside, "subject-20261230-1.md")), false);
    await rm(join(vault, "wiki", "subjects"));

    const outsideIndex = join(outside, "index.md");
    await writeFile(outsideIndex, "# 外部索引\n");
    await symlink(outsideIndex, join(vault, "wiki", "index.md"));
    const indexFail = await createFail(vault, "操作系统", ["--today", "2026-12-30"]);
    assert.match(indexFail.stderr, /链接/);
    assert.equal(existsSync(join(vault, "wiki", "subjects", "subject-20261230-1.md")), false);
    assert.equal(await readFile(outsideIndex, "utf8"), "# 外部索引\n");
  } finally {
    await rm(outside, { recursive: true, force: true });
    await rm(vault, { recursive: true, force: true });
  }
});

const hasJj = await run("which", ["jj"]).then(() => true).catch(() => false);

test("create：jj 仓库里提交新建科目，只提交本次文件；不是 jj 仓库跳过", { skip: !hasJj }, async () => {
  const vault = await mkdtemp(join(tmpdir(), "subjects-jj-"));
  const conf = await mkdtemp(join(tmpdir(), "subjects-jj-conf-"));
  try {
    await mkdir(join(vault, "wiki"), { recursive: true });
    await writeFile(join(vault, "wiki", "index.md"), "# 索引\n\n## 科目\n");
    await writeFile(join(vault, "wiki", "log.md"), "# 日志\n");
    const config = join(conf, "config.toml");
    await writeFile(config, 'user.name = "Test"\nuser.email = "test@example.com"\n');
    const env = { ...process.env, JJ_CONFIG: config };
    await run("jj", ["git", "init"], { cwd: vault, env });
    const out = await createCli(vault, "操作系统", ["--today", "2026-12-30"], env);
    assert.equal(out.jj, "ok");
    const log = (await run("jj", ["log", "--no-graph", "-T", 'description.first_line() ++ "\\n"'], { cwd: vault, env })).stdout;
    assert.match(log, /新建科目 操作系统/);
  } finally {
    await rm(conf, { recursive: true, force: true });
    await rm(vault, { recursive: true, force: true });
  }
});

test("create：# 和引号都允许，页面、索引和 domain 读回来一字不差；--title 后以 - 开头的名字当值", async () => {
  const vault = await mkdtemp(join(tmpdir(), "subjects-quotes-"));
  try {
    await mkdir(join(vault, "wiki"), { recursive: true });
    await writeFile(join(vault, "wiki", "index.md"), "# 索引\n\n## 科目\n");
    const names = ["C#", "C++", "O'Reilly", '"新"概念', "--help"];
    const ids = [];
    for (const name of names) {
      const out = await createCli(vault, name, ["--today", "2026-12-30"]);
      assert.equal(out.created, true);
      assert.equal(out.title, name);
      ids.push(out.id);
      const page = await readFile(join(vault, "wiki", "subjects", `${out.id}.md`), "utf8");
      assert.equal(page.split("\n")[5], `# ${name}`);
      assert.equal(parseSubject(page, out.id).title, name);
    }
    assert.deepEqual(ids, [
      "subject-20261230-1",
      "subject-20261230-2",
      "subject-20261230-3",
      "subject-20261230-4",
      "subject-20261230-5",
    ]);
    const index = await readFile(join(vault, "wiki", "index.md"), "utf8");
    for (const [index0, name] of names.entries()) {
      assert.ok(index.includes(`- [[subjects/${ids[index0]}]] - ${name}\n`));
    }
    const rows = JSON.parse((await run("node", [DOMAIN, "subjects", vault, "--json"])).stdout);
    for (const name of names) {
      assert.ok(rows.some((row) => row.title === name), `domain subjects missing ${name}`);
    }
    for (const [index0, name] of names.entries()) {
      const outline = JSON.parse(
        (await run("node", [DOMAIN, "outline", vault, ids[index0], "--today", "2026-12-30", "--json"])).stdout,
      );
      assert.equal(outline.subject.title, name);
    }
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("parseSubject / listSubjects 读 frontmatter 的 former", async () => {
  const page = DISCRETE.replace("related: [algorithms]", "related: [algorithms]\nformer: [离散, 离散数学]");
  assert.deepEqual(parseSubject(page, "discrete-math").former, ["离散", "离散数学"]);
  assert.deepEqual(parseSubject(DISCRETE, "discrete-math").former, []);
  const vault = await mkdtemp(join(tmpdir(), "subjects-former-"));
  try {
    await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
    await mkdir(join(vault, "wiki", "subjects"), { recursive: true });
    await writeFile(join(vault, "wiki", "cycles", "c1.md"), CYCLE);
    await writeFile(join(vault, "wiki", "subjects", "discrete-math.md"), page);
    const list = await listSubjects(vault, "2026-11-13");
    assert.deepEqual(list.subjects.find((subject) => subject.slug === "discrete-math")?.former, ["离散", "离散数学"]);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});
