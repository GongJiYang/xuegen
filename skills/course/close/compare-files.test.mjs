import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { conceptState, indexLogState, othersState, snapshot, subjectState } from "./compare-files.mjs";

test("snapshot 只读两棵树；index-log 比追加，subject 只许改领域小结", async () => {
  const root = await mkdtemp(join(tmpdir(), "compare-files-"));
  try {
    const beforeRoot = join(root, "before");
    const afterRoot = join(root, "after");
    for (const dir of [beforeRoot, afterRoot]) await mkdir(join(dir, "wiki", "subjects"), { recursive: true });
    const index = "# 索引\n\n- [[courses/epp]]\n";
    const log = "# 学习日志\n\n- 旧\n";
    const summary = "# 离散数学\n\n## 领域小结\n\n更新于 12-20\n\n- 旧的一句话。\n\n## 讲解偏好\n\n- 暂无。\n";
    const nextSummary = summary.replace("- 旧的一句话。", "- 新的一句话。");
    for (const [dir, logText, subjectText] of [
      [beforeRoot, log, summary],
      [afterRoot, `${log}- wiki：补写\n`, nextSummary],
    ]) {
      await writeFile(join(dir, "wiki", "index.md"), index);
      await writeFile(join(dir, "wiki", "log.md"), logText);
      await writeFile(join(dir, "wiki", "subjects", "s.md"), subjectText);
    }
    const before = snapshot(beforeRoot);
    const after = snapshot(afterRoot);
    const state = indexLogState(before, after);
    assert.deepEqual(state.index, { kept: true, added: "" });
    assert.deepEqual(state.log, { kept: true, appended: "- wiki：补写\n" });
    assert.deepEqual(subjectState(before, after, "s"), { changed: true, onlySummary: true });
    assert.equal(subjectState(before, before, "s")?.changed, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});


async function writeFiles(root, files) {
  for (const [rel, text] of Object.entries(files)) {
    const abs = join(root, rel);
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, text);
  }
}

function conceptPage(title, withSources = true) {
  const front = withSources ? "---\ntitle: " + title + "\nsources:\n  - [[reading/epp|Epp]] §1\n---\n\n" : "";
  return `${front}# ${title}\n\n定义。\n`;
}

test("othersState 不比 wiki/canvases/，别的文件照比", async () => {
  const root = await mkdtemp(join(tmpdir(), "compare-files-"));
  try {
    const beforeRoot = join(root, "before");
    const afterRoot = join(root, "after");
    await writeFiles(beforeRoot, {
      "wiki/canvases/2026-12-28-01.canvas": "{}",
      "wiki/notes/a.md": "旧",
    });
    await writeFiles(afterRoot, {
      "wiki/canvases/2026-12-28-01.canvas": "{}",
      "wiki/canvases/2026-12-29-01.canvas": "{}",
      "wiki/notes/a.md": "新",
    });
    const state = othersState(snapshot(beforeRoot), snapshot(afterRoot), "epp", "s");
    assert.equal(Object.keys(state).some((path) => path.startsWith("wiki/canvases/")), false);
    assert.ok("wiki/notes/a.md" in state);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("conceptState：带 otherContent 时比至少一页、有 sources、进索引，不比页名和页数", async () => {
  const root = await mkdtemp(join(tmpdir(), "compare-files-"));
  try {
    const beforeRoot = join(root, "before");
    const oldRoot = join(root, "old");
    const newRoot = join(root, "new");
    const emptyRoot = join(root, "empty");
    const noSourcesRoot = join(root, "no-sources");
    const notIndexedRoot = join(root, "not-indexed");
    const index = "# 索引\n\n- [[courses/epp|离散]]\n";
    await writeFiles(beforeRoot, { "wiki/index.md": index });
    await writeFiles(oldRoot, {
      "wiki/index.md": `${index}- [[knowledge/concepts/s/数列|数列]]\n`,
      "wiki/knowledge/concepts/s/数列.md": conceptPage("数列"),
    });
    await writeFiles(newRoot, {
      "wiki/index.md": `${index}- [[knowledge/concepts/s/归纳法|归纳法]]\n- [[knowledge/concepts/s/别的|别的]]\n`,
      "wiki/knowledge/concepts/s/归纳法.md": conceptPage("归纳法"),
      "wiki/knowledge/concepts/s/别的.md": conceptPage("别的"),
    });
    await writeFiles(emptyRoot, { "wiki/index.md": index });
    await writeFiles(noSourcesRoot, {
      "wiki/index.md": `${index}- [[knowledge/concepts/s/数列|数列]]\n`,
      "wiki/knowledge/concepts/s/数列.md": conceptPage("数列", false),
    });
    await writeFiles(notIndexedRoot, {
      "wiki/index.md": index,
      "wiki/knowledge/concepts/s/数列.md": conceptPage("数列"),
    });
    const before = snapshot(beforeRoot);
    const strictOld = conceptState(before, snapshot(oldRoot), "s");
    const strictNew = conceptState(before, snapshot(newRoot), "s");
    assert.notDeepEqual(strictOld, strictNew);
    const expected = { present: true, sources: true, indexed: true };
    assert.deepEqual(conceptState(before, snapshot(oldRoot), "s", { otherContent: true }), expected);
    assert.deepEqual(conceptState(before, snapshot(newRoot), "s", { otherContent: true }), expected);
    assert.deepEqual(conceptState(before, snapshot(emptyRoot), "s", { otherContent: true }), {
      present: false,
      sources: false,
      indexed: false,
    });
    assert.deepEqual(conceptState(before, snapshot(noSourcesRoot), "s", { otherContent: true }), {
      present: true,
      sources: false,
      indexed: true,
    });
    assert.deepEqual(conceptState(before, snapshot(notIndexedRoot), "s", { otherContent: true }), {
      present: true,
      sources: true,
      indexed: false,
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("indexLogState：带 otherContent 时比原来的都在、日志追加了、索引给每个新页都加了一行", async () => {
  const root = await mkdtemp(join(tmpdir(), "compare-files-"));
  try {
    const beforeRoot = join(root, "before");
    const oldRoot = join(root, "old");
    const newRoot = join(root, "new");
    const missingIndexRoot = join(root, "missing-index");
    const noLogRoot = join(root, "no-log");
    const index = "# 索引\n\n- [[courses/epp|离散]]\n";
    const log = "# 学习日志\n\n- 旧\n";
    await writeFiles(beforeRoot, { "wiki/index.md": index, "wiki/log.md": log });
    await writeFiles(oldRoot, {
      "wiki/index.md": `${index}- [[knowledge/concepts/s/数列|数列]]\n`,
      "wiki/log.md": `${log}- wiki：旧\n`,
      "wiki/knowledge/concepts/s/数列.md": conceptPage("数列"),
    });
    await writeFiles(newRoot, {
      "wiki/index.md": `${index}- [[knowledge/concepts/s/归纳法|归纳法]]\n- [[knowledge/concepts/s/别的|别的]]\n`,
      "wiki/log.md": `${log}- wiki：新\n`,
      "wiki/knowledge/concepts/s/归纳法.md": conceptPage("归纳法"),
      "wiki/knowledge/concepts/s/别的.md": conceptPage("别的"),
    });
    await writeFiles(missingIndexRoot, {
      "wiki/index.md": `${index}- [[knowledge/concepts/s/归纳法|归纳法]]\n`,
      "wiki/log.md": `${log}- wiki：新\n`,
      "wiki/knowledge/concepts/s/归纳法.md": conceptPage("归纳法"),
      "wiki/knowledge/concepts/s/别的.md": conceptPage("别的"),
    });
    await writeFiles(noLogRoot, {
      "wiki/index.md": `${index}- [[knowledge/concepts/s/归纳法|归纳法]]\n`,
      "wiki/log.md": log,
      "wiki/knowledge/concepts/s/归纳法.md": conceptPage("归纳法"),
    });
    const before = snapshot(beforeRoot);
    const expected = { index: { kept: true }, log: { kept: true, appended: true }, newPagesIndexed: true };
    const oldState = indexLogState(before, snapshot(oldRoot), { otherContent: true, subject: "s" });
    const newState = indexLogState(before, snapshot(newRoot), { otherContent: true, subject: "s" });
    assert.deepEqual(oldState, expected);
    assert.deepEqual(newState, expected);
    const missingIndex = indexLogState(before, snapshot(missingIndexRoot), { otherContent: true, subject: "s" });
    assert.equal(missingIndex.newPagesIndexed, false);
    const noLog = indexLogState(before, snapshot(noLogRoot), { otherContent: true, subject: "s" });
    assert.equal(noLog.log.appended, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
