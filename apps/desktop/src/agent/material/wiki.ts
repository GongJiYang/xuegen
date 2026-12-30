import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { toPdfRange } from "../../shared/book-pages.js";
import { compareText } from "../../shared/text-order.js";
import type { OutlineItem } from "../../shared/material.js";

export const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

const ENTRY_RE = /^(\S+)\s+(.*?)\s*·\s*(.+)$/;
const PAGES_RE = /^pp?\.\s*(\d+)(?:\s*[–-]\s*(\d+))?$/;

export function parseFrontmatter(text: string): Record<string, string> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (match === null) return {};
  const out: Record<string, string> = {};
  for (const line of (match[1] ?? "").split(/\r?\n/)) {
    const field = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (field === null) continue;
    const key = field[1];
    if (key === undefined) continue;
    let value = (field[2] ?? "").trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

export function pageTitle(text: string, frontmatter: Record<string, string>, fallback: string): string {
  if (frontmatter.title !== undefined && frontmatter.title !== "") return frontmatter.title;
  const heading = /^#\s+(.+)$/m.exec(text);
  const title = heading?.[1]?.trim() ?? "";
  return title === "" ? fallback : title;
}

export function markdownFiles(dir: string): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md") && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort(compareText);
}

export function parsePageRange(value: string): { from: number; to: number } | null {
  const pages = PAGES_RE.exec(value.trim());
  if (pages === null) return null;
  const from = Number(pages[1]);
  const to = pages[2] === undefined ? from : Number(pages[2]);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  return { from, to };
}

function parseTocEntry(text: string): { label: string; title: string; from: number } | null {
  const match = ENTRY_RE.exec(text);
  if (match === null) return null;
  const range = parsePageRange(match[3] ?? "");
  if (range === null) return null;
  return { label: match[1] ?? "", title: (match[2] ?? "").trim(), from: range.from };
}

export function shelfTocItems(text: string, offset: number): OutlineItem[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const start = lines.findIndex((line) => line.trim() === "## 目录");
  if (start === -1) return [];
  const items: OutlineItem[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^##\s/.test(line)) break;
    const match = /^(\s*)-\s+(.+)$/.exec(line);
    if (match === null) continue;
    const entry = parseTocEntry((match[2] ?? "").trim());
    if (entry === null) continue;
    const indent = (match[1] ?? "").length;
    const level = indent === 0 ? 1 : 2;
    const title = [entry.label, entry.title].filter((part) => part !== "").join(" ");
    items.push({ level, title, page: toPdfRange({ from: entry.from, to: entry.from }, offset).from });
  }
  return items;
}

export interface ShelfPage {
  slug: string;
  title: string;
  subject: string;
  file: string;
  pageOffset: number | undefined;
  text: string;
}

export function readShelfPage(vault: string, slug: string): ShelfPage | null {
  if (!SLUG_RE.test(slug)) return null;
  const file = join(vault, "wiki", "shelf", `${slug}.md`);
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return null;
  }
  const frontmatter = parseFrontmatter(text);
  const offsetRaw = Number.parseInt(frontmatter.page_offset ?? "", 10);
  return {
    slug,
    title: pageTitle(text, frontmatter, slug),
    subject: frontmatter.subject ?? "",
    file: frontmatter.file ?? "",
    pageOffset: Number.isFinite(offsetRaw) ? offsetRaw : undefined,
    text,
  };
}

export function shelfPages(vault: string): ShelfPage[] {
  const dir = join(vault, "wiki", "shelf");
  return markdownFiles(dir)
    .filter((name) => name !== "index.md")
    .map((name) => readShelfPage(vault, basename(name, ".md")))
    .filter((page): page is ShelfPage => page !== null);
}

export function subjectTitles(vault: string): Record<string, string> {
  const dir = join(vault, "wiki", "subjects");
  const out: Record<string, string> = {};
  for (const name of markdownFiles(dir)) {
    const slug = basename(name, ".md");
    let text: string;
    try {
      text = readFileSync(join(dir, name), "utf8");
    } catch {
      continue;
    }
    const heading = /^#\s+(.+)$/m.exec(text)?.[1]?.trim() ?? "";
    const frontmatter = parseFrontmatter(text);
    const title = heading !== "" ? heading : (frontmatter.title ?? "");
    if (title !== "") out[slug] = title;
  }
  return out;
}

export interface PaperPage {
  slug: string;
  title: string;
  file: string;
  authors: string;
  year: string;
  url: string;
  text: string;
}

export function paperPages(vault: string): PaperPage[] {
  const dir = join(vault, "wiki", "knowledge", "sources");
  const pages: PaperPage[] = [];
  for (const name of markdownFiles(dir)) {
    const slug = basename(name, ".md");
    let text: string;
    try {
      text = readFileSync(join(dir, name), "utf8");
    } catch {
      continue;
    }
    const frontmatter = parseFrontmatter(text);
    pages.push({
      slug,
      title: pageTitle(text, frontmatter, slug),
      file: frontmatter.file ?? "",
      authors: frontmatter.authors ?? "",
      year: frontmatter.year ?? "",
      url: frontmatter.url ?? "",
      text,
    });
  }
  return pages;
}

export function matchShelfPage(vault: string, file: string): ShelfPage | null {
  return shelfPages(vault).find((page) => page.file === file) ?? null;
}

export function matchPaperPage(vault: string, file: string): PaperPage | null {
  return paperPages(vault).find((page) => page.file === file) ?? null;
}

export function vaultFileExists(vault: string, file: string): boolean {
  if (file === "") return false;
  if (file.startsWith("/") || file.includes("..")) return false;
  return existsSync(join(vault, file));
}
