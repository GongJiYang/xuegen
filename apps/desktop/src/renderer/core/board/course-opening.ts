import type { DesktopSettings } from "@shared/protocol.js";
import { lessonSessionOf } from "./lesson-sessions.js";
import { openingAction, type OpeningAction } from "./opening-action.js";

export interface CourseOpenLesson {
  named: string | null;
  record: string | null;
}

export interface CourseOpeningPlan {
  action: OpeningAction;
  targetFile: string | null;
  namedLesson: string | null;
}

export function planCourseOpening(
  settings: DesktopSettings,
  slug: string,
  today: string,
  activeCourse: string | null,
  openSessionFile: string | null,
  lesson: CourseOpenLesson,
): CourseOpeningPlan {
  const action = openingAction({
    slug,
    today,
    courseStartedOn: settings.courseStartedOn,
    lessonSessions: settings.courseLessonSessions,
    lessonId: lesson.named,
    activeCourse,
    openSessionFile,
  });
  const targetFile =
    action === "send-opening"
      ? null
      : (lessonSessionOf(settings.courseLessonSessions, slug, today, lesson.named) ??
        settings.courseSessions[slug] ??
        null);
  return { action, targetFile, namedLesson: lesson.named };
}
