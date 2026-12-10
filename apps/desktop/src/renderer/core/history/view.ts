/**
 * 「改动记录」的视图模型（history-1118.html）：把 jj 条目折成人话的行，按天分组。
 * 纯函数——时间、时区、课程短名都由调用方传入，同一条 jj 历史在任何皮肤上一致。
 */

import type { HistoryEntry } from "@shared/history.js";
import { strings } from "../strings.js";
import { isoDate } from "../format.js";
import { localDayOf } from "../board/session-freshness.js";
import { historyStrings } from "./strings.js";

/** One row the dialog shows: one change, or several courses changed in the same minute. */
export interface HistoryRow {
  ids: string[];
  time: string;
  title: string;
  note: string;
  undoable: boolean;
  hint: string;
}

export interface HistoryDay {
  date: string;
  label: string;
  rows: HistoryRow[];
  minor: { label: string; rows: HistoryRow[] }[];
}

export interface HistoryContext {
  today: string;
  tzOffsetMinutes: number;
  names: Record<string, string>;
  books: Record<string, string>;
}

/** What the skin gets (assembled once by useHistory). */
export interface HistoryProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  status: "loading" | "ready" | "error";
  loadError: string | null;
  days: HistoryDay[];
  manual: HistoryRow[];
  long: boolean;
  canMore: boolean;
  onMore(): void;
  pending: string | null;
  undone: string[];
  errors: Record<string, string>;
  confirmFor(row: HistoryRow): { title: string; body: string[] };
  onUndo(row: HistoryRow): void;
}

const SHELF_VERBS = new Set(["排课后读", "读书", "暂停", "摘录", "制卡", "目标", "课后读"]);
const PLAN_VERBS = new Set(["计划", "顺延", "排紧", "开周期", "自报", "停用", "恢复"]);

const pad = (value: number): string => String(value).padStart(2, "0");

function localTimeOf(epochMs: number, tzOffsetMinutes: number): string {
  const local = new Date(epochMs - tzOffsetMinutes * 60_000);
  return `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
}

function localDateTimeOf(epochMs: number, tzOffsetMinutes: number): string {
  const local = new Date(epochMs - tzOffsetMinutes * 60_000);
  return `${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())} ${localTimeOf(epochMs, tzOffsetMinutes)}`;
}

const atOf = (entry: HistoryEntry): number => Date.parse(entry.at);
const dayOf = (entry: HistoryEntry, ctx: HistoryContext): string =>
  localDayOf(atOf(entry), ctx.tzOffsetMinutes);

function nameOf(slug: string | null, ctx: HistoryContext): string {
  if (slug === null || slug === "") return "";
  return ctx.names[slug] ?? slug;
}

function bookNameOf(slug: string | null, ctx: HistoryContext): string {
  if (slug === null || slug === "") return "";
  return ctx.books[slug] ?? slug;
}

/** 课后读的 slug：认得出课程就用课程名，否则按旧提交的书名（#260 前记的是书页）。 */
function courseOrBookName(slug: string | null, ctx: HistoryContext): string {
  if (slug === null || slug === "") return "";
  return ctx.names[slug] !== undefined ? nameOf(slug, ctx) : bookNameOf(slug, ctx);
}

function isShelf(entry: HistoryEntry, ctx: HistoryContext): boolean {
  if (entry.verb === null) return false;
  if (SHELF_VERBS.has(entry.verb)) return true;
  return entry.verb === "恢复" && (entry.slug === null || !(entry.slug in ctx.names));
}

function cardTitle(text: string): string {
  const rest = text.replace(/^卡片[：:\s]*/, "").trim();
  if (rest === "" || /^\d{4}-\d{2}-\d{2}/.test(rest)) return historyStrings.words["卡片"] ?? "做卡片";
  return `${historyStrings.words["卡片"] ?? "做卡片"} · ${rest}`;
}

/** The human title of one change. */
export function titleOf(entry: HistoryEntry, ctx: HistoryContext): string {
  const verb = entry.verb ?? "";
  const word = historyStrings.words[verb] ?? verb;
  switch (verb) {
    case "收课":
    case "计划":
    case "顺延":
    case "排紧":
    case "开周期":
    case "自报":
    case "存档点":
    case "停用":
    case "恢复":
      return `${word} · ${nameOf(entry.slug, ctx)}`;
    case "偏好":
      return entry.text.includes("删一条")
        ? `${historyStrings.prefRemove} · ${nameOf(entry.slug, ctx)}`
        : `${historyStrings.prefAdd} · ${nameOf(entry.slug, ctx)}`;
    case "卡片":
      return cardTitle(entry.text);
    case "撤销收课":
      return `撤销 · 收课 · ${nameOf(entry.slug, ctx)}`;
    case "撤销计划":
      return `撤销 · 改计划 · ${(entry.slug ?? "")
        .split("、")
        .map((slug) => nameOf(slug, ctx))
        .join("、")}`;
    case "撤销": {
      const rest = entry.text.replace(/^撤销[ ：]?/, "").trim();
      const [first = "", second = ""] = rest.split(" ");
      return `撤销 · ${historyStrings.words[first] ?? first} · ${nameOf(second, ctx)}`;
    }
    case "排课后读":
    case "读书":
    case "暂停":
    case "摘录":
    case "制卡":
    case "目标":
      return `${word} · ${bookNameOf(entry.slug, ctx)}`;
    // 课后读现在写课程页（#260）；旧提交的 slug 是书，仍按书名显示。
    case "课后读":
      return `${word} · ${courseOrBookName(entry.slug, ctx)}`;
    default:
      return entry.text;
  }
}

function noteOf(entry: HistoryEntry): string {
  const { concepts, cards } = entry.added;
  return concepts + cards > 0 ? historyStrings.added(concepts, cards) : "";
}

function hintOf(entries: HistoryEntry[]): string {
  if (entries.every((entry) => entry.undoable)) return "";
  return entries.some((entry) => entry.blocked === "later") ? historyStrings.later : "";
}

function mergedTitle(run: HistoryEntry[], ctx: HistoryContext): string {
  const verb = run[0]?.verb ?? "";
  const slugs = run.map((entry) => entry.slug);
  if (verb === "" || slugs.some((slug) => slug === null)) return titleOf(run[0]!, ctx);
  const word = historyStrings.words[verb] ?? verb;
  return `${word} · ${slugs.map((slug) => nameOf(slug, ctx)).join("、")}`;
}

function rowOfRun(run: HistoryEntry[], ctx: HistoryContext): HistoryRow {
  const first = run[0]!;
  return {
    ids: run.map((entry) => entry.id),
    time: localTimeOf(atOf(first), ctx.tzOffsetMinutes),
    title: run.length === 1 ? titleOf(first, ctx) : mergedTitle(run, ctx),
    note: run.length === 1 ? noteOf(first) : historyStrings.together(run.length),
    undoable: run.every((entry) => entry.undoable),
    hint: hintOf(run),
  };
}

const byNewest = (a: HistoryEntry, b: HistoryEntry): number => atOf(b) - atOf(a);

/** The day before a `YYYY-MM-DD`, or the input when it is not a date. */
function previousDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return date;
  return isoDate(new Date(y, m - 1, d - 1));
}
/** 「今天 · 11-18 周三」 / 「昨天 · …」 / 「11-16 周一」 (same wording as the session list). */
function groupLabel(date: string, today: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const weekday =
    strings.calendar.weekday[(new Date(y ?? 2000, (m ?? 1) - 1, d ?? 1).getDay() + 6) % 7] ?? "";
  const base = `${date.slice(5)} 周${weekday}`;
  if (date === today) return `${strings.sessions.today} · ${base}`;
  if (date === previousDay(today)) return `${strings.sessions.yesterday} · ${base}`;
  return base;
}

function manualRow(entry: HistoryEntry, ctx: HistoryContext): HistoryRow {
  return {
    ids: [entry.id],
    time: localTimeOf(atOf(entry), ctx.tzOffsetMinutes),
    title: entry.text,
    note: "",
    undoable: false,
    hint: "",
  };
}

/** Day-to-day 「每日必做」 ticks / edits are not changes worth listing here. */
const ROUTINE_PREFIX = "每日必做：";

/** 「手工整理」rows, newest first; never undoable here. */
export function manualRows(entries: HistoryEntry[], ctx: HistoryContext): HistoryRow[] {
  return [...entries]
    .filter((entry) => entry.manual && !entry.text.startsWith(ROUTINE_PREFIX))
    .sort(byNewest)
    .map((entry) => manualRow(entry, ctx));
}

/** Changes grouped by local day, newest first; shelf actions sit under the day's `minor`. */
export function historyDays(entries: HistoryEntry[], ctx: HistoryContext): HistoryDay[] {
  const sorted = [...entries].sort(byNewest);
  const days: HistoryDay[] = [];
  let current: { day: HistoryDay; minor: Map<string, HistoryEntry[]>; runs: HistoryEntry[][] } | null = null;
  for (const entry of sorted) {
    if (entry.manual) continue;
    const date = dayOf(entry, ctx);
    if (current === null || current.day.date !== date) {
      current = { day: { date, label: groupLabel(date, ctx.today), rows: [], minor: [] }, minor: new Map(), runs: [] };
      days.push(current.day);
    }
    if (isShelf(entry, ctx)) {
      const verb = entry.verb ?? "";
      const group = current.minor.get(verb);
      if (group === undefined) current.minor.set(verb, [entry]);
      else group.push(entry);
      current.day.minor = [...current.minor].map(([word, items]) => ({
        label: historyStrings.minor(historyStrings.words[word] ?? word, items.length),
        rows: items.map((item) => rowOfRun([item], ctx)),
      }));
      continue;
    }
    const lastRun = current.runs[current.runs.length - 1];
    const head = lastRun?.[0];
    const sameMinute =
      head !== undefined &&
      entry.verb === head.verb &&
      localTimeOf(atOf(entry), ctx.tzOffsetMinutes) === localTimeOf(atOf(head), ctx.tzOffsetMinutes);
    if (lastRun !== undefined && sameMinute) {
      lastRun.push(entry);
      current.day.rows[current.day.rows.length - 1] = rowOfRun(lastRun, ctx);
    } else {
      const run = [entry];
      current.runs.push(run);
      current.day.rows.push(rowOfRun(run, ctx));
    }
  }
  return days;
}

const whenOf = (row: HistoryRow, entries: HistoryEntry[], ctx: HistoryContext): string => {
  const own = entries.filter((entry) => row.ids.includes(entry.id)).sort(byNewest);
  const earliest = own[own.length - 1];
  return earliest === undefined ? "" : localDateTimeOf(atOf(earliest), ctx.tzOffsetMinutes);
};

/** The confirm dialog's title and paragraphs for one row. */
export function undoConfirm(
  row: HistoryRow,
  entries: HistoryEntry[],
  ctx: HistoryContext,
): { title: string; body: string[] } {
  const own = entries.filter((entry) => row.ids.includes(entry.id));
  const first = own[0];
  const when = whenOf(row, entries, ctx);
  const title = historyStrings.confirmTitle(row.title);
  if (first === undefined) return { title, body: [] };
  switch (first.verb) {
    case "收课": {
      const concepts = own.reduce((sum, entry) => sum + entry.added.concepts, 0);
      const cards = own.reduce((sum, entry) => sum + entry.added.cards, 0);
      const body = [historyStrings.bodyClose(when)];
      if (concepts + cards > 0) body.push(historyStrings.kept(concepts, cards));
      return { title, body };
    }
    case "卡片":
      return { title, body: [historyStrings.bodyCards(when)] };
    case "偏好":
      return { title, body: [historyStrings.bodyPref] };
    case "存档点":
      return { title, body: [historyStrings.bodySave] };
    default:
      if (first.verb !== null && PLAN_VERBS.has(first.verb) && !isShelf(first, ctx)) {
        return { title, body: [historyStrings.bodyPlan(when)] };
      }
      return { title, body: [historyStrings.bodyShelf] };
  }
}
