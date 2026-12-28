import type { CourseToday, CourseTodayLesson } from "@shared/course-today.js";
import type {
  SubjectOutline,
  SubjectOutlineCourse,
  SubjectOutlineLesson,
} from "@shared/subject-outline.js";
import { compareText } from "@shared/text-order.js";
import { shortTopic } from "../board/course-today.js";

export type CourseLineMark = "done" | "partial" | "todo";
export type CourseLineStatus = "next" | "done" | "all-done";

export const courseLineStrings = {
  label: "课程进度",
  next: "下一节",
  switchLesson: "换一节",
  studyLesson: "学这节",
  partial: "学了一半",
  today: "今天",
  scheduled: (monthDay: string): string => `排在 ${monthDay}`,
  learned: "学过了",
  markDone: "✓",
  markPartial: "◐",
  markTodo: "○",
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

interface ActiveCourse {
  outline: SubjectOutlineCourse;
  today: CourseToday;
  rows: CourseLineLesson[];
  unlearned: CourseLineLesson[];
  learned: CourseLineLesson[];
}

function dateLabelOf(date: string, today: string): string {
  if (date === "") return "";
  return date === today ? courseLineStrings.today : date.slice(5);
}

function markOf(lesson: SubjectOutlineLesson): CourseLineMark {
  if (lesson.done) return "done";
  if (lesson.partial === true) return "partial";
  return "todo";
}

function symbolOf(mark: CourseLineMark): string {
  if (mark === "done") return courseLineStrings.markDone;
  if (mark === "partial") return courseLineStrings.markPartial;
  return courseLineStrings.markTodo;
}

function rowOf(lesson: SubjectOutlineLesson, today: string): CourseLineLesson {
  const mark = markOf(lesson);
  const date = lesson.date ?? "";
  return {
    id: lesson.id,
    topic: shortTopic(lesson.content ?? ""),
    date,
    dateLabel: dateLabelOf(date, today),
    mark,
    symbol: symbolOf(mark),
    done: mark === "done",
    partial: mark === "partial",
  };
}

function todayRowOf(lesson: CourseTodayLesson, today: string): CourseLineLesson {
  const date = lesson.date ?? "";
  const done = lesson.done === true;
  const mark: CourseLineMark = done ? "done" : "todo";
  return {
    id: lesson.id,
    topic: shortTopic(lesson.content ?? ""),
    date,
    dateLabel: dateLabelOf(date, today),
    mark,
    symbol: symbolOf(mark),
    done,
    partial: false,
  };
}

function byLessonOrder(left: CourseLineLesson, right: CourseLineLesson): number {
  return compareText(left.date, right.date) || compareText(left.id, right.id);
}

function activeCourseOf(
  outline: SubjectOutlineCourse,
  today: CourseToday | undefined,
  todayDate: string,
): ActiveCourse | null {
  if (today === undefined) return null;
  if (today.archived || outline.archived === true) return null;
  if (!today.hasSchedule) return null;
  const rows = outline.lessons.map((lesson) => rowOf(lesson, todayDate));
  const unlearned = rows.filter((row) => !row.done).sort(byLessonOrder);
  const learned = rows.filter((row) => row.done).sort(byLessonOrder);
  return { outline, today, rows, unlearned, learned };
}

function activeCoursesOf(
  outline: SubjectOutline,
  courseToday: readonly CourseToday[],
  todayDate: string,
): ActiveCourse[] {
  const bySlug = new Map<string, CourseToday>();
  for (const course of courseToday) bySlug.set(course.slug, course);
  const active: ActiveCourse[] = [];
  for (const course of outline.courses) {
    const item = activeCourseOf(course, bySlug.get(course.slug), todayDate);
    if (item !== null) active.push(item);
  }
  return active;
}

function defaultCourseOf(courses: readonly ActiveCourse[]): ActiveCourse {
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
): { status: CourseLineStatus; lesson: CourseLineLesson | null } {
  const pickedId = selection?.lessonId ?? null;
  if (pickedId !== null) {
    const picked = course.rows.find((row) => row.id === pickedId);
    if (picked !== undefined) {
      return { status: picked.done ? "done" : "next", lesson: picked };
    }
  }
  const defaultToday = course.today.defaultLesson;
  if (defaultToday === null) return { status: "all-done", lesson: null };
  const found = course.rows.find((row) => row.id === defaultToday.id);
  const lesson = found ?? todayRowOf(defaultToday, todayDate);
  return { status: lesson.done ? "done" : "next", lesson };
}

function dateTextOf(
  status: CourseLineStatus,
  lesson: CourseLineLesson | null,
  todayDate: string,
): string {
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
): CourseLine | null {
  if (outline === null || outline === undefined) return null;
  const active = activeCoursesOf(outline, courseToday ?? [], todayDate);
  if (active.length === 0) return null;
  const fallback = defaultCourseOf(active);
  const course = chosenCourseOf(active, fallback, selection);
  const { status, lesson } = resolveLesson(course, selection, todayDate);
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
