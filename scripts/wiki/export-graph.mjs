#!/usr/bin/env node
// 把本机 Understand-Anything 的图导出成能进公开仓库的版本。
//
// 用法：
//   node scripts/wiki/export-graph.mjs [--ua <目录，默认 .ua>] [--out <默认 docs/wiki/graph-data>]
//
// 做的事：
//   1. 读 <ua>/knowledge-graph.json 与 <ua>/meta.json；
//   2. 把每个字符串里的仓库根本机绝对路径前缀去掉，变成仓库相对路径；
//   3. 扫一遍结果：只要还有形如 /Users/<用户名>/<至少一段> 的本机绝对路径，
//      就打印出现位置并以退出码 1 失败；
//   4. 写到 <out>/ 并打印节点数 / 边数 / 层数 / 导览步数。
//
// 这个目录要提交（GitHub Actions 拿它构建看板），所以第 3 步是硬闸门。
// 单独出现的 /Users/、代码说明里的 ~/.xuegen/、公开文件名 bin/xuegen-data-root.mjs
// 都不是本机绝对路径，不能拦。

import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SELF = realpathSync(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(path.dirname(SELF), "..", "..");

// macOS 本机绝对路径：/Users/ 后先有一个正常用户名，再至少有一段路径。
// 用户名限定在常见字符里，避免把说明文字「/Users/、/home/」里的顿号当成用户名。
const LOCAL_USERS_PATH_RE = /\/Users\/[A-Za-z0-9._-]+\/[^\s"'<>|)\]},;，。：、]+/u;

function parseArgs(argv) {
  const options = { ua: path.join(REPO_ROOT, ".ua"), out: path.join(REPO_ROOT, "docs/wiki/graph-data") };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--ua" || arg === "--out") {
      const value = argv[i + 1];
      if (!value) throw new Error(`${arg} 需要一个目录参数`);
      options[arg === "--ua" ? "ua" : "out"] = path.resolve(process.cwd(), value);
      i += 1;
    } else if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else {
      throw new Error(`不认识的参数：${arg}`);
    }
  }
  return options;
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 去掉仓库根的绝对路径前缀；根后面的相对部分保留。 */
function stripLocalPaths(text, repoRoot) {
  const root = repoRoot.endsWith(path.sep) ? repoRoot.slice(0, -1) : repoRoot;
  // 只有在路径边界上才算仓库根：后面是 /、空白、结尾或常见分隔符。
  // 这样不会把兄弟目录 <repo>-other 错当成仓库里的路径。
  const rootRe = new RegExp(`${escapeRegExp(root)}(?=\\/|\\s|$|["'<>|)\\]},;，。：、\`])\\/?`, "g");
  return text.replace(rootRe, "");
}

function sanitize(value, repoRoot) {
  if (typeof value === "string") return stripLocalPaths(value, repoRoot);
  if (Array.isArray(value)) return value.map((item) => sanitize(item, repoRoot));
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      out[sanitize(key, repoRoot)] = sanitize(item, repoRoot);
    }
    return out;
  }
  return value;
}

/** 递归找残留的本机 /Users 绝对路径，返回 [{ where, text }]。 */
function findLeaks(value, where = "$") {
  const hits = [];
  if (typeof value === "string") {
    if (LOCAL_USERS_PATH_RE.test(value)) hits.push({ where, text: value });
  } else if (Array.isArray(value)) {
    value.forEach((item, index) => hits.push(...findLeaks(item, `${where}[${index}]`)));
  } else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (LOCAL_USERS_PATH_RE.test(key)) hits.push({ where: `${where}.<key>`, text: key });
      hits.push(...findLeaks(item, `${where}.${key}`));
    }
  }
  return hits;
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

export function exportGraph({ ua, out, repoRoot = REPO_ROOT, log = console.log, error = console.error }) {
  const graphPath = path.join(ua, "knowledge-graph.json");
  const metaPath = path.join(ua, "meta.json");
  if (!existsSync(graphPath)) {
    error(`找不到 ${graphPath}：先在本机跑一次 /understand-anything:understand`);
    return 1;
  }
  if (!existsSync(metaPath)) {
    error(`找不到 ${metaPath}：understand-anything 的图谱元数据不完整，先重跑 /understand-anything:understand`);
    return 1;
  }

  const graph = sanitize(readJson(graphPath), repoRoot);
  const meta = sanitize(readJson(metaPath), repoRoot);

  const leaks = [...findLeaks(graph, "knowledge-graph.json"), ...findLeaks(meta, "meta.json")];
  if (leaks.length > 0) {
    error("导出结果里还有本机 /Users 绝对路径，已中止（没有写出任何文件）：");
    for (const hit of leaks.slice(0, 20)) {
      const text = hit.text.length > 200 ? `${hit.text.slice(0, 200)}…` : hit.text;
      error(`  ${hit.where}: ${text}`);
    }
    if (leaks.length > 20) error(`  …还有 ${leaks.length - 20} 处`);
    return 1;
  }

  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, "knowledge-graph.json"), `${JSON.stringify(graph, null, 2)}\n`, "utf8");
  writeFileSync(path.join(out, "meta.json"), `${JSON.stringify(meta, null, 2)}\n`, "utf8");

  log(`导出到 ${path.relative(repoRoot, out) || "."}`);
  log(`  节点 ${graph.nodes?.length ?? 0} / 边 ${graph.edges?.length ?? 0} / 层 ${graph.layers?.length ?? 0} / 导览 ${graph.tour?.length ?? 0} 步`);
  log("  meta.json 已导出");
  return 0;
}

function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    console.error("用法：node scripts/wiki/export-graph.mjs [--ua <目录>] [--out <目录>]");
    return 2;
  }
  if (options.help) {
    console.log("用法：node scripts/wiki/export-graph.mjs [--ua <目录，默认 .ua>] [--out <默认 docs/wiki/graph-data>]");
    return 0;
  }
  return exportGraph(options);
}

if (existsSync(process.argv[1] ?? "") && realpathSync(process.argv[1]) === SELF) {
  process.exitCode = main();
}
