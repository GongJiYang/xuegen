import type { CanvasLearningRef, CanvasLessonEntry } from "@shared/canvas-doc.js";
import type { CourseToday } from "@shared/course-today.js";

export type CurrentLessonKind = "learning" | "opened" | "planned";

export interface CurrentLesson {
  id: string;
  kind: CurrentLessonKind;
}

export interface CurrentLessonInput {
  slug: string;
  learning: CanvasLearningRef | null | undefined;
  opened: string | null | undefined;
  course: CourseToday | null | undefined;
  doneOf: (lessonId: string) => boolean | null;
}

export function currentLessonOf(input: CurrentLessonInput): CurrentLesson | null {
  const { course, slug, learning, opened, doneOf } = input;
  if (course !== null && course !== undefined) {
    if (course.archived) return null;
    if (!course.hasSchedule) return null;
  }
  if (
    learning !== null &&
    learning !== undefined &&
    learning.course === slug &&
    doneOf(learning.lesson) !== true
  ) {
    return { id: learning.lesson, kind: "learning" };
  }
  if (opened !== null && opened !== undefined && doneOf(opened) !== true) {
    return { id: opened, kind: "opened" };
  }
  const planned = course?.defaultLesson ?? null;
  if (planned === null) return null;
  return { id: planned.id, kind: "planned" };
}

export function learningRefOf(
  learning: string | null | undefined,
  lessons: Readonly<Record<string, CanvasLessonEntry>> | null | undefined,
): CanvasLearningRef | null {
  if (learning === null || learning === undefined || learning === "") return null;
  const entry = lessons?.[learning];
  if (entry !== undefined) return { course: entry.course, lesson: entry.lesson };
  const at = learning.indexOf("/");
  if (at <= 0 || at === learning.length - 1) return null;
  return { course: learning.slice(0, at), lesson: learning.slice(at + 1) };
}
