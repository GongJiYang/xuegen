/**
 * Which session files are waiting on an answer (#196).
 *
 * Sessions that are not loaded cannot be asked directly, so a small marker per
 * file lives in localStorage and the sidebar reads it to draw its dot. It is a
 * view hint only: the transcript remains the source of truth, and any storage
 * error degrades to "nothing waiting".
 */

import { useEffect, useReducer } from "react";
import type { ChatMessage } from "@shared/protocol.js";
import { waitingAsk } from "./ask.js";

export const PENDING_ASKS_KEY = "xuegen.pendingAsks";
const CHANGE_EVENT = "xuegen:pending-asks";

export function readPendingAsks(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(PENDING_ASKS_KEY);
    if (raw === null) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    const result: Record<string, string> = {};
    for (const [file, question] of Object.entries(parsed)) {
      if (typeof question === "string") result[file] = question;
    }
    return result;
  } catch {
    return {};
  }
}

/** Set (or with null, clear) one session's pending question. A no-op changes nothing. */
export function writePendingAsk(file: string, question: string | null): void {
  try {
    const current = readPendingAsks();
    if (question === null) {
      if (!(file in current)) return;
      delete current[file];
    } else {
      if (current[file] === question) return;
      current[file] = question;
    }
    window.localStorage.setItem(PENDING_ASKS_KEY, JSON.stringify(current));
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // Storage can be unavailable; the dot simply stays off.
  }
}

/** Re-renders when any write happens (dispatch `new Event("xuegen:pending-asks")` on window after each write). */
export function usePendingAsks(): Record<string, string> {
  const [, bump] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    const onChange = (): void => bump();
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CHANGE_EVENT, onChange);
  }, []);
  return readPendingAsks();
}

/** Keep the active session's entry in sync with its transcript. */
export function useTrackPendingAsk(messages: readonly ChatMessage[], sessionFile: string | null): void {
  useEffect(() => {
    if (sessionFile === null) return;
    const card = waitingAsk(messages);
    writePendingAsk(sessionFile, card === null ? null : card.view.question);
  }, [messages, sessionFile]);
}
