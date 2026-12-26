import type { ChatMessage } from "@shared/protocol.js";
import { splitActionMarker } from "./action-marker.js";

const END_SEEN_KEY = "xuegen.canvas.endSeen";
const END_SEEN_LIMIT = 50;

export function endSeenKey(
  sessionId: string | null | undefined,
  heading: string | null | undefined,
  ordinal: number,
): string | null {
  const session = sessionId?.trim() ?? "";
  const title = heading?.trim() ?? "";
  if (session === "" || title === "" || ordinal <= 0) return null;
  return `${session}\n${title}\n${ordinal}`;
}

export function closeFinishOrdinal(messages: readonly ChatMessage[], index: number): number {
  const atEnd = index < 0 || index >= messages.length;
  const end = atEnd ? messages.length : index + 1;
  let count = 0;
  for (let cursor = 0; cursor < end; cursor += 1) {
    const message = messages[cursor];
    if (message !== undefined && splitActionMarker(message.markdown).action === "close-finish") {
      count += 1;
    }
  }
  return atEnd ? count + 1 : count;
}

export function readEndSeen(): string[] {
  try {
    const raw = window.localStorage.getItem(END_SEEN_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry): entry is string => typeof entry === "string")
      .slice(-END_SEEN_LIMIT);
  } catch {
    return [];
  }
}

export function hasSeenEnd(id: string): boolean {
  return readEndSeen().includes(id);
}

export function markEndSeen(id: string): void {
  try {
    const current = readEndSeen().filter((entry) => entry !== id);
    const next = [...current, id].slice(-END_SEEN_LIMIT);
    window.localStorage.setItem(END_SEEN_KEY, JSON.stringify(next));
  } catch {
    return;
  }
}
