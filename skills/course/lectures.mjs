#!/usr/bin/env node
// 讲义数据（只读，不写文件）：一个科目的每门课有哪些上课原文（`lectures/raw/`）
// 和已整理的讲义（`lectures/`），原文再配上当天学习记录里「完成：」的课次与排期表里的
// 主题，给科目页「讲义」页签用。讲义正文用现成的 `wiki.read` 读。
//   node lectures.mjs list <库根> <科目id> [--json]
import { readFile, readdir } from "node:fs/promises";
import { existsSync, realpathSync } from "node:fs";
import { basename, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { recordBlocks, subjectOf } from "./close/rules.mjs";
import { readSchedule } from "./course-schedule.mjs";

const SUBJECT_ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const DONE_LINE_RE = /完成[:：]\s*(.+)$/;

function fail(message) {
  process.stderr.write(`lectures: ${message}\n`);
  process.exit(1);
}

/** frontmatter 的 key: value（单行）；没有 frontmatter 返回 null。 */
function frontmatter(text) {
  const lines = text.split("\n");
  if (lines[0]?.trim() !== "---") return null;
  const end = lines.indexOf("---", 1);
  if (end === -1) return null;
  const fields = {};
  for (const line of lines.slice(1, end)) {
    const match = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (match) fields[match[1]] = match[2].trim();
  }
  return fields;
}

function unquote(value) {
  if (value.length < 2) return value;
  const first = value[0];
  const last = value[value.length - 1];
  if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
    return value.slice(1, -1).replace(/\\(["\\])/g, "$1");
  }
  return value;
}

/** 单行 YAML 数组 `["…", "…"]` 的内层 → 字符串数组；逗号在引号或括号里不算分隔。 */
function splitInlineArray(inner) {
  const parts = [];
  let current = "";
  let quote = null;
  let depth = 0;
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (quote !== null) {
      current += ch;
      if (ch === quote && inner[i - 1] !== "\\") quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === "[" || ch === "(") {
      depth += 1;
      current += ch;
    } else if (ch === "]" || ch === ")") {
      depth -= 1;
      current += ch;
    } else if (ch === "," && depth === 0) {
      parts.push(unquote(current.trim()));
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim() !== "") parts.push(unquote(current.trim()));
  return parts.filter((part) => part !== "");
}

/** frontmatter 的 `sources:` → 字符串数组；没有或解析不出返回 []。 */
function sourcesOf(text) {
  const lines = text.split("\n");
  if (lines[0]?.trim() !== "---") return [];
  const end = lines.indexOf("---", 1);
  if (end === -1) return [];
  const at = lines.slice(1, end).findIndex((line) => /^sources:\s*/.test(line));
  if (at === -1) return [];
  const inline = lines.slice(1, end)[at].replace(/^sources:\s*/, "").trim();
  if (inline !== "") {
    if (inline === "[]") return [];
    if (inline.startsWith("[") && inline.endsWith("]")) return splitInlineArray(inline.slice(1, -1));
    return [unquote(inline)];
  }
  const out = [];
  for (const line of lines.slice(at + 2, end)) {
    if (line.trim() === "") continue;
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item === null) break;
    out.push(unquote(item[1].trim()));
  }
  return out;
}

/** 课程页第一个 `# ` 标题；没有返回 slug。 */
function titleOf(text, slug) {
  const line = text.split("\n").find((item) => item.startsWith("# "));
  return line === undefined ? slug : line.slice(2).trim();
}

/** 一块学习记录正文里「完成：」列出的课次 id（按出现顺序去重）。 */
function completedIds(block) {
  const ids = [];
  for (const line of block.body) {
    const match = line.match(DONE_LINE_RE);
    if (!match) continue;
    for (const id of match[1].split(/[,，、\s]+/)) {
      const trimmed = id.trim();
      if (trimmed && !ids.includes(trimmed)) ids.push(trimmed);
    }
  }
  return ids;
}

/** 目录下的 .md 文件名（跳过子目录与 `.` 开头）；目录不存在返回 []。 */
async function markdownFiles(dir) {
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md") && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort();
}

/** 这门课某天的学习记录（课程页 + records 归档）→ 完成课次 id 数组。 */
function lessonsOnDate(blocks, date) {
  const prefix = `### ${date}-`;
  const ids = [];
  for (const block of blocks) {
    if (!block.heading.startsWith(prefix)) continue;
    for (const id of completedIds(block)) if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** 一个科目的课程 slug：`wiki/courses/*.md` 里 Relationships 指向该科目的。 */
async function courseSlugs(root, subject) {
  const dir = join(root, "wiki", "courses");
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const slugs = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".md") || entry.name.startsWith(".")) continue;
    const slug = basename(entry.name, ".md");
    const text = await readFile(join(dir, entry.name), "utf8").catch(() => null);
    if (text === null) continue;
    if (subjectOf(text) !== subject) continue;
    slugs.push(slug);
  }
  return slugs;
}

/** 一门课的原文列表：每份 `lectures/raw/*.md` 配上当天课次与主题，按日期倒序。 */
async function rawLectures(root, slug, blocks, schedule) {
  const dir = join(root, "wiki", "courses", slug, "lectures", "raw");
  const rows = [];
  for (const name of await markdownFiles(dir)) {
    const text = await readFile(join(dir, name), "utf8").catch(() => null);
    if (text === null) continue;
    const fields = frontmatter(text) ?? {};
    const date = fields.date ?? "";
    const lessons = date === "" ? [] : lessonsOnDate(blocks, date);
    const topic = topicOf(lessons, schedule);
    rows.push({
      path: posix.join("wiki", "courses", slug, "lectures", "raw", name),
      date,
      session: fields.session ?? null,
      lessons,
      topic,
    });
  }
  return rows.sort((a, b) => compareDateDesc(a.date, b.date));
}

/** 第一个课次在排期表里的「内容」列；没有课次或找不到返回 null。 */
function topicOf(lessons, schedule) {
  if (lessons.length === 0 || schedule === null) return null;
  const row = schedule.rows.find((item) => item.id === lessons[0]);
  return row === undefined ? null : (row.content ?? null);
}

/** 一门课的讲义列表：`lectures/*.md`（不含 raw/），按日期倒序。 */
async function noteLectures(root, slug) {
  const dir = join(root, "wiki", "courses", slug, "lectures");
  const rows = [];
  for (const name of await markdownFiles(dir)) {
    const text = await readFile(join(dir, name), "utf8").catch(() => null);
    if (text === null) continue;
    const fields = frontmatter(text) ?? {};
    rows.push({
      path: posix.join("wiki", "courses", slug, "lectures", name),
      title: fields.title ?? name.replace(/\.md$/, ""),
      date: fields.date ?? "",
      sources: sourcesOf(text),
    });
  }
  return rows.sort((a, b) => compareDateDesc(a.date, b.date));
}

function compareDateDesc(a, b) {
  if (a === b) return 0;
  return a < b ? 1 : -1;
}

export async function list(root, subject) {
  const courses = [];
  for (const slug of await courseSlugs(root, subject)) {
    const courseText = await readFile(join(root, "wiki", "courses", `${slug}.md`), "utf8").catch(() => null);
    if (courseText === null) continue;
    const blocks = [...recordBlocks(courseText)];
    for (const name of await markdownFiles(join(root, "wiki", "courses", slug, "records"))) {
      const text = await readFile(join(root, "wiki", "courses", slug, "records", name), "utf8").catch(() => null);
      if (text !== null) blocks.push(...recordBlocks(text, { whole: true }));
    }
    let schedule = null;
    try {
      schedule = readSchedule(courseText);
    } catch {
      schedule = null;
    }
    courses.push({
      slug,
      title: titleOf(courseText, slug),
      raw: await rawLectures(root, slug, blocks, schedule),
      notes: await noteLectures(root, slug),
    });
  }
  return { subject, courses };
}

/** 主模块判定必须比真实路径，否则经符号链接调用时静默不执行（见 course-parse.mjs）。 */
function isMain() {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
}

if (isMain()) {
  const [command, ...args] = process.argv.slice(2);
  const usage = "用法：node lectures.mjs list <库根> <科目id> [--json]";
  if (command !== "list") fail(usage);
  const positional = [];
  let json = false;
  for (const arg of args) {
    if (arg === "--json") {
      json = true;
      continue;
    }
    if (arg.startsWith("--")) fail(`未知参数：${arg}`);
    positional.push(arg);
  }
  if (positional.length < 2) fail(`${command} 需要库根与科目 id`);
  if (positional.length > 2) fail(`多余参数：${positional.slice(2).join(" ")}`);
  const root = resolve(positional[0]);
  if (!existsSync(root)) fail(`库根不存在：${root}`);
  const subject = positional[1];
  if (!SUBJECT_ID_RE.test(subject)) fail(`科目 id 非法：${subject || "缺值"}`);
  const result = await list(root, subject);
  if (json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    process.stdout.write(`${subject}｜${result.courses.length} 门课\n`);
    for (const course of result.courses) {
      process.stdout.write(`${course.title}（${course.slug}）｜原文 ${course.raw.length}｜讲义 ${course.notes.length}\n`);
    }
  }
}
