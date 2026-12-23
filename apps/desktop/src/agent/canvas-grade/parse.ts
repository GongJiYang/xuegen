import { GRADE_TEXT_MAX, type GradeVerdict } from "../../shared/canvas-ask.js";
import { fixLiteralNewlines, parseRepairedJson } from "../canvas/json.js";
import { fixTextttCode, visibleChars } from "../canvas/text.js";

export interface ParsedGradeResult {
  verdict: GradeVerdict;
  text: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isVerdict(value: unknown): value is GradeVerdict {
  return value === "right" || value === "partial" || value === "wrong";
}

function sliceVisible(text: string, max: number): string {
  const chars = [...text];
  if (chars.length <= max) return text;
  return chars.slice(0, max).join("");
}

export function parseGradeResult(
  raw: string,
): { ok: true; value: ParsedGradeResult } | { ok: false; reason: string } | { ok: "retry"; reason: string; value: ParsedGradeResult } {
  const parsed = parseRepairedJson(raw);
  if (!parsed.ok) return parsed;
  if (!isRecord(parsed.value)) return { ok: false, reason: "输出不是对象" };
  if (!isVerdict(parsed.value.verdict)) return { ok: false, reason: "verdict 只能是 right、partial 或 wrong" };
  if (typeof parsed.value.text !== "string" || parsed.value.text.trim() === "") {
    return { ok: false, reason: "没有写 text" };
  }
  const text = fixTextttCode(fixLiteralNewlines(parsed.value.text.trim()));
  const length = visibleChars(text);
  if (length > GRADE_TEXT_MAX) {
    return {
      ok: "retry",
      reason: `text 现在 ${length} 字，压到 ${GRADE_TEXT_MAX} 字以内`,
      value: { verdict: parsed.value.verdict, text: sliceVisible(text, GRADE_TEXT_MAX) },
    };
  }
  return { ok: true, value: { verdict: parsed.value.verdict, text } };
}
