/**
 * The 今日卡 「陪读 →」 action: send the marked reading prompt into the book's
 * own session (one session per book), or into a fresh 自由 session when the row
 * names no book (an old 课后读 without a matching shelf book).
 */

import { withActionMarker } from "../chat/action-marker.js";
import type { useChat } from "../chat/useChat.js";
import type { BookSession } from "../shelf-book/use-book-session.js";

export function openAccompany(
  controller: ReturnType<typeof useChat>,
  bookSession: Pick<BookSession, "openWith">,
  setActiveCourse: (slug: string | null) => void,
  prompt: string,
  book: { slug: string; short: string } | null,
): void {
  if (controller.disabled) return;
  if (book !== null) {
    bookSession.openWith(book.slug, book.short, withActionMarker(prompt, "accompany"));
    return;
  }
  controller.guardSwitch(() => {
    setActiveCourse(null);
    void controller.openSession(null, { kind: "free" }).then((opened) => {
      if (opened !== null) controller.sendCommand(withActionMarker(prompt, "accompany"));
    });
  });
}
