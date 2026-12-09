/**
 * A system notification when a question card appears while the window is in the
 * background (#196). Cards already on screen when a transcript opens are
 * recorded, not announced.
 */

import { useEffect, useRef } from "react";
import type { ChatMessage } from "@shared/protocol.js";
import { waitingAsk } from "./ask.js";
import { askStrings } from "./ask-strings.js";

function defaultNotify(title: string, body: string): void {
  if (typeof Notification === "undefined") return;
  try {
    const notice = new Notification(title, { body });
    notice.onclick = () => window.focus();
  } catch {
    // Notification can be unsupported or denied; the card is still on screen.
  }
}

export function useAskNotify(
  messages: readonly ChatMessage[],
  notify: (title: string, body: string) => void = defaultNotify,
): void {
  const seen = useRef<Set<string>>(new Set());
  const firstRender = useRef(true);

  useEffect(() => {
    const card = waitingAsk(messages);
    const id = card?.toolCallId ?? null;
    if (firstRender.current) {
      firstRender.current = false;
      if (id !== null) seen.current.add(id);
      return;
    }
    if (card === null || id === null) return;
    if (seen.current.has(id)) return;
    seen.current.add(id);
    if (document.visibilityState === "hidden" || !document.hasFocus()) {
      notify(askStrings.notifyTitle, card.view.question);
    }
  }, [messages, notify]);
}
