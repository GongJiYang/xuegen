import { useEffect, useRef } from "react";
import type { DesktopSettings } from "@shared/protocol.js";
import type { ChatController } from "../chat/useChat.js";
import type { SettingsPatch } from "../settings/use-settings.js";

export function useCourseSessionFile(
  controller: ChatController,
  settings: DesktopSettings,
  update: (patch: SettingsPatch) => void,
  activeCourse: string | null,
  isPending: (slug: string, file: string) => boolean = () => false,
): void {
  const watched = useRef({ slug: activeCourse, file: controller.sessionFile });
  useEffect(() => {
    const file = controller.sessionFile;
    const previous = watched.current;
    if (previous.slug !== activeCourse) {
      watched.current = { slug: activeCourse, file };
      return;
    }
    if (file === previous.file) return;
    watched.current = { slug: activeCourse, file };
    if (activeCourse === null || file === null) return;
    if (file === settings.courseSessions[activeCourse]) return;
    if (isPending(activeCourse, file)) return;
    void Promise.resolve().then(() => {
      update((current) => ({
        courseSessions: { ...current.courseSessions, [activeCourse]: file },
      }));
    });
  }, [activeCourse, controller.sessionFile, settings.courseSessions, update, isPending]);
}
