/**
 * 侧栏的「今天 / 明天 / 某天」课程行（#492）。
 *
 * 一个科目下有几门课就几行：课次与主题都取同一条默认那节（`defaultLesson`）
 * （`course.today`，经 `openCourses` 的 `line` 传进来）；没有这份数据时照旧看
 * 课程会话标签与明天的周期日。
 */

import type { CanvasLearningRef } from "@shared/canvas-doc.js";
import type { CourseLessonSessions } from "@shared/protocol.js";
import type { SidebarCourse } from "./sidebar-view.js";
import {
  lessonContentOf,
  lessonDoneOf,
  shortTopic,
  type CourseLessonLine,
  type CourseTodayMap,
} from "../board/course-today.js";
import { currentLessonOf } from "../board/current-lesson.js";
import { lessonIdOfSession, lessonSessionOf } from "../board/lesson-sessions.js";
import { lessonIdFromTitle } from "../board/session-lesson.js";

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
  when: "today" | "tomorrow" | "date" | "none" | "learning";
  /** `when === "date"` 时要显示的 `YYYY-MM-DD`。 */
  date?: string | null;
  scheduledToday?: boolean;
  open: () => void;
}

export interface CourseRowInput {
  slug: string;
  label: string;
  topic?: string | null;
  tomorrow?: { id: string; content: string } | null;
  line?: CourseLessonLine | null;
}

export interface TodayRowEntry {
  row: FolderToday;
  slug: string;
  topFile: string | null;
}

export interface SessionDetail {
  lesson: string | null;
  topic: string;
}

export interface CanvasHomeInput {
  canvasLearning?: Readonly<Record<string, CanvasLearningRef | null>> | undefined;
  openSubjectCanvas?: ((subjectId: string) => void) | undefined;
}

export interface TodayRowsInput extends CanvasHomeInput {
  courses: SidebarCourse[];
  courseRows: CourseRowInput[];
  rowMeta: ReadonlyMap<string, { date: string; kind: string; slug: string | null }>;
  courseFiles?: Readonly<Record<string, string>> | undefined;
  busyFiles?: readonly string[] | undefined;
  courseLessonSessions?: Readonly<Record<string, CourseLessonSessions>> | undefined;
  courseToday?: CourseTodayMap | null | undefined;
  sessionDetails?: ReadonlyMap<string, SessionDetail> | undefined;
  todayDate: string;
  targetForCourse(slug: string, fallbackTag: string): string;
}

/** The lesson part of a course label, or "" when the label names no lesson. */
export function lessonPart(label: string): string {
  const cut = label.lastIndexOf(" ");
  if (cut < 0) return "";
  return label.slice(cut + 1);
}

function openCourse(course: SidebarCourse, lesson: string | null): void {
  if (lesson === null) course.open();
  else course.open(lesson);
}

function fullWithLesson(label: string, lesson: string): string {
  const last = lessonPart(label);
  if (last !== "" && lessonIdFromTitle(last) !== null) {
    return `${label.slice(0, label.length - last.length).trim()} ${lesson}`.trim();
  }
  return `${label} ${lesson}`.trim();
}

function activeTopic(
  input: TodayRowsInput,
  slug: string,
  lesson: string,
  file: string,
  fallback: string,
): string {
  const detail = input.sessionDetails?.get(file);
  const content = lessonContentOf(input.courseToday, slug, lesson);
  if (detail?.lesson === lesson && detail.topic !== "") return detail.topic;
  if (content !== null && content !== "") return shortTopic(content);
  return detail?.topic || fallback;
}

function lessonTopic(
  input: TodayRowsInput,
  slug: string,
  lesson: string,
  file: string | undefined,
): string {
  const detail = file === undefined ? undefined : input.sessionDetails?.get(file);
  const content = lessonContentOf(input.courseToday, slug, lesson);
  if (detail?.lesson === lesson && detail.topic !== "") return detail.topic;
  if (content !== null && content !== "") return shortTopic(content);
  return "";
}

/** 每门课一行（按 slug 去重，同科目两门课各一行）。 */
export function todayRowsByFolder(input: TodayRowsInput): Map<string, TodayRowEntry[]> {
  const found = new Map<string, TodayRowEntry[]>();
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
    const hasSchedule = input.courseToday?.[slug]?.hasSchedule !== false;
    const openedLesson = hasSchedule
      ? lessonIdOfSession(input.courseLessonSessions, slug, courseFile, input.todayDate)
      : null;
    const subjectId = key.startsWith("subject:") ? key.slice("subject:".length) : null;
    const canvasLearning = subjectId === null ? null : input.canvasLearning?.[subjectId] ?? null;
    const doneOf = (id: string): boolean | null => {
      const done = lessonDoneOf(input.courseToday, slug, id);
      if (done === true) return true;
      if (line !== null && line.when === "none" && line.label.includes(id)) return true;
      return done;
    };
    const current = currentLessonOf({
      slug,
      learning: canvasLearning,
      opened: openedLesson,
      course: input.courseToday?.[slug],
      doneOf,
    });
    if (current !== null && current.kind === "learning") {
      const todayCourse = input.courseToday?.[slug];
      const scheduledToday =
        todayCourse !== undefined &&
        !todayCourse.archived &&
        todayCourse.hasSchedule &&
        (todayCourse.todayLesson !== null || todayCourse.plannedToday.some((item) => !item.done));
      const row: FolderToday = {
        label: current.id,
        full: fullWithLesson(course.label, current.id),
        topic: lessonTopic(input, slug, current.id, courseFile),
        busy,
        active: course.active,
        started: true,
        when: "learning",
        date: null,
        ...(scheduledToday ? { scheduledToday: true } : {}),
        open: () => {
          if (subjectId !== null) input.openSubjectCanvas?.(subjectId);
        },
      };
      const rows = found.get(key) ?? [];
      rows.push({ row, slug, topFile: null });
      found.set(key, rows);
      continue;
    }
    if (current !== null && current.kind === "opened" && courseFile !== undefined) {
      const row: FolderToday = {
        label: current.id,
        full: fullWithLesson(course.label, current.id),
        topic: activeTopic(input, slug, current.id, courseFile, line?.topic ?? ""),
        busy,
        active: course.active,
        started: true,
        when: "today",
        date: null,
        open: () => openCourse(course, current.id),
      };
      const rows = found.get(key) ?? [];
      rows.push({ row, slug, topFile: courseFile });
      found.set(key, rows);
      continue;
    }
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
    const candidate = when === "none" ? null : label !== "" ? label : null;
    const explicitLesson =
      candidate === null ? null : (lessonIdFromTitle(candidate, course.label) ?? candidate);
    const useMapping = input.courseLessonSessions !== undefined && hasSchedule;
    let started: boolean;
    if (when === "tomorrow") {
      started = false;
    } else if (explicitLesson !== null && useMapping) {
      started =
        lessonSessionOf(input.courseLessonSessions ?? {}, slug, input.todayDate, explicitLesson) !== null ||
        (courseFile !== undefined && openedLesson === explicitLesson);
    } else {
      started = prefix === "course:" || talkedToday;
    }
    const row: FolderToday = {
      label,
      full: course.label,
      topic,
      busy,
      active: course.active,
      started,
      when,
      date: line?.date ?? null,
      open: () => openCourse(course, when === "none" ? null : explicitLesson),
    };
    const rows = found.get(key) ?? [];
    rows.push({ row, slug, topFile: null });
    found.set(key, rows);
  }
  return found;
}
