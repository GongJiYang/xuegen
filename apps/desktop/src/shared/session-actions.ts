/**
 * Action markers that identify a course session.
 *
 * A `⟦xuegen:<action>|<slug>|<title>⟧` marker is only a course opening when its
 * action is one of these; 代读 / 陪读 markers (`ask`, `accompany`, `clip`, …) also
 * carry a book slug in the second slot but must not be read as a course (12-05).
 * Shared so the guard's role inference and the session list agree.
 */

export const COURSE_SESSION_ACTIONS = [
  "open",
  "resume",
  "plan",
  "verify",
  "new-course",
  "close",
  "close-skip",
  "checkpoint",
  "continue",
  "summary",
  "cards",
  "undo-close",
] as const;

export type CourseSessionAction = (typeof COURSE_SESSION_ACTIONS)[number];

/** True when the marker's action opens or manages a course session. */
export function isCourseSessionAction(action: string | null): action is CourseSessionAction {
  return action !== null && (COURSE_SESSION_ACTIONS as readonly string[]).includes(action);
}
