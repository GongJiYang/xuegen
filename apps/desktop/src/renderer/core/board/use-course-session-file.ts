import { useEffect, useRef } from "react";
import type { ChatMessage, DesktopSettings } from "@shared/protocol.js";
import { splitActionMarker } from "../chat/action-marker.js";
import type { ChatController } from "../chat/useChat.js";
import type { SettingsPatch } from "../settings/use-settings.js";
import { todayKey } from "../today.js";
import { lessonSessionOf, withLessonSession } from "./lesson-sessions.js";
import { aheadLessonIds, lessonIdFromMessages, lessonIdFromPreface } from "./session-lesson.js";
import { isOldSession } from "./session-freshness.js";

function isCanvasCardsSession(messages: readonly ChatMessage[]): boolean {
  const first = messages.find((message) => message.role === "user");
  if (first === undefined) return false;
  const marker = splitActionMarker(first.markdown);
  return marker.action === "cards" && marker.slug !== null;
}

export function useCourseSessionFile(
  controller: ChatController,
  settings: DesktopSettings,
  update: (patch: SettingsPatch) => void,
  activeCourse: string | null,
  isPending: (slug: string, file: string) => boolean = () => false,
): void {
  const watched = useRef({ slug: activeCourse, file: controller.sessionFile });
  const ready = controller.messages.length > 0 || controller.preface !== null || controller.streaming;
  const cardsSession = isCanvasCardsSession(controller.messages);
  useEffect(() => {
    const file = controller.sessionFile;
    const previous = watched.current;
    if (previous.slug !== activeCourse && (activeCourse === null || file === null)) {
      watched.current = { slug: activeCourse, file };
      return;
    }
    if (file === previous.file && previous.slug === activeCourse) return;
    if (activeCourse === null || file === null) {
      watched.current = { slug: activeCourse, file };
      return;
    }
    if (isPending(activeCourse, file)) {
      watched.current = { slug: activeCourse, file };
      return;
    }
    const day = todayKey();
    if (isOldSession(file, day, new Date().getTimezoneOffset())) {
      watched.current = { slug: activeCourse, file };
      return;
    }
    if (!ready) return;
    if (cardsSession) {
      watched.current = { slug: activeCourse, file };
      return;
    }
    const lesson =
      lessonIdFromMessages(controller.messages) ??
      (controller.messages.length === 0 ? lessonIdFromPreface(controller.preface) : null);
    const fileChanged = file !== settings.courseSessions[activeCourse];
    const landed = (sessions: DesktopSettings["courseLessonSessions"]): boolean => {
      const entry = sessions[activeCourse];
      if (entry?.day === day && Object.values(entry.lessons).includes(file)) return false;
      const known = lessonSessionOf(sessions, activeCourse, day, lesson);
      return known === null || known === previous.file;
    };
    const lessonStale = lesson !== null && landed(settings.courseLessonSessions);
    if (!fileChanged && !lessonStale) {
      watched.current = { slug: activeCourse, file };
      return;
    }
    watched.current = { slug: activeCourse, file };
    void Promise.resolve().then(() => {
      update((current) => {
        const patch: Partial<DesktopSettings> = {};
        if (current.courseSessions[activeCourse] !== file) {
          patch.courseSessions = { ...current.courseSessions, [activeCourse]: file };
        }
        if (lesson !== null && landed(current.courseLessonSessions)) {
          patch.courseLessonSessions = withLessonSession(
            current.courseLessonSessions,
            activeCourse,
            day,
            lesson,
            file,
          );
        }
        return patch;
      });
    });
  }, [
    activeCourse,
    controller.messages,
    controller.preface,
    controller.sessionFile,
    controller.streaming,
    settings.courseLessonSessions,
    settings.courseSessions,
    update,
    cardsSession,
    isPending,
    ready,
  ]);
  useEffect(() => {
    const file = controller.sessionFile;
    if (activeCourse === null || file === null) return;
    const day = todayKey();
    if (isOldSession(file, day, new Date().getTimezoneOffset())) return;
    const ids = aheadLessonIds(controller.messages);
    if (ids.length === 0) return;
    const missing = ids.some((id) => lessonSessionOf(settings.courseLessonSessions, activeCourse, day, id) === null);
    if (!missing) return;
    void Promise.resolve().then(() => {
      update((current) => {
        let sessions = current.courseLessonSessions;
        let changed = false;
        for (const id of ids) {
          if (lessonSessionOf(sessions, activeCourse, day, id) !== null) continue;
          sessions = withLessonSession(sessions, activeCourse, day, id, file);
          changed = true;
        }
        return changed ? { courseLessonSessions: sessions } : {};
      });
    });
  }, [
    activeCourse,
    controller.messages,
    controller.sessionFile,
    settings.courseLessonSessions,
    update,
  ]);
}
