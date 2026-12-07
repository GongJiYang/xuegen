/**
 * The book a transcript belongs to: the first user message the 书房 opened it
 * for carries `⟦xuegen:book|<slug>|<short>⟧` (shelf-1206 ②).
 */

import type { ChatMessage } from "@shared/protocol.js";
import { splitActionMarker } from "../chat/action-marker.js";
import { bookStrings } from "./strings.js";

export function bookOf(messages: readonly ChatMessage[]): { slug: string; short: string } | null {
  for (const message of messages) {
    if (message.role !== "user") continue;
    const { action, slug, courseTitle } = splitActionMarker(message.markdown);
    if (action !== "book" || slug === null) continue;
    return { slug, short: courseTitle ?? "" };
  }
  return null;
}

/** 书的会话第一句里用户自己的话（去掉 bookStrings.ask 的包装）；不是这种包装（或缺 slug / 短名）时为 null。 */
export function bookQuestion(body: string, slug: string | null, short: string | null): string | null {
  if (slug === null || short === null) return null;
  const prefix = bookStrings.ask(short, slug);
  return body.startsWith(prefix) ? body.slice(prefix.length) : null;
}
