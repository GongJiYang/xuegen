/**
 * 加书草稿卡（设计稿 shelf-pacing-1130.html ③ ④）：一本书的草稿 → 卡上的字。
 *
 * 数据：`shelf.drafts`（`bookshelf.mjs draft list --json`，类型 `src/shared/shelf-draft.ts`
 * 的 `ShelfDraft`）。纯函数：不读时钟（每段的日期由脚本算好放在 `rows` 里），
 * 不 import React / 皮肤 / client，皮肤只画返回的视图。
 *
 * 放得下（`fits`）→ 一张表加一句「加上以后每天合计」；放不下 → 只给几种排法让用户选。
 */

import type { ShelfDraft, ShelfDraftOption, ShelfDraftOptionKind } from "@shared/shelf-draft.js";
import { shelfDraftStrings as s } from "./strings.js";

/** 每天最多读几页（超过要用户点头）。 */
export const DAILY_CAP = 30;
/** 自读一段最多几页；段超过它就是草稿的 `problems`。 */
export const SEGMENT_CAP = 20;

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const WEEKDAY_SHORT = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;

export interface DraftRowView { index: number; title: string; pages: string; day: string }
export interface DraftChoiceView { kind: ShelfDraftOptionKind; title: string; line: string; recommended: boolean }
export interface DraftCardView {
  slug: string;
  fits: boolean;
  heading: string;
  summary: string;
  why: string | null;
  /** 只在 fits 时有：前 3 段。 */
  rows: DraftRowView[];
  /** fits 且段数 > 3 时「… 另外 N 段，到 12-11 周五」。 */
  more: string | null;
  /** fits 时「加上以后每天合计最多 N 页（上限 30 页）」。 */
  load: string | null;
  note: string;
  /** 每个 problem 一句；非空时不能接受。 */
  problems: string[];
  /** fits 时为空；不 fits 时按 options 顺序。 */
  choices: DraftChoiceView[];
  recommended: ShelfDraftOptionKind;
  acceptLabel: string;
}

/** `2026-12-01` → `周二`（按日期算，不看本机语言）。 */
function weekdayOf(date: string): string {
  return WEEKDAY_SHORT[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? "";
}

/** `2026-12-01` → `12-01 周二`。 */
function dayText(date: string): string {
  return s.day(date.slice(5), weekdayOf(date));
}

/** `"mon,tue,thu"` → 「周一、周二、周四」；`null` → 「每天读一段」。 */
function daysText(days: string | null): string {
  if (days === null) return s.daysText([]);
  const names = days
    .split(",")
    .map((day) => day.trim())
    .filter((day): day is (typeof WEEKDAYS)[number] => (WEEKDAYS as readonly string[]).includes(day))
    .map((day) => s.weekdays[day]);
  return s.daysText(names);
}

/** 一种排法在卡上那一行。 */
function lineOf(option: ShelfDraftOption): string {
  const span = s.span(option.start.slice(5), option.end.slice(5));
  switch (option.kind) {
    case "light-days":
      return [daysText(option.days), span, s.maxDaily(option.maxDaily)].join(" · ");
    case "queue":
      return [
        span,
        s.maxDaily(option.maxDaily),
        ...option.shifted.map((item) => s.shifted(item.short, item.to.slice(5))),
      ].join(" · ");
    case "ignore-cap":
      return [
        span,
        s.maxDaily(option.maxDaily),
        ...(option.overDays.length === 0 ? [] : [s.overDays(option.overDays.length, DAILY_CAP)]),
      ].join(" · ");
    case "as-is":
      return [daysText(option.days), span].join(" · ");
  }
}

/** fits 时用 as-is 那一项（找不到就用第一项）。 */
function mainOption(draft: ShelfDraft): ShelfDraftOption | null {
  if (draft.options.length === 0) return null;
  return draft.options.find((option) => option.kind === "as-is") ?? draft.options[0] ?? null;
}

/** 不 fits 时总结里的每天页数用 ignore-cap 那一项（没有就取最大）。 */
function highestDaily(draft: ShelfDraft): number {
  const ignore = draft.options.find((option) => option.kind === "ignore-cap");
  if (ignore !== undefined) return ignore.maxDaily;
  return draft.options.reduce((top, option) => Math.max(top, option.maxDaily), 0);
}

function rowsOf(option: ShelfDraftOption | null): DraftRowView[] {
  if (option === null) return [];
  return option.rows.slice(0, 3).map((row) => ({
    index: row.index,
    title: row.title,
    pages: s.pages(row.from, row.to),
    day: s.rowDay(row.date.slice(5), weekdayOf(row.date)),
  }));
}

function moreOf(option: ShelfDraftOption | null, segments: number): string | null {
  if (option === null || segments <= 3) return null;
  const last = option.rows[option.rows.length - 1];
  return last === undefined ? null : s.more(segments - 3, dayText(last.date));
}

function choicesOf(draft: ShelfDraft): DraftChoiceView[] {
  if (draft.fits) return [];
  return draft.options.map((option) => ({
    kind: option.kind,
    title: s.choice[option.kind],
    line: lineOf(option),
    recommended: option.kind === draft.recommended,
  }));
}

export function draftCardView(draft: ShelfDraft): DraftCardView {
  const main = mainOption(draft);
  const { min, max } = draft.segmentPages;
  const days = main === null ? s.daysText([]) : daysText(main.days);
  const start = main === null ? "" : main.start.slice(5);
  const end = main === null ? "" : main.end.slice(5);
  return {
    slug: draft.slug,
    fits: draft.fits,
    heading: draft.fits ? s.headingFits(draft.title) : s.headingChoose(draft.title),
    summary: draft.fits
      ? s.summaryFits(draft.pages, draft.segments, min, max, days, start, end)
      : s.summaryChoose(draft.segments, min, max, highestDaily(draft), DAILY_CAP),
    why: draft.reason === null || draft.reason === "" ? null : s.why(draft.reason),
    rows: draft.fits ? rowsOf(main) : [],
    more: draft.fits ? moreOf(main, draft.segments) : null,
    load: draft.fits && main !== null ? s.load(main.maxDaily, DAILY_CAP) : null,
    note: s.note,
    problems: draft.problems.map((problem) => s.problem(problem.index, problem.title, problem.pages, SEGMENT_CAP)),
    choices: choicesOf(draft),
    recommended: draft.recommended,
    acceptLabel: draft.fits ? s.accept : s.acceptChosen,
  };
}
