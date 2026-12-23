import { clip } from "../../shared/clip.js";
import { TEACH_PLAN_MAX, type TeachCard, type TeachPlanItem } from "../../shared/canvas-teach.js";
import { cardFromArgs } from "../../shared/lesson-card.js";
import { extractJson } from "../route-read.js";
import {
  cardLengthProblem,
  cleanCardTitle,
  fixTextttCode,
  normalizeMathParagraphs,
  trimCheckAnswer,
} from "./card-text.js";

const TITLE_MAX = 120;
const SUMMARY_MAX = 200;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const LATEX_ESCAPE_COMMANDS = new Set([
  "neq", "nabla", "nu", "not", "ne", "ni", "neg", "newline", "notin",
  "times", "theta", "to", "top", "text", "textbf", "textit", "texttt", "tau", "tan", "tilde", "triangle",
  "beta", "bar", "big", "binom", "bmod", "boldsymbol", "bullet",
  "frac", "forall", "flat",
  "rho", "rightarrow", "right", "rangle", "rceil", "rfloor",
]);

interface CodeState {
  fence: boolean;
  inline: boolean;
}

function readWord(text: string, start: number): string {
  let end = start;
  while (end < text.length && /[A-Za-z]/.test(text[end] ?? "")) end += 1;
  return text.slice(start, end);
}

function toggleCode(state: CodeState, run: number): void {
  if (run >= 3) {
    if (!state.inline) state.fence = !state.fence;
    return;
  }
  if (!state.fence) state.inline = !state.inline;
}

function backtickRun(text: string, start: number): number {
  let run = 0;
  while (text[start + run] === "`") run += 1;
  return run;
}

export function repairLatexJson(text: string): string {
  let out = "";
  let inString = false;
  const code: CodeState = { fence: false, inline: false };
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] ?? "";
    if (!inString) {
      out += char;
      if (char === '"') {
        inString = true;
        code.fence = false;
        code.inline = false;
      }
      continue;
    }
    if (char === '"') {
      out += char;
      inString = false;
      code.fence = false;
      code.inline = false;
      continue;
    }
    if (char === "`") {
      const run = backtickRun(text, index);
      out += text.slice(index, index + run);
      toggleCode(code, run);
      index += run - 1;
      continue;
    }
    if (char !== "\\") {
      out += char;
      continue;
    }
    const next = text[index + 1];
    if (next === undefined) {
      out += "\\\\";
      continue;
    }
    if (next === '"' || next === "\\" || next === "/") {
      out += `\\${next}`;
      index += 1;
      continue;
    }
    if (next === "b" || next === "f" || next === "n" || next === "r" || next === "t") {
      const word = readWord(text, index + 1);
      const isLatex = !(code.fence || code.inline) && LATEX_ESCAPE_COMMANDS.has(word);
      out += isLatex ? `\\\\${next}` : `\\${next}`;
      index += 1;
      continue;
    }
    if (next === "u") {
      const hex = text.slice(index + 2, index + 6);
      if (/^[0-9a-fA-F]{4}$/.test(hex)) out += `\\${next}`;
      else out += "\\\\u";
      index += 1;
      continue;
    }
    out += `\\\\${next}`;
    index += 1;
  }
  return out;
}

export function fixLiteralNewlines(text: string): string {
  let out = "";
  let index = 0;
  const code: CodeState = { fence: false, inline: false };
  while (index < text.length) {
    const char = text[index] ?? "";
    if (char === "`") {
      const run = backtickRun(text, index);
      out += text.slice(index, index + run);
      toggleCode(code, run);
      index += run;
      continue;
    }
    if (char === "\\" && text[index + 1] === "n") {
      const after = text[index + 2];
      if (after !== undefined && /[A-Za-z]/.test(after)) {
        const word = readWord(text, index + 1);
        if (code.fence || code.inline || !LATEX_ESCAPE_COMMANDS.has(word)) {
          out += "\n";
          index += 2;
          continue;
        }
      }
    }
    out += char;
    index += 1;
  }
  return out;
}

export function parseTeachJson(raw: string): { ok: true; value: unknown } | { ok: false; reason: string } {
  const json = extractJson(raw);
  if (json === null) return { ok: false, reason: "没有读出 JSON" };
  try {
    return { ok: true, value: JSON.parse(repairLatexJson(json)) };
  } catch {
    return { ok: false, reason: "JSON 不合法" };
  }
}

function parsePlan(value: unknown): { ok: true; plan: TeachPlanItem[] } | { ok: false; reason: string } {
  if (!Array.isArray(value)) return { ok: false, reason: "计划不是数组" };
  if (value.length === 0) return { ok: false, reason: "计划是空的" };
  if (value.length > TEACH_PLAN_MAX) return { ok: false, reason: `计划最多 ${TEACH_PLAN_MAX} 张` };
  const plan: TeachPlanItem[] = [];
  for (const [index, raw] of value.entries()) {
    const position = index + 1;
    if (!isRecord(raw)) return { ok: false, reason: `计划第 ${position} 张格式不对` };
    if (typeof raw.title !== "string" || raw.title.trim() === "") {
      return { ok: false, reason: `计划第 ${position} 张缺标题` };
    }
    const item: TeachPlanItem = { title: clip(cleanCardTitle(raw.title.trim()), TITLE_MAX) };
    if (raw.from !== undefined) {
      if (typeof raw.from !== "number" || !Number.isInteger(raw.from) || raw.from < 1) {
        return { ok: false, reason: `计划第 ${position} 张的 from 不是正整数` };
      }
      item.from = raw.from;
    }
    if (raw.to !== undefined) {
      if (typeof raw.to !== "number" || !Number.isInteger(raw.to) || raw.to < 1) {
        return { ok: false, reason: `计划第 ${position} 张的 to 不是正整数` };
      }
      item.to = raw.to;
    }
    if (item.from !== undefined && item.to !== undefined && item.from > item.to) {
      return { ok: false, reason: `计划第 ${position} 张的起止位置倒着走` };
    }
    plan.push(item);
  }
  return { ok: true, plan };
}

function parseSummary(value: unknown): { ok: true; summary: string } | { ok: false; reason: string } {
  if (typeof value !== "string" || value.trim() === "") {
    return { ok: false, reason: "没有写 summary" };
  }
  return { ok: true, summary: clip(value.trim(), SUMMARY_MAX) };
}

function rawParagraphs(value: unknown): string[] {
  if (!isRecord(value) || !Array.isArray(value.paragraphs)) return [];
  return value.paragraphs.flatMap((item) =>
    typeof item === "string" ? [fixLiteralNewlines(fixTextttCode(item))] : [],
  );
}

function parseCard(
  value: unknown,
  expectedN: number,
  total: number,
  think: boolean,
): { ok: true; card: TeachCard; lengthProblem?: string } | { ok: false; reason: string } {
  const view = cardFromArgs(value);
  if (view === null) return { ok: false, reason: "卡片格式不对" };
  if (view.n !== expectedN) return { ok: false, reason: `卡片编号不对，应该是第 ${expectedN} 张` };
  const normalizedParagraphs = normalizeMathParagraphs(
    view.paragraphs.map((paragraph) => fixLiteralNewlines(paragraph)),
  ).map((paragraph) => fixTextttCode(paragraph));
  const check =
    think && view.check !== undefined
      ? trimCheckAnswer(
          normalizeMathParagraphs([fixLiteralNewlines(view.check)]).join("\n"),
        )
      : undefined;
  const card: TeachCard = {
    n: expectedN,
    total,
    title: cleanCardTitle(view.title),
    covers: view.covers,
    paragraphs: normalizedParagraphs,
    ...(check !== undefined ? { check } : {}),
    terms: view.terms,
    ...(view.pages !== undefined ? { pages: view.pages } : {}),
  };
  const lengthProblem = cardLengthProblem(rawParagraphs(value));
  return lengthProblem === null ? { ok: true, card } : { ok: true, card, lengthProblem };
}

export type FirstTeachResult =
  | { ok: true; plan: TeachPlanItem[]; card: TeachCard; summary: string; lengthProblem?: string }
  | { ok: false; reason: string };

export function parseFirstTeach(raw: string, think: boolean): FirstTeachResult {
  const parsed = parseTeachJson(raw);
  if (!parsed.ok) return parsed;
  if (!isRecord(parsed.value)) return { ok: false, reason: "输出不是对象" };
  const plan = parsePlan(parsed.value.plan);
  if (!plan.ok) return plan;
  const card = parseCard(parsed.value.card, 1, plan.plan.length, think);
  if (!card.ok) return card;
  const summary = parseSummary(parsed.value.summary);
  if (!summary.ok) return summary;
  return {
    ok: true,
    plan: plan.plan,
    card: card.card,
    summary: summary.summary,
    ...(card.lengthProblem === undefined ? {} : { lengthProblem: card.lengthProblem }),
  };
}

export type NextTeachResult =
  | { ok: true; card: TeachCard; summary: string; lengthProblem?: string }
  | { ok: false; reason: string };

export function parseNextTeach(raw: string, expectedN: number, total: number, think: boolean): NextTeachResult {
  const parsed = parseTeachJson(raw);
  if (!parsed.ok) return parsed;
  if (!isRecord(parsed.value)) return { ok: false, reason: "输出不是对象" };
  const card = parseCard(parsed.value.card, expectedN, total, think);
  if (!card.ok) return card;
  const summary = parseSummary(parsed.value.summary);
  if (!summary.ok) return summary;
  return {
    ok: true,
    card: card.card,
    summary: summary.summary,
    ...(card.lengthProblem === undefined ? {} : { lengthProblem: card.lengthProblem }),
  };
}
