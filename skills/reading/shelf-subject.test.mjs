// shelf-subject.mjs 的测试：node:test + node:assert，临时 Wiki，不触碰真实库。
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { markSubjectScheduled } from "./shelf-subject.mjs";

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
