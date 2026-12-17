/**
 * 侧栏的「今天 / 明天 / 某天」课程行（#492）。
 *
 * 一个科目下有几门课就几行：课次与主题都取同一条 `todayLesson ?? nextLesson`
 * （`course.today`，经 `openCourses` 的 `line` 传进来）；没有这份数据时照旧看
 * 课程会话标签与明天的周期日。
 */

import type { SidebarCourse } from "./sidebar-view.js";
import { shortTopic, type CourseLessonLine } from "../board/course-today.js";

/** 侧栏一条课程行：今天 / 明天 / 某天的 Dn 与主题，或「今天上完 …」「没有排期」。 */
export interface FolderToday {
  /** Only the lesson part, e.g. "D5"; shown after 「课 · 」. */
  label: string;
  /** The full course label, for the hover title. */
  full: string;
  /** Today's short lesson topic, e.g. "效率、高阶编程"; "" when none. */
  topic: string;
  busy: boolean;
  active: boolean;
  /** 今天已有这门课的课程会话。 */
  started: boolean;
  /** 「今天」「明天」还是某一天（那就显示 `date`）；`none` 行首不加前缀。 */
  when: "today" | "tomorrow" | "date" | "none";
  /** `when === "date"` 时要显示的 `YYYY-MM-DD`。 */
  date?: string | null;
  open: () => void;
}

export interface CourseRowInput {
  slug: string;
  label: string;
  topic?: string | null;
  tomorrow?: { id: string; content: string } | null;
  line?: CourseLessonLine | null;
}

export interface TodayRowsInput {
  courses: SidebarCourse[];
  courseRows: CourseRowInput[];
  rowMeta: ReadonlyMap<string, { date: string; kind: string; slug: string | null }>;
  courseFiles?: Readonly<Record<string, string>> | undefined;
  busyFiles?: readonly string[] | undefined;
  todayDate: string;
  targetForCourse(slug: string, fallbackTag: string): string;
}

/** The lesson part of a course label, or "" when the label names no lesson. */
export function lessonPart(label: string): string {
  const cut = label.lastIndexOf(" ");
  return cut < 0 ? "" : label.slice(cut + 1);
}

/** 每门课一行（按 slug 去重，同科目两门课各一行）。 */
export function todayRowsByFolder(input: TodayRowsInput): Map<string, { row: FolderToday; slug: string }[]> {
  const found = new Map<string, { row: FolderToday; slug: string }[]>();
  const seen = new Set<string>();
  const busyFiles = input.busyFiles ?? [];
  for (const course of input.courses) {
    const prefix = course.key.startsWith("course:")
      ? "course:"
      : course.key.startsWith("open:")
        ? "open:"
        : null;
    if (prefix === null) continue;
    const slug = course.key.slice(prefix.length);
    if (seen.has(slug)) continue;
    seen.add(slug);
    const key = input.targetForCourse(slug, course.label);
    const courseRow = input.courseRows.find((item) => item.slug === slug);
    const courseFile = input.courseFiles?.[slug];
    const lesson = lessonPart(course.label);
    const tomorrow = courseRow?.tomorrow ?? null;
    const line = courseRow?.line ?? null;
    const busy = course.busy || (courseFile !== undefined && busyFiles.includes(courseFile));
    const talkedToday = [...input.rowMeta.values()].some(
      (meta) => meta.date === input.todayDate && meta.kind === "course" && meta.slug === slug,
    );
    const plannedTomorrow = tomorrow !== null && !talkedToday && !busy;
    const when: FolderToday["when"] =
      line !== null ? (line.when === "tomorrow" && !plannedTomorrow ? "today" : line.when) : plannedTomorrow ? "tomorrow" : "today";
    const label =
      line !== null
        ? line.label
        : when === "tomorrow" && tomorrow !== null
          ? tomorrow.id
          : lesson !== ""
            ? lesson
            : (tomorrow?.id ?? "");
    const topic =
      line !== null
        ? line.topic
        : shortTopic(when === "tomorrow" && tomorrow !== null ? tomorrow.content : (courseRow?.topic ?? tomorrow?.content ?? ""));
    const row: FolderToday = {
      label,
      full: course.label,
      topic,
      busy,
      active: course.active,
      started: when === "tomorrow" ? false : prefix === "course:",
      when,
      date: line?.date ?? null,
      open: course.open,
    };
    const rows = found.get(key) ?? [];
    rows.push({ row, slug });
    found.set(key, rows);
  }
  return found;
}
