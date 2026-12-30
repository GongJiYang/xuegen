import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { compareFinish, INTENTIONAL_DIFFERENCES, tableText } from "./compare-finish.mjs";

const run = promisify(execFile);

test("有意不同的清单：每条都写 id、什么情况下、为什么、旧的怎样新的怎样", () => {
  assert.equal(INTENTIONAL_DIFFERENCES.length, 6);
  assert.ok(INTENTIONAL_DIFFERENCES.some((entry) => entry.id === "canvases"));
  for (const entry of INTENTIONAL_DIFFERENCES) {
    assert.equal(typeof entry.id, "string");
    assert.notEqual(entry.id, "");
    assert.equal(typeof entry.when, "string");
    assert.notEqual(entry.when, "");
    assert.equal(typeof entry.why, "string");
    assert.notEqual(entry.why, "");
    assert.ok(entry.old !== null && typeof entry.old === "object" && Object.keys(entry.old).length > 0);
    assert.ok(entry.new !== null && typeof entry.new === "object" && Object.keys(entry.new).length > 0);
  }
});

test("人看的输出是一张逐项表，末尾写结果", () => {
  const result = {
    ok: true,
    items: [
      { id: "done", name: "这节课", old: { done: true, partial: false }, new: { done: true, partial: false }, same: true, expected: true },
    ],
  };
  const text = tableText(result);
  assert.match(text, /^\| id \| 项 \| 旧 \| 新 \| 一样 \| 符合预期 \|/);
  assert.match(text, /done/);
  assert.match(text, /这节课/);
  assert.match(text, /清单以外没有不同/);
  const bad = tableText({ ...result, ok: false });
  assert.match(bad, /有清单以外或没对上的不同/);
});

function coursePage({ keyFacts = "- 当前周：W1", overview = "- [ ] 目标一" }) {
  return [
    "<!-- xuegen:course-state -->",
    "",
    "# 测试课",
    "",
    "## Key Facts",
    "",
    keyFacts,
    "",
    "## Overall Goals",
    "",
    overview,
    "",
    "## This Week",
    "",
    "W1 · 测试｜日期范围：2026-12-28 ~ 2027-01-03",
    "",
    "## Today",
    "",
    "日期：2026-12-29",
    "",
    "## Next Session",
    "",
    "接着讲。",
    "",
    "## 计划表（参考）",
    "",
    "<!-- xuegen:schedule:start rest=sun -->",
    "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
    "|---|---|---|---|---|",
    "| D10 | 2026-12-29 | 第 10 课 | — | — |",
    "| D11 | 2026-12-30 | 第 11 课 | — | — |",
    "<!-- xuegen:schedule:end -->",
    "",
    "## Learning Record",
    "",
    "## Relationships",
    "",
    "- [[subjects/s|科目]]",
    "",
  ].join("\n");
}

function conceptPage(title) {
  return `---\ntitle: ${title}\nsources:\n  - [[reading/epp|Epp]] §1\n---\n\n# ${title}\n\n定义。\n`;
}

async function writeTree(root, files) {
  for (const [rel, text] of Object.entries(files)) {
    const abs = join(root, rel);
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, text);
  }
}

test("带 --other-content：两边讲的内容不一样也能比，不带照严格比", async () => {
  const root = await mkdtemp(join(tmpdir(), "compare-finish-"));
  try {
    const beforeRoot = join(root, "before");
    const oldRoot = join(root, "old");
    const newRoot = join(root, "new");
    const index = "# 索引\n\n- [[courses/epp|离散]]\n";
    const log = "# 学习日志\n\n- 旧\n";
    await writeTree(beforeRoot, {
      "wiki/courses/epp.md": coursePage({}),
      "wiki/index.md": index,
      "wiki/log.md": log,
    });
    await writeTree(oldRoot, {
      "wiki/courses/epp.md": coursePage({
        keyFacts: "- 当前周：W1（旧改）\n- 当前位置：第一章",
        overview: "- [ ] 目标一（旧改）",
      }),
      "wiki/index.md": `${index}- [[knowledge/concepts/s/数列|数列]]\n`,
      "wiki/log.md": `${log}- wiki：旧补\n`,
      "wiki/knowledge/concepts/s/数列.md": conceptPage("数列"),
    });
    await writeTree(newRoot, {
      "wiki/courses/epp.md": coursePage({
        keyFacts: "- 当前周：W1（新改）\n- 当前位置：第一章",
        overview: "- [ ] 目标一（新改）",
      }),
      "wiki/index.md": `${index}- [[knowledge/concepts/s/归纳法|归纳法]]\n- [[knowledge/concepts/s/别的|别的]]\n`,
      "wiki/log.md": `${log}- wiki：新补\n`,
      "wiki/knowledge/concepts/s/归纳法.md": conceptPage("归纳法"),
      "wiki/knowledge/concepts/s/别的.md": conceptPage("别的"),
    });
    const strict = await compareFinish(beforeRoot, oldRoot, newRoot, { slug: "epp", lesson: "D10" });
    assert.equal(strict.ok, false);
    const relaxed = await compareFinish(beforeRoot, oldRoot, newRoot, {
      slug: "epp",
      lesson: "D10",
      otherContent: true,
    });
    assert.equal(relaxed.ok, true);
    const script = fileURLToPath(new URL("./compare-finish.mjs", import.meta.url));
    const { stdout } = await run(
      process.execPath,
      [script, beforeRoot, oldRoot, newRoot, "--slug", "epp", "--lesson", "D10", "--other-content", "--json"],
      { encoding: "utf8" },
    );
    assert.equal(JSON.parse(stdout).ok, true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
