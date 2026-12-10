#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AFTER_HEADING,
  COURSE_AFTER_FOLLOWERS,
  formatAfterRead,
  formatPageList,
  mergeAfterLines,
  parseAfterReads,
  parsePageList,
} from "../reading/shelf-after.mjs";
import { parseToc, sectionPages } from "../reading/book-toc.mjs";
import { addDays, isValidDate } from "./course-schedule.mjs";
import { AFTER_READ_DAY_CAP, afterReadParts } from "./after-plan.mjs";
import { commitInternal, gatherCheck, stageInternal } from "./close/staging.mjs";
import { localDate } from "./close/durable.mjs";

const BOOK_RE = /\[\[shelf\/([^\]|]+)/;

function fail(message) {
  process.stderr.write(`reschedule-after-456: ${message}\n`);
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
  if (result.ok) return result;
  const lines = result.problems.map((problem) => `  ${problem.path}: [${problem.kind}] ${problem.detail}`).join("\n");
  rmSync(staging, { recursive: true, force: true });
  fail(`校验未通过（什么都不写）：\n${lines}`);
}

function coursePages(vault) {
  const dir = join(vault, "wiki", "courses");
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md") && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort()
    .map((name) => ({ course: basename(name, ".md"), text: readFileSync(join(dir, name), "utf8") }));
}

function openRows(vault) {
  const rows = [];
  for (const { course, text } of coursePages(vault)) {
    const book = BOOK_RE.exec(text)?.[1] ?? null;
    for (const entry of parseAfterReads(text.split("\n"))) {
      if (entry.done) continue;
      rows.push({ course, book, entry });
    }
  }
  return rows.sort((a, b) => {
    if (a.entry.date !== b.entry.date) return a.entry.date < b.entry.date ? -1 : 1;
    if (a.course !== b.course) return a.course < b.course ? -1 : 1;
    return a.entry.index - b.entry.index;
  });
}

function tocOf(vault) {
  const cache = new Map();
  return (book) => {
    if (book === null) return [];
    if (!cache.has(book)) {
      const file = join(vault, "wiki", "shelf", `${book}.md`);
      cache.set(book, existsSync(file) ? parseToc(readFileSync(file, "utf8")) : []);
    }
    return cache.get(book);
  };
}

function fallbackParts(label, pagesText, startDate) {
  const pages = parsePageList(pagesText);
  if (pages.length === 0) return [{ label, pages: String(pagesText), date: startDate }];
  const count = Math.ceil(pages.length / AFTER_READ_DAY_CAP);
  const parts = [];
  for (let index = 0; index < count; index += 1) {
    parts.push({
      label: count === 1 ? label : `${label}（${index + 1}/${count}）`,
      pages: formatPageList(pages.slice(index * AFTER_READ_DAY_CAP, (index + 1) * AFTER_READ_DAY_CAP)),
      date: addDays(startDate, index),
    });
  }
  return parts;
}

function buildPlan(rows, vault, startDate) {
  const toc = tocOf(vault);
  let cursor = startDate;
  const scheduled = new Map();
  const planned = [];
  for (const row of rows) {
    const done = scheduled.get(row.course) ?? new Set();
    scheduled.set(row.course, done);
    const sections = sectionPages(toc(row.book), row.entry.label);
    const fresh = [];
    for (const section of sections) {
      const key = `${section.label}|${section.from}|${section.to}`;
      if (done.has(key)) continue;
      done.add(key);
      fresh.push(section);
    }
    let to;
    if (sections.length === 0) to = fallbackParts(row.entry.label, row.entry.pages, cursor);
    else if (fresh.length === 0) to = [];
    else to = afterReadParts(fresh, cursor);
    if (to.length > 0) cursor = addDays(to[to.length - 1].date, 1);
    planned.push({
      course: row.course,
      from: { label: row.entry.label, pages: row.entry.pages, date: row.entry.date },
      to,
    });
  }
  return planned;
}

function groupByCourse(planned) {
  const groups = new Map();
  for (const row of planned) {
    const rows = groups.get(row.course) ?? [];
    rows.push(row);
    groups.set(row.course, rows);
  }
  return groups;
}

function afterSection(lines) {
  const start = lines.findIndex((line) => line.trim() === AFTER_HEADING);
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^##\s/.test(line));
  return { start: start + 1, end: end === -1 ? lines.length : start + 1 + end };
}

function dropOpenLines(lines, course) {
  const range = afterSection(lines);
  if (range === null) return lines;
  const kept = [];
  for (let line = range.start; line < range.end; line += 1) {
    const [entry] = parseAfterReads([AFTER_HEADING, lines[line]]);
    if (entry !== undefined && entry.course === course && !entry.done) continue;
    kept.push(lines[line]);
  }
  if (kept.length === range.end - range.start) return lines;
  const copy = lines.slice();
  copy.splice(range.start, range.end - range.start, ...kept);
  return copy;
}

function rescheduleCourse(vault, workspace, course, rows) {
  const staging = stageInternal(vault, course, workspace, { kind: "plan" });
  pendingStaging = staging;
  const file = join(staging, "wiki", "courses", `${course}.md`);
  const lines = dropOpenLines(readFileSync(file, "utf8").split("\n"), course);
  const fresh = rows.flatMap((row) => row.to.map((part) => formatAfterRead({ ...part, course })));
  const merged = mergeAfterLines(lines, fresh, { followers: COURSE_AFTER_FOLLOWERS });
  writeFileSync(file, merged.body.join("\n"));
  const check = checkOrDrop(staging);
  if (check.changes.length === 0) {
    rmSync(staging, { recursive: true, force: true });
    pendingStaging = null;
    return { course, rows: rows.length, parts: 0, jj: "skipped" };
  }
  const out = commitInternal(staging, "重排课后读");
  pendingStaging = null;
  return { course, rows: rows.length, parts: fresh.length, jj: out.jj };
}

function planLines(planned) {
  const lines = [];
  for (const row of planned) {
    const from = `${row.course} ${row.from.label} pp.${row.from.pages} ${row.from.date}`;
    if (row.to.length === 0) {
      lines.push(`${from} → （已含在前面，删掉）`);
      continue;
    }
    for (const part of row.to) lines.push(`${from} → ${part.label} pp.${part.pages} ${part.date}`);
  }
  return lines;
}

function summaryLine(result) {
  return `${result.course}：重排 ${result.rows} 条成 ${result.parts} 份`;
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
    "把旧课后读按新规则重排：从明天起，页码改成整节，一天一份（超 20 页拆开）",
    "",
    "用法：",
    "  node reschedule-after-456.mjs <vault> --workspace <工作区> [--today YYYY-MM-DD] [--dry-run] [--json]",
    "",
    "读所有课程页 `## 课后读` 里没勾的行，按（原日期、课程、序号）排序；",
    "同一门课里排过的节不再排，整条都被包含的旧行直接删掉。",
    "书页 `## 目录` 里找不到这一节时按原页码拆成每天不超过 20 页的几份。",
    "正式跑时每门课一次计划暂存：删掉本课没勾的行，按新计划顺序加在节末，",
    "已勾的行原样不动；每门课一次提交。--dry-run 只算不写。",
  ].join("\n");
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
  const today = flags.today ?? localDate();
  if (!isValidDate(today)) fail(`--today 不是日期（YYYY-MM-DD）：${today}`);
  const dryRun = flags["dry-run"] === true;
  const json = flags.json === true;

  const rows = openRows(vault);
  if (rows.length === 0) {
    process.stdout.write(json ? `${JSON.stringify({ rows: [] })}\n` : "没有要重排的\n");
    return;
  }

  const planned = buildPlan(rows, vault, addDays(today, 1));
  if (dryRun) {
    process.stdout.write(json ? `${JSON.stringify({ rows: planned })}\n` : `${planLines(planned).join("\n")}\n`);
    return;
  }

  const groups = groupByCourse(planned);
  const results = [];
  for (const course of [...groups.keys()].sort()) {
    results.push(rescheduleCourse(vault, workspace, course, groups.get(course)));
  }
  if (json) process.stdout.write(`${JSON.stringify({ rows: planned, courses: results })}\n`);
  else process.stdout.write(`${results.map(summaryLine).join("\n")}\n`);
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
