import { clip } from "../../shared/clip.js";
import {
  LESSON_TEACH_PLAN_MAX,
  TEACH_PLAN_MAX,
  type TeachCard,
  type TeachPlanItem,
} from "../../shared/canvas-teach.js";
import { cardFromArgs } from "../../shared/lesson-card.js";
import { fixLiteralNewlines, parseRepairedJson, repairLatexJson } from "../canvas/json.js";
import {
  cardLengthProblem,
  cleanCardTitle,
  fixTextttCode,
  normalizeMathParagraphs,
  trimCheckAnswer,
} from "../canvas/text.js";

export { repairLatexJson };

const TITLE_MAX = 120;
const SUMMARY_MAX = 200;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseTeachJson(raw: string): { ok: true; value: unknown } | { ok: false; reason: string } {
  return parseRepairedJson(raw);
}

function parsePlan(value: unknown, max: number): { ok: true; plan: TeachPlanItem[] } | { ok: false; reason: string } {
  if (!Array.isArray(value)) return { ok: false, reason: "计划不是数组" };
  if (value.length === 0) return { ok: false, reason: "计划是空的" };
  if (value.length > max) return { ok: false, reason: `计划最多 ${max} 张` };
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
  keepPages = true,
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
    ...(keepPages && view.pages !== undefined ? { pages: view.pages } : {}),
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
  const plan = parsePlan(parsed.value.plan, TEACH_PLAN_MAX);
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

const FABRICATED_SOURCE = /原书|书里|原文|pp?\.\s*\d+|第\s*\d+\s*页/i;

function citationProblem(card: TeachCard, summary: string): string | null {
  const texts = [card.title, ...card.paragraphs, card.check ?? "", summary];
  if (!texts.some((text) => FABRICATED_SOURCE.test(text))) return null;
  return "不要写页码，也不要说「原书」「书里」；不确定的地方写「这一点我不确定」";
}

function parseLessonPlan(value: unknown): { ok: true; plan: TeachPlanItem[] } | { ok: false; reason: string } {
  const parsed = parsePlan(value, LESSON_TEACH_PLAN_MAX);
  if (!parsed.ok) return parsed;
  return { ok: true, plan: parsed.plan.map((item) => ({ title: item.title })) };
}

export type FirstLessonTeachResult =
  | {
      ok: true;
      plan: TeachPlanItem[];
      card: TeachCard;
      summary: string;
      lengthProblem?: string;
      citationProblem?: string;
    }
  | { ok: false; reason: string };

export function parseFirstLessonTeach(raw: string, think: boolean): FirstLessonTeachResult {
  const parsed = parseTeachJson(raw);
  if (!parsed.ok) return parsed;
  if (!isRecord(parsed.value)) return { ok: false, reason: "输出不是对象" };
  const plan = parseLessonPlan(parsed.value.plan);
  if (!plan.ok) return plan;
  const card = parseCard(parsed.value.card, 1, plan.plan.length, think, false);
  if (!card.ok) return card;
  const summary = parseSummary(parsed.value.summary);
  if (!summary.ok) return summary;
  const citation = citationProblem(card.card, summary.summary);
  return {
    ok: true,
    plan: plan.plan,
    card: card.card,
    summary: summary.summary,
    ...(card.lengthProblem === undefined ? {} : { lengthProblem: card.lengthProblem }),
    ...(citation === null ? {} : { citationProblem: citation }),
  };
}

export type NextLessonTeachResult =
  | {
      ok: true;
      card: TeachCard;
      summary: string;
      lengthProblem?: string;
      citationProblem?: string;
    }
  | { ok: false; reason: string };

export function parseNextLessonTeach(
  raw: string,
  expectedN: number,
  total: number,
  think: boolean,
): NextLessonTeachResult {
  const parsed = parseTeachJson(raw);
  if (!parsed.ok) return parsed;
  if (!isRecord(parsed.value)) return { ok: false, reason: "输出不是对象" };
  const card = parseCard(parsed.value.card, expectedN, total, think, false);
  if (!card.ok) return card;
  const summary = parseSummary(parsed.value.summary);
  if (!summary.ok) return summary;
  const citation = citationProblem(card.card, summary.summary);
  return {
    ok: true,
    card: card.card,
    summary: summary.summary,
    ...(card.lengthProblem === undefined ? {} : { lengthProblem: card.lengthProblem }),
    ...(citation === null ? {} : { citationProblem: citation }),
  };
}
