/**
 * The book a transcript belongs to: the first user message the 书房 opened it
 * for carries `⟦xuegen:book|<slug>|<short>⟧` (shelf-1206 ②).
 */

import type { ChatMessage } from "@shared/protocol.js";
import { splitActionMarker } from "../chat/action-marker.js";

export function bookOf(messages: readonly ChatMessage[]): { slug: string; short: string } | null {
  for (const message of messages) {
    if (message.role !== "user") continue;
    const { action, slug, courseTitle } = splitActionMarker(message.markdown);
    if (action !== "book" || slug === null) continue;
    return { slug, short: courseTitle ?? "" };
  }
  return null;
}
