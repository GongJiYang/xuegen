import type { ChatMessage } from "@shared/protocol.js";
import { splitActionMarker, splitPreface } from "../chat/action-marker.js";

export function alreadyAsked(history: ChatMessage[], text: string): boolean {
  const asked = splitActionMarker(text);
  if (asked.action === null) return false;
  return history.some((message) => {
    if (message.role !== "user") return false;
    const sent = splitActionMarker(splitPreface(message.markdown).preface ?? message.markdown);
    return sent.action === asked.action && sent.slug === asked.slug;
  });
}

export function resolveActiveCourse(
  chosen: string | null,
  courseSessions: Record<string, string>,
  openSessionFile: string | null,
): string | null {
  return chosen ?? Object.entries(courseSessions).find(([, file]) => file === openSessionFile)?.[0] ?? null;
}
