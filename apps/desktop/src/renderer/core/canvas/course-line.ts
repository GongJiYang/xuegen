import type { CanvasLearningRef, CanvasLessonEntry } from "@shared/canvas-doc.js";
import type { CourseToday } from "@shared/course-today.js";
import type { SubjectOutline } from "@shared/subject-outline.js";
import { currentLessonOf } from "../board/current-lesson.js";
import {
  activeCoursesOf,
  courseLineMarks,
  rowForLesson,
  statusForRow,
  todayLessonIn,
  type ActiveCourse,
} from "./course-line-rows.js";

export type CourseLineMark = "done" | "partial" | "todo";
export type CourseLineStatus = "next" | "learning" | "done" | "all-done";

export const courseLineStrings = {
  label: "课程进度",
  next: "下一节",
  learning: "在学",
  switchLesson: "换一节",
  studyLesson: "学这节",
  partial: "学了一半",
  today: "今天",
  scheduled: (monthDay: string): string => `排在 ${monthDay}`,
  learned: "学过了",
  markDone: courseLineMarks.done,
  markPartial: courseLineMarks.partial,
  markTodo: courseLineMarks.todo,
  unlearnedGroup: "没学的",
  learnedGroup: "学过的",
  allDone: "这门课学完了",
  loadFailed: "课程进度没读出来",
  retry: "再试一次",
} as const;

export interface CourseLineLesson {
  id: string;
  topic: string;
  date: string;
  dateLabel: string;
  mark: CourseLineMark;
  symbol: string;
  done: boolean;
  partial: boolean;
}

export interface CourseLineMenuCourse {
  slug: string;
  title: string;
  unlearned: readonly CourseLineLesson[];
  learned: readonly CourseLineLesson[];
}

export interface CourseLine {
  status: CourseLineStatus;
  course: { slug: string; title: string };
  lesson: CourseLineLesson | null;
  dateText: string;
  canStudy: boolean;
  menu: readonly CourseLineMenuCourse[];
}

export interface CourseLineSelection {
  courseSlug?: string | null | undefined;
  lessonId?: string | null | undefined;
}

export interface CourseLineContext {
  learning?: CanvasLearningRef | null | undefined;
  lessons?: Readonly<Record<string, CanvasLessonEntry>> | null | undefined;
  opened?: Readonly<Record<string, string | null>> | null | undefined;
}

function defaultCourseOf(
  courses: readonly ActiveCourse[],
  context: CourseLineContext | null | undefined,
): ActiveCourse {
  const learning = context?.learning ?? null;
  if (learning !== null && learning !== undefined) {
    const match = courses.find((course) => course.outline.slug === learning.course);
    if (match !== undefined) return match;
  }
  const opened = context?.opened ?? null;
  if (opened !== null && opened !== undefined) {
    const match = courses.find((course) => (opened[course.outline.slug] ?? null) !== null);
    if (match !== undefined) return match;
  }
  return (
    courses.find((course) => course.today.todayLesson !== null) ??
    courses.find((course) => course.today.defaultLesson !== null) ??
    courses[0]!
  );
}

function chosenCourseOf(
  courses: readonly ActiveCourse[],
  fallback: ActiveCourse,
  selection: CourseLineSelection | null | undefined,
): ActiveCourse {
  const slug = selection?.courseSlug ?? null;
  if (slug === null) return fallback;
  return courses.find((course) => course.outline.slug === slug) ?? fallback;
}

function resolveLesson(
  course: ActiveCourse,
  selection: CourseLineSelection | null | undefined,
  todayDate: string,
  context: CourseLineContext | null | undefined,
): { status: CourseLineStatus; lesson: CourseLineLesson | null } {
  const pickedId = selection?.lessonId ?? null;
  if (pickedId !== null) {
    const picked = rowForLesson(course, pickedId, todayDate, context);
    if (picked !== null) return statusForRow(picked, course.outline.slug, context);
  }
  const doneOf = (id: string): boolean | null => {
    const row = course.rows.find((item) => item.id === id);
    if (row !== undefined) return row.done;
    const todayLesson = todayLessonIn(course.today, id);
    return todayLesson === null ? null : todayLesson.done;
  };
  const current = currentLessonOf({
    slug: course.outline.slug,
    learning: context?.learning ?? null,
    opened: context?.opened?.[course.outline.slug] ?? null,
    course: course.today,
    doneOf,
  });
  if (current === null) return { status: "all-done", lesson: null };
  const row = rowForLesson(course, current.id, todayDate, context);
  if (row === null) return { status: "all-done", lesson: null };
  return statusForRow(row, course.outline.slug, context);
}

function dateTextOf(
  status: CourseLineStatus,
  lesson: CourseLineLesson | null,
  todayDate: string,
): string {
  if (status === "learning") return "";
  if (status === "done") return courseLineStrings.learned;
  if (status === "all-done" || lesson === null) return "";
  if (lesson.partial) return courseLineStrings.partial;
  if (lesson.date === todayDate) return courseLineStrings.today;
  if (lesson.date !== "") return courseLineStrings.scheduled(lesson.date.slice(5));
  return "";
}

export function courseLineOf(
  outline: SubjectOutline | null | undefined,
  courseToday: readonly CourseToday[] | null | undefined,
  todayDate: string,
  selection?: CourseLineSelection | null,
  context?: CourseLineContext | null,
): CourseLine | null {
  if (outline === null || outline === undefined) return null;
  const active = activeCoursesOf(outline, courseToday ?? [], todayDate, context);
  if (active.length === 0) return null;
  const fallback = defaultCourseOf(active, context);
  const course = chosenCourseOf(active, fallback, selection);
  const { status, lesson } = resolveLesson(course, selection, todayDate, context);
  return {
    status,
    course: { slug: course.outline.slug, title: course.outline.title },
    lesson,
    dateText: dateTextOf(status, lesson, todayDate),
    canStudy: status === "next",
    menu: active.map((item) => ({
      slug: item.outline.slug,
      title: item.outline.title,
      unlearned: item.unlearned,
      learned: item.learned,
    })),
  };
}
