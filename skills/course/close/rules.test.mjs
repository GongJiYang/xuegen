#!/usr/bin/env node
// close/rules.mjs 的测试：只测纯函数（不起子进程、不建 jj 库）。
// 用例与夹具从 course-close.test.mjs 原样剪切/复制，断言一字未改。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  addedCompletedIds,
  addedDoneLines,
  bookOf,
  checkAfterReadSection,
  checkAppendOnly,
  checkConceptPage,
  checkCourseAfterReads,
  checkCoursePage,
  checkNoDeletedLines,
  checkNoNewAfterReadLines,
  checkOutlineLine,
  checkSelfReport,
  checkSubjectPreference,
  coursePageLineCount,
  isOwned,
  isSafeRelPath,
  ownedPrefixes,
  planCheck,
  stagingName,
  subjectOf,
} from "./rules.mjs";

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

/** 一份合法课程页。record 为额外的 Learning Record 段落、subject 为 Relationships 行。 */
function coursePage({ record = "", subject = "- [[subjects/discrete-math|离散数学]]", tail = "" } = {}) {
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
    "[[reading/epp|Epp]] §1.2。",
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

// ══ 纯函数 ══

test("stagingName：本地时间，月日时分秒都补零", () => {
  assert.equal(stagingName("epp", new Date(2026, 0, 2, 3, 4, 5)), "epp-20260102-030405");
  assert.equal(stagingName("discrete-math-epp", new Date(2026, 10, 9, 23, 59, 59)), "discrete-math-epp-20261109-235959");
  assert.equal(stagingName("a", new Date(2026, 11, 31, 0, 0, 0)), "a-20261231-000000");
});

test("subjectOf：只取 Relationships 节里第一个 [[subjects/<s>]]", () => {
  assert.equal(subjectOf(coursePage()), "discrete-math");
  assert.equal(
    subjectOf(
      coursePage({ subject: "- 次要\n- [[subjects/linear-algebra|线代]]\n- [[subjects/other|x]]" }),
    ),
    "linear-algebra",
  );
  // 别的节里出现 subjects 链接不算。
  assert.equal(subjectOf(coursePage({ subject: "- 无" }).replace("## Today", "## Today\n\n- [[subjects/x]]")), null);
  assert.equal(subjectOf("# 没有 Relationships 的页面\n"), null);
  assert.equal(subjectOf("## Relationships\n\n- [[courses/epp]]\n"), null);
});

test("subjectOf：合成库课程页 Relationships 能读出科目，收课才不报 owner", () => {
  const courseText = (slug) =>
    readFileSync(new URL(`../../../apps/desktop/e2e/fixture/vault/wiki/courses/${slug}.md`, import.meta.url), "utf8");
  assert.equal(subjectOf(courseText("discrete-math-epp")), "discrete-math");
  assert.equal(subjectOf(courseText("programming-paradigms")), "programming-paradigms");
});

test("ownedPrefixes：无科目时不放概念/卡片目录，有科目时放本科目的概念/卡片目录", () => {
  const bare = ownedPrefixes("epp", null);
  assert.deepEqual(bare, [
    "wiki/courses/epp.md",
    "wiki/courses/epp/",
    "wiki/index.md",
    "wiki/log.md",
  ]);
  const full = ownedPrefixes("epp", "discrete-math");
  assert.ok(full.includes("wiki/knowledge/concepts/discrete-math/"));
  assert.ok(full.includes("wiki/knowledge/flashcards/discrete-math/"));
  // 收课暂存也带本科目页：课上说的「以后讲离散都…」要记进它的「讲解偏好」一节
  // （用户 2026-11-08 要求；只改这一节的限制在 planCheck 里）。
  assert.ok(full.includes("wiki/subjects/discrete-math.md"));
  assert.ok(!full.includes("wiki/subjects/algorithms.md"), "只有本科目页，不含别的科目");
});

test("isSafeRelPath：拒绝绝对路径、反斜杠、NUL、非规范形式、空串", () => {
  for (const bad of [
    "",
    "/etc/passwd",
    "C:/" + "Users/x",
    "wiki\\courses\\epp.md",
    "wiki/courses/epp.md\0.txt",
    "wiki//index.md",
    "wiki/./index.md",
    "wiki/courses/epp/../profile.md",
    "wiki/courses/../profile.md",
    "..",
    "../x.md",
    "./x.md",
    "wiki/courses/",
    ".",
  ]) {
    assert.equal(isSafeRelPath(bad), false, `应判为不安全：${JSON.stringify(bad)}`);
  }
  for (const good of ["wiki/index.md", "wiki/courses/epp.md", "wiki/courses/epp/records/2026-11.md"]) {
    assert.equal(isSafeRelPath(good), true, `应判为安全：${good}`);
  }
});

test("isOwned：本课路径通过，越界、大小写变体、别课、无科目时的概念页都拒绝", () => {
  assert.equal(isOwned("wiki/courses/epp.md", "epp", "discrete-math"), true);
  assert.equal(isOwned("wiki/courses/epp/records/2026-11.md", "epp", "discrete-math"), true);
  assert.equal(isOwned("wiki/index.md", "epp", "discrete-math"), true);
  assert.equal(isOwned("wiki/log.md", "epp", null), true);
  assert.equal(isOwned("wiki/knowledge/concepts/discrete-math/a.md", "epp", "discrete-math"), true);
  assert.equal(isOwned("wiki/knowledge/flashcards/discrete-math/a.md", "epp", "discrete-math"), true);
  assert.equal(isOwned("wiki/knowledge/concepts/discrete-math/a.md", "epp", "discrete-math"), true);
  // 越界与变体
  assert.equal(isOwned("wiki/courses/epp/../profile.md", "epp", "discrete-math"), false);
  assert.equal(isOwned("wiki/courses/../profile.md", "epp", "discrete-math"), false);
  assert.equal(isOwned("/wiki/courses/epp.md", "epp", "discrete-math"), false);
  assert.equal(isOwned("wiki/courses/EPP.md", "epp", "discrete-math"), false);
  assert.equal(isOwned("wiki/courses/epp.md.bak", "epp", "discrete-math"), false);
  assert.equal(isOwned("wiki/courses/epp2.md", "epp", "discrete-math"), false);
  assert.equal(isOwned("wiki/courses/epp-other/records/x.md", "epp", "discrete-math"), false);
  assert.equal(isOwned("wiki/profile.md", "epp", "discrete-math"), false);
  assert.equal(isOwned("raw/clip.md", "epp", "discrete-math"), false);
  // 科目取不到时，概念页不算本课
  assert.equal(isOwned("wiki/knowledge/concepts/discrete-math/a.md", "epp", null), false);
  assert.equal(isOwned("wiki/knowledge/concepts/other/a.md", "epp", "discrete-math"), false);
});

test("checkAppendOnly：纯追加通过，改动/删除报出第一处不同的行号", () => {
  assert.equal(checkAppendOnly("a\n", "a\nb\n"), null);
  assert.equal(checkAppendOnly("a\nb\n", "a\nb\n"), null);
  const reason = checkAppendOnly("a\nb\n", "a\nX\n");
  assert.match(reason, /不是纯追加/);
  assert.match(reason, /第 2 行/);
  assert.match(checkAppendOnly("a\nb\n", "a\n"), /第 2 行/);
});

test("checkNoDeletedLines：只改条目后面的说明也通过", () => {
  const base = "- [[courses/ctm]] - CTM 7 周学习计划\n";
  assert.equal(checkNoDeletedLines(base, "- [[courses/ctm]] - CTM（28 节）\n"), null);
});

test("checkNoDeletedLines：条目被删点名它", () => {
  const base = "- [[courses/ctm]] - CTM 7 周学习计划\n";
  const reason = checkNoDeletedLines(base, "- [[courses/other]] - 别的课\n");
  assert.equal(reason, "条目被删除：[[courses/ctm]]");
});

test("checkNoDeletedLines：标题被删点名它，行尾空白不算改动", () => {
  assert.equal(checkNoDeletedLines("## Courses\n", "# 索引\n"), "标题被删除：## Courses");
  assert.equal(checkNoDeletedLines("## Courses  \n", "## Courses\n"), null);
});

test("checkNoDeletedLines：普通说明行改了也通过", () => {
  const base = "Last updated: 2026-11-06，共 7 周\n";
  assert.equal(checkNoDeletedLines(base, "Last updated: 2026-12-24，共 8 周\n"), null);
});

test("checkNoDeletedLines：一行两个链接，删掉的那个点名", () => {
  const reason = checkNoDeletedLines("- [[a]] 与 [[b]]\n", "- [[a]] 与 b\n");
  assert.equal(reason, "条目被删除：[[b]]");
});

test("checkNoDeletedLines：带别名或锚点的链接按 target 比", () => {
  assert.equal(checkNoDeletedLines("- [[courses/ctm|CTM]]\n", "- [[courses/ctm#x]]\n"), null);
  assert.equal(checkNoDeletedLines("- [[courses/ctm#x]]\n", "- [[courses/ctm|CTM]]\n"), null);
});

test("checkCoursePage：合法通过；缺标记、超过 200 行不拦、完成 id 不在排期、排期表坏掉都报", () => {
  assert.deepEqual(checkCoursePage(coursePage(), "epp"), []);
  assert.match(checkCoursePage(coursePage().replace("<!-- xuegen:course-state -->", "---\n---"), "epp").join("\n"), /标记/);
  const tooLong = `${coursePage()}\n${"## 附注\n\n".repeat(120)}`;
  assert.deepEqual(checkCoursePage(tooLong, "epp"), []);
  assert.ok(coursePageLineCount(tooLong) > 200);
  assert.match(checkCoursePage(withCloseRecord(coursePage(), "D9"), "epp").join("\n"), /不在排期表：D9/);
  const brokenSchedule = coursePage().replace("<!-- xuegen:schedule:end -->", "");
  assert.match(checkCoursePage(brokenSchedule, "epp").join("\n"), /排期表无法解析/);
});

test("checkCoursePage：`## 课后读` 一节不算行数上限", () => {
  const base = coursePage();
  const at = base.split("\n").indexOf("## Relationships");
  const grow = (text, count) => {
    const lines = text.split("\n");
    const filler = count - lines.length;
    assert.ok(filler >= 0, `coursePage() 已经 ${lines.length} 行`);
    lines.splice(at, 0, ...Array.from({ length: filler }, (_, i) => `<!-- 填充 ${i + 1} -->`));
    return lines.join("\n");
  };
  const after = ["## 课后读", "", ...Array.from({ length: 7 }, (_, i) => `- [ ] §${i + 1} · pp.${i + 1} · epp · 2026-11-10`), ""];
  const withAfter = grow(base, 199).replace("## Relationships", `${after.join("\n")}\n## Relationships`);
  assert.equal(withAfter.split("\n").length, 209, "199 行正文 + 10 行「课后读」");
  assert.equal(coursePageLineCount(withAfter), 199);
  assert.deepEqual(checkCoursePage(withAfter, "epp"), [], "课后读不算行数：199 行正文通过");
  assert.equal(coursePageLineCount(grow(base, 201)), 201);
  assert.deepEqual(checkCoursePage(grow(base, 201), "epp"), [], "超过 200 行不再拦");
});

test("checkCoursePage：`完成：` 里的周核实Wn 不是课次，不算「不在排期表」", () => {
  const page = withCloseRecord(coursePage(), "周核实W6");
  assert.deepEqual(checkCoursePage(page, "epp"), []);
  assert.deepEqual(checkCoursePage(withCloseRecord(coursePage(), "D1、周核实W6"), "epp"), []);
});

const COURSE_AFTER = "## 课后读\n\n- [ ] §1.1 · pp.1–5 · epp · 2026-11-10\n\n";

const withCourseAfter = (text) => text.replace("## 计划表（参考）", `${COURSE_AFTER}## 计划表（参考）`);

test("checkCourseAfterReads：新加合法行通过；坏行报；整节删掉报；勾掉一行通过", () => {
  const base = coursePage();
  const good = withCourseAfter(base);
  assert.deepEqual(checkCourseAfterReads(base, good), []);
  const bad = base.replace("## 计划表（参考）", "## 课后读\n\n- [ ] 随手写的行\n\n## 计划表（参考）");
  assert.deepEqual(checkCourseAfterReads(base, bad), [
    { kind: "course-page", detail: "课后读这一行格式不对：- [ ] 随手写的行" },
  ]);
  assert.deepEqual(checkCourseAfterReads(good, base), [
    { kind: "course-page", detail: "课程页的「课后读」一节不能整节删掉" },
  ]);
  const checked = good.replace(
    "- [ ] §1.1 · pp.1–5 · epp · 2026-11-10",
    "- [x] §1.1 · pp.1–5 · epp · 2026-11-10 · 读于 2026-11-12",
  );
  assert.deepEqual(checkCourseAfterReads(good, checked), []);
});

test("planCheck：课程页「课后读」里的坏行也经 checkCourseAfterReads 报出来", () => {
  const path = "wiki/courses/epp.md";
  const manifest = { kind: "plan", slug: "epp", base: { [path]: "s" } };
  const current = new Map([[path, { sha: "s", text: coursePage() }]]);
  const bad = coursePage().replace("## 计划表（参考）", "## 课后读\n\n- [ ] 随手写的行\n\n## 计划表（参考）");
  const result = planCheck(manifest, [{ path, sha: "s2", text: bad, symlink: false }], current);
  assert.deepEqual(result.problems.map((p) => [p.path, p.kind, p.detail]), [
    [path, "course-page", "课后读这一行格式不对：- [ ] 随手写的行"],
  ]);
});

test("checkCoursePage：`## Learning Record` 出现两节 → 报「只能有一节」", () => {
  assert.deepEqual(checkCoursePage(coursePage(), "epp"), [], "一节时通过");
  // 第二节里的「完成：D2」是 completedIds 看不见的脏数据（completedIds 碰到下一个 ## 就停）。
  const twoSections = coursePage({ tail: "## Learning Record\n\n### 2026-11-10-01\n\n- 补记\n- 完成：D2\n" });
  assert.deepEqual(checkCoursePage(twoSections, "epp"), ["课程页只能有一节 ## Learning Record"]);
  // planCheck 里所有暂存种类都走 checkCoursePage，所以 check 也不通过。
  const page = "wiki/courses/epp.md";
  const manifest = { kind: "plan", slug: "epp", base: { [page]: "s" } };
  const current = new Map([[page, { sha: "s", text: coursePage() }]]);
  const result = planCheck(manifest, [{ path: page, sha: "s2", text: twoSections, symlink: false }], current);
  assert.equal(result.ok, false);
  assert.deepEqual(result.problems.map((p) => [p.path, p.kind, p.detail]), [
    [page, "course-page", "课程页只能有一节 ## Learning Record"],
  ]);
});

// ---- 收课暂存里的科目页：只能改「## 讲解偏好」一节 ----

/** 一份带「## 讲解偏好」的科目页（这一节后面还有别的节，用来测越界改动）。 */
const SUBJECT_WITH_PREF = [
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

test("checkSubjectPreference：只有「讲解偏好」节里的行能改，别处一行都不许动", () => {
  assert.deepEqual(checkSubjectPreference(SUBJECT_WITH_PREF, SUBJECT_WITH_PREF), []);
  const inside = SUBJECT_WITH_PREF.replace(
    "- 例子要短（2026-11-08）\n",
    "- 例子要短（2026-11-08）\n- 先给证明策略（2026-11-11）\n",
  );
  assert.deepEqual(checkSubjectPreference(SUBJECT_WITH_PREF, inside), []);
  // 换掉偏好行、整节换掉都算节内改动
  assert.deepEqual(
    checkSubjectPreference(SUBJECT_WITH_PREF, SUBJECT_WITH_PREF.replace("例子要短", "例子要长")),
    [],
  );
  // 节外任何一行改了（这里改 Materials）都不行
  const outside = SUBJECT_WITH_PREF.replace("- [[reading/epp|Epp]]", "- [[reading/epp|Epp（第 3 版）]]");
  const problems = checkSubjectPreference(SUBJECT_WITH_PREF, outside);
  assert.deepEqual(
    problems.map((p) => [p.kind, p.detail]),
    [["subject-scope", "收课只能改本科目页的「讲解偏好」一节"]],
  );
  // 节前、节后的内容也不能动（节在中间时两边都要比）
  assert.equal(checkSubjectPreference(SUBJECT_WITH_PREF, SUBJECT_WITH_PREF.replace("- 教材：Epp", "- 教材：Rosen")).length, 1);
  assert.equal(checkSubjectPreference(SUBJECT_WITH_PREF, `${SUBJECT_WITH_PREF}- 新的节后行\n`).length, 1);
  // 整节删掉也不行
  const removed = SUBJECT_WITH_PREF.replace("## 讲解偏好\n\n- 例子要短（2026-11-08）\n\n", "");
  assert.equal(checkSubjectPreference(SUBJECT_WITH_PREF, removed).length, 1);
});

test("checkSubjectPreference：基线没有这一节时只许在文末新建；有这一节时不许搬到别处", () => {
  const bare = "# 离散数学\n\n## 资料登记\n\n- 教材：Epp\n";
  assert.deepEqual(checkSubjectPreference(bare, bare), [], "没改就通过");
  const appended = `${bare}\n## 讲解偏好\n\n- 先给证明策略（2026-11-11）\n`;
  assert.deepEqual(checkSubjectPreference(bare, appended), [], "文末新建这一节可以");
  // 在中间插一节（后面还有行）＝改动了别的行
  const inserted = "# 离散数学\n\n## 讲解偏好\n\n- 先给证明策略\n\n## 资料登记\n\n- 教材：Epp\n";
  assert.deepEqual(checkSubjectPreference(bare, inserted).map((p) => p.kind), ["subject-scope"]);
  // 不在末尾追加、而是改掉原本的行
  assert.deepEqual(checkSubjectPreference(bare, bare.replace("Epp", "Rosen")).map((p) => p.kind), ["subject-scope"]);
});

test("checkSubjectPreference：「讲解偏好」不超过 15 行（不含标题与空行）", () => {
  const lines = (n) => Array.from({ length: n }, (_, i) => `- 偏好 ${i + 1}`).join("\n");
  const base = "# 离散数学\n\n## 讲解偏好\n\n- 例子要短\n";
  const ok15 = `# 离散数学\n\n## 讲解偏好\n\n${lines(15)}\n`;
  assert.deepEqual(checkSubjectPreference(base, ok15), [], "15 行正好可以");
  const bad16 = `# 离散数学\n\n## 讲解偏好\n\n${lines(16)}\n`;
  const problems = checkSubjectPreference(base, bad16);
  assert.deepEqual(problems.map((p) => p.kind), ["subject-lines"]);
  assert.match(problems[0].detail, /讲解偏好不超过 15 行/);
  // 空行不算；标题行本身也不算
  const spaced = `# 离散数学\n\n## 讲解偏好\n\n${lines(15).split("\n").join("\n\n")}\n`;
  assert.deepEqual(checkSubjectPreference(base, spaced), [], "空行不计数");
});

// ---- 收课暂存里的科目页：「## 领域小结」一节同样可改（用户 2026-12-01 定） ----

/** 一份同时带「## 讲解偏好」与「## 领域小结」的科目页（两节后面还有别的节，用来测越界改动）。 */
const SUBJECT_BOTH = [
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
  "## 领域小结",
  "",
  "- 更新于 11-11 收课 · Epp D1–D2",
  "- 学了命题与联结词",
  "",
  "## Materials",
  "",
  "- [[reading/epp|Epp]]",
  "",
].join("\n");

test("checkSubjectPreference：改「领域小结」节通过；「讲解偏好」与「领域小结」一起改也通过", () => {
  const summary = SUBJECT_BOTH.replace(
    "- 学了命题与联结词",
    "- 学了命题与联结词\n- 联结词上建真值表 [[knowledge/concepts/discrete-math/truth-table|真值表]]",
  );
  assert.deepEqual(checkSubjectPreference(SUBJECT_BOTH, summary), []);
  const both = summary.replace(
    "- 例子要短（2026-11-08）",
    "- 例子要短（2026-11-08）\n- 先给证明策略（2026-12-01）",
  );
  assert.deepEqual(checkSubjectPreference(SUBJECT_BOTH, both), []);
});

test("checkSubjectPreference：基线没有「领域小结」时只许在文末新建；插在中间拒", () => {
  const appended = `${SUBJECT_WITH_PREF}\n## 领域小结\n\n- 学了命题与联结词\n`;
  assert.deepEqual(checkSubjectPreference(SUBJECT_WITH_PREF, appended), [], "文末新建这一节可以");
  // 插在中间（偏好节之前）＝节后还有内容，不是「在文末新建」
  const inserted = SUBJECT_WITH_PREF.replace(
    "## 讲解偏好",
    "## 领域小结\n\n- 学了命题与联结词\n\n## 讲解偏好",
  );
  assert.deepEqual(checkSubjectPreference(SUBJECT_WITH_PREF, inserted).map((p) => p.kind), ["subject-scope"]);
  // 两节都是新建时两节都在末尾、顺序不限
  const bare = "# 离散数学\n\n## 资料登记\n\n- 教材：Epp\n";
  const bothAtEnd = `${bare}\n## 领域小结\n\n- 学了命题\n\n## 讲解偏好\n\n- 先给证明策略\n`;
  assert.deepEqual(checkSubjectPreference(bare, bothAtEnd), []);
  const swapped = `${bare}\n## 讲解偏好\n\n- 先给证明策略\n\n## 领域小结\n\n- 学了命题\n`;
  assert.deepEqual(checkSubjectPreference(bare, swapped), []);
});

test("checkSubjectPreference：基线有「领域小结」、新内容整节删掉 → subject-scope", () => {
  const removed = SUBJECT_BOTH.replace("## 领域小结\n\n- 更新于 11-11 收课 · Epp D1–D2\n- 学了命题与联结词\n\n", "");
  assert.deepEqual(
    checkSubjectPreference(SUBJECT_BOTH, removed).map((p) => [p.kind, p.detail]),
    [["subject-scope", "收课只能改本科目页的「讲解偏好」「领域小结」两节（不能整节删掉）"]],
  );
});

test("checkSubjectPreference：「领域小结」不超过 20 行（不含标题与空行）", () => {
  const lines = (n) => Array.from({ length: n }, (_, i) => `- 小结 ${i + 1}`).join("\n");
  const ok20 = SUBJECT_BOTH.replace("- 更新于 11-11 收课 · Epp D1–D2\n- 学了命题与联结词", lines(20));
  assert.deepEqual(checkSubjectPreference(SUBJECT_BOTH, ok20), [], "20 行正好可以");
  const bad21 = SUBJECT_BOTH.replace("- 更新于 11-11 收课 · Epp D1–D2\n- 学了命题与联结词", lines(21));
  const problems = checkSubjectPreference(SUBJECT_BOTH, bad21);
  assert.deepEqual(problems.map((p) => p.kind), ["subject-lines"]);
  assert.match(problems[0].detail, /领域小结不超过 20 行/);
  // 空行不算；标题行本身也不算
  const spaced = SUBJECT_BOTH.replace(
    "- 更新于 11-11 收课 · Epp D1–D2\n- 学了命题与联结词",
    lines(20).split("\n").join("\n\n"),
  );
  assert.deepEqual(checkSubjectPreference(SUBJECT_BOTH, spaced), [], "空行不计数");
});

test("checkSubjectPreference：改了两节之外的一行 → subject-scope（detail 点出两节）", () => {
  const outside = SUBJECT_BOTH.replace("- [[reading/epp|Epp]]", "- [[reading/rosen|Rosen]]");
  assert.deepEqual(
    checkSubjectPreference(SUBJECT_BOTH, outside).map((p) => [p.kind, p.detail]),
    [["subject-scope", "收课只能改本科目页的「讲解偏好」「领域小结」两节"]],
  );
});

test("checkConceptPage：要有 frontmatter 与 sources:", () => {
  assert.equal(checkConceptPage(CONCEPT()), null);
  assert.match(checkConceptPage("# 真值表\n"), /frontmatter/);
  assert.match(checkConceptPage("---\ntitle: x\n---\n"), /sources/);
});

test("planCheck：归属、符号链接、冲突、只追加、课程页、概念页、" + "变更清单一次算清", () => {
  const page = "wiki/courses/epp.md";
  const manifest = { slug: "epp", subject: "discrete-math", base: { [page]: "sha-page", "wiki/log.md": "sha-log" } };
  const current = new Map([
    [page, { sha: "sha-page", text: coursePage() }],
    ["wiki/log.md", { sha: "sha-log", text: LOG }],
  ]);
  const staged = [
    { path: page, sha: "sha-page", text: coursePage(), symlink: false },
    { path: "wiki/log.md", sha: "sha-log", text: LOG, symlink: false },
  ];
  const clean = planCheck(manifest, staged, current);
  assert.equal(clean.ok, true);
  assert.deepEqual(clean.problems, []);
  assert.deepEqual(clean.changes, [], "内容与库里相同的文件不算变更");

  // 归属：越界路径
  const foreign = planCheck(manifest, [...staged, { path: "wiki/courses/epp/../profile.md", sha: "x", text: null, symlink: false }], current);
  assert.equal(foreign.ok, false);
  assert.deepEqual(foreign.problems.map((p) => [p.path, p.kind]), [["wiki/courses/epp/../profile.md", "owner"]]);
  assert.ok(!foreign.changes.some((change) => change.path.includes("profile")));

  // 符号链接：不跟随，报 owner
  const link = planCheck(manifest, [{ path: "wiki/courses/epp/records/x.md", sha: null, text: null, symlink: true }], current);
  assert.deepEqual(link.problems.map((p) => p.kind), ["owner"]);
  assert.match(link.problems[0].detail, /符号链接/);

  // 冲突：库里基线已变；新文件已存在
  const changed = new Map(current);
  changed.set("wiki/log.md", { sha: "sha-other", text: LOG });
  changed.set("wiki/knowledge/concepts/discrete-math/new.md", { sha: "sha-x", text: "x" });
  const conflict = planCheck(
    manifest,
    [...staged, { path: "wiki/knowledge/concepts/discrete-math/new.md", sha: "sha-new", text: CONCEPT(), symlink: false }],
    changed,
  );
  assert.deepEqual(
    conflict.problems.map((p) => [p.path, p.kind]).sort(),
    [
      ["wiki/knowledge/concepts/discrete-math/new.md", "conflict"],
      ["wiki/log.md", "conflict"],
    ],
  );

  // 只追加 / 不删行 / 课程页 / 概念页
  const appended = new Map([
    [page, { sha: "sha-page", text: coursePage() }],
    ["wiki/log.md", { sha: "sha-log", text: LOG }],
    ["wiki/index.md", { sha: "sha-index", text: INDEX }],
  ]);
  const bad = planCheck(
    { ...manifest, base: { ...manifest.base, "wiki/index.md": "sha-index" } },
    [
      { path: "wiki/log.md", sha: "s1", text: `${LOG}- 追加\n`.replace("- 读了", "- 读了改"), symlink: false },
      { path: "wiki/index.md", sha: "s2", text: "# 索引\n", symlink: false },
      { path: page, sha: "s3", text: withCloseRecord(coursePage(), "D9"), symlink: false },
      { path: "wiki/knowledge/concepts/discrete-math/t.md", sha: "s4", text: "# 无 frontmatter\n", symlink: false },
    ],
    appended,
  );
  assert.deepEqual(
    bad.problems.map((p) => p.kind).sort(),
    ["append-only", "concept-page", "course-page", "deleted-lines"],
  );
  assert.deepEqual(
    bad.changes.map((change) => [change.path, change.action]).sort(),
    [
      ["wiki/courses/epp.md", "update"],
      ["wiki/index.md", "update"],
      ["wiki/knowledge/concepts/discrete-math/t.md", "create"],
      ["wiki/log.md", "update"],
    ],
  );
});

// ---- 计划暂存（kind: plan）与 --new ----

test("ownedPrefixes：plan 只含课程页/课程目录/index/log 与科目页，不含概念目录与卡片目录", () => {
  const plan = ownedPrefixes("epp", "discrete-math", "plan");
  assert.ok(plan.includes("wiki/subjects/discrete-math.md"));
  assert.ok(plan.includes("wiki/courses/epp.md"));
  assert.ok(!plan.some((entry) => entry.includes("knowledge") || entry.includes("知识")));
  // 不写 kind 等同 close：仍带概念/卡片目录，旧 manifest 行为不变
  assert.deepEqual(ownedPrefixes("epp", "discrete-math"), ownedPrefixes("epp", "discrete-math", "close"));
});

test("planCheck：plan 暂存写概念页或卡片页 → owner；收课暂存写别科目的页 → owner（kind 不混用）", () => {
  const concept = "wiki/knowledge/concepts/discrete-math/truth-table.md";
  const card = "wiki/knowledge/flashcards/discrete-math/cards.md";
  const otherSubject = "wiki/subjects/algorithms.md";
  const planManifest = { kind: "plan", slug: "epp", subject: "discrete-math", base: {} };
  const planResult = planCheck(
    planManifest,
    [
      { path: concept, sha: "a", text: CONCEPT(), symlink: false },
      { path: card, sha: "b", text: "x", symlink: false },
    ],
    new Map(),
  );
  assert.deepEqual(planResult.problems.map((p) => [p.path, p.kind]), [[concept, "owner"], [card, "owner"]]);

  const closeManifest = { kind: "close", slug: "epp", subject: "discrete-math", base: {} };
  const closeResult = planCheck(
    closeManifest,
    [{ path: otherSubject, sha: "c", text: "# 科目", symlink: false }],
    new Map(),
  );
  assert.deepEqual(closeResult.problems.map((p) => [p.path, p.kind]), [[otherSubject, "owner"]]);
});

test("planCheck：收课暂存的科目页只许改「讲解偏好」一节，plan 暂存仍能改整页", () => {
  const subjectPage = "wiki/subjects/discrete-math.md";
  const closeManifest = { kind: "close", slug: "epp", subject: "discrete-math", base: { [subjectPage]: "s" } };
  const current = new Map([[subjectPage, { sha: "s", text: SUBJECT_WITH_PREF }]]);
  const inside = SUBJECT_WITH_PREF.replace("- 例子要短（2026-11-08）\n", "- 例子要短\n- 先给证明策略\n");
  const ok = planCheck(closeManifest, [{ path: subjectPage, sha: "s2", text: inside, symlink: false }], current);
  assert.equal(ok.ok, true, JSON.stringify(ok.problems));
  assert.deepEqual(ok.changes, [{ path: subjectPage, action: "update" }]);

  const outside = SUBJECT_WITH_PREF.replace("- [[reading/epp|Epp]]", "- [[reading/rosen|Rosen]]");
  const bad = planCheck(closeManifest, [{ path: subjectPage, sha: "s3", text: outside, symlink: false }], current);
  assert.deepEqual(
    bad.problems.map((p) => [p.path, p.kind, p.detail]),
    [[subjectPage, "subject-scope", "收课只能改本科目页的「讲解偏好」一节"]],
  );

  // 计划暂存（总控）对科目页没有这条限制：资料登记照样能改。
  const planManifest = { ...closeManifest, kind: "plan" };
  const planned = planCheck(planManifest, [{ path: subjectPage, sha: "s4", text: outside, symlink: false }], current);
  assert.equal(planned.ok, true, JSON.stringify(planned.problems));
});

test("planCheck：收课暂存里新加的本科目页（基线没有）→ 只许在文末新建讲解偏好节", () => {
  const subjectPage = "wiki/subjects/discrete-math.md";
  const bare = "# 离散数学\n\n## 资料登记\n\n- 教材：Epp\n";
  const manifest = { kind: "close", slug: "epp", subject: "discrete-math", base: { [subjectPage]: "s" } };
  const current = new Map([[subjectPage, { sha: "s", text: bare }]]);
  const appended = `${bare}\n## 讲解偏好\n\n- 先给证明策略（2026-11-11）\n`;
  const ok = planCheck(manifest, [{ path: subjectPage, sha: "s2", text: appended, symlink: false }], current);
  assert.equal(ok.ok, true, JSON.stringify(ok.problems));
  const bad = planCheck(
    manifest,
    [{ path: subjectPage, sha: "s3", text: bare.replace("Epp", "Rosen"), symlink: false }],
    current,
  );
  assert.deepEqual(bad.problems.map((p) => p.kind), ["subject-scope"]);
});

test("planCheck：plan 暂存把旧记录整块原样搬进归档 → 不报 archive-record；多写一行完成行仍报", () => {
  const page = "wiki/courses/epp.md";
  const record = "wiki/courses/epp/records/2026-11.md";
  const oldBlock = "### 2026-11-09-01\n\n- 讲了 §1.1。\n- 完成：D1\n";
  const recordBase = "# 2026 年 11 月收课记录\n\n";
  const movedPage = withSelfRecord(coursePage(), { done: "D2" }).replace(
    oldBlock,
    "- 归档：2026 年 11 月的收课记录见 [[courses/epp/records/2026-11]]\n",
  );
  const manifest = { kind: "plan", slug: "epp", subject: "discrete-math", base: { [page]: "sha-page", [record]: "sha-rec" } };
  const current = new Map([
    [page, { sha: "sha-page", text: coursePage() }],
    [record, { sha: "sha-rec", text: recordBase }],
  ]);
  const staged = [
    { path: page, sha: "sha-page2", text: movedPage, symlink: false },
    // 整块原样追加在末尾：它自带的「- 完成：D1」跟着搬，不算「给归档新加完成行」。
    { path: record, sha: "sha-rec2", text: `${recordBase}${oldBlock}`, symlink: false },
  ];
  const ok = planCheck(manifest, staged, current);
  assert.deepEqual(ok.problems, []);
  assert.deepEqual(ok.changes, [
    { path: page, action: "update" },
    { path: record, action: "update" },
  ]);

  // 搬过去之后又给归档多写一行完成行 → 仍报 archive-record。
  const extra = planCheck(
    manifest,
    [staged[0], { path: record, sha: "sha-rec3", text: `${recordBase}${oldBlock}- 完成：D2\n`, symlink: false }],
    current,
  );
  assert.deepEqual(extra.problems.map((p) => [p.path, p.kind, p.detail]), [
    [record, "archive-record", "归档记录只能原样搬进来，不能新加完成行"],
  ]);
});

test("planCheck：plan --new 暂存没有课程页 → 报「新建课程必须写课程页」（kind course-page）", () => {
  const manifest = { kind: "plan", slug: "epp", subject: "discrete-math", isNew: true, base: { "wiki/index.md": "i" } };
  const current = new Map([["wiki/index.md", { sha: "i", text: INDEX }]]);
  const result = planCheck(manifest, [{ path: "wiki/index.md", sha: "i", text: INDEX, symlink: false }], current);
  assert.equal(result.ok, false);
  assert.deepEqual(result.problems.map((p) => [p.path, p.kind, p.detail]), [
    ["wiki/courses/epp.md", "course-page", "新建课程必须写课程页"],
  ]);
});

test("planCheck：plan --new 写了合格课程页 → 通过，课程页列为新建", () => {
  const page = "wiki/courses/epp.md";
  const manifest = { kind: "plan", slug: "epp", subject: "discrete-math", isNew: true, base: {} };
  const result = planCheck(manifest, [{ path: page, sha: "p", text: coursePage(), symlink: false }], new Map());
  assert.equal(result.ok, true, JSON.stringify(result.problems));
  assert.deepEqual(result.changes, [{ path: page, action: "create" }]);
});

test("planCheck：非 --new 的 plan 暂存不要求课程页（改已有课程只改科目页也能过）", () => {
  const subjectPage = "wiki/subjects/discrete-math.md";
  const manifest = { kind: "plan", slug: "epp", subject: "discrete-math", base: { [subjectPage]: "s" } };
  const current = new Map([[subjectPage, { sha: "s", text: "# 科目" }]]);
  const result = planCheck(manifest, [{ path: subjectPage, sha: "s2", text: "# 科目（改）", symlink: false }], current);
  assert.equal(result.ok, true, JSON.stringify(result.problems));
});

// ---- 计划暂存的「自报」校验：用户说学过、直接勾课次 ----

/** 在课程页末尾（## Relationships 前）插一条记录，勾掉给定课次。 */
function withSelfRecord(text, { heading = "### 2026-11-15-02（用户自报）", done = "D2" } = {}) {
  return text.replace(
    "## Relationships",
    `${heading}\n\n- 用户说学过，直接勾掉。\n- 完成：${done}\n\n## Relationships`,
  );
}

test("addedCompletedIds：staged 有 base 没有的才算新增；base 为 null 全算；删掉的 id 不算；与顺序无关", () => {
  const base = coursePage(); // Learning Record 里「完成：D1」
  const staged = withSelfRecord(base, { done: "R1-D1、D2" });
  assert.deepEqual(addedCompletedIds(base, staged), ["D2", "R1-D1"], "新增排序输出，与书写顺序无关");
  // base 为 null（新建课程）：staged 的全部完成 id 都算新增
  assert.deepEqual(addedCompletedIds(null, staged), ["D1", "D2", "R1-D1"]);
  // base 里的 id 被删掉不算「新增」：D1 → D2 只新增 D2
  assert.deepEqual(addedCompletedIds(base, base.replace("- 完成：D1", "- 完成：D2")), ["D2"]);
  // 一样就是空
  assert.deepEqual(addedCompletedIds(base, base), []);
  assert.deepEqual(addedCompletedIds(null, base), ["D1"]);
});

test("checkSelfReport：没新勾课次报①、没写自报记录报②，两样齐了就过", () => {
  const base = coursePage();
  // ①：加了标题含「自报」的记录，但「完成：」没有新 id（D1 早已勾过）。
  const noNewId = withSelfRecord(base, { done: "D1" });
  assert.deepEqual(checkSelfReport(base, noNewId), ["自报提交没有新勾掉的课次（完成：行没变）"]);
  // ②：勾了新的 D2，但新加的记录标题不含「自报」。
  const noReport = withSelfRecord(base, { heading: "### 2026-11-15-02", done: "D2" });
  assert.deepEqual(checkSelfReport(base, noReport), ["自报勾选要在学习记录里加一条标题含「自报」的记录"]);
  // 通过：新勾 D2 + 新加标题含「自报」的记录；base 为 null（新建课程）一样过。
  const ok = withSelfRecord(base, { done: "D2" });
  assert.deepEqual(checkSelfReport(base, ok), []);
  assert.deepEqual(checkSelfReport(null, ok), []);
  // base 里已有同一条自报记录标题（旧记录），staged 没新加 → 仍报②。
  const oldReport = withSelfRecord(base, { done: "D1" });
  const again = withSelfRecord(oldReport, { heading: "### 2026-11-15-03", done: "D2" });
  assert.deepEqual(checkSelfReport(oldReport, again), ["自报勾选要在学习记录里加一条标题含「自报」的记录"]);
});

test("checkSelfReport：改旧标题加「自报」→ 拒（旧记录必须原样还在）", () => {
  const base = coursePage();
  // 复现一般 1：把旧记录标题改成含「自报」，再把 D2 勾进这条旧记录。
  const renamed = base
    .replace("### 2026-11-09-01", "### 2026-11-09-01（用户自报）")
    .replace("- 完成：D1", "- 完成：D1、D2");
  assert.deepEqual(checkSelfReport(base, renamed), ["自报不能改旧记录：### 2026-11-09-01"]);
});

test("checkSelfReport：改旧块正文 → 拒", () => {
  const base = coursePage();
  const edited = withSelfRecord(base, { done: "D2" }).replace("- 讲了 §1.1。", "- 讲了 §1.1（补记）。");
  assert.deepEqual(checkSelfReport(base, edited), ["自报不能改旧记录：### 2026-11-09-01"]);
});

test("checkSelfReport：旧块原样挪进 records 归档 → 过；归档里改了字或没归档 → 拒", () => {
  const base = coursePage();
  const oldBlock = "### 2026-11-09-01\n\n- 讲了 §1.1。\n- 完成：D1\n";
  // 课程页：最早那条整块删掉，改写成一行「- 归档：…」，再加一条自报记录勾 D2。
  const pageAfterMove = withSelfRecord(base, { done: "D2" }).replace(
    oldBlock,
    "- 归档：2026 年 11 月的收课记录见 [[courses/epp/records/2026-11]]\n",
  );
  assert.ok(!pageAfterMove.includes("### 2026-11-09-01"), "夹具：旧块确实从课程页删掉了");
  assert.deepEqual(checkSelfReport(base, pageAfterMove), ["自报不能改旧记录：### 2026-11-09-01"], "不传归档等于没归档");
  const archive = `# 2026 年 11 月收课记录\n\n${oldBlock}`;
  assert.deepEqual(checkSelfReport(base, pageAfterMove, [archive]), [], "原样搬进当月 records 算合法移走");
  assert.deepEqual(
    checkSelfReport(base, pageAfterMove, [archive.replace("- 讲了 §1.1。", "- 讲了 §1.1。（补）")]),
    ["自报不能改旧记录：### 2026-11-09-01"],
    "归档里的块多一个字也不算原样搬走",
  );
  assert.deepEqual(
    checkSelfReport(base, pageAfterMove, ["# 2026 年 11 月收课记录\n"]),
    ["自报不能改旧记录：### 2026-11-09-01"],
    "旧块根本没进 records",
  );
  // 归档里换个位置（别的文件）也算：只看「标题 + 正文」是否原样出现在任一归档文本里。
  assert.deepEqual(checkSelfReport(base, pageAfterMove, ["# 2026 年 10 月\n", archive]), []);
  // 归档文件直接以块标题开头（没有 `# 月份` 标题行）也要认出来。
  assert.deepEqual(checkSelfReport(base, pageAfterMove, [oldBlock]), []);
});

test("checkSelfReport：新块含自报且完成行有新 id → 过；新 id 写在旧块里 → 拒", () => {
  const base = coursePage();
  const ok = withSelfRecord(base, { done: "D2" });
  assert.deepEqual(checkSelfReport(base, ok), []);
  // 新加了一条含「自报」的记录，却把 D2 勾在旧记录里：新记录没有新 id，报「新勾的课次…」。
  const inOld = base
    .replace("- 完成：D1", "- 完成：D1、D2")
    .replace("## Relationships", "### 2026-11-15-02（用户自报）\n\n- 用户说学过。\n\n## Relationships");
  assert.deepEqual(checkSelfReport(base, inOld), [
    "自报不能改旧记录：### 2026-11-09-01",
    "新勾的课次要写在自报记录的「完成：」行里：D2",
  ]);
  // 旧块原样不动、新记录写了 D2 也照原样在新块里 → 过（D2 落在新块的完成行里）。
  const doneInNew = base.replace(
    "## Relationships",
    "### 2026-11-15-02（用户自报）\n\n- 用户说学过。\n- 完成：D2\n\n## Relationships",
  );
  assert.deepEqual(checkSelfReport(base, doneInNew), []);
});

test("addedDoneLines：只算比基线多出来的「完成：」行（多重集比较，全角/半角冒号都算）", () => {
  const base = "# 2026-11\n\n- 完成：D1\n";
  assert.deepEqual(addedDoneLines(base, base), []);
  assert.deepEqual(addedDoneLines(base, `${base}- 完成：D2\n`), ["- 完成：D2"]);
  assert.deepEqual(addedDoneLines(base, "# 2026-11\n\n- 完成：D1\n- 完成：D1\n"), ["- 完成：D1"], "多一行同样的也算新加");
  assert.deepEqual(addedDoneLines(null, "- 完成:D3\n"), ["- 完成:D3"], "库里没有这份记录：全部算新加");
  assert.deepEqual(addedDoneLines(base, `${base}- 讲了 D2\n`), [], "不是完成行不管");
});

// ---- 课后读进书页（收敛 A2） ----

/** 一份带 `## 排期` 的书页正文；`## 课后读` 新节会插在排期之后、摘录之前（同 addAfterRead）。 */
const SHELF = [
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

const SHELF_WITH_AFTER = SHELF.replace(
  "## 摘录",
  "## 课后读\n\n- [ ] §1.1 · pp.1–5 · epp · 2026-11-10\n\n## 摘录",
);

test("bookOf：课程页正文里第一个 [[shelf/<书>]] 的 <书>；没有返回 null", () => {
  assert.equal(bookOf(coursePage()), null);
  assert.equal(bookOf(coursePage().replace("[[reading/epp|Epp]]", "[[shelf/epp-text|Epp]]")), "epp-text");
  assert.equal(bookOf("前文 [[shelf/a|A]] 后文 [[shelf/b|B]]"), "a", "只取第一个链接");
  assert.equal(bookOf("[[shelf/discrete-math-epp|离散数学]]"), "discrete-math-epp");
  assert.equal(bookOf("[[reading/epp|Epp]]"), null);
});

test("ownedPrefixes：带书时两种 kind 都含 wiki/shelf/<书>.md，不带书不含", () => {
  assert.ok(ownedPrefixes("epp", "discrete-math", "close", "epp-text").includes("wiki/shelf/epp-text.md"));
  assert.ok(ownedPrefixes("epp", "discrete-math", "plan", "epp-text").includes("wiki/shelf/epp-text.md"));
  for (const kind of ["close", "plan"]) {
    assert.ok(!ownedPrefixes("epp", "discrete-math", kind).some((entry) => entry.startsWith("wiki/shelf/")));
    assert.ok(!ownedPrefixes("epp", "discrete-math", kind, null).some((entry) => entry.startsWith("wiki/shelf/")));
  }
  assert.equal(isOwned("wiki/shelf/epp-text.md", "epp", "discrete-math", "close", "epp-text"), true);
  assert.equal(isOwned("wiki/shelf/epp-text.md", "epp", "discrete-math", "plan", "epp-text"), true);
  assert.equal(isOwned("wiki/shelf/epp-text.md", "epp", "discrete-math"), false);
  assert.equal(isOwned("wiki/shelf/other.md", "epp", "discrete-math", "close", "epp-text"), false);
});

test("checkAfterReadSection：节外一行都不许动；没改就过", () => {
  assert.deepEqual(checkAfterReadSection(SHELF_WITH_AFTER, SHELF_WITH_AFTER), []);
  const outside = checkAfterReadSection(SHELF_WITH_AFTER, SHELF_WITH_AFTER.replace("Ch1 pp.1–9", "Ch1 pp.1–10"));
  assert.deepEqual(
    outside.map((p) => [p.kind, p.detail]),
    [["shelf-scope", "收课只能改书页的「课后读」一节"]],
  );
  // 节外的追加同样不行（书页不是 log.md）
  const appended = checkAfterReadSection(SHELF_WITH_AFTER, `${SHELF_WITH_AFTER}- 别的节外一行\n`);
  assert.deepEqual(appended.map((p) => p.kind), ["shelf-scope"]);
});

test("checkAfterReadSection：基线没有这一节时，书页新写合法行也报 shelf-scope", () => {
  const scope = "课后读改写进课程页的「## 课后读」（course_close after-read），书页不再写";
  assert.deepEqual(checkAfterReadSection(SHELF, SHELF_WITH_AFTER).map((p) => [p.kind, p.detail]), [
    ["shelf-scope", scope],
  ]);
  const dirty = checkAfterReadSection(SHELF, SHELF_WITH_AFTER.replace("Ch1 pp.1–9", "Ch1 pp.1–10"));
  assert.deepEqual(dirty.map((p) => p.kind), ["shelf-scope", "shelf-scope"]);
  // 两边都没有这一节时，任何改动都拒
  assert.deepEqual(checkAfterReadSection(SHELF, SHELF.replace("## 摘录", "## 旁注")).map((p) => p.kind), ["shelf-scope"]);
});

test("checkAfterReadSection：书页新加的课后读行（认不认得出、勾没勾）都报 shelf-scope；删行通过", () => {
  const scope = "课后读改写进课程页的「## 课后读」（course_close after-read），书页不再写";
  const good = SHELF_WITH_AFTER.replace(
    "- [ ] §1.1 · pp.1–5 · epp · 2026-11-10",
    "- [ ] §1.1 · pp.1–5 · epp · 2026-11-10\n- [ ] §1.2 · pp.6–9 · epp · 2026-11-11",
  );
  assert.deepEqual(checkAfterReadSection(SHELF_WITH_AFTER, good).map((p) => [p.kind, p.detail]), [
    ["shelf-scope", scope],
  ]);
  const checked = SHELF_WITH_AFTER.replace(
    "- [ ] §1.1 · pp.1–5 · epp · 2026-11-10",
    "- [x] §1.1 · pp.1–5 · epp · 2026-11-10 · 读于 2026-11-12",
  );
  assert.deepEqual(checkAfterReadSection(SHELF_WITH_AFTER, checked).map((p) => [p.kind, p.detail]), [
    ["shelf-scope", scope],
  ]);
  const bad = SHELF_WITH_AFTER.replace(
    "- [ ] §1.1 · pp.1–5 · epp · 2026-11-10",
    "- [ ] §1.1 · pp.1–5 · epp · 2026-11-10\n- [ ] 随手写的行",
  );
  assert.deepEqual(checkAfterReadSection(SHELF_WITH_AFTER, bad).map((p) => [p.kind, p.detail]), [
    ["shelf-scope", scope],
  ]);
  const removed = SHELF_WITH_AFTER.replace("- [ ] §1.1 · pp.1–5 · epp · 2026-11-10\n", "");
  assert.deepEqual(checkAfterReadSection(SHELF_WITH_AFTER, removed), []);
});

test("checkAfterReadSection：删掉一条未勾的行允许；整节删掉不允许", () => {
  const removed = SHELF_WITH_AFTER.replace("- [ ] §1.1 · pp.1–5 · epp · 2026-11-10\n", "");
  assert.deepEqual(checkAfterReadSection(SHELF_WITH_AFTER, removed), []);
  const gone = SHELF_WITH_AFTER.replace("## 课后读\n\n- [ ] §1.1 · pp.1–5 · epp · 2026-11-10\n\n", "");
  assert.deepEqual(
    checkAfterReadSection(SHELF_WITH_AFTER, gone).map((p) => [p.kind, p.detail]),
    [["shelf-scope", "收课只能改书页的「课后读」一节（不能整节删掉）"]],
  );
});

test("checkNoNewAfterReadLines：课程页新增的「讲后读」待办行报 course-page；旧行原样/删掉都不算", () => {
  const base = coursePage();
  const added = base.replace("- [ ] 讲 §1.1", "- [ ] 讲 §1.1\n- [ ] 讲后读 §1.1 pp.1–5（11-10）");
  assert.deepEqual(
    checkNoNewAfterReadLines(base, added).map((p) => [p.kind, p.detail]),
    [["course-page", "课程页里旧式的课后读待办行不再写，用 course_close after-read 写进课程页的「## 课后读」"]],
  );
  // [x] 变体（含把旧行打勾，打勾行算新行）也拦
  const checked = base.replace("- [ ] 讲 §1.1", "- [ ] 讲 §1.1\n- [x] 讲后读 §1.1");
  assert.equal(checkNoNewAfterReadLines(base, checked).length, 1);
  // 基线里本来就有的一行：原样保留不算新加，挪到别处也不算
  const withOld = base.replace("- [ ] 讲 §1.1", "- [ ] 讲 §1.1\n- [ ] 讲后读 §1.1 pp.1–5（11-10）");
  assert.deepEqual(checkNoNewAfterReadLines(withOld, withOld), []);
  const moved = withOld
    .replace("- [ ] 讲后读 §1.1 pp.1–5（11-10）\n", "")
    .replace("## Relationships", "- [ ] 讲后读 §1.1 pp.1–5（11-10）\n\n## Relationships");
  assert.deepEqual(checkNoNewAfterReadLines(withOld, moved), []);
  // 删掉旧行允许（迁移前不拦、也不逼着现在删）
  assert.deepEqual(checkNoNewAfterReadLines(withOld, base), []);
  // 库里还没有课程页（plan --new）时，所有「讲后读」行都算新加
  assert.equal(checkNoNewAfterReadLines(null, "- [ ] 讲后读 §1.1\n").length, 1);
  // 不是「讲后读」开头的待办行不受影响
  assert.deepEqual(checkNoNewAfterReadLines(base, base.replace("- [ ] 讲 §1.1", "- [ ] 讲 §1.1\n- [ ] 讲后读过的页")), [
    { kind: "course-page", detail: "课程页里旧式的课后读待办行不再写，用 course_close after-read 写进课程页的「## 课后读」" },
  ]);
});

const OUTLINE_PROBLEM =
  "这节课有讲课清单：学习记录里要写一行「清单：讲 a/b · 略讲 c · 不讲 d（…）· 没讲 …」（见 course 技能 references/record.md）";

test("checkOutlineLine：没清单、旧 manifest、非收课标题不报；有清单有行不报、无行报", () => {
  const base = coursePage();
  const staged = base.replace(
    "## Relationships",
    "### 2026-11-09-02 收课\n\n- 讲了第二节。\n- 完成：D1\n\n## Relationships",
  );
  assert.deepEqual(checkOutlineLine(base, staged, 0), []);
  assert.deepEqual(checkOutlineLine(base, staged, undefined), []);
  assert.deepEqual(checkOutlineLine(base, staged, null), []);
  const withDash = staged.replace("- 讲了第二节。", "- 讲了第二节。\n- 清单：讲 a/b · 略讲 c · 不讲 d（…）· 没讲 …");
  assert.deepEqual(checkOutlineLine(base, withDash, 3), []);
  const withPlain = staged.replace("- 讲了第二节。", "- 讲了第二节。\n清单：讲 a/b");
  assert.deepEqual(checkOutlineLine(base, withPlain, 3), []);
  assert.deepEqual(checkOutlineLine(base, staged, 3), [OUTLINE_PROBLEM]);
  const pinned = base.replace("## Relationships", "### 2026-11-15-01 存档点\n\n- 改计划\n\n## Relationships");
  assert.deepEqual(checkOutlineLine(base, pinned, 3), []);
  const pref = base.replace("## Relationships", "### 2026-11-15-02 偏好\n\n- 先讲例子\n\n## Relationships");
  assert.deepEqual(checkOutlineLine(base, pref, 3), []);
  const withOtherLine = staged.replace(
    "## Relationships",
    "### 2026-11-15-03 收课\n\n- 清单：讲 x\n\n## Relationships",
  );
  assert.deepEqual(checkOutlineLine(base, withOtherLine, 3), [OUTLINE_PROBLEM]);
});

test("planCheck：收课暂存缺清单行进 problems，计划暂存不查", () => {
  const page = "wiki/courses/epp.md";
  const base = coursePage();
  const staged = base.replace(
    "## Relationships",
    "### 2026-11-09-02 收课\n\n- 讲了第二节。\n- 完成：D1\n\n## Relationships",
  );
  const current = new Map([[page, { sha: "s", text: base }]]);
  const close = planCheck(
    { kind: "close", slug: "epp", subject: "discrete-math", outlineCount: 3, base: { [page]: "s" } },
    [{ path: page, sha: "s2", text: staged, symlink: false }],
    current,
  );
  assert.deepEqual(close.problems.map((item) => [item.path, item.kind, item.detail]), [
    [page, "course-page", OUTLINE_PROBLEM],
  ]);
  const plan = planCheck(
    { kind: "plan", slug: "epp", subject: "discrete-math", outlineCount: 3, base: { [page]: "s" } },
    [{ path: page, sha: "s2", text: staged, symlink: false }],
    current,
  );
  assert.deepEqual(plan.problems, []);
});
