import type { CanvasLearningRef } from "@shared/canvas-doc.js";
import type { CourseLessonSessions } from "@shared/protocol.js";
import { subjectFor } from "../nav/folders.js";
import { currentLessonOf } from "./current-lesson.js";
import { lessonDoneOf, type CourseTodayMap } from "./course-today.js";
import { lessonIdOfSession, lessonSessionOf } from "./lesson-sessions.js";

export interface StudyRouteInput {
  slug: string;
  lesson?: string | null;
  courseName: string;
  domains: Parameters<typeof subjectFor>[2] | undefined;
  courseToday?: CourseTodayMap | null | undefined;
  courseFile?: string | null | undefined;
  courseLessonSessions?: Record<string, CourseLessonSessions> | undefined;
  canvasLearning?: CanvasLearningRef | null | undefined;
  today: string;
}

export type StudyRoute =
  | { kind: "old"; lessonId: string | null }
  | { kind: "canvas"; subjectId: string; lessonId: string; studying: boolean };

export const studyRouteStrings = {
  study: "学这节 →",
  again: "接着学 →",
  lessonGroupNote: "在画布上讲",
  subjectContinue: (lessonId: string): string => `学 ${lessonId} →`,
  subjectContinueAgain: (lessonId: string): string => `接着学 ${lessonId} →`,
} as const;

export function studyRouteOf(input: StudyRouteInput): StudyRoute {
  const sessions = input.courseLessonSessions;
  const opened = lessonIdOfSession(sessions, input.slug, input.courseFile, input.today);
  const current = currentLessonOf({
    slug: input.slug,
    learning: input.canvasLearning ?? null,
    opened,
    courseToday: input.courseToday,
  });
  const lessonId = input.lesson ?? current?.id ?? null;
  if (lessonId === null) return { kind: "old", lessonId: null };
  const subject = subjectFor(input.slug, input.courseName, input.domains ?? null);
  if (subject === null) return { kind: "old", lessonId };
  const course = input.courseToday?.[input.slug];
  if (course === undefined || course.archived || !course.hasSchedule) {
    return { kind: "old", lessonId };
  }
  if (lessonDoneOf(input.courseToday, input.slug, lessonId) === true) {
    return { kind: "old", lessonId };
  }
  const studying =
    input.canvasLearning?.course === input.slug && input.canvasLearning.lesson === lessonId;
  const openedToday =
    sessions !== undefined && lessonSessionOf(sessions, input.slug, input.today, lessonId) !== null;
  if (openedToday && !studying) return { kind: "old", lessonId };
  return { kind: "canvas", subjectId: subject.id, lessonId, studying };
}
