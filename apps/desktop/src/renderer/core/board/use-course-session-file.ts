import { useEffect, useRef } from "react";
import type { DesktopSettings } from "@shared/protocol.js";
import type { ChatController } from "../chat/useChat.js";
import type { SettingsPatch } from "../settings/use-settings.js";
import { todayKey } from "../today.js";
import { isOldSession } from "./session-freshness.js";

export function useCourseSessionFile(
  controller: ChatController,
  settings: DesktopSettings,
  update: (patch: SettingsPatch) => void,
  activeCourse: string | null,
  isPending: (slug: string, file: string) => boolean = () => false,
): void {
  const watched = useRef({ slug: activeCourse, file: controller.sessionFile });
  const ready = controller.messages.length > 0 || controller.preface !== null || controller.streaming;
  useEffect(() => {
    const file = controller.sessionFile;
    const previous = watched.current;
    if (previous.slug !== activeCourse) {
      watched.current = { slug: activeCourse, file };
      return;
    }
    if (file === previous.file) return;
    if (activeCourse === null || file === null) {
      watched.current = { slug: activeCourse, file };
      return;
    }
    if (file === settings.courseSessions[activeCourse]) {
      watched.current = { slug: activeCourse, file };
      return;
    }
    if (isPending(activeCourse, file)) {
      watched.current = { slug: activeCourse, file };
      return;
    }
    if (isOldSession(file, todayKey(), new Date().getTimezoneOffset())) {
      watched.current = { slug: activeCourse, file };
      return;
    }
    if (!ready) return;
    watched.current = { slug: activeCourse, file };
    void Promise.resolve().then(() => {
      update((current) => ({
        courseSessions: { ...current.courseSessions, [activeCourse]: file },
      }));
    });
  }, [
    activeCourse,
    controller.sessionFile,
    controller.messages.length,
    controller.preface,
    controller.streaming,
    settings.courseSessions,
    update,
    isPending,
    ready,
  ]);
}
