import type { CourseLessonSessions } from "@shared/protocol.js";
import { lessonSessionOf } from "./lesson-sessions.js";

export type OpeningAction = "send-opening" | "switch-only" | "focus-only";

export interface OpeningInput {
  slug: string;
  today: string;
  courseStartedOn: Record<string, string>;
  lessonSessions: Record<string, CourseLessonSessions>;
  lessonId: string | null;
  activeCourse: string | null;
  openSessionFile: string | null;
}

export function openingAction(input: OpeningInput): OpeningAction {
  const { slug, today, courseStartedOn, lessonSessions, lessonId, activeCourse, openSessionFile } = input;
  if (courseStartedOn[slug] !== today) return "send-opening";
  if (lessonId === null) return activeCourse === slug ? "focus-only" : "switch-only";
  const target = lessonSessionOf(lessonSessions, slug, today, lessonId);
  if (target === null) return "send-opening";
  return openSessionFile === target ? "focus-only" : "switch-only";
}

export function startedTodayMap(
  courseStartedOn: Record<string, string>,
  today: string,
): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  for (const [slug, day] of Object.entries(courseStartedOn)) {
    if (day === today) result[slug] = true;
  }
  return result;
}
