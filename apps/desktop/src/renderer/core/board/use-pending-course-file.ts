import { useCallback, useEffect, useRef } from "react";
import type { ChatController } from "../chat/useChat.js";
import type { SettingsPatch } from "../settings/use-settings.js";

export interface PendingCourseFile {
  isPending(slug: string, file: string): boolean;
  stage(slug: string, file: string, seenLength: number): void;
  clear(): void;
  remember(): void;
}

export function usePendingCourseFile(
  controller: ChatController,
  activeCourse: string | null,
  update: (patch: SettingsPatch) => void,
): PendingCourseFile {
  const pending = useRef<{ slug: string; file: string; seenLength: number } | null>(null);
  const remember = useCallback(() => {
    const current = pending.current;
    if (current === null) return;
    pending.current = null;
    update((settings) => ({
      courseSessions: { ...settings.courseSessions, [current.slug]: current.file },
    }));
  }, [update]);
  const isPending = useCallback(
    (slug: string, file: string) =>
      pending.current?.slug === slug && pending.current.file === file,
    [],
  );
  const stage = useCallback((slug: string, file: string, seenLength: number) => {
    pending.current = { slug, file, seenLength };
  }, []);
  const clear = useCallback(() => {
    pending.current = null;
  }, []);
  useEffect(() => {
    const current = pending.current;
    if (current === null || activeCourse !== current.slug) return;
    if (!controller.streaming && controller.messages.length <= current.seenLength) return;
    void Promise.resolve().then(remember);
  }, [activeCourse, controller.messages.length, controller.streaming, remember]);
  return { isPending, stage, clear, remember };
}
