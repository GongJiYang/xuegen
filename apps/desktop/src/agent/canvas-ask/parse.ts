import { clip } from "../../shared/clip.js";
import {
  ANSWER_PARAGRAPH_MAX,
  ANSWER_SUMMARY_MAX,
  ANSWER_TITLE_MAX,
  ANSWER_TOTAL_MAX,
} from "../../shared/canvas-ask.js";
import { fixLiteralNewlines, parseRepairedJson } from "../canvas/json.js";
import { cleanCardTitle, fixTextttCode, normalizeMathParagraphs, visibleChars } from "../canvas/text.js";

export interface ParsedAskAnswer {
  title: string;
  paragraphs: string[];
  summary: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rawParagraphs(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    if (item.trim() === "") continue;
    out.push(item);
  }
  return out.length === 0 ? null : out;
}

function fitParagraphs(paragraphs: readonly string[]): string[] {
  const kept: string[] = [];
  let used = 0;
  for (const paragraph of paragraphs.slice(0, ANSWER_PARAGRAPH_MAX)) {
    const length = visibleChars(paragraph);
    if (used + length <= ANSWER_TOTAL_MAX) {
      kept.push(paragraph);
      used += length;
      continue;
    }
    if (kept.length === 0) {
      kept.push([...paragraph].slice(0, ANSWER_TOTAL_MAX).join(""));
    }
    break;
  }
  return kept;
}

export function parseAskAnswer(
  raw: string,
): { ok: true; value: ParsedAskAnswer } | { ok: false; reason: string } {
  const parsed = parseRepairedJson(raw);
  if (!parsed.ok) return parsed;
  if (!isRecord(parsed.value)) return { ok: false, reason: "输出不是对象" };
  if (typeof parsed.value.title !== "string" || parsed.value.title.trim() === "") {
    return { ok: false, reason: "没有写 title" };
  }
  if (typeof parsed.value.summary !== "string" || parsed.value.summary.trim() === "") {
    return { ok: false, reason: "没有写 summary" };
  }
  const rawItems = rawParagraphs(parsed.value.paragraphs);
  if (rawItems === null) return { ok: false, reason: "没有写 paragraphs" };
  const cleaned = rawItems.map((paragraph) => fixTextttCode(fixLiteralNewlines(paragraph)));
  const normalized = normalizeMathParagraphs(cleaned);
  const paragraphs = fitParagraphs(normalized);
  if (paragraphs.length === 0) return { ok: false, reason: "没有写 paragraphs" };
  return {
    ok: true,
    value: {
      title: clip(cleanCardTitle(parsed.value.title.trim()), ANSWER_TITLE_MAX),
      paragraphs,
      summary: clip(parsed.value.summary.trim(), ANSWER_SUMMARY_MAX),
    },
  };
}
