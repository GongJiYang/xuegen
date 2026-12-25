import { useCallback, useEffect, useRef } from "react";
import type { DesktopSettings } from "@shared/protocol.js";
import type { ChatController } from "../chat/useChat.js";
import type { SettingsPatch } from "../settings/use-settings.js";
import { todayKey } from "../today.js";
import { withLessonSession } from "./lesson-sessions.js";
import { isOldSession } from "./session-freshness.js";

export interface PendingCourseFile {
  isPending(slug: string, file: string): boolean;
  stage(slug: string, file: string, seenLength: number, lesson?: { id: string; day: string }): void;
  clear(): void;
  remember(): void;
}

export function usePendingCourseFile(
  controller: ChatController,
  activeCourse: string | null,
  update: (patch: SettingsPatch) => void,
): PendingCourseFile {
  const pending = useRef<{ slug: string; file: string; seenLength: number; lesson: { id: string; day: string } | null } | null>(null);
  const remember = useCallback(() => {
    const current = pending.current;
    if (current === null) return;
    if (controller.sessionFile !== current.file) return;
    if (isOldSession(current.file, todayKey(), new Date().getTimezoneOffset())) return;
    pending.current = null;
    update((settings) => {
      const patch: Partial<DesktopSettings> = {
        courseSessions: { ...settings.courseSessions, [current.slug]: current.file },
      };
      if (current.lesson !== null) {
        patch.courseLessonSessions = withLessonSession(
          settings.courseLessonSessions,
          current.slug,
          current.lesson.day,
          current.lesson.id,
          current.file,
        );
      }
      return patch;
    });
  }, [controller, update]);
  const isPending = useCallback(
    (slug: string, file: string) =>
      pending.current?.slug === slug && pending.current.file === file,
    [],
  );
  const stage = useCallback(
    (slug: string, file: string, seenLength: number, lesson?: { id: string; day: string }) => {
      pending.current = { slug, file, seenLength, lesson: lesson ?? null };
    },
    [],
  );
  const clear = useCallback(() => {
    pending.current = null;
  }, []);
  useEffect(() => {
    const current = pending.current;
    if (current === null || activeCourse !== current.slug) return;
    if (controller.sessionFile !== current.file) return;
    if (!controller.streaming && controller.messages.length <= current.seenLength) return;
    void Promise.resolve().then(remember);
  }, [activeCourse, controller.messages.length, controller.sessionFile, controller.streaming, remember]);
  return { isPending, stage, clear, remember };
}
