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
  canvasFinished?: readonly string[] | null | undefined;
  lessonFile?: string | null | undefined;
  today: string;
}

export type StudyRoute =
  | { kind: "old"; lessonId: string | null; opened: boolean }
  | { kind: "done"; lessonId: string; place: { at: "canvas"; subjectId: string } | { at: "session"; file: string } | null }
  | { kind: "open"; subjectId: string; loading: boolean }
  | { kind: "canvas"; subjectId: string; lessonId: string; studying: boolean };

export const studyRouteStrings = {
  study: "学这节 →",
  again: "接着学 →",
  open: "打开画布 →",
  finishOld: "接着上完 →",
  see: "看这节 →",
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
  const subject = subjectFor(input.slug, input.courseName, input.domains ?? null);
  if (subject === null) return { kind: "old", lessonId, opened: false };
  if (input.courseToday === null || input.courseToday === undefined) {
    return { kind: "open", subjectId: subject.id, loading: true };
  }
  const course = input.courseToday[input.slug];
  if (course !== undefined && course.archived) {
    return { kind: "old", lessonId, opened: false };
  }
  if (course === undefined || !course.hasSchedule) {
    return { kind: "open", subjectId: subject.id, loading: false };
  }
  if (lessonId === null) return { kind: "open", subjectId: subject.id, loading: false };
  if (lessonDoneOf(input.courseToday, input.slug, lessonId) === true) {
    const place =
      input.canvasFinished?.includes(`${input.slug}/${lessonId}`) === true
        ? { at: "canvas" as const, subjectId: subject.id }
        : input.lessonFile !== undefined && input.lessonFile !== null
          ? { at: "session" as const, file: input.lessonFile }
          : null;
    return { kind: "done", lessonId, place };
  }
  const studying =
    input.canvasLearning?.course === input.slug && input.canvasLearning.lesson === lessonId;
  const openedToday =
    sessions !== undefined && lessonSessionOf(sessions, input.slug, input.today, lessonId) !== null;
  if (openedToday && !studying) return { kind: "old", lessonId, opened: true };
  return { kind: "canvas", subjectId: subject.id, lessonId, studying };
}

export function openCourseCanvas(
  slug: string,
  courseName: string,
  domains: Parameters<typeof subjectFor>[2],
  cancel: () => void,
  cancelSubject: () => void,
  openSubject: (subjectId: string) => void,
): boolean {
  const subject = subjectFor(slug, courseName, domains);
  if (subject === null) return false;
  cancel();
  cancelSubject();
  openSubject(subject.id);
  return true;
}
