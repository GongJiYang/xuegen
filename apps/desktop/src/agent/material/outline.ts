import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { cleanMaterialTitle, outlineToSections, type MaterialFormat, type MaterialSection, type MaterialStatus, type OutlineItem } from "../../shared/material.js";
import type { RunExecFile } from "../tools/run-script.js";
import { extractEpubOutline } from "./epub-outline.js";
import { commandFailure, runPoppler } from "./exec.js";
import { fileNameTitle } from "./file-title.js";
import { pdfTitleFromXml } from "./pdf-title.js";
import { cleanMarkupText, parseAttributes } from "./xml.js";

export interface PdfInfo {
  pages: number;
  title: string;
  author: string;
}

export interface MaterialOutline {
  format: MaterialFormat;
  title: string;
  author?: string;
  pages?: number;
  status: MaterialStatus;
  sections: MaterialSection[];
}

const OUTLINE_TOKEN = /<outline\b[^>]*>|<\/outline>|<item\b([^>]*)>([\s\S]*?)<\/item>/gi;
const EXT_RE = /\.(pdf|epub|md|markdown|txt)$/i;

export function parsePdfOutline(xml: string): OutlineItem[] {
  const items: OutlineItem[] = [];
  let depth = 0;
  for (const match of xml.matchAll(OUTLINE_TOKEN)) {
    const token = match[0];
    if (/^<outline\b/i.test(token)) {
      depth += 1;
      continue;
    }
    if (/^<\/outline/i.test(token)) {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth < 1) continue;
    const attrs = parseAttributes(match[1] ?? "");
    const page = Number.parseInt(attrs.page ?? "", 10);
    if (!Number.isFinite(page)) continue;
    items.push({ level: depth, title: cleanMarkupText(match[2] ?? ""), page });
  }
  return items;
}

export { fileNameTitle };

function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ");
}

function looksLikeFileName(title: string, filePath: string): boolean {
  const trimmed = title.trim();
  if (trimmed === "") return true;
  if (EXT_RE.test(trimmed)) return true;
  const full = normalizeName(basename(filePath));
  const base = normalizeName(basename(filePath).replace(/\.[^./]+$/, ""));
  const normalized = normalizeName(trimmed);
  return normalized === full || normalized === base;
}

function hasControlChars(text: string): boolean {
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 127) return true;
    if (code < 32 && code !== 9 && code !== 10 && code !== 13) return true;
  }
  return false;
}

function isGarbledTitle(title: string): boolean {
  if (/\uFFFD/.test(title)) return true;
  if (hasControlChars(title)) return true;
  if (/[ÃÂ][\u0080-\u00BF]|â€|ðŸ|þÿ|ÿþ/.test(title)) return true;
  const meaningful = title.match(/[\p{L}\p{N}]/gu);
  return meaningful === null || meaningful.length === 0;
}

function usablePdfTitle(title: string, filePath: string): string | null {
  const trimmed = title.replace(/\s+/g, " ").trim();
  if (trimmed === "" || looksLikeFileName(trimmed, filePath) || isGarbledTitle(trimmed)) return null;
  return trimmed;
}

export function cleanPdfTitle(title: string, filePath: string): string {
  return usablePdfTitle(title, filePath) ?? fileNameTitle(filePath);
}

export async function readPdfInfo(filePath: string, exec: RunExecFile = execFile): Promise<PdfInfo> {
  const result = await runPoppler(exec, "pdfinfo", ["-enc", "UTF-8", filePath]);
  if (!result.ok) throw new Error(`PDF 读不出来：${commandFailure(result)}`);
  const pagesMatch = /^Pages:[ \t]*(\d+)/m.exec(result.stdout);
  const pages = pagesMatch === null ? Number.NaN : Number.parseInt(pagesMatch[1] ?? "", 10);
  if (!Number.isFinite(pages) || pages < 1) throw new Error("PDF 读不出页数。");
  const title = /^Title:[ \t]*(.*)$/m.exec(result.stdout)?.[1]?.trim() ?? "";
  const author = /^Author:[ \t]*(.*)$/m.exec(result.stdout)?.[1]?.trim() ?? "";
  return { pages, title, author };
}

async function extractPdfOutline(filePath: string, exec: RunExecFile): Promise<MaterialOutline> {
  const info = await readPdfInfo(filePath, exec);
  const author = info.author.replace(/\s+/g, " ").trim();
  const xml = await runPoppler(exec, "pdftohtml", ["-xml", "-i", "-stdout", "-f", "1", "-l", "2", filePath]);
  const infoTitle = usablePdfTitle(info.title, filePath);
  const pageTitle = infoTitle === null && info.pages <= 60 && xml.ok ? pdfTitleFromXml(xml.stdout) : null;
  const title = infoTitle ?? pageTitle ?? fileNameTitle(filePath);
  const items = xml.ok ? parsePdfOutline(xml.stdout) : [];
  const sections = outlineToSections(items, info.pages);
  const base = {
    format: "pdf" as const,
    title,
    ...(author === "" ? {} : { author }),
    pages: info.pages,
  };
  if (sections.length >= 2) return { ...base, status: "ready", sections };
  const textResult = await runPoppler(exec, "pdftotext", ["-f", "1", "-l", "5", filePath, "-"]);
  const chars = textResult.ok ? textResult.stdout.replace(/\s+/g, "").length : 0;
  const status: MaterialStatus = chars >= 200 ? "needs-model" : "no-text";
  return {
    ...base,
    status,
    sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: info.pages }],
  };
}

function cleanMarkdownTitle(value: string): string {
  return cleanMaterialTitle(value);
}

export function parseMarkdownOutline(
  text: string,
  filePath: string,
): { title: string; sections: MaterialSection[] } {
  const normalized = text.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  if (normalized.endsWith("\n")) lines.pop();
  const total = Math.max(1, lines.length);
  const headings: { level: 1 | 2 | 3; title: string; line: number }[] = [];
  let firstTitle: string | null = null;
  lines.forEach((line, index) => {
    const match = /^(#{1,3})[ \t]+(.+?)\s*$/.exec(line);
    if (match === null) return;
    const title = cleanMarkdownTitle(match[2] ?? "");
    if (title === "") return;
    const depth = match[1]?.length ?? 1;
    const level: 1 | 2 | 3 = depth === 1 ? 1 : depth === 2 ? 2 : 3;
    if (level === 1 && firstTitle === null) firstTitle = title;
    headings.push({ level, title, line: index + 1 });
  });
  const fallback = fileNameTitle(filePath);
  const title = firstTitle ?? fallback;
  if (headings.length === 0) {
    return { title, sections: [{ id: "s1", level: 1, title: fallback, from: 1, to: total }] };
  }
  const sections = headings.map((heading, index) => {
    const next = headings[index + 1];
    const to = next === undefined ? total : Math.max(heading.line, next.line - 1);
    return { id: `s${index + 1}`, level: heading.level, title: heading.title, from: heading.line, to };
  });
  return { title, sections };
}

export async function extractOutline(
  filePath: string,
  exec: RunExecFile = execFile,
): Promise<MaterialOutline> {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".pdf")) return extractPdfOutline(filePath, exec);
  if (lower.endsWith(".epub")) return extractEpubOutline(filePath, exec);
  if (lower.endsWith(".md") || lower.endsWith(".markdown") || lower.endsWith(".txt")) {
    const text = await readFile(filePath, "utf8");
    const parsed = parseMarkdownOutline(text, filePath);
    return { format: "md", title: parsed.title, status: "ready", sections: parsed.sections };
  }
  throw new Error("现在只收 PDF、epub、Markdown");
}
