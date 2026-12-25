/**
 * The 总控 今日卡: what today holds, from local data only.
 *
 * Rows come from the cycle day (lessons, missed lessons), the calendar month
 * (讲后读 rows the course pages schedule) plus unchecked ones of earlier months
 * from `shelf.list`, and the bookshelf (书房在读的书) — never from a model call,
 * so the card is on screen the instant the 总控 session opens. Pure: today and
 * every input are arguments.
 *
 * The reading rows and the undo windows live in `control-card-rows.ts` and
 * `control-card-pending.ts`; their names are re-exported here so callers keep
 * one import.
 */

import type {
  CalendarMonth,
  CourseSummary,
  CycleDay,
  ShelfListItem,
  ShelfToday,
  StudiedSpan,
} from "@shared/data-protocol.js";
import type { RoutineState } from "@shared/routine.js";
import { strings } from "../strings.js";
import { cycleHeadline, cycleName, mergeOverdue, tomorrowLine } from "./cycle-today.js";
import { todayLessonOf, type CourseTodayMap } from "./course-today.js";
import { afterReadEntry, afterReadTitle, bookAfterReadItem, guidedRows, proxyRows, shelfRows } from "./control-card-rows.js";
import { verifyDone } from "./planbook-items.js";

export { afterReadTitle } from "./control-card-rows.js";
export {
  parsePageInput,
  withExtractCount,
  withPendingRead,
  withPendingShelf,
} from "./control-card-pending.js";
import { compareText } from "../../../shared/text-order.js";

export type ControlCardMark = "now" | "warn" | "plan" | "faint" | "done";

export type ControlCardAction =
  | { kind: "study"; slug: string; lesson?: string }
  | { kind: "verify"; slug: string }
  | { kind: "routineCheck"; name: string }
  | { kind: "routineUncheck"; name: string }
  | { kind: "afterRead"; slug: string; entries: { course: string; index: number }[] }
  | { kind: "undoRead" }
  | { kind: "shelfDone"; slug: string }
  | { kind: "undoShelf" }
  | { kind: "extract"; slug: string; pages: string }
  /** 陪读: open this book's session and read the block with the learner; records nothing. */
  | { kind: "accompany"; prompt: string; book: { slug: string; short: string } | null }
  /** 代读「写今天的要点」：交给总控（reading 技能「代读：写今天的要点」）。 */
  | { kind: "digestWrite"; slug: string; short: string }
  /** 代读「看要点」：打开阅读框显示这一段要点，并记「要点已看」。 */
  | { kind: "digestView"; slug: string; short: string; index: number };

/**
 * How a row gets done (panel v2, user 11-13), which the skin shows as three
 * groups: 上课 opens a session and is done at 收课; 阅读 is done the moment it
 * is ticked; 每日必做 is ticked and writes nothing to 学根. Absent on the rest
 * day's single faint line.
 */
export type ControlCardGroup = "lesson" | "read" | "review";

export interface ControlCardRow {
  mark: ControlCardMark;
  text: string;
  /** Grey supplementary text at the row's tail (「第 2 / 81 天 · 晚了 1 天…」), or null/absent. */
  sub?: string | null;
  button: string | null;
  action: ControlCardAction | null;
  /** Hover text spelling out what the button changes, or null. */
  hint: string | null;
  /** Which of the three groups the row sits in; absent = above the groups. */
  group?: ControlCardGroup;
  /** A second, optional action on the row's right (「陪读 →」 on a 阅读 row). */
  side?: { label: string; action: ControlCardAction } | null;
  /** The not-done lessons a 上课 row stands for: the 「⋯」 menu's 学过了 / 挪日子 / 讲什么. */
  lessons?: LessonRef[];
  /** A lesson not taken on its day (「原排 …」): the skin folds these under one line. */
  missed?: boolean;
}

/** One lesson a 上课 row covers, as the 「⋯」 menu and its 学过了 dialog name it. */
export interface LessonRef {
  slug: string;
  /** The course's short name (「CTM」). */
  name: string;
  id: string;
  content: string;
  /** The day it is (or was) on. */
  date: string;
}

export interface ControlCardView {
  headline: string;
  rows: ControlCardRow[];
}

/** `controlCard`'s arguments, named so the group builders can share them. */
interface ControlCardInput {
  /** `YYYY-MM-DD` of today. */
  today: string;
  /** Today's place in the cycle (`cycle.day`), or null while loading. */
  day: CycleDay | null;
  /** Tomorrow's place in the cycle, for the rest day's 「明天：…」 line. */
  tomorrow?: CycleDay | null;
  /** slug → 书页短名，明天一行的导读用。 */
  bookNames?: Record<string, string>;
  /** The calendar month containing today (`calendar.month`), or null. */
  calendar: CalendarMonth | null;
  /** `shelf.list`: unchecked 课后读 dated before this month come from here (the calendar holds only this month). */
  books?: ShelfListItem[];
  /** `shelf.today`: the books the 书房 is currently reading. */
  shelf?: ShelfToday | null;
  /** `courses.list`: the 周核实 task states the verify rows read. */
  courses?: CourseSummary[];
  /** 今天该做的每日必做与已勾的（`routine.list`）。 */
  routine?: RoutineState | null;
  /** Today's study spans (`sessions.studied`): a 周核实 started today reads 进行中. */
  studied?: StudiedSpan[];
  /** `course.today`: 今天这节只认它（#492）；null 时照旧看周期日的排期行。 */
  courseToday?: CourseTodayMap | null;
  weekly?: boolean;
}

/** One lesson row. `mark` is ignored once the lesson is written into its 「完成：」 line. */
function lessonRow(
  day: CycleDay,
  lesson: CycleDay["lessons"][number],
  mark: ControlCardMark,
  text: string,
): ControlCardRow {
  const card = strings.control.card;
  const done = lesson.done === true;
  const ref = lessonRef(day, lesson, day.date);
  return {
    ...(done ? {} : { lessons: [ref] }),
    group: "lesson",
    mark: done ? "done" : mark,
    text,
    button: done ? card.backToLesson : card.study,
    action: { kind: "study", slug: lesson.course, lesson: lesson.id },
    hint: card.studyHint,
  };
}

function lessonRef(day: CycleDay, lesson: { course: string; id: string; content: string }, date: string): LessonRef {
  return { slug: lesson.course, name: cycleName(day, lesson.course), id: lesson.id, content: lesson.content, date };
}

/**
 * The morning's main lessons (● now). 导读课改书房导读后 aux 课次不出行 — old
 * `roles: aux` rows produce no row either (their reading lives in the 阅读组).
 */
function lessonRows(input: ControlCardInput, day: CycleDay): ControlCardRow[] {
  const rows: ControlCardRow[] = [];
  for (const lesson of day.lessons) {
    if (day.roles[lesson.course] === "aux") continue;
    const course = input.courseToday?.[lesson.course];
    if (course?.archived === true) continue;
    const today = todayLessonOf(input.courseToday, lesson.course);
    // 今天这节是别的课次（顺延过来的逾期课次）：这行让给「原排 …」，不再冒充今天这节。
    if (today !== null && today.id !== lesson.id) continue;
    const id = today?.id ?? lesson.id;
    const content = today?.content ?? lesson.content;
    rows.push(lessonRow(day, { ...lesson, id, content }, "now", `${cycleName(day, lesson.course)} ${id} · ${content}`));
  }
  return rows;
}

/**
 * A 整合日's 周核实 rows, one per main course. Done once the course's Learning
 * Record says 「完成：周核实W<week>」 (or its 「周核实」 task is checked); started
 * today but not finished is 进行中 — the click only switches back to the session
 * (no resend).
 */
function verifyRows(input: ControlCardInput, day: CycleDay): ControlCardRow[] {
  if (day.type !== "整合") return [];
  const card = strings.control.card;
  const rows: ControlCardRow[] = [];
  const weekly = input.weekly !== false;
  for (const [slug, role] of Object.entries(day.roles)) {
    if (role !== "main") continue;
    const done = verifyDone(input.courses ?? [], slug, day.week);
    if (!weekly && !done) continue;
    const started = (input.studied ?? []).some(
      (span) => span.slug === slug && span.action === "verify",
    );
    rows.push({
      group: "lesson",
      mark: done ? "done" : started ? "now" : "plan",
      text: card.verifyRow(cycleName(day, slug)),
      sub: done ? card.verifyDone : started ? card.verifyInProgress : card.verifySub,
      button: done ? card.verifyBackSession : started ? card.verifyBack : card.verify,
      action: { kind: "verify", slug },
      hint: card.verifyHint,
    });
  }
  return rows;
}

/**
 * One 没学 row per course (the same merge the 今天 panel and planbook use):
 * a single missed lesson keeps its 「原定 …」 date; several collapse into one
 * 「N 节没学（最早 …）」 row instead of one line each.
 */
function missedRows(day: CycleDay): ControlCardRow[] {
  const card = strings.control.card;
  const rows: ControlCardRow[] = [];
  for (const missed of mergeOverdue(day.overdue, day.names)) {
    // 导读课改书房导读后 aux 课次不出行 — old overdue rows produce no row either.
    if (day.roles[missed.course] === "aux") continue;
    // Neutral (panel v2): a lesson not taken on its day is just the next one, with
    // a grey 「原排 …」 — no 「没学」, no warning mark.
    const lessons = day.overdue.filter((lesson) => lesson.course === missed.course);
    const first = lessons.reduce((a, b) => (b.date < a.date ? b : a), lessons[0]!);
    rows.push({
      group: "lesson",
      missed: true,
      lessons: [...lessons]
        .sort((a, b) => compareText(a.date, b.date))
        .map((lesson) => lessonRef(day, lesson, lesson.date)),
      mark: "plan",
      text:
        missed.count === 1
          ? card.missedRow(missed.name, first.id, first.content)
          : card.missedMany(missed.name, first.id, missed.count),
      sub: missed.count === 1 ? card.missedSub(first.date) : card.missedManySub(first.date),
      button: card.study,
      action: { kind: "study", slug: missed.course, lesson: first.id },
      hint: card.studyHint,
    });
  }
  return rows;
}

/** The 上课 group: lessons, 周核实, then the lessons not taken on their day. */
function lessonGroup(input: ControlCardInput, day: CycleDay): ControlCardRow[] {
  return [...lessonRows(input, day), ...verifyRows(input, day), ...missedRows(day)];
}

/**
 * Due 讲后读 rows up to today — this month's from the calendar, earlier unchecked
 * ones from `shelf.list` — one row per course, its ranges joined, so two readings
 * landing on one day never read as two chores.
 */
function afterReadRows(input: ControlCardInput, day: CycleDay): ControlCardRow[] {
  const card = strings.control.card;
  if (input.calendar === null) return [];
  const monthStart = `${input.today.slice(0, 7)}-01`;
  // Unchecked readings dated before this month are no longer in the calendar
  // month; they stay on the card until ticked (user 11-27). Map them to the same
  // shape as `calendar.mjs`'s `collectAfterReads` so `afterReadEntry` parses them.
  const items: {
    date: string;
    item: { slug: string; title: string; book?: string; index?: number };
  }[] = [];
  for (const book of input.books ?? []) {
    for (const after of book.afterReads) {
      if (after.done || after.date >= monthStart) continue;
      items.push({
        date: after.date,
        item: bookAfterReadItem(book, after, day.names[after.course] ?? after.course),
      });
    }
  }
  for (const date of Object.keys(input.calendar.days)) {
    if (date > input.today) continue;
    for (const item of input.calendar.days[date]?.readingDue ?? []) {
      items.push({ date, item });
    }
  }
  items.sort((a, b) => compareText(a.date, b.date));

  const byCourse = new Map<
    string,
    {
      labels: string[];
      titles: string[];
      ranges: string[];
      entries: { course: string; index: number }[];
      book: string | null;
      first: string;
    }
  >();
  for (const { date, item } of items) {
    const entry = afterReadEntry(item);
    if (entry === null) continue;
    const group = byCourse.get(entry.slug) ?? {
      labels: [],
      titles: [],
      ranges: [],
      entries: [],
      book: null,
      first: date,
    };
    group.book ??= entry.book;
    group.labels.push(entry.label);
    group.entries.push({ course: entry.course, index: entry.index });
    group.titles.push(afterReadTitle(item.title));
    // 核心页 is the skill's word, never shown.
    group.ranges.push(entry.label.replace(/\s*核心页$/, ""));
    byCourse.set(entry.slug, group);
  }
  return [...byCourse].map(([slug, group]) => {
    const short = day.names[slug];
    const title = group.titles.join("、");
    const late = group.first < input.today;
    const bookSlug = group.book;
    const bookShort =
      bookSlug === null ? undefined : input.books?.find((book) => book.slug === bookSlug)?.short;
    return {
      group: "read",
      side: {
        label: card.accompany,
        action: {
          kind: "accompany",
          prompt: card.accompanyAfterReadPrompt(title, slug),
          book: bookSlug !== null && bookShort !== undefined ? { slug: bookSlug, short: bookShort } : null,
        },
      },
      mark: "plan",
      // 「课后读 · 离散 §1.1–1.4、§2.1–2.2」 (panel v2): the course short name, then the ranges.
      text: short === undefined ? title : `${card.afterReadPrefix}${short} ${group.ranges.join("、")}`,
      sub: !late
        ? null
        : group.labels.length > 1
          ? card.afterReadManySub(group.first, group.labels.length)
          : card.missedSub(group.first),
      button: card.afterRead,
      action: { kind: "afterRead", slug, entries: group.entries },
      hint: card.afterReadHint,
    } satisfies ControlCardRow;
  });
}

/** The 阅读 group: 导读 rows first, then 课后读, the 书房 rows, then 代读 rows. */
function readGroup(input: ControlCardInput, day: CycleDay): ControlCardRow[] {
  return [
    ...(input.shelf ? guidedRows(input.shelf) : []),
    ...afterReadRows(input, day),
    ...(input.shelf ? shelfRows(input.shelf) : []),
    ...(input.shelf ? proxyRows(input.shelf) : []),
  ];
}

/**
 * The 每日必做 group: one tickable row per item due today. A tick only writes
 * the routine page; it never sends a message to 学根.
 */
function routineRows(input: ControlCardInput): ControlCardRow[] {
  const routine = input.routine;
  if (!routine || routine.due.length === 0) return [];
  return routine.due.map((name) => {
    const done = routine.done.includes(name);
    return {
      group: "review",
      mark: done ? "done" : "plan",
      text: name,
      button: null,
      action: done ? { kind: "routineUncheck", name } : { kind: "routineCheck", name },
      hint: null,
    };
  });
}

/**
 * The card for one cycle day, or null outside every cycle.
 *
 * `tomorrow` feeds the rest day's single faint line (「明天：…」); pass null or
 * omit it and the line falls back to 「休息，不排任务」.
 */
export function controlCard(input: ControlCardInput): ControlCardView | null {
  const { day } = input;
  if (day === null || day.cycle === null) return null;
  const head = cycleHeadline(day);
  const headline = head === null ? day.cycle : `${day.cycle} · ${head}`;

  if (day.type === "休息" && day.lessons.length === 0) {
    const text = (input.tomorrow ? tomorrowLine(input.tomorrow, input.bookNames) : null) ?? strings.plan.restItem;
    // Reading happens every day, rest days included (per the learner).
    const rest = { mark: "faint" as const, text, button: null, action: null, hint: null };
    const books = input.shelf ? [...guidedRows(input.shelf), ...shelfRows(input.shelf)] : [];
    return { headline, rows: [rest, ...books, ...routineRows(input)] };
  }

  return {
    headline,
    rows: [...lessonGroup(input, day), ...readGroup(input, day), ...routineRows(input)],
  };
}

/** The unfinished rows' titles for the handoff note, at most 6. */
export function owedItems(card: ControlCardView | null): string[] {
  return (card?.rows ?? [])
    .filter((row) => row.mark !== "done" && row.mark !== "faint")
    .slice(0, 6)
    .map((row) => row.text);
}
