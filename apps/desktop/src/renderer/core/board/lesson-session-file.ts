import type { CourseLessonSessions } from "@shared/protocol.js";
import { lessonIdOfSession } from "./lesson-sessions.js";
import { splitLessonTitle } from "./session-lesson.js";
import type { SessionGroup, SessionRow } from "./session-list.js";

export interface CourseRowLesson {
  id: string | null;
  parsed: { id: string; content: string } | null;
}

export function courseRowLesson(
  row: Pick<SessionRow, "kind" | "slug" | "file" | "title" | "tag">,
  date: string,
  courseLessonSessions?: Readonly<Record<string, CourseLessonSessions>>,
  courseNames?: string | readonly string[] | null,
): CourseRowLesson {
  if (row.kind !== "course" || row.slug === null) return { id: null, parsed: null };
  const parsed = splitLessonTitle(row.title, courseNames ?? row.tag);
  const mapped = lessonIdOfSession(courseLessonSessions, row.slug, row.file, date);
  return { id: mapped ?? parsed?.id ?? null, parsed };
}

export function lessonSessionFile(
  groups: readonly SessionGroup[],
  slug: string,
  lessonId: string,
  courseLessonSessions?: Readonly<Record<string, CourseLessonSessions>>,
): string | null {
  for (const group of groups) {
    for (const row of group.rows) {
      if (row.kind !== "course" || row.slug !== slug) continue;
      if (courseRowLesson(row, group.date, courseLessonSessions).id === lessonId) return row.file;
    }
  }
  return null;
}
