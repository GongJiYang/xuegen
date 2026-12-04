/**
 * The 书房 progress table of one book: the 三行对照 summary (主课讲 / 课后读 / 自己读,
 * or one 按星期读 row) and one row per `## 分段` section (design ④ 6–8; summary
 * redrawn 11-30, shelf-overview-1130 方案 B).
 *
 * Data: `shelf.overview`. Pure functions only — today and the target date come
 * from the payload, so this module never reads the clock and the skins only
 * render what comes out of {@link shelfOverviewView}.
 */

import type { ShelfListItem } from "@shared/data-protocol.js";
import type { ShelfOverview, ShelfOverviewSection } from "@shared/shelf-overview.js";
import { compareText } from "../../../shared/text-order.js";
import { summaryOf } from "./summary.js";
import type { OverviewSummary } from "./summary.js";
import { shelfOverviewStrings as s } from "./strings.js";

export type { ChipState, OverviewSummary, SummaryBar, SummaryKind } from "./summary.js";

export interface OverviewCell { text: string; note: string | null; tone: "done" | "now" | "mute" | "plain" }
export interface OverviewRow {
  key: string;
  title: string;
  pages: string;
  /** Today's section (the row the table opens on). */
  current: boolean;
  /** First row of a new chapter (extra space above it). */
  chapterStart: boolean;
  /** Hidden until the reader expands the table. */
  folded: boolean;
  /** null when the book has no 主课讲 / 课后读 column. */
  lecture: OverviewCell | null;
  after: OverviewCell | null;
  /** The 自己读 cell, or the 按星期读 cell for a guided book. */
  self: OverviewCell;
}
export interface OverviewSkipRow { title: string; pages: string; text: string }
export interface ShelfOverviewView {
  slug: string;
  title: string;
  meta: string;
  summary: OverviewSummary[];
  columns: string[];
  rows: OverviewRow[];
  foldCount: number;
  /** 「另外 N 节」, null when nothing is folded. */
  foldLabel: string | null;
  skips: OverviewSkipRow[];
}
export interface BookTab { slug: string; label: string }

type Blocks = ShelfOverviewSection["blocks"];

/** Today's row plus this many stay open (design ④ 8: 「今天那节和后面 6 节」). */
const FOLD_WINDOW = 6;

const mmdd = (date: string): string => date.slice(5);
const mute = (text: string): OverviewCell => ({ text, note: null, tone: "mute" });

function lectureCell(section: ShelfOverviewSection): OverviewCell {
  const lessons = section.lessons;
  if (lessons.length === 0) return mute(s.none);
  if (lessons.every((lesson) => lesson.skim)) return mute(s.skimOnly([...new Set(lessons.map((lesson) => lesson.id))].join("、")));
  const shown = lessons.filter((lesson) => !lesson.skim);
  const moved = shown.find((lesson) => !lesson.done && lesson.date !== lesson.plannedDate);
  return {
    text: shown.map((lesson) => s.lesson(lesson.id, mmdd(lesson.date))).join("、"),
    note: moved === undefined ? null : s.planned(mmdd(moved.plannedDate)),
    tone: shown.every((lesson) => lesson.done) ? "done" : "plain",
  };
}

function afterCell(section: ShelfOverviewSection, today: string): OverviewCell {
  const rows = section.afterReads;
  if (rows.length === 0) {
    return section.lessons.some((lesson) => !lesson.skim && !lesson.done) ? mute(s.decideAtLesson) : mute(s.none);
  }
  const text = rows.map((row) => s.afterRow(row.done, row.pages)).join("；");
  if (rows.every((row) => row.done)) {
    const readOn = rows[rows.length - 1]?.readOn ?? null;
    return { text, note: readOn === null ? null : s.readOn(mmdd(readOn)), tone: "done" };
  }
  const unread = rows.find((row) => !row.done);
  // A date already past was rescheduled; a future one is just the planned day.
  const note = unread === undefined ? null : unread.date < today ? s.planned(mmdd(unread.date)) : mmdd(unread.date);
  return { text, note, tone: "plain" };
}

function rangeOf(blocks: Blocks): string | null {
  return blocks.first === null || blocks.last === null ? null : s.range(mmdd(blocks.first), mmdd(blocks.last));
}

function selfCell(blocks: Blocks): OverviewCell {
  if (blocks.total === 0) return mute(s.none);
  const range = rangeOf(blocks);
  if (blocks.today !== null) return { text: s.todayBlock(blocks.today.index, blocks.today.from, blocks.today.to), note: s.blocks(blocks.total, range), tone: "now" };
  if (blocks.read === blocks.total) return { text: s.blocksDone(blocks.total), note: range, tone: "done" };
  if (blocks.read > 0) return { text: s.blocks(blocks.total, range), note: s.blocksRead(blocks.read), tone: "plain" };
  return { text: s.blocks(blocks.total, range ?? s.undated), note: null, tone: "plain" };
}

function guidedCell(blocks: Blocks): OverviewCell {
  if (blocks.total === 0) return mute(s.none);
  const range = rangeOf(blocks);
  if (blocks.today !== null) return { text: s.todayGuided(blocks.today.from, blocks.today.to), note: null, tone: "now" };
  if (blocks.read === blocks.total) return { text: s.guidedDone, note: range, tone: "done" };
  return { text: range ?? s.undated, note: null, tone: range === null ? "mute" : "plain" };
}

/** The section the table opens on: today's block, else the first unread one, else the last. */
function currentIndex(sections: ShelfOverviewSection[]): number {
  const today = sections.findIndex((section) => section.blocks.today !== null);
  if (today >= 0) return today;
  const unread = sections.findIndex((section) => section.blocks.read < section.blocks.total);
  return unread >= 0 ? unread : sections.length - 1;
}

function chapterOf(overview: ShelfOverview, page: number): string | null {
  let label: string | null = null;
  for (const chapter of overview.chapters) if (chapter.page <= page) label = chapter.label;
  return label;
}

function rowsOf(overview: ShelfOverview, guided: boolean, hasLecture: boolean, hasAfter: boolean): OverviewRow[] {
  const current = currentIndex(overview.sections);
  let previous: string | null = null;
  return overview.sections.map((section, index) => {
    const chapter = chapterOf(overview, section.from);
    const chapterStart = index > 0 && chapter !== previous;
    previous = chapter;
    return {
      key: String(section.index),
      title: section.title,
      pages: s.pages(section.from, section.to),
      current: index === current,
      chapterStart,
      folded: index < current || index > current + FOLD_WINDOW,
      lecture: hasLecture ? lectureCell(section) : null,
      after: hasAfter ? afterCell(section, overview.today) : null,
      self: guided ? guidedCell(section.blocks) : selfCell(section.blocks),
    };
  });
}

/** The line under the title: the target date only — the summary rows say the rest. */
function metaOf(overview: ShelfOverview): string {
  return s.target(overview.target === null ? null : mmdd(overview.target));
}

function columnsOf(guided: boolean, hasLecture: boolean, hasAfter: boolean): string[] {
  if (guided) return [s.columns.title, s.columns.pages, s.columns.guided];
  const columns = [s.columns.title, s.columns.pages];
  if (hasLecture) columns.push(s.columns.lecture);
  if (hasAfter) columns.push(s.columns.after);
  return [...columns, s.columns.self];
}

/** The whole table of one book; `overview` is `shelf.overview`'s payload. */
export function shelfOverviewView(overview: ShelfOverview): ShelfOverviewView {
  const guided = overview.slot === "guided";
  const hasLecture = overview.sections.some((section) => section.lessons.length > 0);
  const hasAfter = overview.sections.some((section) => section.afterReads.length > 0) || overview.coreRead.length > 0;
  const rows = rowsOf(overview, guided, !guided && hasLecture, !guided && hasAfter);
  const foldCount = rows.filter((row) => row.folded).length;
  return {
    slug: overview.slug,
    title: overview.title,
    meta: metaOf(overview),
    summary: summaryOf(overview, guided, hasLecture, hasAfter),
    columns: columnsOf(guided, hasLecture, hasAfter),
    rows,
    foldCount,
    foldLabel: foldCount > 0 ? s.fold(foldCount) : null,
    skips: overview.skips.map((skip) => ({ title: skip.title, pages: s.pages(skip.from, skip.to), text: s.skip(skip.dest) })),
  };
}

/**
 * Group of a book in the 按书 switcher, or null when it is not on the board.
 * Guided books come right after the book being read now, queued ones last.
 */
function tabGroup(item: ShelfListItem): number | null {
  if (item.status === "done") return null;
  if (item.slot === "guided" && item.status !== "queued") return 1;
  if (item.status === "reading") return item.slot === "planned" ? 0 : 2;
  if (item.status === "queued") return 3;
  return 4;
}

function byOrder(a: ShelfListItem, b: ShelfListItem): number {
  if (a.order === null || b.order === null) {
    return a.order === b.order ? compareText(a.slug, b.slug) : a.order === null ? 1 : -1;
  }
  return a.order - b.order || compareText(a.slug, b.slug);
}

function tabTags(item: ShelfListItem): string[] {
  const tags: string[] = [];
  if (item.slot === "guided") tags.push(s.guided);
  if (item.status === "paused") tags.push(s.paused);
  if (item.status === "queued") tags.push(s.queued);
  return tags;
}

/** One tab per book on the board (`shelf.list`), in reading order. */
export function bookTabs(list: ShelfListItem[]): BookTab[] {
  return list
    .flatMap((item) => {
      const group = tabGroup(item);
      return group === null ? [] : [{ group, item }];
    })
    .sort((a, b) => a.group - b.group || byOrder(a.item, b.item))
    .map(({ item }) => ({ slug: item.slug, label: s.tab(item.short, tabTags(item)) }));
}

/** The picked book if it is still on the board, else the first tab. */
export function pickBook(tabs: BookTab[], picked: string | null): string | null {
  if (picked !== null && tabs.some((tab) => tab.slug === picked)) return picked;
  return tabs[0]?.slug ?? null;
}
