import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { indexLogState, snapshot, subjectState } from "./compare-files.mjs";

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
