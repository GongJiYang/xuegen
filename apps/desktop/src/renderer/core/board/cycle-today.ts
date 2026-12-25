/**
 * The 今天 window on a study-cycle day.
 *
 * `cycle.mjs` reports where a day sits in its cycle (week, 深度/整合/低强度/休息,
 * lessons, missed lessons). These pure functions turn that into what the window
 * leads with: one headline, one focus block, the missed lessons of other
 * courses, and a line about tomorrow. No clock, no I/O.
 */

import type { AnkiStatus, CourseSummary, CycleDay, CycleLesson } from "@shared/data-protocol.js";
import type { CourseTodayLesson } from "@shared/course-today.js";
import { strings } from "../strings.js";
import { compareText } from "../../../shared/text-order.js";
import { openLessonOf, type CourseTodayMap } from "./course-today.js";

/** What the 今天 window leads with on a cycle day. */
export type CycleFocus =
  | { kind: "lesson"; lesson: CycleLesson; name: string; plannedOn: string | null }
  | { kind: "verify" }
  | { kind: "integration" }
  | { kind: "light" }
  | { kind: "rest" };

export interface CycleTodayView {
  headline: string;
  focus: CycleFocus;
  /** The day's auxiliary lesson (a short preview, not assessed), or null. */
  aux: { lesson: CycleLesson; name: string } | null;
  /**
   * Other courses' missed lessons, merged per course by {@link mergeOverdue}.
   * `id` is the single lesson's id when `count` is 1; for a merged row it is
   * the 「N 节（最早 …）」 label the row shows instead.
   */
  missed: { course: string; name: string; id: string; count: number; first: string }[];
  /** Every day but 休息 shows the Anki row. */
  showAnki: boolean;
  /** 「明天：…」, or null when tomorrow is outside every cycle. */
  tomorrow: string | null;
}

/** One course's row on the 整合 day: its 本周 count. */
export interface WeekCheck {
  slug: string;
  name: string;
  done: number;
  total: number;
}

/** The short name the weekly template links a course with, else its slug. */
export function cycleName(day: CycleDay, slug: string): string {
  return day.names[slug] ?? slug;
}

/** 「第 1 周 · 周五 · 整合日（加课）」, or null outside every cycle. */
export function cycleHeadline(day: CycleDay): string | null {
  if (day.cycle === null || day.week === null || day.type === null) return null;
  const extra = day.type !== "深度" && day.lessons.length > 0;
  return strings.cycle.headline(day.week, day.weekday, day.type, extra);
}

/**
 * Missed lessons, merged per course: each entry is the course, its short name,
 * how many of its lessons are overdue, and the earliest missed date
 * (`first`). Sorted by `first` ascending — the course waiting longest comes
 * first. Shared by the 今日卡, this view's `missed` rows and the planbook's
 * overdue list so all three report the same 课程 → 节数.
 */
export function mergeOverdue(
  overdue: { course: string; id: string; date: string }[],
  names: Record<string, string>,
): { course: string; name: string; count: number; first: string }[] {
  const counts = new Map<string, number>();
  const firstMissed = new Map<string, string>();
  for (const lesson of overdue) {
    counts.set(lesson.course, (counts.get(lesson.course) ?? 0) + 1);
    const first = firstMissed.get(lesson.course);
    if (first === undefined || lesson.date < first) firstMissed.set(lesson.course, lesson.date);
  }
  return [...counts.entries()]
    .map(([course, count]) => ({
      course,
      name: names[course] ?? course,
      count,
      first: firstMissed.get(course) ?? "",
    }))
    .sort((a, b) => (a.first === b.first ? compareText(a.course, b.course) : a.first < b.first ? -1 : 1));
}

/** 「明天：周六 · 低强度日」 (plus the main lesson and 「+ 辅助 X」), or null outside every cycle. */
export function tomorrowLine(
  day: CycleDay,
  bookNames: Readonly<Record<string, string>> = {},
): string | null {
  if (day.type === null) return null;
  const lesson = day.lessons.find((item) => day.roles[item.course] !== "aux");
  const auxLesson = day.lessons.find((item) => day.roles[item.course] === "aux");
  // 导读课改书房导读后 aux 是科目短名（「C」），书页短名（「C 语言」）更准确。
  const book = day.auxBook === null ? undefined : bookNames[day.auxBook];
  const aux = auxLesson
    ? cycleName(day, auxLesson.course)
    : book !== undefined
      ? book
      : day.aux
        ? (day.subjects[day.aux] ?? day.aux)
        : null;
  return strings.cycle.tomorrow(
    day.weekday,
    day.type,
    lesson ? `${cycleName(day, lesson.course)} ${lesson.id}` : null,
    aux,
  );
}

/** Book slug → its short name (「C 语言」), for the tomorrow line's 导读. */
export function bookShorts(
  list: readonly { slug: string; short: string }[] | null,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const book of list ?? []) out[book.slug] = book.short;
  return out;
}

function cycleLessonOf(lesson: CycleLesson): CycleLesson {
  return {
    course: lesson.course,
    id: lesson.id,
    content: lesson.content,
    ...(lesson.done === true ? { done: true } : {}),
  };
}

function earliestOverdue(
  overdue: CycleDay["overdue"],
  course: string,
): CycleDay["overdue"][number] | null {
  let earliest: CycleDay["overdue"][number] | null = null;
  for (const row of overdue) {
    if (row.course !== course) continue;
    if (earliest === null || row.date < earliest.date) earliest = row;
  }
  return earliest;
}

function focusFromCourseToday(
  day: CycleDay,
  course: string,
  lesson: CourseTodayLesson,
): { lesson: CycleLesson; plannedOn: string | null } {
  const originalDate = lesson.plannedDate ?? lesson.date;
  const plannedOn = originalDate < day.date ? originalDate : null;
  return {
    lesson: {
      course,
      id: lesson.id,
      content: lesson.content,
      ...(lesson.done ? { done: true } : {}),
    },
    plannedOn,
  };
}

function focusLessonOf(
  day: CycleDay,
  focusCourse: string | null,
  todayLessons: CycleLesson[],
  courseToday: CourseTodayMap | null,
): { lesson: CycleLesson; plannedOn: string | null } | null {
  if (focusCourse === null) return null;
  const firstToday = todayLessons[0];
  if (firstToday !== undefined && todayLessons.every((item) => item.done === true)) {
    return { lesson: { ...cycleLessonOf(firstToday), done: true }, plannedOn: null };
  }
  if (courseToday !== null && courseToday[focusCourse] !== undefined) {
    const open = openLessonOf(courseToday, focusCourse);
    return open === null ? null : focusFromCourseToday(day, focusCourse, open);
  }
  const today = todayLessons.find((item) => item.done !== true);
  if (today !== undefined) return { lesson: cycleLessonOf(today), plannedOn: null };
  const overdue = earliestOverdue(day.overdue, focusCourse);
  if (overdue === null) return null;
  return {
    lesson: cycleLessonOf(overdue),
    plannedOn: overdue.date < day.date ? overdue.date : null,
  };
}

/**
 * The view for a cycle day, or null outside every cycle.
 *
 * The focus lesson follows the same default rule as opening a course
 * (`openLessonOf`), except that a lesson already finished today stays in focus
 * with ✓. Missed lessons other than the focus one are listed below.
 */
export function cycleTodayView(
  day: CycleDay,
  tomorrow: CycleDay | null,
  weekly = true,
  courseToday: CourseTodayMap | null = null,
): CycleTodayView | null {
  const headline = cycleHeadline(day);
  if (headline === null) return null;
  const isAux = (slug: string): boolean => day.roles[slug] === "aux";
  const mainLessons = day.lessons.filter((item) => !isAux(item.course));
  const focusCourse = mainLessons[0]?.course ?? day.course;
  const todayLessons =
    focusCourse === null ? [] : mainLessons.filter((item) => item.course === focusCourse);
  const picked = focusLessonOf(day, focusCourse, todayLessons, courseToday);
  const focus: CycleFocus = picked
    ? {
        kind: "lesson",
        lesson: picked.lesson,
        name: cycleName(day, picked.lesson.course),
        plannedOn: picked.plannedOn,
      }
    : day.type === "整合"
      ? weekly
        ? { kind: "verify" }
        : { kind: "integration" }
      : day.type === "休息"
        ? { kind: "rest" }
        : { kind: "light" };
  const rest = day.overdue.filter(
    (row) =>
      !isAux(row.course) &&
      !(picked !== null && row.course === picked.lesson.course && row.id === picked.lesson.id),
  );
  const missed = mergeOverdue(rest, day.names).map((entry) => {
    const single = entry.count === 1 ? rest.find((row) => row.course === entry.course) : undefined;
    return {
      ...entry,
      id: single?.id ?? strings.cycle.missedCount(entry.count, entry.first),
    };
  });
  return {
    headline,
    focus,
    aux: (() => {
      const auxLesson =
        day.lessons.find((item) => isAux(item.course)) ??
        day.overdue.find((item) => item.course === day.auxCourse) ??
        null;
      return auxLesson
        ? {
            // `done` rides along here too, so the 带读 row shows ✓ like the focus row.
            lesson: {
              course: auxLesson.course,
              id: auxLesson.id,
              content: auxLesson.content,
              ...("done" in auxLesson && auxLesson.done === true ? { done: true } : {}),
            },
            name: cycleName(day, auxLesson.course),
          }
        : null;
    })(),
    missed,
    showAnki: day.type !== "休息",
    tomorrow: tomorrow ? tomorrowLine(tomorrow) : null,
  };
}

/** The 整合 day's rows: each cycle course's 本周 done/total, in template order. */
export function weekChecks(day: CycleDay, courses: CourseSummary[]): WeekCheck[] {
  return Object.keys(day.names)
    .filter((slug) => day.roles[slug] !== "aux")
    .flatMap((slug) => {
      const course = courses.find((item) => item.slug === slug);
      return course
        ? [{ slug, name: cycleName(day, slug), done: course.week.done, total: course.week.total }]
        : [];
    });
}

/** Cards due in Anki today, or null when Anki is not running. */
export function ankiDueCount(status: AnkiStatus): number | null {
  if (!status.running) return null;
  return (status.due ?? []).reduce((sum, deck) => sum + deck.count, 0);
}
