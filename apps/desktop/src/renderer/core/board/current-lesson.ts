import type { CanvasLearningRef, CanvasLessonEntry } from "@shared/canvas-doc.js";
import { lessonDoneOf, type CourseTodayMap } from "./course-today.js";

export type CurrentLessonKind = "learning" | "opened" | "planned";

export interface CurrentLesson {
  id: string;
  kind: CurrentLessonKind;
}

export interface CurrentLessonInput {
  slug: string;
  learning: CanvasLearningRef | null | undefined;
  opened: string | null | undefined;
  courseToday: CourseTodayMap | null | undefined;
}

export function currentLessonOf(input: CurrentLessonInput): CurrentLesson | null {
  const { courseToday, slug, learning, opened } = input;
  const course = courseToday?.[slug];
  if (course !== undefined && (course.archived || !course.hasSchedule)) return null;
  const done = (id: string): boolean => lessonDoneOf(courseToday, slug, id) === true;
  if (
    learning !== null &&
    learning !== undefined &&
    learning.course === slug &&
    !done(learning.lesson)
  ) {
    return { id: learning.lesson, kind: "learning" };
  }
  if (opened !== null && opened !== undefined && !done(opened)) {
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
  if (entry !== undefined) return { course: entry.course, lesson: entry.lesson, topic: entry.topic };
  const at = learning.indexOf("/");
  if (at <= 0 || at === learning.length - 1) return null;
  return { course: learning.slice(0, at), lesson: learning.slice(at + 1), topic: "" };
}
