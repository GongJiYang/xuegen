/**
 * 书房「这周每天读多少页」（设计稿 shelf-pacing-1130.html ①）：7 根叠起来的小柱，
 * 每段一本书，虚线是每天的上限。
 *
 * 数据：`shelf.week`（`bookshelf.mjs week --json`，类型 `src/shared/shelf-draft.ts` 的
 * `ShelfWeek`）。纯函数：`today` 由调用方给，这里不读时钟；皮肤只画返回的视图。
 *
 * 颜色跟书走，不跟名次走：这周的书写房列表里的先后（开读早的在前），前 4 本依次 1、2、3、4，
 * 第 5 本起合成一段「其他」（0）。不在书房列表里的书排在后面，再按 `slug` 升序。
 *
 * 12-08 起重心是「这周读了什么」：摘要和图例都带页数，图下常驻逐日汇总；
 * 超上限不再靠颜色，改在柱子超出虚线那一截加斜纹（`overAt`）。
 */

import type { ShelfWeek, ShelfWeekBook } from "@shared/shelf-draft.js";
import { compareText } from "../../../shared/text-order.js";
import { shelfWeekStrings as s } from "./strings.js";

/** 1–4 = 这周的前四本书（书房里开读早的在前），0 = 其他。 */
export type SeriesColor = 0 | 1 | 2 | 3 | 4;

export interface WeekSegment { slug: string; short: string; pages: number; color: SeriesColor }

export interface WeekDayRow {
  date: string;
  /** 「周一」…「周日」 */
  label: string;
  today: boolean;
  /** 「20 页」或「不读」 */
  total: string;
  /** 按当天页数降序；颜色同柱子。 */
  books: { short: string; pages: number; color: SeriesColor }[];
}

export interface WeekBar {
  date: string;
  /** 「一」…「日」（= ShelfWeekDay.weekday）。 */
  label: string;
  total: number;
  over: boolean;
  /** 超上限那截占本柱高度的比例 `(total - cap) / total`，2 位；不超为 0。 */
  overAt: number;
  /** date === today */
  today: boolean;
  /** total / scale × 100，四舍五入到 2 位。 */
  height: number;
  /** 按 color 1,2,3,4,0 排（自下而上画）。 */
  segments: WeekSegment[];
  /** 「12-01 周二 · Epp 9 页 · 数据结构 34 页」 */
  detail: string;
}

export interface ShelfWeekView {
  cap: number;
  capText: string;
  /** cap / scale × 100，2 位。 */
  capAt: number;
  bars: WeekBar[];
  legend: { color: SeriesColor; text: string }[];
  summary: string;
  days: WeekDayRow[];
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * The first four books of the week get colors 1–4, oldest on the shelf first (`order`,
 * from the 书房 list by start date), so adding a book never repaints the others;
 * books missing from `order` come after, in slug order. The rest is 0.
 */
function colorOf(slugs: string[], order: readonly string[]): Map<string, SeriesColor> {
  const rank = (slug: string): number => {
    const at = order.indexOf(slug);
    return at === -1 ? order.length : at;
  };
  const sorted = [...slugs].sort((a, b) => rank(a) - rank(b) || compareText(a, b));
  const colors = new Map<string, SeriesColor>();
  sorted.forEach((slug, index) => {
    colors.set(slug, index < 4 ? ((index + 1) as SeriesColor) : 0);
  });
  return colors;
}

/** Every book of the week, slug-ordered and de-duplicated. */
function weekBooks(week: ShelfWeek): ShelfWeekBook[] {
  const seen = new Map<string, ShelfWeekBook>();
  for (const day of week.days) {
    for (const book of day.books) {
      if (!seen.has(book.slug)) seen.set(book.slug, book);
    }
  }
  return [...seen.values()].sort((a, b) => compareText(a.slug, b.slug));
}

/** Total pages per slug across the week. */
function weekTotals(week: ShelfWeek): Map<string, number> {
  const totals = new Map<string, number>();
  for (const day of week.days) {
    for (const book of day.books) {
      totals.set(book.slug, (totals.get(book.slug) ?? 0) + book.pages);
    }
  }
  return totals;
}

function scaleOf(week: ShelfWeek): number {
  const max = week.days.reduce((top, day) => Math.max(top, day.total), 0);
  return Math.max(week.cap, max) || week.cap;
}

function barOf(
  week: ShelfWeek,
  day: ShelfWeek["days"][number],
  today: string,
  colors: Map<string, SeriesColor>,
  scale: number,
): WeekBar {
  const head = s.dayHead(day.date, day.weekday);
  const detail =
    day.total === 0
      ? `${head} · ${s.nothing}`
      : [head, ...day.books.map((book) => `${book.short} ${s.pages(book.pages)}`)].join(" · ");
  const segments: WeekSegment[] = [];
  const other: WeekSegment = { slug: "", short: s.other, pages: 0, color: 0 };
  for (const color of [1, 2, 3, 4] as const) {
    for (const book of day.books) {
      if (colors.get(book.slug) !== color) continue;
      segments.push({ slug: book.slug, short: book.short, pages: book.pages, color });
    }
  }
  for (const book of day.books) {
    if (colors.get(book.slug) !== 0) continue;
    other.pages += book.pages;
  }
  if (other.pages > 0) segments.push(other);
  const overAt = day.over && day.total > 0 ? round2((day.total - week.cap) / day.total) : 0;
  return {
    date: day.date,
    label: day.weekday,
    total: day.total,
    over: day.over,
    overAt,
    today: day.date === today,
    height: round2((day.total / scale) * 100),
    segments,
    detail,
  };
}

function dayRowOf(
  day: ShelfWeek["days"][number],
  today: string,
  colors: Map<string, SeriesColor>,
): WeekDayRow {
  return {
    date: day.date,
    label: s.weekday(day.weekday),
    today: day.date === today,
    total: day.total > 0 ? s.pages(day.total) : s.nothing,
    books: [...day.books]
      .sort((a, b) => b.pages - a.pages)
      .map((book) => ({ short: book.short, pages: book.pages, color: colors.get(book.slug) ?? 0 })),
  };
}

export function shelfWeekView(week: ShelfWeek, today: string, order: readonly string[] = []): ShelfWeekView {
  const books = weekBooks(week);
  const colors = colorOf(
    books.map((book) => book.slug),
    order,
  );
  const totals = weekTotals(week);
  const scale = scaleOf(week);
  const bars = week.days.map((day) => barOf(week, day, today, colors, scale));
  const legend: ShelfWeekView["legend"] = books
    .filter((book) => colors.get(book.slug) !== 0)
    .sort((a, b) => (colors.get(a.slug) ?? 0) - (colors.get(b.slug) ?? 0))
    .map((book) => ({ color: colors.get(book.slug) ?? 0, text: s.legendPages(book.short, totals.get(book.slug) ?? 0) }));
  const otherTotal = books
    .filter((book) => colors.get(book.slug) === 0)
    .reduce((sum, book) => sum + (totals.get(book.slug) ?? 0), 0);
  if (otherTotal > 0) legend.push({ color: 0, text: s.legendPages(s.other, otherTotal) });
  const total = week.days.reduce((sum, day) => sum + day.total, 0);
  const summary =
    total === 0
      ? s.empty
      : s.weekTotal(
          total,
          books
            .filter((book) => (totals.get(book.slug) ?? 0) > 0)
            .sort((a, b) => (totals.get(b.slug) ?? 0) - (totals.get(a.slug) ?? 0) || compareText(a.short, b.short))
            .map((book) => s.bookPages(book.short, totals.get(book.slug) ?? 0))
            .join(" · "),
        );
  const days = week.days.map((day) => dayRowOf(day, today, colors));
  return { cap: week.cap, capText: s.cap(week.cap), capAt: round2((week.cap / scale) * 100), bars, legend, summary, days };
}

/** 书房 slugs oldest first (by `started`, then slug); queued books (no start) last. */
export function shelfColorOrder(books: readonly { slug: string; started: string }[]): string[] {
  return [...books]
    .sort((a, b) => compareText(a.started || "9999", b.started || "9999") || compareText(a.slug, b.slug))
    .map((book) => book.slug);
}
