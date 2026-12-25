import type { DesktopSettings } from "@shared/protocol.js";
import { withLessonSession } from "./lesson-sessions.js";

export interface StartSessionWrite {
  slug: string;
  opened: string | null;
  known: string | null;
  startedOn: string | null;
  lessonId?: string | null;
  day?: string;
}

export function startSessionPatch(
  current: DesktopSettings,
  write: StartSessionWrite,
): Partial<DesktopSettings> | null {
  const opened = write.opened !== null && write.opened !== write.known ? write.opened : null;
  const lessonId = write.lessonId ?? null;
  const lessonFile = lessonId !== null && write.opened !== null ? write.opened : null;
  if (opened === null && write.startedOn === null && lessonFile === null) return null;
  const patch: Partial<DesktopSettings> = {};
  if (opened !== null) {
    patch.courseSessions = { ...current.courseSessions, [write.slug]: opened };
  }
  if (write.startedOn !== null) {
    patch.courseStartedOn = { ...current.courseStartedOn, [write.slug]: write.startedOn };
  }
  if (lessonId !== null && lessonFile !== null) {
    patch.courseLessonSessions = withLessonSession(
      current.courseLessonSessions,
      write.slug,
      write.day ?? "",
      lessonId,
      lessonFile,
    );
  }
  return patch;
}
