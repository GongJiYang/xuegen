#!/usr/bin/env node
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

let pendingStaging = null;
process.on("exit", (code) => {
  if (code === 0 || pendingStaging === null) return;
  try {
    rmSync(pendingStaging, { recursive: true, force: true });
  } catch {}
});

function checkOrDrop(staging) {
  const { result } = gatherCheck(staging);
  if (result.ok) return;
  const lines = result.problems.map((problem) => `  ${problem.path}: [${problem.kind}] ${problem.detail}`).join("\n");
  rmSync(staging, { recursive: true, force: true });
  fail(`校验未通过（什么都不写）：\n${lines}`);
}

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

function afterSection(lines) {
  const start = lines.findIndex((line) => line.trim() === AFTER_HEADING);
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^##\s/.test(line));
  return { start: start + 1, end: end === -1 ? lines.length : start + 1 + end };
}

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
