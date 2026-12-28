#!/usr/bin/env node
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT_REPO = resolve(HERE, "..");
const MAX_BUFFER = 64 * 1024 * 1024;
const SCOPES = ["apps/desktop/", "skills/", "scripts/", "docs/wiki/"];
const EXTENSIONS = [".ts", ".tsx", ".mts", ".mjs", ".js"];
const VENDOR_PREFIX = "apps/desktop/src/renderer/skins/bear/vendor/";
const ALLOW_PREFIXES = [
  "eslint-disable",
  "eslint-enable",
  "@ts-expect-error",
  "@vitest-environment",
  "prettier-ignore",
  "@vite-ignore",
  "@__PURE__",
  "#__PURE__",
];
const DIFF_FLAGS = [
  "-U0",
  "--inter-hunk-context=0",
  "--no-color",
  "--no-ext-diff",
  "--no-textconv",
  "--src-prefix=a/",
  "--dst-prefix=b/",
  "--no-relative",
  "--find-renames",
  "-l0",
  "--diff-algorithm=myers",
  "--no-indent-heuristic",
];

function parseArgs(argv) {
  let root = SCRIPT_REPO;
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--root") {
      const value = argv[index + 1];
      if (!value) throw new Error("--root 缺少目录");
      root = resolve(value);
      index += 1;
    } else {
      throw new Error(`未知选项：${token}`);
    }
  }
  return { root };
}

function loadParser() {
  const require = createRequire(join(SCRIPT_REPO, "apps/desktop/package.json"));
  let tseslint;
  try {
    tseslint = require("typescript-eslint");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`加载不到 typescript-eslint（${reason}），请先在 apps/desktop 运行 npm ci`);
  }
  const parser = tseslint?.parser;
  if (!parser || typeof parser.parseForESLint !== "function") {
    throw new Error("加载不到 typescript-eslint 的 parser，请先在 apps/desktop 运行 npm ci");
  }
  return parser;
}

function resolveBaseSpec(env) {
  if (env.GITHUB_EVENT_NAME === "pull_request") {
    const baseRef = env.GITHUB_BASE_REF;
    if (!baseRef) throw new Error("取不到比较起点：GITHUB_BASE_REF 为空（pull_request）");
    return `origin/${baseRef}`;
  }
  if (env.GITHUB_EVENT_NAME === "push" && env.GITHUB_REF === "refs/heads/desktop") {
    const eventPath = env.GITHUB_EVENT_PATH;
    if (!eventPath) throw new Error("取不到比较起点：GITHUB_EVENT_PATH 为空（push desktop）");
    let payload;
    try {
      payload = JSON.parse(readFileSync(eventPath, "utf8"));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`取不到比较起点：读不了 GITHUB_EVENT_PATH（${reason}）`);
    }
    const before = payload?.before;
    if (typeof before !== "string" || before === "" || /^0+$/.test(before)) {
      throw new Error(`取不到比较起点：push desktop 的 before 无效（${String(before)}）`);
    }
    return before;
  }
  return "origin/desktop";
}

async function runGit(root, args) {
  const { stdout } = await execFileAsync("git", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: MAX_BUFFER,
  });
  return stdout;
}

async function resolveBaseCommit(root, baseSpec) {
  let stdout;
  try {
    stdout = await runGit(root, ["--literal-pathspecs", "merge-base", baseSpec, "HEAD"]);
  } catch (error) {
    const detail = String(error?.stderr ?? error?.message ?? "").trim();
    throw new Error(`取不到比较起点 ${baseSpec}（git merge-base 失败${detail ? `：${detail}` : ""}）`);
  }
  const commit = stdout.trim();
  if (!commit) throw new Error(`取不到比较起点 ${baseSpec}（merge-base 没有结果）`);
  return commit;
}

function parseNameStatus(stdout) {
  const tokens = stdout.split("\0");
  if (tokens.length > 0 && tokens[tokens.length - 1] === "") tokens.pop();
  const entries = [];
  let index = 0;
  while (index < tokens.length) {
    const status = tokens[index] ?? "";
    index += 1;
    if (status === "") continue;
    const code = status[0];
    if (code === "R" || code === "C") {
      const oldPath = tokens[index] ?? "";
      const newPath = tokens[index + 1] ?? "";
      index += 2;
      entries.push({ code, oldPath, newPath });
    } else {
      const path = tokens[index] ?? "";
      index += 1;
      entries.push({ code, oldPath: null, newPath: path });
    }
  }
  return entries;
}

function inScope(path) {
  if (!SCOPES.some((prefix) => path.startsWith(prefix))) return false;
  if (!EXTENSIONS.some((extension) => path.endsWith(extension))) return false;
  if (path.startsWith(VENDOR_PREFIX) && path.endsWith(".js")) return false;
  return true;
}

async function changedLinesForFile(root, base, paths) {
  const stdout = await runGit(root, [
    "--literal-pathspecs",
    "diff",
    ...DIFF_FLAGS,
    base,
    "--",
    ...paths,
  ]);
  const lines = new Set();
  for (const line of stdout.split("\n")) {
    if (!line.startsWith("@@ ")) continue;
    const match = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (!match) continue;
    const start = Number(match[1]);
    const count = match[2] === undefined ? 1 : Number(match[2]);
    for (let offset = 0; offset < count; offset += 1) lines.add(start + offset);
  }
  return lines;
}

async function collectChangedFiles(root, base) {
  const files = new Map();
  const nameStatus = await runGit(root, [
    "--literal-pathspecs",
    "diff",
    ...DIFF_FLAGS,
    "--name-status",
    "-z",
    "--diff-filter=ACMRT",
    base,
    "--",
    ...SCOPES,
  ]);
  for (const entry of parseNameStatus(nameStatus)) {
    const { code, oldPath, newPath } = entry;
    if (!inScope(newPath)) continue;
    const paths = code === "R" && oldPath ? [oldPath, newPath] : [newPath];
    const changed = await changedLinesForFile(root, base, paths);
    if (changed.size === 0) continue;
    files.set(newPath, changed);
  }
  const untracked = await runGit(root, [
    "--literal-pathspecs",
    "ls-files",
    "--others",
    "--exclude-standard",
    "-z",
    "--",
    ...SCOPES,
  ]);
  for (const path of untracked.split("\0")) {
    if (!path || !inScope(path)) continue;
    files.set(path, null);
  }
  return files;
}

function isToolDirective(comment, source) {
  if (comment.type === "Line") {
    const raw = source.slice(comment.range[0], comment.range[1]);
    if (raw.startsWith("/// <reference")) return true;
  }
  const value = typeof comment.value === "string" ? comment.value : "";
  const normalized = value.replace(/^[\s*]+/, "");
  return ALLOW_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

function snippetOf(source, comment) {
  const raw = source.slice(comment.range[0], comment.range[1]);
  const first = raw.split(/\r?\n/)[0] ?? "";
  const trimmed = first.trim();
  return trimmed.length > 80 ? `${trimmed.slice(0, 80)}…` : trimmed;
}

function firstChangedLine(comment, changed) {
  const start = comment.loc.start.line;
  const end = comment.loc.end.line;
  if (changed === null) return start;
  for (let line = start; line <= end; line += 1) {
    if (changed.has(line)) return line;
  }
  return null;
}

function scanFile(parser, root, path, source, changed) {
  let parsed;
  try {
    parsed = parser.parseForESLint(source, {
      filePath: join(root, path),
      loc: true,
      range: true,
      comment: true,
      ecmaFeatures: { jsx: path.endsWith(".tsx") },
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { hits: [], parseError: `${path}: 解析失败：${reason.replace(/\s+/g, " ").trim()}` };
  }
  const comments = parsed?.ast?.comments ?? [];
  const hits = [];
  for (const comment of comments) {
    if (!comment?.loc || !comment.range) continue;
    if (isToolDirective(comment, source)) continue;
    const line = firstChangedLine(comment, changed);
    if (line === null) continue;
    hits.push({ path, line, snippet: snippetOf(source, comment) });
  }
  return { hits, parseError: null };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const parser = loadParser();
  const baseSpec = resolveBaseSpec(process.env);
  const base = await resolveBaseCommit(options.root, baseSpec);
  const files = await collectChangedFiles(options.root, base);
  const hits = [];
  const parseErrors = [];
  for (const path of [...files.keys()].sort()) {
    const changed = files.get(path) ?? null;
    let source;
    try {
      source = await readFile(join(options.root, path), "utf8");
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      parseErrors.push(`${path}: 读取失败：${reason}`);
      continue;
    }
    const result = scanFile(parser, options.root, path, source, changed);
    hits.push(...result.hits);
    if (result.parseError) parseErrors.push(result.parseError);
  }
  hits.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : a.line - b.line));
  const lines = [];
  for (const hit of hits) lines.push(`${hit.path}:${hit.line}  ${hit.snippet}`);
  for (const error of parseErrors) lines.push(error);
  if (hits.length > 0) lines.push("把注释删掉，为什么这样写写进 PR 的「伪代码」。");
  lines.push(`lint-comments: ${hits.length} 处`);
  process.stdout.write(`${lines.join("\n")}\n`);
  process.exit(hits.length > 0 || parseErrors.length > 0 ? 1 : 0);
}

main().catch((error) => {
  process.stderr.write(`lint-comments: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
