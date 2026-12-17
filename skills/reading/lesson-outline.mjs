#!/usr/bin/env node
import { execFile } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { parseToc, sectionPages } from "./book-toc.mjs";
import { bookOf, lessonAndNext } from "../course/close/brief.mjs";
import { readSchedule } from "../course/course-schedule.mjs";

const execFileAsync = promisify(execFile);
const FONT_REJECT_RE = /math|symbol|dingbat|pi/i;
const LABEL_RE =
  /^(Example|Theorem|Definition|Lemma|Corollary|Proposition|Principle|Algorithm|例|定理|定义|引理|推论)\s*(\d+(?:\.\d+)*)(?![0-9])(.*)$/i;
const NUMBERED_RE = /^\d+(?:\.\d+){1,3}\s+\S/;
const EXERCISE_RE = /exercise set|exercises|problems|test yourself|answers for test yourself|习题|练习/i;
const SYMBOL_TOKEN_RE = /^[+\-=|→←↔⇒⇔≤≥≠≈×÷±·∈∉⊆⊂∪∩¬∧∨∀∃∞∑∏√]+$/u;
const LABEL_KIND = {
  example: "example",
  algorithm: "example",
  例: "example",
  theorem: "theorem",
  lemma: "theorem",
  corollary: "theorem",
  proposition: "theorem",
  principle: "theorem",
  定理: "theorem",
  引理: "theorem",
  推论: "theorem",
  definition: "definition",
  定义: "definition",
};

function parseAttrs(text) {
  const attrs = {};
  const re = /([A-Za-z_][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  for (const match of text.matchAll(re)) attrs[match[1]] = match[2] ?? match[3];
  return attrs;
}

function decodeEntities(text) {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&amp;/g, "&");
}

function cleanText(markup) {
  const withoutTags = markup.replace(/<[^>]*>/g, "");
  const decoded = decodeEntities(withoutTags);
  return decoded.normalize("NFKC").replace(/\s+/g, " ").trim();
}

function sameFont(a, b) {
  if (a.fontId !== undefined && b.fontId !== undefined) return a.fontId === b.fontId;
  return a.size === b.size && a.family === b.family;
}

function labelKind(label) {
  const key = /^[A-Za-z]/.test(label) ? label.toLowerCase() : label;
  return LABEL_KIND[key] ?? null;
}

function labelKindOf(text) {
  const match = LABEL_RE.exec(text);
  if (match === null) return undefined;
  const rest = match[3].trim();
  if (text.includes(")") && !text.includes("(")) return null;
  const words = rest === "" ? [] : rest.split(/\s+/);
  if (words.length > 12) return null;
  if (/^[a-z]/.test(rest) && !rest.includes(":")) return null;
  return labelKind(match[1]);
}

function headingShape(line, bodySize) {
  if (line.size >= bodySize + 2 && !FONT_REJECT_RE.test(line.family)) return true;
  return NUMBERED_RE.test(line.text) && line.size >= bodySize && (line.bold || line.size > bodySize);
}

function classify(line, bodySize) {
  if (headingShape(line, bodySize) && EXERCISE_RE.test(line.text)) return "exercises";
  const label = labelKindOf(line.text);
  if (label !== undefined) return label;
  if (headingShape(line, bodySize)) return "heading";
  return null;
}

function validTitle(text) {
  const length = Array.from(text).length;
  if (length < 2 || length > 90) return false;
  if (/^\d+$/.test(text)) return false;
  const words = text.split(/\s+/).filter(Boolean);
  if (words.filter((word) => SYMBOL_TOKEN_RE.test(word)).length >= 2) return false;
  if (words.length > 1 && new Set(words.map((word) => word.toLowerCase())).size === 1) return false;
  return true;
}

function sectionOfPage(sections, page) {
  for (const section of sections) {
    if (page >= section.from && page <= section.to) return section.label;
  }
  return null;
}

export function outlineFromXml(xml, { offset = 0, sections = [] } = {}) {
  const fonts = new Map();
  const pages = [];
  const pageRe = /<page\b([^>]*)>([\s\S]*?)<\/page>/gi;
  for (const pageMatch of xml.matchAll(pageRe)) {
    const pageAttrs = parseAttrs(pageMatch[1]);
    const pdfPage = Number.parseInt(pageAttrs.number, 10);
    const pageHeight = Number.parseFloat(pageAttrs.height) || 0;
    const content = pageMatch[2];
    for (const fontMatch of content.matchAll(/<fontspec\b([^>]*?)\/?>/gi)) {
      const attrs = parseAttrs(fontMatch[1]);
      if (attrs.id === undefined) continue;
      fonts.set(attrs.id, {
        size: Number.parseFloat(attrs.size) || 0,
        family: attrs.family ?? "",
      });
    }
    const fragments = [];
    let seq = 0;
    for (const textMatch of content.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi)) {
      const attrs = parseAttrs(textMatch[1]);
      const markup = textMatch[2];
      const text = cleanText(markup);
      if (text === "") continue;
      const top = Number.parseFloat(attrs.top) || 0;
      if (pageHeight > 0 && (top <= pageHeight * 0.06 || top >= pageHeight * 0.94)) continue;
      const font = fonts.get(attrs.font) ?? { size: 0, family: "" };
      const height = Number.parseFloat(attrs.height) || font.size;
      fragments.push({
        page: pdfPage,
        top,
        left: Number.parseFloat(attrs.left) || 0,
        height,
        fontId: attrs.font,
        size: font.size,
        family: font.family,
        bold: /<(?:b|strong)\b/i.test(markup) || /bold/i.test(font.family),
        text,
        seq: seq++,
      });
    }
    pages.push({ pdfPage, fragments });
  }
  const allFragments = pages.flatMap((page) => page.fragments);
  const weights = new Map();
  for (const fragment of allFragments) {
    weights.set(fragment.size, (weights.get(fragment.size) ?? 0) + fragment.text.length);
  }
  let bodySize = 0;
  let bestWeight = -1;
  for (const [size, weight] of weights) {
    if (weight > bestWeight) {
      bestWeight = weight;
      bodySize = size;
    }
  }
  const allLines = [];
  for (const page of pages) {
    const sorted = [...page.fragments].sort((a, b) => a.top - b.top || a.left - b.left || a.seq - b.seq);
    const lines = [];
    for (let index = 0; index < sorted.length; index += 1) {
      const first = sorted[index];
      const group = [first];
      let next = index + 1;
      while (next < sorted.length && Math.abs(sorted[next].top - first.top) <= 2) {
        group.push(sorted[next]);
        next += 1;
      }
      const ordered = [...group].sort((a, b) => a.left - b.left || a.top - b.top || a.seq - b.seq);
      let main = ordered[0];
      for (const fragment of ordered) {
        if (Array.from(fragment.text).length > Array.from(main.text).length) main = fragment;
      }
      lines.push({
        page: first.page,
        top: first.top,
        height: main.height || main.size,
        fontId: main.fontId,
        size: main.size,
        family: main.family,
        bold: ordered.some((fragment) => fragment.bold),
        text: ordered
          .map((fragment) => fragment.text)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim(),
        seq: first.seq,
      });
      index = next - 1;
    }
    const merged = [];
    for (let index = 0; index < lines.length; index += 1) {
      let line = lines[index];
      if (classify(line, bodySize) === "heading" && index + 1 < lines.length) {
        const following = lines[index + 1];
        const gap = following.top - line.top;
        const limit = 1.6 * (line.height || line.size);
        if (sameFont(line, following) && gap > 0 && gap <= limit) {
          line = {
            ...line,
            bold: line.bold || following.bold,
            text: `${line.text} ${following.text}`.replace(/\s+/g, " ").trim(),
          };
          index += 1;
        }
      }
      merged.push(line);
    }
    allLines.push(...merged);
  }
  const textPages = new Map();
  for (const line of allLines) {
    if (!textPages.has(line.text)) textPages.set(line.text, new Set());
    textPages.get(line.text).add(line.page);
  }
  const candidates = [];
  let inExercises = false;
  for (const line of allLines) {
    const kind = classify(line, bodySize);
    if (kind === "exercises") inExercises = true;
    else if (kind === "heading") inExercises = false;
    if (textPages.get(line.text).size >= 3) continue;
    if (!validTitle(line.text)) continue;
    if (kind === null) continue;
    if (inExercises && (kind === "example" || kind === "theorem" || kind === "definition")) continue;
    const page = line.page - offset;
    const section = sectionOfPage(sections, page);
    if (section === null) continue;
    candidates.push({ page, top: line.top, seq: line.seq, kind, title: line.text, section });
  }
  candidates.sort((a, b) => a.page - b.page || a.top - b.top || a.seq - b.seq);
  const items = [];
  const seen = new Set();
  for (const candidate of candidates) {
    if (seen.has(candidate.title)) continue;
    seen.add(candidate.title);
    items.push({
      page: candidate.page,
      kind: candidate.kind,
      title: candidate.title,
      section: candidate.section,
    });
    if (items.length >= 120) break;
  }
  return { items };
}

function parseFrontmatter(text) {
  const lines = text.split("\n");
  const fields = {};
  let body = text;
  if (lines[0] === "---") {
    const end = lines.indexOf("---", 1);
    if (end !== -1) {
      for (const raw of lines.slice(1, end)) {
        const match = raw.match(/^([A-Za-z_][\w-]*):\s?(.*)$/);
        if (match === null) continue;
        let value = match[2].trim();
        if (
          value.length >= 2 &&
          ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
        ) {
          value = value.slice(1, -1).replace(/\\(["'\\])/g, "$1");
        }
        fields[match[1]] = value;
      }
      body = lines.slice(end + 1).join("\n");
    }
  }
  return { fields, body };
}

function lessonSections(toc, lesson) {
  const picked = [];
  const seen = new Set();
  for (const ref of [lesson.material, lesson.content]) {
    for (const section of sectionPages(toc, ref)) {
      if (seen.has(section.label)) continue;
      seen.add(section.label);
      picked.push(section);
    }
  }
  return picked;
}

function defaultRunPdftohtml(abs, fromPdf, toPdf) {
  return execFileAsync(
    "pdftohtml",
    ["-xml", "-i", "-stdout", "-q", "-f", String(fromPdf), "-l", String(toPdf), abs],
    { maxBuffer: 64 * 1024 * 1024, timeout: 30000, encoding: "utf8" },
  ).then((result) => result.stdout);
}

function isNoBinary(error) {
  return error?.code === "ENOENT" || /ENOENT/.test(error?.message ?? "");
}

export async function lessonOutline(
  vault,
  slug,
  today,
  { lesson: lessonId = null, runPdftohtml = defaultRunPdftohtml } = {},
) {
  const courseAbs = join(vault, "wiki", "courses", `${slug}.md`);
  const courseText = existsSync(courseAbs) ? readFileSync(courseAbs, "utf8") : "";
  let lesson;
  if (lessonId !== null) {
    const schedule = readSchedule(courseText);
    const row = schedule?.rows.find((item) => item.id === lessonId) ?? null;
    if (row === null) {
      return {
        lesson: null,
        book: null,
        items: [],
        counts: null,
        reason: "今天没有要上的课",
      };
    }
    lesson = {
      id: row.id,
      date: row.date,
      content: row.content,
      material: row.material,
      doneWhen: row.doneWhen,
    };
  } else {
    lesson = lessonAndNext(courseText, today).lesson;
  }
  if (lesson === null) {
    return {
      lesson: null,
      book: null,
      items: [],
      counts: null,
      reason: "今天没有要上的课",
    };
  }
  const slimLesson = { id: lesson.id, content: lesson.content };
  const book = bookOf(courseText);
  if (book === null) {
    return { lesson: slimLesson, book: null, items: [], counts: null, reason: "这门课没链书" };
  }
  const bookAbs = join(vault, "wiki", "shelf", `${book}.md`);
  const bookText = existsSync(bookAbs) ? readFileSync(bookAbs, "utf8") : "";
  const { fields, body } = parseFrontmatter(bookText);
  const file = fields.file ?? "";
  if (!/\.pdf$/i.test(file)) {
    return { lesson: slimLesson, book, items: [], counts: null, reason: "书页没有 PDF 文件" };
  }
  const toc = parseToc(body);
  const sections = lessonSections(toc, lesson);
  if (sections.length === 0) {
    return { lesson: slimLesson, book, items: [], counts: null, reason: "目录里没有这节的页码" };
  }
  const offsetRaw = Number.parseFloat(fields.page_offset ?? "");
  const offset = Number.isFinite(offsetRaw) ? offsetRaw : 0;
  const fromPdf = Math.min(...sections.map((section) => section.from)) + offset;
  const toPdf = Math.max(...sections.map((section) => section.to)) + offset;
  let xml;
  try {
    xml = await runPdftohtml(resolve(vault, file), fromPdf, toPdf);
  } catch (error) {
    if (isNoBinary(error)) {
      return { lesson: slimLesson, book, items: [], counts: null, reason: "本机没有 pdftohtml" };
    }
    throw error;
  }
  const { items } = outlineFromXml(xml, { offset, sections });
  if (items.length === 0) {
    return { lesson: slimLesson, book, items: [], counts: null, reason: "原书里抽不出小标题" };
  }
  const counts = { headings: 0, examples: 0, theorems: 0, definitions: 0, pages: 0 };
  for (const section of sections) counts.pages += Math.max(0, section.to - section.from + 1);
  for (const item of items) {
    if (item.kind === "heading") counts.headings += 1;
    else if (item.kind === "example") counts.examples += 1;
    else if (item.kind === "theorem") counts.theorems += 1;
    else if (item.kind === "definition") counts.definitions += 1;
  }
  return { lesson: slimLesson, book, items, counts, reason: null };
}

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) {
      positional.push(token);
      continue;
    }
    const key = token.slice(2);
    if (key === "json") {
      flags.json = true;
    } else {
      flags[key] = argv[index + 1];
      index += 1;
    }
  }
  return { positional, flags };
}

function localDate() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function printResult(result, json) {
  if (json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }
  if (result.items.length === 0) {
    process.stdout.write(`${result.reason ?? ""}\n`);
    return;
  }
  for (const item of result.items) {
    process.stdout.write(`p.${item.page} · ${item.kind} · ${item.title}\n`);
  }
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const [vaultArg, slug] = positional;
  if (!vaultArg || !slug) {
    process.stderr.write(
      "用法：node lesson-outline.mjs <库根> <slug> [--today YYYY-MM-DD] [--lesson <id>] [--json]\n",
    );
    process.exit(1);
  }
  const result = await lessonOutline(resolve(vaultArg), slug, flags.today ?? localDate(), {
    lesson: flags.lesson ?? null,
  });
  printResult(result, Boolean(flags.json));
}

function isMain() {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
}

if (isMain()) {
  main().catch((error) => {
    process.stderr.write(`lesson-outline: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
}
