#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { doneIdsInLines } from "./done-ids.mjs";
import { feedbackOfLines, halfLearnedValueOf, isUnansweredLine, lessonOfRecordBlock } from "./record-lines.mjs";
import {
  VERIFY_ID_RE,
  firstKnownLessonId,
  isValidDate,
  newLessonIdsOf,
  readSchedule,
} from "./course-schedule.mjs";

export const SUMMARY_LABELS = ["学到哪", "还差什么", "下次从哪开始"];
const SUMMARY_LINE_RE = /^(?:-\s+)?(?:\*\*)?(学到哪|还差什么|下次从哪开始)(?:\*\*)?\s*[:：](?:\*\*)?\s*(.*)$/;
const CLOSE_TAG_RE = /[（(]\s*收课\s*[：:]([^）)]*)[）)]/u;
const RECORD_ID_RE = /^###\s+(\d{4}-\d{2}-\d{2}-\d{2})(?!\d)/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;
const ID_RE = /^\d{4}-\d{2}-\d{2}-\d{2}$/;
const RECORD_SUFFIX = "（见 course 技能 references/record.md）";

function blockHeading(block) {
  return typeof block?.heading === "string" ? block.heading : "";
}

function blockLines(block) {
  if (Array.isArray(block?.lines)) return block.lines;
  if (Array.isArray(block?.body)) return block.body;
  return [];
}

function normalizeKnownIds(knownIds) {
  if (knownIds instanceof Set) return knownIds;
  if (Array.isArray(knownIds)) return new Set(knownIds);
  return null;
}

export function recordIdOf(heading) {
  const match = RECORD_ID_RE.exec(typeof heading === "string" ? heading : "");
  return match === null ? null : match[1];
}

export function isCloseHeading(heading) {
  return CLOSE_TAG_RE.test(typeof heading === "string" ? heading : "");
}

export function parseSummaryLines(lines) {
  const found = {};
  for (const line of lines) {
    const match = SUMMARY_LINE_RE.exec(line);
    if (match === null) continue;
    if (!(match[1] in found)) found[match[1]] = match[2].trim();
  }
  return found;
}

export function hasSummaryLine(lines) {
  return Object.keys(parseSummaryLines(lines)).length > 0;
}

export function parseReached(content) {
  const value = typeof content === "string" ? content.trim() : "";
  const match = /^(没讲完|讲完了)([\s\S]*)$/.exec(value);
  if (match === null) return { prefix: null, separated: false, text: value, valid: false };
  const rest = match[2];
  const separated = /^\s*[·，,。.]\s*([\s\S]*)$/.exec(rest);
  if (separated === null) return { prefix: match[1], separated: false, text: rest.trim(), valid: false };
  const text = separated[1].trim();
  return { prefix: match[1], separated: true, text, valid: text.length > 0 };
}

export function summaryCharCount(text) {
  const value = typeof text === "string" ? text.trim() : "";
  let counted = "";
  for (let i = 0; i < value.length; ) {
    if (value.startsWith("$$", i)) {
      const end = value.indexOf("$$", i + 2);
      if (end !== -1) {
        counted += "□";
        i = end + 2;
        continue;
      }
    }
    if (value[i] === "$") {
      const end = value.indexOf("$", i + 1);
      if (end !== -1 && end > i + 1) {
        counted += "□";
        i = end + 1;
        continue;
      }
    }
    if (value.startsWith("[[", i)) {
      const end = value.indexOf("]]", i + 2);
      if (end !== -1) {
        const inner = value.slice(i + 2, end);
        const bar = inner.indexOf("|");
        counted += bar === -1 ? inner : inner.slice(bar + 1);
        i = end + 2;
        continue;
      }
    }
    const point = value.codePointAt(i);
    const char = String.fromCodePoint(point);
    counted += char;
    i += char.length;
  }
  return [...counted].length;
}

export function knownLessonIdsOf(courseText) {
  let schedule;
  try {
    schedule = readSchedule(courseText);
  } catch {
    return null;
  }
  if (schedule === null) return null;
  return new Set(newLessonIdsOf(schedule));
}

function lessonOfHeading(heading, knownIds) {
  const tag = CLOSE_TAG_RE.exec(heading);
  if (tag === null) return null;
  const ids = normalizeKnownIds(knownIds);
  if (ids === null || ids.size === 0) return null;
  return firstKnownLessonId(tag[1], ids);
}

function doneIdsOf(lines, lesson, knownIds) {
  const done = doneIdsInLines(lines, knownIds);
  if (lesson !== null) return done.has(lesson);
  for (const id of done) if (!VERIFY_ID_RE.test(id)) return true;
  return false;
}

export function summaryOf(block, knownIds = null) {
  const lines = blockLines(block);
  const parsed = parseSummaryLines(lines);
  if (SUMMARY_LABELS.some((name) => typeof parsed[name] !== "string" || parsed[name].trim() === "")) return null;
  const heading = blockHeading(block);
  const ids = normalizeKnownIds(knownIds);
  const lesson = lessonOfHeading(heading, ids);
  const done = doneIdsOf(lines, lesson, ids);
  const reached = parseReached(parsed["学到哪"]);
  if (reached.prefix === null) return null;
  const state = done ? "done" : reached.prefix === "没讲完" ? "partial" : "unverified";
  return {
    lesson,
    state,
    reached: reached.text,
    left: parsed["还差什么"].trim(),
    next: parsed["下次从哪开始"].trim(),
    verified: !lines.some(isUnansweredLine),
  };
}

function lengthProblem(id, name, text) {
  const count = summaryCharCount(text);
  if (count <= 40) return null;
  return `记录 ${id}「${name}」写了 ${count} 个字，超过 40 个字：删到 40 字以内${RECORD_SUFFIX}`;
}

export function summaryProblems(block, knownIds = null) {
  const lines = blockLines(block);
  const heading = blockHeading(block);
  const id = recordIdOf(heading) ?? heading.replace(/^###\s*/, "").trim();
  const parsed = parseSummaryLines(lines);
  const problems = [];
  for (const name of SUMMARY_LABELS) {
    if (typeof parsed[name] !== "string" || parsed[name].trim() === "") {
      problems.push(`记录 ${id} 缺「${name}」这一句：学到哪、还差什么、下次从哪开始三句都要写${RECORD_SUFFIX}`);
    }
  }
  const ids = normalizeKnownIds(knownIds);
  const lesson = lessonOfHeading(heading, ids);
  if (typeof parsed["学到哪"] === "string" && parsed["学到哪"].trim() !== "") {
    const reached = parseReached(parsed["学到哪"]);
    if (reached.prefix === null || !reached.separated || !reached.text) {
      problems.push(
        `记录 ${id}「学到哪」要以「讲完了」或「没讲完」开头，用「·」、逗号或句号隔开再写一句${RECORD_SUFFIX}`,
      );
    } else {
      const tooLong = lengthProblem(id, "学到哪", reached.text);
      if (tooLong !== null) problems.push(tooLong);
    }
  }
  for (const name of ["还差什么", "下次从哪开始"]) {
    if (typeof parsed[name] !== "string" || parsed[name].trim() === "") continue;
    const tooLong = lengthProblem(id, name, parsed[name]);
    if (tooLong !== null) problems.push(tooLong);
  }
  const reached = parseReached(parsed["学到哪"] ?? "");
  if (reached.prefix === "没讲完" && doneIdsOf(lines, lesson, ids)) {
    const target = lesson ?? "这一节";
    problems.push(`记录 ${id} 写了「完成：${target}」又写「没讲完」：没讲完就不写「完成：」这一行${RECORD_SUFFIX}`);
  }
  return problems;
}

function splitBlocks(lines, start) {
  const blocks = [];
  let current = null;
  for (const line of lines.slice(start + 1)) {
    if (/^##\s/.test(line)) break;
    const heading = /^###\s+(.+?)\s*$/.exec(line);
    if (heading !== null) {
      if (current !== null) blocks.push(current);
      current = { heading: line.trim(), lines: [] };
      continue;
    }
    if (current !== null) current.lines.push(line);
  }
  if (current !== null) blocks.push(current);
  return blocks;
}

function pageBlocks(text) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => /^##\s+Learning Record\s*$/.test(line));
  if (start === -1) return [];
  return splitBlocks(lines, start);
}

function archiveBlocks(recordsDir) {
  if (!existsSync(recordsDir)) return [];
  const blocks = [];
  for (const name of readdirSync(recordsDir).sort()) {
    if (!/^\d{4}-\d{2}\.md$/.test(name)) continue;
    const lines = readFileSync(join(recordsDir, name), "utf8").split("\n");
    blocks.push(...splitBlocks(lines, -1));
  }
  return blocks;
}

function findRecordBlock(text, recordsDir, id) {
  for (const block of pageBlocks(text)) {
    if (recordIdOf(block.heading) === id) return block;
  }
  for (const block of archiveBlocks(recordsDir)) {
    if (recordIdOf(block.heading) === id) return block;
  }
  return null;
}

function blockText(block) {
  if (block === null || block === undefined) return null;
  const lines = [...blockLines(block)];
  while (lines.length > 0 && lines[0].trim() === "") lines.shift();
  while (lines.length > 0 && lines[lines.length - 1].trim() === "") lines.pop();
  return lines.join("\n");
}

export function recordStatusOf(block, knownIds = null) {
  if (block === null || block === undefined) {
    return { exists: false, pending: false, done: false, verified: false, left: null, text: null, feedback: null };
  }
  const lines = blockLines(block);
  const heading = blockHeading(block);
  const ids = normalizeKnownIds(knownIds);
  const lesson = lessonOfRecordBlock({ heading, body: lines }, ids);
  return {
    exists: true,
    pending: heading.includes("小结待写"),
    done: doneIdsOf(lines, lesson, ids),
    verified: !lines.some(isUnansweredLine),
    left: halfLearnedValueOf(lines),
    text: blockText(block),
    feedback: feedbackOfLines(lines),
  };
}

function parseArgs(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    if (["json", "help", "status"].includes(key)) flags[key] = true;
    else {
      flags[key] = argv[i + 1];
      i += 1;
    }
  }
  return flags;
}

function fail(message) {
  process.stderr.write(`record-summary: ${message}\n`);
  process.exit(1);
}

function validRecordId(id) {
  return typeof id === "string" && ID_RE.test(id) && isValidDate(id.slice(0, 10));
}

function usage() {
  return "用法：node record-summary.mjs --vault <库> --slug <slug> --id YYYY-MM-DD-NN [--status] [--json]";
}

function main() {
  const flags = parseArgs(process.argv.slice(2));
  if (flags.help) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  if (!flags.vault) fail(`缺少 --vault\n${usage()}`);
  if (!flags.slug || !SLUG_RE.test(flags.slug)) fail(`slug 只能是小写字母、数字和连字符：${flags.slug ?? "（空）"}`);
  if (!validRecordId(flags.id)) fail(`--id 必须是 YYYY-MM-DD-NN：${flags.id ?? "（空）"}`);
  const vault = flags.vault;
  const slug = flags.slug;
  const id = flags.id;
  const pageFile = join(vault, "wiki", "courses", `${slug}.md`);
  if (!existsSync(pageFile)) fail(`没有这门课：wiki/courses/${slug}.md`);
  const text = readFileSync(pageFile, "utf8");
  const knownIds = knownLessonIdsOf(text);
  const recordsDir = join(vault, "wiki", "courses", slug, "records");
  const block = findRecordBlock(text, recordsDir, id);
  const summary = block === null ? null : summaryOf(block, knownIds);
  if (flags.status) {
    const status = { ...recordStatusOf(block, knownIds), summary };
    if (flags.json) {
      process.stdout.write(`${JSON.stringify(status)}\n`);
      return;
    }
    process.stdout.write(
      `存在：${status.exists ? "是" : "否"}\n待写：${status.pending ? "是" : "否"}\n完成：${status.done ? "是" : "否"}\n已验证：${status.verified ? "是" : "否"}\n只学了一半：${status.left ?? ""}\n`,
    );
    return;
  }
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(summary)}\n`);
    return;
  }
  if (summary === null) {
    process.stdout.write("没有这三句\n");
    return;
  }
  process.stdout.write(
    `学到哪：${summary.reached}\n还差什么：${summary.left}\n下次从哪开始：${summary.next}\n`,
  );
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
