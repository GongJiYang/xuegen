// node --test：验证 scripts/wiki/export-graph.mjs 的两条硬规矩
//   1. 仓库根的绝对路径会变成仓库相对路径；
//   2. 结果里只要还残留 /Users/<用户名>/<至少一段>，就必须以退出码 1 失败。
// 说明文字 /Users/、/home/，公开文件名 bin/xuegen-data-root.mjs 和 ~/.xuegen/ 不算泄露。

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./export-graph.mjs", import.meta.url));
const REPO_ROOT = path.resolve(path.dirname(SCRIPT), "..", "..");
const INSIDE_REPO_PATH = path.join(REPO_ROOT, "skills", "x.mjs");
const PRIVATE_PATH = "/Users/someone/private/x.md";

const roots = [];

function makeUa(graphNodes) {
  const root = mkdtempSync(path.join(tmpdir(), "ua-export-"));
  roots.push(root);
  const ua = path.join(root, ".ua");
  const out = path.join(root, "graph-data");
  mkdirSync(ua, { recursive: true });
  writeFileSync(
    path.join(ua, "knowledge-graph.json"),
    JSON.stringify(
      {
        version: "1.0.0",
        project: {
          name: "xuegen",
          languages: ["TypeScript"],
          frameworks: [],
          description: "测试图",
          analyzedAt: "2026-12-01T00:00:00.000Z",
          gitCommitHash: "0000000",
        },
        nodes: graphNodes,
        edges: [{ source: "a", target: "b", type: "calls", direction: "forward", weight: 0.5 }],
        layers: [{ id: "l1", name: "层一", description: "测试层", nodeIds: ["a", "b"] }],
        tour: [{ order: 1, title: "第一步", description: `${INSIDE_REPO_PATH} 是入口`, nodeIds: ["a"] }],
      },
      null,
      2,
    ),
    "utf8",
  );
  writeFileSync(
    path.join(ua, "meta.json"),
    JSON.stringify({ lastAnalyzedAt: "2026-12-01T00:00:00.000Z", gitCommitHash: "0000000", version: "2.9.8", analyzedFiles: 3 }),
    "utf8",
  );
  return { root, ua, out };
}

function run(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: "utf8",
    // 固定英文环境，和 CI 一致
    env: { ...process.env, LC_ALL: "en_US.UTF-8", NODE_OPTIONS: "" },
  });
}

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

test("仓库根绝对路径变成相对路径；说明文字和公开文件名不误拦", () => {
  // 本机上 REPO_ROOT 就是 /Users/gjy/pi-learning/xuegen；用计算值是为了让同一个测试在 Linux CI 也能跑。
  const explanatory = "扫描 /Users/、/home/ 等个人绝对路径";
  const publicScript = "公开文件名 bin/xuegen-data-root.mjs";
  const xuegenConfig = "配置 ~/.xuegen/skills/ 是说明文字";
  const { ua, out } = makeUa([
    { id: "a", type: "file", name: "x.mjs", filePath: INSIDE_REPO_PATH, summary: `入口 ${INSIDE_REPO_PATH}；${explanatory}；${publicScript}；${xuegenConfig}`, tags: [], complexity: "simple" },
    { id: "b", type: "module", name: "x", filePath: "skills/x.mjs", summary: "模块", tags: [], complexity: "simple" },
    { id: "c", type: "concept", name: "导出", summary: "概念", tags: [], complexity: "simple" },
  ]);

  const result = run(["--ua", ua, "--out", out]);
  assert.equal(result.status, 0, result.stderr);

  const graphText = readFileSync(path.join(out, "knowledge-graph.json"), "utf8");
  const metaText = readFileSync(path.join(out, "meta.json"), "utf8");
  assert.ok(!graphText.includes(REPO_ROOT), `图里还有仓库根：${graphText.slice(0, 200)}`);
  assert.ok(!metaText.includes(REPO_ROOT), "meta.json 里还有仓库根");
  assert.ok(graphText.includes(explanatory), "合法的 /Users/、/home/ 说明文字被误删或误拦");
  assert.ok(graphText.includes(publicScript), "公开文件名 bin/xuegen-data-root.mjs 被误删或误拦");
  assert.ok(graphText.includes(xuegenConfig), "合法的 ~/.xuegen/ 说明文字被误删或误拦");

  const node = JSON.parse(graphText).nodes[0];
  assert.equal(node.filePath, "skills/x.mjs");
  assert.ok(node.summary.includes("入口 skills/x.mjs"), `summary 不对：${node.summary}`);

  assert.match(result.stdout, /节点 3/);
  assert.match(result.stdout, /边 1/);
  assert.match(result.stdout, /层 1/);
  assert.match(result.stdout, /导览 1/);
});

test("残留 /Users/someone/private/x.md 时以退出码 1 失败且不写文件", () => {
  const { ua, out } = makeUa([
    { id: "a", type: "file", name: "x.mjs", filePath: "skills/x.mjs", summary: `残留 ${PRIVATE_PATH}`, tags: [], complexity: "simple" },
  ]);

  const result = run(["--ua", ua, "--out", out]);
  assert.equal(result.status, 1, `应该失败，实际 stdout=${result.stdout} stderr=${result.stderr}`);
  assert.match(result.stderr, /\/Users\/someone\/private\/x\.md/);
  assert.match(result.stderr, /knowledge-graph\.json/);

  assert.equal(existsSync(out), false, "失败时不应写出 graph-data");
});

test("缺 meta.json 时以退出码 1 失败且不写文件", () => {
  const { ua, out } = makeUa([
    { id: "a", type: "file", name: "x.mjs", filePath: "skills/x.mjs", summary: "入口", tags: [], complexity: "simple" },
  ]);
  rmSync(path.join(ua, "meta.json"));

  const result = run(["--ua", ua, "--out", out]);
  assert.equal(result.status, 1, `应该失败，实际 stdout=${result.stdout} stderr=${result.stderr}`);
  assert.match(result.stderr, /meta\.json/);
  assert.equal(existsSync(out), false, "失败时不应写出 graph-data");
});
