import type { CourseToday, CourseTodayLesson } from "@shared/course-today.js";
import type {
  SubjectOutline,
  SubjectOutlineCourse,
  SubjectOutlineLesson,
} from "@shared/subject-outline.js";
import { compareText } from "@shared/text-order.js";
import { shortTopic } from "../board/course-today.js";
import type {
  CourseLineContext,
  CourseLineLesson,
  CourseLineMark,
  CourseLineStatus,
} from "./course-line.js";

export const courseLineMarks = {
  done: "✓",
  partial: "◐",
  todo: "○",
} as const;

export interface ActiveCourse {
  outline: SubjectOutlineCourse;
  today: CourseToday;
  rows: CourseLineLesson[];
  unlearned: CourseLineLesson[];
  learned: CourseLineLesson[];
}

function dateLabelOf(date: string, today: string): string {
  if (date === "") return "";
  return date === today ? "今天" : date.slice(5);
}

function partialByCanvas(
  courseSlug: string,
  lessonId: string,
  context: CourseLineContext | null | undefined,
): boolean {
  const learning = context?.learning ?? null;
  if (
    learning !== null &&
    learning !== undefined &&
    learning.course === courseSlug &&
    learning.lesson === lessonId
  ) {
    return true;
  }
  const lessons = context?.lessons ?? null;
  return lessons !== null && lessons !== undefined && Object.hasOwn(lessons, `${courseSlug}/${lessonId}`);
}

function markOf(
  lesson: SubjectOutlineLesson,
  courseSlug: string,
  context: CourseLineContext | null | undefined,
): CourseLineMark {
  if (lesson.done) return "done";
  if (partialByCanvas(courseSlug, lesson.id, context) || lesson.partial === true) return "partial";
  return "todo";
}

function symbolOf(mark: CourseLineMark): string {
  if (mark === "done") return courseLineMarks.done;
  if (mark === "partial") return courseLineMarks.partial;
  return courseLineMarks.todo;
}

function rowOf(
  lesson: SubjectOutlineLesson,
  today: string,
  courseSlug: string,
  context: CourseLineContext | null | undefined,
): CourseLineLesson {
  const mark = markOf(lesson, courseSlug, context);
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

function todayRowOf(
  lesson: CourseTodayLesson,
  today: string,
  courseSlug: string,
  context: CourseLineContext | null | undefined,
): CourseLineLesson {
  const date = lesson.date ?? "";
  const done = lesson.done === true;
  const mark: CourseLineMark = done
    ? "done"
    : partialByCanvas(courseSlug, lesson.id, context)
      ? "partial"
      : "todo";
  return {
    id: lesson.id,
    topic: shortTopic(lesson.content ?? ""),
    date,
    dateLabel: dateLabelOf(date, today),
    mark,
    symbol: symbolOf(mark),
    done,
    partial: mark === "partial",
  };
}

function byLessonOrder(left: CourseLineLesson, right: CourseLineLesson): number {
  return compareText(left.date, right.date) || compareText(left.id, right.id);
}

function activeCourseOf(
  outline: SubjectOutlineCourse,
  today: CourseToday | undefined,
  todayDate: string,
  context: CourseLineContext | null | undefined,
): ActiveCourse | null {
  if (today === undefined) return null;
  if (today.archived || outline.archived === true) return null;
  if (!today.hasSchedule) return null;
  const rows = outline.lessons.map((lesson) => rowOf(lesson, todayDate, outline.slug, context));
  const unlearned = rows.filter((row) => !row.done).sort(byLessonOrder);
  const learned = rows.filter((row) => row.done).sort(byLessonOrder);
  return { outline, today, rows, unlearned, learned };
}

export function activeCoursesOf(
  outline: SubjectOutline,
  courseToday: readonly CourseToday[],
  todayDate: string,
  context: CourseLineContext | null | undefined,
): ActiveCourse[] {
  const bySlug = new Map<string, CourseToday>();
  for (const course of courseToday) bySlug.set(course.slug, course);
  const active: ActiveCourse[] = [];
  for (const course of outline.courses) {
    const item = activeCourseOf(course, bySlug.get(course.slug), todayDate, context);
    if (item !== null) active.push(item);
  }
  return active;
}

export function todayLessonIn(courseToday: CourseToday, id: string): CourseTodayLesson | null {
  const rows = [
    courseToday.defaultLesson,
    courseToday.todayLesson,
    courseToday.nextLesson,
    courseToday.upcoming,
    ...courseToday.plannedToday,
    ...courseToday.overdue,
  ];
  return rows.find((lesson) => lesson !== null && lesson.id === id) ?? null;
}

export function rowForLesson(
  course: ActiveCourse,
  id: string,
  todayDate: string,
  context: CourseLineContext | null | undefined,
): CourseLineLesson | null {
  const found = course.rows.find((row) => row.id === id);
  if (found !== undefined) return found;
  const todayLesson = todayLessonIn(course.today, id);
  if (todayLesson !== null) return todayRowOf(todayLesson, todayDate, course.outline.slug, context);
  const entry = context?.lessons?.[`${course.outline.slug}/${id}`];
  if (entry !== undefined) {
    return {
      id,
      topic: shortTopic(entry.topic),
      date: "",
      dateLabel: "",
      mark: "partial",
      symbol: courseLineMarks.partial,
      done: false,
      partial: true,
    };
  }
  return null;
}

export function statusForRow(
  row: CourseLineLesson,
  courseSlug: string,
  context: CourseLineContext | null | undefined,
): { status: CourseLineStatus; lesson: CourseLineLesson } {
  if (row.done) return { status: "done", lesson: row };
  const learning = context?.learning ?? null;
  if (
    learning !== null &&
    learning !== undefined &&
    learning.course === courseSlug &&
    learning.lesson === row.id &&
    context?.lessons?.[`${courseSlug}/${row.id}`]?.finish?.partial !== true
  ) {
    return {
      status: "learning",
      lesson: { ...row, mark: "partial", symbol: courseLineMarks.partial, partial: true },
    };
  }
  return { status: "next", lesson: row };
}
