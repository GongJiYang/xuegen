import { LINK_LABEL_MAX, LINK_WHY_MAX } from "../../shared/canvas-link.js";
import { fixLiteralNewlines, parseRepairedJson } from "../canvas/json.js";
import { fixTextttCode, normalizeMathParagraphs } from "../canvas/text.js";

export interface ParsedLink {
  to: number | null;
  fromQuote: string;
  newQuote: string;
  strength: number | null;
  label: string;
  reason: string;
}

export type ParseLinkResult =
  | { ok: true; value: ParsedLink }
  | { ok: false; reason: string }
  | { ok: "retry"; reason: string; value: ParsedLink };

const REASON_BANNED = /新卡|这张卡|\[\d+\]|卡\s*\d+/;
const REASON_RETRY = "reason 里不要提编号和『新卡』，用概念名";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function cleanLabel(value: string): string {
  let text = value.trim();
  const quotes = `"'“”‘’「」『』`;
  const tail = "。！？!?；;，,、.…：:";
  let changed = true;
  while (changed) {
    const before = text;
    while (text.length > 0 && quotes.includes(text[0] ?? "")) text = text.slice(1);
    while (
      text.length > 0 &&
      (quotes.includes(text[text.length - 1] ?? "") || tail.includes(text[text.length - 1] ?? ""))
    ) {
      text = text.slice(0, -1);
    }
    text = text.trim();
    changed = text !== before;
  }
  return text;
}

function normalizeReason(raw: string): string {
  const fixed = fixTextttCode(fixLiteralNewlines(raw.trim()));
  return normalizeMathParagraphs([fixed]).join("\n").trim();
}

function clipReason(text: string): string {
  const chars = [...text];
  if (chars.length <= LINK_WHY_MAX) return text;
  const slice = chars.slice(0, LINK_WHY_MAX).join("");
  let last = -1;
  for (let index = 0; index < slice.length; index += 1) {
    if ("。！？!?".includes(slice[index] ?? "")) last = index;
  }
  if (last >= 0) return slice.slice(0, last + 1).trim();
  return slice.trim();
}

function noLink(record: Record<string, unknown>): ParsedLink {
  return {
    to: null,
    fromQuote: textOf(record.from_quote),
    newQuote: textOf(record.new_quote),
    strength: typeof record.strength === "number" ? record.strength : null,
    label: "",
    reason: "",
  };
}

export function parseLinkResult(raw: string, candidateCount: number): ParseLinkResult {
  const parsed = parseRepairedJson(raw);
  if (!parsed.ok) return parsed;
  if (!isRecord(parsed.value)) return { ok: false, reason: "输出不是对象" };
  const record = parsed.value;
  if (record.to === null) return { ok: true, value: noLink(record) };
  const strength = record.strength;
  if (typeof strength !== "number" || !Number.isFinite(strength) || strength < 5) {
    return { ok: true, value: noLink(record) };
  }
  if (
    typeof record.to !== "number" ||
    !Number.isInteger(record.to) ||
    record.to < 1 ||
    record.to > candidateCount
  ) {
    return { ok: false, reason: `to 要是 1 到 ${candidateCount} 的整数` };
  }
  const label = cleanLabel(typeof record.label === "string" ? record.label : "");
  const labelLength = [...label].length;
  if (labelLength < 2) return { ok: false, reason: "label 至少 2 个字" };
  if (labelLength > LINK_LABEL_MAX) {
    return { ok: false, reason: `label 超过 ${LINK_LABEL_MAX} 字` };
  }
  const reasonRaw = typeof record.reason === "string" ? record.reason : "";
  if (reasonRaw.trim() === "") return { ok: false, reason: "没有写 reason" };
  const normalized = normalizeReason(reasonRaw);
  if (normalized === "") return { ok: false, reason: "没有写 reason" };
  const value: ParsedLink = {
    to: record.to,
    fromQuote: textOf(record.from_quote),
    newQuote: textOf(record.new_quote),
    strength,
    label,
    reason: clipReason(normalized),
  };
  if (REASON_BANNED.test(value.reason)) {
    return { ok: "retry", reason: REASON_RETRY, value };
  }
  return { ok: true, value };
}
