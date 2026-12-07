// shelf-subject.mjs 的测试：node:test + node:assert，临时 Wiki，不触碰真实库。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { markSubjectScheduled, sourceTarget, subjectsBySource } from "./shelf-subject.mjs";

const SUBJECT_BODY =
  "- ● 学习中 · 主线 · [[knowledge/sources/epp|Epp]] → [[courses/discrete-math-epp|离散]]\n" +
  "- ◌ 未制定计划 · 预习 · [[knowledge/sources/2026-11-05-cool-brisk-walk|Davies · A Cool Brisk Walk]]\n" +
  "- ◌ 未制定计划 · 拓展 · [[knowledge/sources/kac-rota|Discrete Thoughts]]\n";

async function makeVault(body = SUBJECT_BODY) {
  const dir = await mkdtemp(join(tmpdir(), "shelf-subject-test-"));
  const file = join(dir, "wiki", "subjects", "discrete-math.md");
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, body, "utf8");
  return dir;
}

const readSubject = (vault) =>
  readFile(join(vault, "wiki", "subjects", "discrete-math.md"), "utf8");

test("markSubjectScheduled：◌ 行改成 ○ 已排期，行尾补书房链接，返回科目页路径", async () => {
  const vault = await makeVault();
  // source 带引号也要能取到链接目标。
  const result = await markSubjectScheduled(
    vault,
    '"[[knowledge/sources/2026-11-05-cool-brisk-walk|A Cool Brisk Walk]]"',
    "coolbriskwalk",
    "Brisk",
  );
  assert.equal(result, "wiki/subjects/discrete-math.md");
  assert.deepEqual((await readSubject(vault)).split("\n"), [
    "- ● 学习中 · 主线 · [[knowledge/sources/epp|Epp]] → [[courses/discrete-math-epp|离散]]",
    "- ○ 已排期 · 预习 · [[knowledge/sources/2026-11-05-cool-brisk-walk|Davies · A Cool Brisk Walk]] → [[shelf/coolbriskwalk|Brisk]]",
    "- ◌ 未制定计划 · 拓展 · [[knowledge/sources/kac-rota|Discrete Thoughts]]",
    "",
  ]);
  await rm(vault, { recursive: true, force: true });
});

test("markSubjectScheduled：已改过的行不再是 ◌，再调返回 null、文件不变", async () => {
  const vault = await makeVault();
  const source = '"[[knowledge/sources/2026-11-05-cool-brisk-walk|A Cool Brisk Walk]]"';
  await markSubjectScheduled(vault, source, "coolbriskwalk", "Brisk");
  const before = await readSubject(vault);
  assert.equal(await markSubjectScheduled(vault, source, "coolbriskwalk", "Brisk"), null);
  assert.equal(await readSubject(vault), before);
  await rm(vault, { recursive: true, force: true });
});

test("markSubjectScheduled：source 指向不在任何 ◌ 行的来源 → null，文件不变", async () => {
  const vault = await makeVault();
  assert.equal(
    await markSubjectScheduled(vault, '"[[knowledge/sources/nowhere|X]]"', "x", "X"),
    null,
  );
  assert.equal(await readSubject(vault), SUBJECT_BODY);
  await rm(vault, { recursive: true, force: true });
});

test("markSubjectScheduled：source 为空串 → null，文件不变", async () => {
  const vault = await makeVault();
  assert.equal(await markSubjectScheduled(vault, "", "x", "X"), null);
  assert.equal(await readSubject(vault), SUBJECT_BODY);
  await rm(vault, { recursive: true, force: true });
});

test("markSubjectScheduled：没有 wiki/subjects 目录 → null，不抛错", async () => {
  const vault = await mkdtemp(join(tmpdir(), "shelf-subject-test-"));
  assert.equal(await markSubjectScheduled(vault, '"[[knowledge/sources/x|X]]"', "x", "X"), null);
  await rm(vault, { recursive: true, force: true });
});

test("markSubjectScheduled：◌ 行已有 [[shelf/…]] 链接时只换记号、不重复加", async () => {
  const vault = await makeVault(
    "- ◌ 未制定计划 · 预习 · [[knowledge/sources/kac-rota|Discrete Thoughts]] → [[shelf/kac|Kac]]\n",
  );
  const result = await markSubjectScheduled(
    vault,
    '"[[knowledge/sources/kac-rota|Discrete Thoughts]]"',
    "kac",
    "Kac",
  );
  assert.equal(result, "wiki/subjects/discrete-math.md");
  assert.equal(
    await readSubject(vault),
    "- ○ 已排期 · 预习 · [[knowledge/sources/kac-rota|Discrete Thoughts]] → [[shelf/kac|Kac]]\n",
  );
  await rm(vault, { recursive: true, force: true });
});

// ---- subjectsBySource / sourceTarget（12-07：list 每本书带科目）----

test("subjectsBySource：科目页以「- 」开头的行里链着的目标 → 科目 slug（一行多个链接都算）", async () => {
  const vault = await mkdtemp(join(tmpdir(), "shelf-subject-test-"));
  await mkdir(join(vault, "wiki", "subjects"), { recursive: true });
  await writeFile(
    join(vault, "wiki", "subjects", "discrete-math.md"),
    "- ● 学习中 · 主线 · [[knowledge/sources/epp|Epp]] → [[courses/discrete-math-epp|离散]]\n" +
      "  - 缩进行不算：[[knowledge/sources/indented|缩进]]\n" +
      "# 标题里的链接不算：[[knowledge/sources/heading|标题]]\n",
    "utf8",
  );
  await writeFile(
    join(vault, "wiki", "subjects", "programming-paradigms.md"),
    "- ● 学习中 · 主线 · [[knowledge/sources/2026-11-05-ctm|CTM]] → [[courses/ctm|CTM]]\n",
    "utf8",
  );
  const bySource = await subjectsBySource(vault);
  assert.equal(bySource.get("knowledge/sources/epp"), "discrete-math");
  assert.equal(bySource.get("knowledge/sources/2026-11-05-ctm"), "programming-paradigms");
  assert.equal(bySource.has("courses/discrete-math-epp"), true, "同一行的课程链接也算");
  assert.equal(bySource.has("knowledge/sources/indented"), false);
  assert.equal(bySource.has("knowledge/sources/heading"), false);
  await rm(vault, { recursive: true, force: true });
});

test("subjectsBySource：同一目标出现在多个科目页 → 取文件名排序靠前的", async () => {
  const vault = await mkdtemp(join(tmpdir(), "shelf-subject-test-"));
  await mkdir(join(vault, "wiki", "subjects"), { recursive: true });
  await writeFile(
    join(vault, "wiki", "subjects", "b.md"),
    "- ● 主线 · [[knowledge/sources/shared|Shared]]\n",
    "utf8",
  );
  await writeFile(
    join(vault, "wiki", "subjects", "a.md"),
    "- ● 主线 · [[knowledge/sources/shared|Shared]]\n",
    "utf8",
  );
  const bySource = await subjectsBySource(vault);
  assert.equal(bySource.get("knowledge/sources/shared"), "a");
  await rm(vault, { recursive: true, force: true });
});

test("subjectsBySource：没有 wiki/subjects 目录 → 空 Map", async () => {
  const vault = await mkdtemp(join(tmpdir(), "shelf-subject-test-"));
  const bySource = await subjectsBySource(vault);
  assert.equal(bySource.size, 0);
  await rm(vault, { recursive: true, force: true });
});

test("sourceTarget：取 source 里第一个链接目标；空串给 null", () => {
  assert.equal(sourceTarget('"[[knowledge/sources/x|X]]"'), "knowledge/sources/x");
  assert.equal(sourceTarget(""), null);
});
