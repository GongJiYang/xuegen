import { clip, textOf } from "./clip.js";
import type { LessonNote, LessonReview } from "./lesson-calls.js";

export interface LessonCardView {
  n: number;
  total?: number | undefined;
  title: string;
  section?: string | undefined;
  pages?: { from: number; to: number } | undefined;
  covers: string[];
  paragraphs: string[];
  check?: string | undefined;
  terms: string[];
  review?: LessonReview | undefined;
  notes?: LessonNote[] | undefined;
}

const N_MAX = 60;
const TITLE_MAX = 60;
const SECTION_MAX = 20;
const PAGE_SPAN_MAX = 10;
const COVER_MAX = 80;
const PARAGRAPH_MAX = 600;
const PARAGRAPHS_MAX = 8;
const PARAGRAPH_TOTAL_MAX = 3000;
const CHECK_MAX = 200;
const TERM_MAX = 30;
const LIST_MAX = 8;

function stringList(value: unknown, itemMax: number): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const raw of value) {
    const text = textOf(raw);
    if (text === undefined) continue;
    const item = clip(text, itemMax);
    if (out.includes(item)) continue;
    out.push(item);
    if (out.length >= LIST_MAX) break;
  }
  return out;
}

function totalFrom(value: unknown, n: number): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value)) return undefined;
  if (value < n || value > N_MAX) return undefined;
  return value;
}

function pagesFrom(value: unknown): { from: number; to: number } | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as { from?: unknown; to?: unknown };
  const { from, to } = candidate;
  if (typeof from !== "number" || typeof to !== "number") return null;
  if (!Number.isInteger(from) || !Number.isInteger(to)) return null;
  if (from < 1 || to < 1 || from > to) return null;
  if (to - from + 1 > PAGE_SPAN_MAX) return null;
  return { from, to };
}

function fitBudget(paragraphs: string[]): string[] {
  const out: string[] = [];
  let used = 0;
  for (const paragraph of paragraphs) {
    const remaining = PARAGRAPH_TOTAL_MAX - used;
    if (remaining <= 0) break;
    const length = [...paragraph].length;
    if (length <= remaining) {
      out.push(paragraph);
      used += length;
      continue;
    }
    out.push(clip(paragraph, remaining - 1));
    used = PARAGRAPH_TOTAL_MAX;
    break;
  }
  return out;
}

function paragraphsFrom(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const raw of value) {
    const text = textOf(raw);
    if (text === undefined) continue;
    out.push(clip(text, PARAGRAPH_MAX));
    if (out.length >= PARAGRAPHS_MAX) break;
  }
  return fitBudget(out);
}

export function cardFromArgs(args: unknown): LessonCardView | null {
  if (typeof args !== "object" || args === null || Array.isArray(args)) return null;
  const candidate = args as {
    n?: unknown;
    total?: unknown;
    title?: unknown;
    section?: unknown;
    pages?: unknown;
    covers?: unknown;
    paragraphs?: unknown;
    check?: unknown;
    terms?: unknown;
  };
  const n = candidate.n;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > N_MAX) return null;
  const title = textOf(candidate.title);
  if (title === undefined) return null;
  const paragraphs = paragraphsFrom(candidate.paragraphs);
  if (paragraphs.length === 0) return null;
  const total = totalFrom(candidate.total, n);
  const section = textOf(candidate.section);
  const pages = pagesFrom(candidate.pages);
  const check = textOf(candidate.check);
  return {
    n,
    ...(total !== undefined ? { total } : {}),
    title: clip(title, TITLE_MAX),
    ...(section !== undefined ? { section: clip(section, SECTION_MAX) } : {}),
    ...(pages !== null ? { pages } : {}),
    covers: stringList(candidate.covers, COVER_MAX),
    paragraphs,
    ...(check !== undefined ? { check: clip(check, CHECK_MAX) } : {}),
    terms: stringList(candidate.terms, TERM_MAX),
  };
}
