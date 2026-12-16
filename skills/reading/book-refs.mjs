#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { existsSync, realpathSync } from "node:fs";
import { execFile } from "node:child_process";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { parseToc, sectionPages } from "./book-toc.mjs";
import { lessonsOfCourse } from "./shelf-overview.mjs";

const execFileAsync = promisify(execFile);
const NUM_SRC = String.raw`\d+(?:\.\d+)+`;
const EXCLUDE_RE = /(?:Figure|Fig\.?|Table|Exercise|Example|Eq\.?|Equation|图|表|例|习题)\s*$/i;

class CliError extends Error {
  constructor(message, code = 2) {
    super(message);
    this.code = code;
  }
}

function excludedBefore(text, index) {
  return EXCLUDE_RE.test(text.slice(Math.max(0, index - 24), index));
}

export function refsInText(text) {
  const source = String(text ?? "");
  const found = [];
  const push = (value, index) => {
    if (!excludedBefore(source, index)) found.push({ value, index });
  };
  const numbers = new RegExp(NUM_SRC, "g");
  const lists = new RegExp(String.raw`\bSections?\s+${NUM_SRC}(?:\s*(?:and|,|–|-|&|、)\s*${NUM_SRC})*`, "gi");
  for (const match of source.matchAll(lists)) {
    for (const number of match[0].matchAll(numbers)) {
      push(number[0], match.index + number.index);
    }
  }
  const marks = new RegExp(String.raw`§\s*(${NUM_SRC})`, "g");
  for (const match of source.matchAll(marks)) {
    push(match[1], match.index + match[0].lastIndexOf(match[1]));
  }
  const chinese = new RegExp(String.raw`(?:第\s*)?(${NUM_SRC})\s*节`, "g");
  for (const match of source.matchAll(chinese)) {
    push(match[1], match.index + match[0].indexOf(match[1]));
  }
  const see = new RegExp(String.raw`见\s*(${NUM_SRC})`, "g");
  for (const match of source.matchAll(see)) {
    push(match[1], match.index + match[0].lastIndexOf(match[1]));
  }
  found.sort((a, b) => a.index - b.index);
  const seen = new Set();
  const result = [];
  for (const item of found) {
    if (seen.has(item.value)) continue;
    seen.add(item.value);
    result.push(item.value);
  }
  return result;
}

function numericParts(label) {
  const match = new RegExp(NUM_SRC).exec(String(label));
  return match === null ? null : match[0].split(".");
}

export function resolveRef(ref, sectionLabels) {
  const target = numericParts(ref);
  if (target === null) return null;
  let best = null;
  let bestLength = 0;
  for (const label of Array.isArray(sectionLabels) ? sectionLabels : []) {
    const parts = numericParts(label);
    if (parts === null || parts.length > target.length) continue;
    if (!parts.every((part, index) => part === target[index])) continue;
    if (parts.length > bestLength) {
      best = label;
      bestLength = parts.length;
    }
  }
  return best;
}

export function sectionRefs(pages, toc, offset) {
  const list = Array.isArray(pages) ? pages : [];
  const shift = Number.isFinite(offset) ? offset : 0;
  const sections = [];
  for (const chapter of Array.isArray(toc) ? toc : []) {
    for (const section of Array.isArray(chapter.sections) ? chapter.sections : []) {
      sections.push(section);
    }
  }
  const labels = sections.map((section) => section.label);
  return sections.map((section) => {
    const refs = [];
    const seen = new Set();
    for (let page = section.from + shift; page <= section.to + shift; page += 1) {
      const text = list[page - 1];
      if (typeof text !== "string") continue;
      for (const raw of refsInText(text)) {
        const to = resolveRef(raw, labels);
        if (to === null || to === section.label || seen.has(to)) continue;
        seen.add(to);
        refs.push({ to, raw, page: page - shift });
      }
    }
    return { section: section.label, refs };
  });
}

export function forwardProblems(lessons, refsBySection, sectionLabels, sectionOrder = sectionLabels) {
  const known = new Set(Array.isArray(sectionLabels) ? sectionLabels : []);
  const rank = new Map();
  for (const label of Array.isArray(sectionOrder) ? sectionOrder : []) {
    if (!rank.has(label)) rank.set(label, rank.size);
  }
  const refs = new Map();
  for (const entry of Array.isArray(refsBySection) ? refsBySection : []) {
    refs.set(entry.section, Array.isArray(entry.refs) ? entry.refs : []);
  }
  const list = Array.isArray(lessons) ? lessons : [];
  const problems = [];
  const seen = new Set();
  list.forEach((lesson, index) => {
    const sections = Array.isArray(lesson.sections) ? lesson.sections : [];
    for (const section of sections) {
      const here = rank.get(section);
      if (here === undefined) continue;
      for (const ref of refs.get(section) ?? []) {
        const to = ref.to;
        if (known.size > 0 && !known.has(to)) continue;
        const there = rank.get(to);
        if (there === undefined || there >= here) continue;
        const some = list.findIndex((item) =>
          (Array.isArray(item.sections) ? item.sections : []).includes(to),
        );
        const key = `${lesson.id}\u0000${section}\u0000${to}`;
        if (seen.has(key)) continue;
        if (some === -1) {
          seen.add(key);
          problems.push({ kind: "missing", lesson: lesson.id, section, to, page: ref.page });
        } else if (some > index) {
          seen.add(key);
          problems.push({
            kind: "later",
            lesson: lesson.id,
            section,
            to,
            page: ref.page,
            laterLesson: list[some].id,
            laterDate: list[some].date,
          });
        }
      }
    }
  });
  return problems;
}

function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (match === null) return { file: null, page_offset: null };
  const body = match[1];
  const fileLine = /^file:\s*(.+)$/m.exec(body);
  const offsetLine = /^page_offset:\s*(.+)$/m.exec(body);
  const file = fileLine === null ? null : fileLine[1].trim().replace(/^["']|["']$/g, "") || null;
  const offset = offsetLine === null ? Number.NaN : Number.parseInt(offsetLine[1].trim(), 10);
  return { file, page_offset: Number.isFinite(offset) ? offset : null };
}

async function readPdfPages(path) {
  let stdout;
  try {
    ({ stdout } = await execFileAsync("pdftotext", ["-enc", "UTF-8", path, "-"], {
      maxBuffer: 512 * 1024 * 1024,
    }));
  } catch (error) {
    if (error !== null && typeof error === "object" && error.code === "ENOENT") {
      throw new CliError("没装 pdftotext（poppler），读不了 PDF 原文");
    }
    throw new CliError(`pdftotext 读取失败：${error instanceof Error ? error.message : String(error)}`);
  }
  return stdout.split("\f");
}

async function readBookRefs(vault, slug) {
  const pagePath = join(vault, "wiki", "shelf", `${slug}.md`);
  if (!existsSync(pagePath)) throw new CliError(`书房里没有 ${slug}（wiki/shelf/${slug}.md 不存在）`);
  const text = await readFile(pagePath, "utf8");
  const toc = parseToc(text);
  if (toc.length === 0) throw new CliError(`《${slug}》书页没有目录（## 目录），没法按节对照引用`);
  const frontmatter = parseFrontmatter(text);
  if (frontmatter.file === null) {
    throw new CliError(`《${slug}》书页缺 file：frontmatter 里要有 PDF 的库内路径（raw/…）`);
  }
  const pdf = join(vault, frontmatter.file);
  if (!existsSync(pdf)) throw new CliError(`找不到原书 PDF：${frontmatter.file}`);
  const pages = await readPdfPages(pdf);
  const offset = frontmatter.page_offset ?? 0;
  return { toc, sections: sectionRefs(pages, toc, offset) };
}

async function refsCommand(vault, slug, options) {
  const { sections } = await readBookRefs(vault, slug);
  if (options.json) {
    process.stdout.write(`${JSON.stringify(sections)}\n`);
    return 0;
  }
  const lines = sections.map((section) => {
    const refs = section.refs.map((ref) => `${ref.to}（p.${ref.page}）`).join("、");
    return `${section.section} ${refs === "" ? "没有引用别的节" : `用到 ${refs}`}`;
  });
  process.stdout.write(`${lines.length === 0 ? "这本书的目录里没有节" : lines.join("\n")}\n`);
  return 0;
}

async function checkCommand(vault, slug, options) {
  const path = join(vault, "wiki", "courses", `${slug}.md`);
  if (!existsSync(path)) throw new CliError(`没有这门课：wiki/courses/${slug}.md 不存在`);
  const text = await readFile(path, "utf8");
  const today = options.today === undefined ? localDate() : String(options.today);
  if (!isValidDate(today)) throw new CliError(`--today 日期非法：${today}`);
  const lessons = lessonsOfCourse(text, today);
  if (lessons === null) throw new CliError(`《${slug}》课程页没有排期表，没法对照课次`);
  const bookMatch = /\[\[shelf\/([^\]|]+)/.exec(text);
  if (bookMatch === null) throw new CliError(`《${slug}》课程页没有链着书房的书（[[shelf/…]]）`);
  const book = bookMatch[1].trim();
  const { toc, sections } = await readBookRefs(vault, book);
  const scheduled = lessons.map((lesson) => ({
    id: lesson.id,
    date: lesson.date,
    sections: sectionPages(toc, `${lesson.content} ${lesson.material}`).map((item) => item.label),
  }));
  const labels = toc.flatMap((chapter) => chapter.sections.map((section) => section.label));
  const problems = forwardProblems(scheduled, sections, labels, labels);
  if (options.json) {
    process.stdout.write(`${JSON.stringify({ course: slug, book, problems })}\n`);
    return problems.length === 0 ? 0 : 1;
  }
  if (problems.length === 0) {
    process.stdout.write("没有发现排在后面的前置章节\n");
    return 0;
  }
  const lines = problems.map((problem) => {
    const head = `${problem.lesson} ${problem.section} 用到 ${problem.to}（p.${problem.page}）`;
    if (problem.kind === "missing") return `${head}，但 ${problem.to} 没有排课`;
    return `${head}，但 ${problem.to} 排在 ${problem.laterLesson}（${problem.laterDate}）`;
  });
  const later = problems.filter((problem) => problem.kind === "later").length;
  lines.push(`共 ${problems.length} 条：书里在前、课程排在后 ${later} 条，没排 ${problems.length - later} 条`);
  process.stdout.write(`${lines.join("\n")}\n`);
  return 1;
}

function parseArgs(argv) {
  const positional = [];
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) {
      positional.push(token);
      continue;
    }
    const body = token.slice(2);
    if (body.includes("=")) {
      const equals = body.indexOf("=");
      options[body.slice(0, equals)] = body.slice(equals + 1);
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) {
      options[body] = true;
    } else {
      options[body] = next;
      i += 1;
    }
  }
  return { positional, options };
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(time)) return false;
  return new Date(time).toISOString().slice(0, 10) === value;
}

function localDate() {
  const now = new Date();
  const pad = (number) => String(number).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function usage() {
  return [
    "排课检查：原书里「见第 x.y 节」的引用有没有排在前面（只读）",
    "",
    "用法：",
    "  node book-refs.mjs refs <库根> <书slug> [--json]",
    "  node book-refs.mjs check <库根> <课程slug> [--today YYYY-MM-DD] [--json]",
  ].join("\n");
}

async function run(argv) {
  if (argv.length === 0 || argv[0] === "--help" || argv[0] === "-h") {
    process.stdout.write(`${usage()}\n`);
    return 0;
  }
  const command = argv[0];
  const { positional, options } = parseArgs(argv.slice(1));
  if (command === "refs") {
    const vault = resolve(positional[0] ?? "");
    const slug = positional[1];
    if (positional.length < 2) throw new CliError("refs 需要 <库根> <书slug>");
    return refsCommand(vault, slug, options);
  }
  if (command === "check") {
    const vault = resolve(positional[0] ?? "");
    const slug = positional[1];
    if (positional.length < 2) throw new CliError("check 需要 <库根> <课程slug>");
    return checkCommand(vault, slug, options);
  }
  throw new CliError(`未知命令：${command}`);
}

function isMain() {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
}

if (isMain()) {
  run(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      const code = error instanceof CliError ? error.code : 1;
      process.stderr.write(`book-refs: ${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = code;
    },
  );
}
