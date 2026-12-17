import type { DesktopSettings } from "@shared/protocol.js";

export interface StartSessionWrite {
  slug: string;
  opened: string | null;
  known: string | null;
  startedOn: string | null;
}

export function startSessionPatch(
  current: DesktopSettings,
  write: StartSessionWrite,
): Partial<DesktopSettings> | null {
  const opened = write.opened !== null && write.opened !== write.known ? write.opened : null;
  if (opened === null && write.startedOn === null) return null;
  const patch: Partial<DesktopSettings> = {};
  if (opened !== null) {
    patch.courseSessions = { ...current.courseSessions, [write.slug]: opened };
  }
  if (write.startedOn !== null) {
    patch.courseStartedOn = { ...current.courseStartedOn, [write.slug]: write.startedOn };
  }
  return patch;
}
