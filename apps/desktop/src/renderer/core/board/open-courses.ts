/**
 * The 「＋」 popover's 开一门课 rows (user 11-15).
 *
 * The tab strip's 「＋」 opens the session list; above it the popover offers one
 * row per course that still has work left. Picking a row does exactly what
 * 「开课 →」 on the 总控 card does — open that course's session for today — so
 * this module only decides *which* courses to list, in what order, and what
 * lesson each row names. Pure: no clock, no I/O.
 */

import type { CourseSummary, CycleDay } from "@shared/data-protocol.js";
import { strings } from "../strings.js";
import { compareText } from "../../../shared/text-order.js";
import { lessonLineOf, openLessonOf, type CourseLessonLine, type CourseTodayMap } from "./course-today.js";

/** One 「开一门课」 row: the course, its label, and the lesson line under it. */
export interface OpenCourseRow {
  slug: string;
  label: string;
  sub: string | null;
  /** Today's lesson content for this course (the sidebar folder's 「今天」 row); null when no lesson today. */
  topic: string | null;
  /** 今天没课时，明天这门课的课次（侧栏科目行「明天 D5 …」）；今天有课或明天没课为 null。 */
  tomorrow: { id: string; content: string } | null;
  /** `cycle` = today's cycle (main first, then aux); `other` = every other course. */
  group: "cycle" | "other";
  /** 今天这节 / 下一节（`course.today`），侧栏那一行照它显示；没有数据为 null。 */
  line?: CourseLessonLine | null;
}

/** A course with no planned lessons at all (0/0) is not finished — it is untouched. */
function isFinished(course: CourseSummary | undefined): boolean {
  if (course === undefined) return false;
  return course.overall.total > 0 && course.overall.done === course.overall.total;
}

/** The lesson line under a row: today's first lesson, else the earliest missed one, else null. */
function lessonLine(day: CycleDay, slug: string): string | null {
  const today = day.lessons.find((lesson) => lesson.course === slug);
  if (today !== undefined) return strings.sessions.todayLesson(today.id);
  let earliest: { id: string; date: string } | null = null;
  for (const lesson of day.overdue) {
    if (lesson.course !== slug) continue;
    if (earliest === null || lesson.date < earliest.date) earliest = { id: lesson.id, date: lesson.date };
  }
  return earliest === null ? null : strings.sessions.missedLesson(earliest.id, earliest.date.slice(5));
}

/**
 * The courses the 「＋」 popover lists.
 *
 * @param day     Today's cycle day, or null while it is still loading (then every course is 其他).
 * @param courses The course list (`courses.list`).
 * @param tomorrow Tomorrow's cycle day, or null when it is loading / outside a cycle.
 * @param today   `course.today` 的今天这节 / 下一节；给了就用它，没给照旧看周期日。
 */
export function openCourses(
  day: CycleDay | null,
  courses: CourseSummary[],
  tomorrow: CycleDay | null = null,
  courseToday: CourseTodayMap | null = null,
): OpenCourseRow[] {
  const bySlug = new Map(courses.map((course) => [course.slug, course]));
  const rows: OpenCourseRow[] = [];
  const listed = new Set<string>();
  const tomorrowDate = tomorrow?.date ?? "";

  function tomorrowLesson(slug: string): { id: string; content: string } | null {
    const lesson = tomorrow?.lessons.find((item) => item.course === slug && item.done !== true);
    return lesson === undefined ? null : { id: lesson.id, content: lesson.content };
  }

  function rowOf(slug: string, label: string, group: OpenCourseRow["group"], sub: string | null, topic: string | null): OpenCourseRow {
    const line = courseToday === null ? null : lessonLineOf(courseToday, slug, tomorrowDate);
    const next = openLessonOf(courseToday, slug);
    const tomorrowRow =
      line === null
        ? topic === null
          ? tomorrowLesson(slug)
          : null
        : line.when === "tomorrow" && next !== null
          ? { id: next.id, content: next.content }
          : null;
    return {
      slug,
      label,
      sub,
      topic: line !== null && line.topic !== "" ? line.topic : topic,
      tomorrow: tomorrowRow,
      group,
      line,
    };
  }

  if (day !== null) {
    const roles = Object.keys(day.roles);
    const ordered = [
      ...roles.filter((slug) => day.roles[slug] === "main"),
      ...roles.filter((slug) => day.roles[slug] === "aux"),
    ];
    for (const slug of ordered) {
      const course = bySlug.get(slug);
      if (isFinished(course)) continue;
      listed.add(slug);
      const name = day.names[slug] ?? course?.title ?? slug;
      const topic = day.lessons.find((lesson) => lesson.course === slug)?.content ?? null;
      const label = day.roles[slug] === "aux" ? `${strings.sessions.auxPrefix}${name}` : name;
      rows.push(rowOf(slug, label, "cycle", lessonLine(day, slug), topic));
    }
  }

  const other = courses
    .filter((course) => !listed.has(course.slug) && !isFinished(course) && course.archived !== true)
    .sort((left, right) => compareText(left.title, right.title));
  for (const course of other) {
    rows.push(rowOf(course.slug, course.title, "other", null, null));
  }

  return rows;
}
