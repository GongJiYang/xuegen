#!/usr/bin/env node
// 把旧书页 wiki/shelf/<书>.md 的 `## 课后读` 一次性搬进课程页 wiki/courses/<课>.md 的 `## 课后读`（#260）。
//   node migrate-after-260.mjs <vault> --workspace <工作区> [--dry-run] [--json]
//
// 用途：课后读现在只存课程页（1/4–3/4）；旧数据还在书页的 `## 课后读`。这里按每行的
// `entry.course` 分组，逐门课走计划暂存事务机（stage → 改暂存课程页/书页 → check → commit），
// 每门课一次提交，jj 记「迁移课后读 <slug> <日期>」。
// #260 一次性迁移，先在库副本上跑；真实库等用户核对、新版发布后由用户决定。
// 日期不重算：行里的排期日期与「读于」原样搬过去（排期顺延不改课后读日期，课后读日期以课程页为准）。
// 书页只删本课链着的那本（manifest.book，课程页第一个 [[shelf/<书>]]）里属于这门课的行；
// 来自别的书的行照样并进课程页，但那本书的行不删，结果里用 leftIn 提醒人手清。
// 无第三方依赖；暂存、校验、原子提交、上锁、看板、jj 全复用 close/staging.mjs。
import { existsSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AFTER_HEADING,
  COURSE_AFTER_FOLLOWERS,
  formatAfterRead,
  mergeAfterLines,
  parseAfterReads,
} from "../reading/shelf-after.mjs";
import { commitInternal, gatherCheck, loadManifest, stageInternal } from "./close/staging.mjs";

const BOOK_KIND = "book";

function fail(message) {
  process.stderr.write(`migrate-after-260: ${message}\n`);
  process.exit(1);
}

// 暂存建好到提交成功之间，任何失败——抛错或 fail() 直接 process.exit——都要删掉暂存：
// 不然 <ws>/.close/<slug>-* 留下未提交暂存，之后这门课的改计划/收课永远被
// 「已有未提交的暂存」挡住。checkOrDrop 与这里的 exit 钩子同责。
let pendingStaging = null;
process.on("exit", (code) => {
  if (code === 0 || pendingStaging === null) return;
  try {
    rmSync(pendingStaging, { recursive: true, force: true });
  } catch {
    /* 删不掉就留着，人能看到 */
  }
});

/** 提交前自查：校验不过就删掉暂存再报错（不留未提交暂存挡住下次迁移）。 */
function checkOrDrop(staging) {
  const { result } = gatherCheck(staging);
  if (result.ok) return;
  const lines = result.problems.map((problem) => `  ${problem.path}: [${problem.kind}] ${problem.detail}`).join("\n");
  rmSync(staging, { recursive: true, force: true });
  fail(`校验未通过（什么都不写）：\n${lines}`);
}

/** 书页 frontmatter 的单行 key: value（值可带引号）；没有 frontmatter 返回 null。 */
function frontmatterOf(text) {
  const lines = text.split("\n");
  if (lines[0] !== "---") return null;
  const end = lines.indexOf("---", 1);
  if (end === -1) return null;
  const fields = new Map();
  for (const raw of lines.slice(1, end)) {
    const match = raw.match(/^([A-Za-z_][\w-]*):\s?(.*)$/);
    if (!match) continue;
    const value = match[2].trim();
    fields.set(match[1], value.startsWith('"') && value.endsWith('"') && value.length >= 2 ? value.slice(1, -1) : value);
  }
  return fields;
}

/** `## 课后读` 一节的正文行区间（标题行之后到下一个 `## `）；没有这一节返回 null。 */
function afterSection(lines) {
  const start = lines.findIndex((line) => line.trim() === AFTER_HEADING);
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^##\s/.test(line));
  return { start: start + 1, end: end === -1 ? lines.length : start + 1 + end };
}

/** 遍历 wiki/shelf/*.md 里 frontmatter `kind: book` 的页 → [{ slug, text }]。 */
function shelfBooks(vault) {
  const dir = join(vault, "wiki", "shelf");
  if (!existsSync(dir)) return [];
  const books = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    const text = readFileSync(join(dir, entry.name), "utf8");
    const fields = frontmatterOf(text);
    if (fields === null || fields.get("kind") !== BOOK_KIND) continue;
    books.push({ slug: basename(entry.name, ".md"), text });
  }
  return books.sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
}

/** 书页 `## 课后读` 里属于这门课的行 → 分组：course → [{ book, entry }]。 */
function collectAfterReads(vault) {
  const groups = new Map();
  for (const { slug, text } of shelfBooks(vault)) {
    for (const entry of parseAfterReads(text.split("\n"))) {
      const rows = groups.get(entry.course) ?? [];
      rows.push({ book: slug, entry });
      groups.set(entry.course, rows);
    }
  }
  return groups;
}

/** 删掉书页 `## 课后读` 里属于这门课的行（标题行和别的课的行留着）；返回删了几行。 */
function dropCourseLines(lines, course) {
  const range = afterSection(lines);
  if (range === null) return { lines, removed: 0 };
  const kept = [];
  let removed = 0;
  for (let line = range.start; line < range.end; line += 1) {
    const [entry] = parseAfterReads([AFTER_HEADING, lines[line]]);
    if (entry !== undefined && entry.course === course) {
      removed += 1;
      continue;
    }
    kept.push(lines[line]);
  }
  if (removed === 0) return { lines, removed };
  const copy = lines.slice();
  copy.splice(range.start, range.end - range.start, ...kept);
  return { lines: copy, removed };
}

function summary(course, rows) {
  const books = [...new Set(rows.map((row) => row.book))].sort();
  const open = rows.filter((row) => !row.entry.done).length;
  return { books, open, done: rows.length - open };
}

function withLeftIn(result, leftIn) {
  return leftIn.length === 0 ? result : { ...result, leftIn };
}

/** 迁移一门课：暂存 → 课程页并行 → 书页删行 → 校验 → 提交（没有变化就什么都不写）。 */
function migrateCourse(vault, workspace, course, rows) {
  const { books, open, done } = summary(course, rows);
  const staging = stageInternal(vault, course, workspace, { kind: "plan" });
  pendingStaging = staging;
  const courseFile = join(staging, "wiki", "courses", `${course}.md`);
  const merged = mergeAfterLines(
    readFileSync(courseFile, "utf8").split("\n"),
    rows.map(({ entry }) => formatAfterRead(entry)),
    { followers: COURSE_AFTER_FOLLOWERS },
  );
  if (merged.added.length > 0) writeFileSync(courseFile, merged.body.join("\n"));

  // 只处理暂存里已有的书页：本课链着的那本（manifest.book）。
  const book = loadManifest(staging).book ?? null;
  const bookFile = book === null ? null : join(staging, "wiki", "shelf", `${book}.md`);
  const canDrop = bookFile !== null && existsSync(bookFile);
  if (canDrop) {
    const dropped = dropCourseLines(readFileSync(bookFile, "utf8").split("\n"), course);
    if (dropped.removed > 0) writeFileSync(bookFile, dropped.lines.join("\n"));
  }
  const leftIn = books.filter((name) => !canDrop || name !== book);

  const { result: check } = gatherCheck(staging);
  if (!check.ok) checkOrDrop(staging);
  if (check.changes.length === 0) {
    rmSync(staging, { recursive: true, force: true });
    pendingStaging = null;
    return { result: withLeftIn({ course, books, open, done, added: 0, doneAdded: 0 }, leftIn), warning: null };
  }
  const out = commitInternal(staging, "迁移课后读");
  pendingStaging = null;
  const doneAdded = merged.added.filter(
    (line) => parseAfterReads([AFTER_HEADING, line])[0].done,
  ).length;
  const result = withLeftIn(
    { course, books, open, done, added: merged.added.length, doneAdded },
    leftIn,
  );
  const warning = out.board === "ok" ? null : `看板未刷新：${out.board}`;
  return { result, warning };
}

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const key = arg.slice(2);
    if (["dry-run", "json", "help"].includes(key)) flags[key] = true;
    else {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) fail(`--${key} 缺少值`);
      flags[key] = value;
      i += 1;
    }
  }
  return { positional, flags };
}

function usage() {
  return [
    "把旧书页 `## 课后读` 搬进课程页（#260 一次性迁移，先在库副本上跑）",
    "",
    "用法：",
    "  node migrate-after-260.mjs <vault> --workspace <工作区> [--dry-run] [--json]",
    "",
    "按每行的课程 slug 分组，逐门课走计划暂存：并进课程页 `## 课后读`，",
    "删掉本课链着的书页里属于这门课的行；每门课一次提交。",
    "--dry-run 只算不写。再跑一次什么都不变。",
  ].join("\n");
}

function lineOf(result, dryRun) {
  if (result.skipped !== undefined) return `${result.course}：跳过（${result.skipped}）`;
  const moved = dryRun ? result.open + result.done : result.added;
  const read = dryRun ? result.done : result.doneAdded;
  const tail = result.leftIn === undefined ? "" : `；${result.leftIn.join("、")} 里还留着，请手动清`;
  return `${result.course}：搬 ${moved} 条（已读 ${read}）自 ${result.books.join("、")}${tail}`;
}

function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  if (flags.help) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  const vault = resolve(positional[0] ?? fail(`需要 <vault>\n${usage()}`));
  if (positional.length > 1) fail(`多余的参数：${positional.slice(1).join(" ")}`);
  if (!existsSync(join(vault, "wiki"))) fail(`不是库根（缺 wiki/）：${vault}`);
  const workspace = resolve(flags.workspace ?? fail("需要 --workspace <工作区>"));
  const dryRun = flags["dry-run"] === true;
  const json = flags.json === true;

  const groups = collectAfterReads(vault);
  const results = [];
  for (const course of [...groups.keys()].sort()) {
    const rows = groups.get(course);
    if (!existsSync(join(vault, "wiki", "courses", `${course}.md`))) {
      results.push({ course, skipped: "没有课程页" });
      continue;
    }
    if (dryRun) {
      const { books, open, done } = summary(course, rows);
      results.push({ course, books, open, done });
      continue;
    }
    const migrated = migrateCourse(vault, workspace, course, rows);
    results.push(migrated.result);
    if (!json && migrated.warning !== null) process.stdout.write(`${course}：${migrated.warning}\n`);
  }

  if (json) process.stdout.write(`${JSON.stringify({ courses: results })}\n`);
  else {
    for (const result of results) process.stdout.write(`${lineOf(result, dryRun)}\n`);
    if (dryRun) process.stdout.write("（--dry-run：只算，没写库）\n");
  }
}

// 主模块判定必须比真实路径：经符号链接调用时 argv[1] 与 import.meta.url 字面不同。
function isMain() {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
}

if (isMain()) {
  try {
    main();
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}
