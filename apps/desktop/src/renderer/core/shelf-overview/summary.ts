/**
 * The 三行对照 on top of the 书房 progress table (design shelf-overview-1130 方案 B):
 * one row per kind of reading — a short bar or a row of chips, plus one sentence.
 *
 * Both bars share one ruler: the pages of every `## 分段` section (这本不读 pages are
 * not sections, so they never count). 课后读 is counted in rows, not pages, so it
 * draws chips. Pure: today comes from the payload.
 */

import type { ShelfOverview, ShelfOverviewSection } from "@shared/shelf-overview.js";
import type { OverviewReading } from "./view.js";
import { shelfOverviewStrings as s } from "./strings.js";

export type SummaryKind = "lecture" | "after" | "self" | "guided" | "proxy";
export type ChipState = "owe" | "wait" | "done";
/** Percent of the book's section pages, rounded to 2 decimals; `today` is the width of today's stretch, drawn right after `done`. */
export interface SummaryBar { done: number; today: number | null }
export interface OverviewSummary {
  kind: SummaryKind;
  label: string;
  bar: SummaryBar | null;      // lecture / self / guided
  chips: ChipState[] | null;   // after only
  text: string;
  /** Secondary words after the text (the skin adds the 「 · 」), or null. */
  note: string | null;
}

const mmdd = (date: string): string => date.slice(5);
const round2 = (value: number): number => Math.round(value * 100) / 100;
const spanOf = (section: ShelfOverviewSection): number => section.to - section.from + 1;

/** Percent of the book's section pages, the ruler both bars share. */
const pctOf = (pages: number, scope: number): number => (scope === 0 ? 0 : round2((pages / scope) * 100));

/** 「讲到 p.20（D1）· 下一讲」 — no space after a full-width 「）」 (design 1130). */
const plus = (head: string, tail: string): string => (head.endsWith("）") ? `${head}· ${tail}` : `${head} · ${tail}`);

const lectured = (section: ShelfOverviewSection): boolean =>
  section.lessons.length > 0 && section.lessons.every((lesson) => lesson.done);

/** `to` of the last section whose lessons all happened; 0 when nothing has been taught. */
function lecturedToOf(overview: ShelfOverview): number {
  return overview.sections.filter(lectured).reduce((max, section) => Math.max(max, section.to), 0);
}

function lectureRow(overview: ShelfOverview, scope: number): OverviewSummary {
  const taught = overview.sections.filter(lectured);
  const done = pctOf(taught.reduce((sum, section) => sum + spanOf(section), 0), scope);
  const ids = [...new Set(taught.flatMap((section) =>
    section.lessons.filter((lesson) => !lesson.skim && lesson.done).map((lesson) => lesson.id)))];
  const idText = ids.length <= 1 ? (ids[0] ?? "") : `${ids[0]}–${ids[ids.length - 1]}`;
  const lessons = overview.sections.flatMap((section) => section.lessons);
  const label = s.lanes.lecture;
  if (lessons.length > 0 && lessons.every((lesson) => lesson.done)) {
    return { kind: "lecture", label, bar: { done, today: null }, chips: null, text: s.summary.lectureDone(idText), note: null };
  }
  const lecturedTo = lecturedToOf(overview);
  const head = lecturedTo > 0 && idText !== "" ? s.summary.lectured(lecturedTo, idText) : s.summary.notStarted;
  const todays = overview.sections.flatMap((section) =>
    section.lessons.filter((lesson) => !lesson.done && !lesson.skim && lesson.date === overview.today)
      .map((lesson) => ({ section, lesson })));
  const todayLesson = todays[0];
  if (todayLesson !== undefined) {
    const id = todayLesson.lesson.id;
    const pages = overview.sections
      .filter((section) => section.lessons.some((one) => one.id === id && !one.skim && !one.done && one.date === overview.today))
      .reduce((sum, section) => sum + spanOf(section), 0);
    return {
      kind: "lecture", label, bar: { done, today: pctOf(pages, scope) }, chips: null,
      text: plus(head, s.summary.todayLesson(id, todayLesson.section.title)),
      note: lectureNote(overview),
    };
  }
  const next = overview.sections
    .flatMap((section) => section.lessons.filter((lesson) => !lesson.done && !lesson.skim))
    .reduce<ShelfOverview["sections"][number]["lessons"][number] | null>(
      (best, lesson) => (best === null || lesson.date < best.date ? lesson : best), null);
  const text = next === null ? head : plus(head, s.summary.nextLesson(next.id, mmdd(next.date)));
  return { kind: "lecture", label, bar: { done, today: null }, chips: null, text, note: lectureNote(overview) };
}

/** When the last lesson still to be taught lands. */
function lectureNote(overview: ShelfOverview): string | null {
  const dates = overview.sections.flatMap((section) => section.lessons.filter((lesson) => !lesson.done).map((lesson) => lesson.date));
  if (dates.length === 0) return null;
  return s.summary.lectureEnd(mmdd(dates.reduce((max, date) => (date > max ? date : max))));
}

function chipOf(section: ShelfOverviewSection, date: string, done: boolean, today: string): ChipState {
  if (done) return "done";
  const lecturedHere = section.lessons.length > 0 ? lectured(section) : date <= today;
  return lecturedHere ? "owe" : "wait";
}

function afterRow(overview: ShelfOverview): OverviewSummary {
  const rows = overview.sections.flatMap((section) =>
    section.afterReads.map((row) => ({ section, row, chip: chipOf(section, row.date, row.done, overview.today) })));
  const owe = rows.filter((one) => one.chip === "owe");
  const wait = rows.filter((one) => one.chip === "wait").length;
  const read = rows.filter((one) => one.chip === "done").length;
  const note: string[] = [];
  if (owe.length > 0) {
    note.push(s.summary.oweSince(mmdd(owe.map((one) => one.row.date).reduce((min, date) => (date < min ? date : min)))));
  }
  if (wait > 0) note.push(s.summary.waiting(wait));
  if (owe.length === 0) {
    return { kind: "after", label: s.lanes.after, bar: null, chips: rows.map((one) => one.chip),
      text: s.summary.noOwe(read), note: note.length > 0 ? note.join(" · ") : null };
  }
  const pages = owe.flatMap((one) => one.row.ranges).reduce((sum, range) => sum + range.to - range.from + 1, 0);
  return { kind: "after", label: s.lanes.after, bar: null, chips: rows.map((one) => one.chip),
    text: s.summary.owe(owe.length, pages), note: note.join(" · ") };
}

/** Pages of one section already read; `nowPage` is the first unread page. */
function readPagesOf(section: ShelfOverviewSection, nowPage: number | null): number {
  if (section.blocks.total === 0) return 0;
  if (nowPage === null || section.to < nowPage) return spanOf(section);
  return section.from < nowPage && nowPage <= section.to ? nowPage - section.from : 0;
}

function selfRow(overview: ShelfOverview, guided: boolean, hasLecture: boolean, scope: number): OverviewSummary {
  const blocks = overview.sections.map((section) => section.blocks);
  const read = blocks.reduce((sum, row) => sum + row.read, 0);
  const total = blocks.reduce((sum, row) => sum + row.total, 0);
  const first = blocks.find((row) => row.first !== null)?.first ?? null;
  const last = [...blocks].reverse().find((row) => row.last !== null)?.last ?? null;
  const done = pctOf(overview.sections.reduce((sum, section) => sum + readPagesOf(section, overview.nowPage), 0), scope);
  const todayBlock = overview.status === "reading" ? (blocks.find((row) => row.today !== null)?.today ?? null) : null;
  const today = todayBlock === null ? null : pctOf(todayBlock.to - todayBlock.from + 1, scope);
  const count = guided ? s.summary.guidedBlocks(read, total) : s.summary.blocks(read, total);
  const kind: SummaryKind = guided ? "guided" : "self";
  const label = guided ? s.lanes.guided : s.lanes.self;
  if (overview.status === "queued") {
    return { kind, label, bar: { done: 0, today: null }, chips: null, text: s.queued,
      note: first !== null && last !== null ? [s.summary.starts(mmdd(first)), s.summary.finishBy(mmdd(last))].join(" · ") : s.undated };
  }
  if (overview.status === "paused") {
    return { kind, label, bar: { done, today: null }, chips: null, text: [count, s.paused].join(" · "), note: null };
  }
  if (total > 0 && read === total) {
    const all = guided ? s.summary.guidedBlocks(total, total) : s.summary.blocks(total, total);
    return { kind, label, bar: { done: 100, today: null }, chips: null, text: [all, s.summary.finished].join(" · "), note: null };
  }
  const text = todayBlock === null
    ? count
    : [count, guided
      ? s.summary.todayGuided(todayBlock.from, todayBlock.to)
      : s.todayBlock(todayBlock.index, todayBlock.from, todayBlock.to)].join(" · ");
  const note = [last !== null ? s.summary.finishBy(mmdd(last)) : s.undated];
  if (!guided && hasLecture && overview.nowPage !== null) {
    const gap = lecturedToOf(overview) - (overview.nowPage - 1);
    if (gap > 0) note.push(s.summary.behind(gap));
  }
  return { kind, label, bar: { done, today }, chips: null, text, note: note.join(" · ") };
}

/** The 三行对照: 主课讲 / 课后读 / 自己读, or one 按星期读 row for a guided book. */
export function summaryOf(overview: ShelfOverview, guided: boolean, hasLecture: boolean, hasAfter: boolean, withSelf = true): OverviewSummary[] {
  const scope = overview.sections.reduce((sum, section) => sum + spanOf(section), 0);
  if (guided) return [selfRow(overview, true, false, scope)];
  const rows: OverviewSummary[] = [];
  if (hasLecture) rows.push(lectureRow(overview, scope));
  if (hasAfter) rows.push(afterRow(overview));
  if (withSelf) rows.push(selfRow(overview, false, hasLecture, scope));
  return rows;
}

/** The section holding book block `k` (numbered across the whole book), or null when it lies outside. */
function holderOf(overview: ShelfOverview, k: number): ShelfOverviewSection | null {
  let first = 1;
  for (const section of overview.sections) {
    if (k >= first && k < first + section.blocks.total) return section;
    first += section.blocks.total;
  }
  return null;
}

/** Blocks of `section` already read, given the book's `position`. */
function readIn(section: ShelfOverviewSection, first: number, position: number): number {
  return Math.max(0, Math.min(section.blocks.total, position - first + 1));
}

/** The one row of a 代读 book: how many 要点 are written, and what comes next. */
export function proxyRow(overview: ShelfOverview, reading: OverviewReading): OverviewSummary {
  const total = overview.sections.reduce((sum, section) => sum + section.blocks.total, 0);
  const done = reading.digests.length;
  const notes: string[] = [];
  const lastWritten = reading.digests.length > 0 ? Math.max(...reading.digests) : null;
  const writtenIn = lastWritten === null ? null : holderOf(overview, lastWritten);
  if (lastWritten !== null && writtenIn !== null && writtenIn.blocks.last === overview.today) {
    notes.push(s.summary.proxyToday(lastWritten));
  }
  const next = holderOf(overview, reading.position + 1);
  let first = 1;
  for (const section of overview.sections) {
    if (section === next) break;
    first += section.blocks.total;
  }
  if (next !== null && next.blocks.first !== null && readIn(next, first, reading.position) === 0) {
    notes.push(s.summary.proxyNext(mmdd(next.blocks.first)));
  }
  const lastSection = overview.sections[overview.sections.length - 1];
  if (lastSection !== undefined && lastSection.blocks.last !== null) {
    notes.push(s.summary.proxyEnd(mmdd(lastSection.blocks.last)));
  }
  return {
    kind: "proxy",
    label: s.lanes.proxy,
    bar: { done: pctOf(done, total), today: null },
    chips: null,
    text: s.summary.proxyBlocks(done, total),
    note: notes.length > 0 ? notes.join(" · ") : null,
  };
}
