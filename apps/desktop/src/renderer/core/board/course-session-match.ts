import type { ChatMessage } from "@shared/protocol.js";
import { splitActionMarker, splitPreface } from "../chat/action-marker.js";
import { hasAnswer } from "../chat/has-answer.js";

export function alreadyAsked(history: ChatMessage[], text: string): boolean {
  const asked = splitActionMarker(text);
  if (asked.action === null) return false;
  return history.some((message) => {
    if (message.role !== "user") return false;
    const sent = splitActionMarker(splitPreface(message.markdown).preface ?? message.markdown);
    return sent.action === asked.action && sent.slug === asked.slug;
  });
}

function openingRequestIndex(history: ChatMessage[], text: string): number {
  const asked = splitActionMarker(text);
  if (asked.action === null) return -1;
  let last = -1;
  history.forEach((message, index) => {
    if (message.role !== "user") return;
    const sent = splitActionMarker(splitPreface(message.markdown).preface ?? message.markdown);
    if (sent.action === asked.action && sent.slug === asked.slug) last = index;
  });
  return last;
}

export function openingFailed(history: ChatMessage[], text: string): boolean {
  const last = openingRequestIndex(history, text);
  if (last === -1) return false;
  return history.slice(last + 1).some(
    (message) => message.role === "assistant" && message.errorMessage !== undefined,
  );
}

export function shouldRestageOpening(
  history: ChatMessage[],
  text: string,
  answered: boolean,
  streaming: boolean,
): boolean {
  if (answered || streaming || hasAnswer(history) || history.some((message) => message.streaming)) return false;
  if (!alreadyAsked(history, text)) return true;
  return openingFailed(history, text);
}

export function resolveActiveCourse(
  chosen: string | null,
  courseSessions: Record<string, string>,
  openSessionFile: string | null,
): string | null {
  return chosen ?? Object.entries(courseSessions).find(([, file]) => file === openSessionFile)?.[0] ?? null;
}
