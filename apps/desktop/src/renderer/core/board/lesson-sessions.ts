import type { CourseLessonSessions } from "@shared/protocol.js";

export function lessonSessionOf(
  sessions: Record<string, CourseLessonSessions>,
  slug: string,
  today: string,
  lessonId: string | null,
): string | null {
  if (lessonId === null) return null;
  const entry = sessions[slug];
  if (entry === undefined || entry.day !== today) return null;
  return entry.lessons[lessonId] ?? null;
}

export function withLessonSession(
  sessions: Record<string, CourseLessonSessions>,
  slug: string,
  day: string,
  lessonId: string,
  file: string,
): Record<string, CourseLessonSessions> {
  const entry = sessions[slug];
  const lessons = entry !== undefined && entry.day === day ? { ...entry.lessons, [lessonId]: file } : { [lessonId]: file };
  return { ...sessions, [slug]: { day, lessons } };
}
