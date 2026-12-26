/**
 * The question card under one assistant message (#196).
 *
 * A card's state is not stored on the message: it is derived from the messages
 * that follow, so it survives reloads without a second source of truth.
 */

import type { ChatMessage } from "@shared/protocol.js";
import type { AskOption, AskView } from "../../../shared/ask.js";
import { splitActionMarker } from "./action-marker.js";
import { stripLeadingNote } from "./strip-note.js";
import { askStrings } from "./ask-strings.js";

/** The question card under one assistant message (#196). */
export interface AskCard {
  toolCallId: string;
  view: AskView;
  /** "waiting" until the learner sends anything after this message; then "answered". */
  state: "waiting" | "answered";
  /** The learner's next message text (action markers stripped), once answered. */
  answer: string | null;
}

function lastAsk(message: ChatMessage): { toolCallId: string; view: AskView } | null {
  const calls = message.toolCalls;
  for (let index = calls.length - 1; index >= 0; index -= 1) {
    const call = calls[index];
    if (call === undefined) continue;
    if (call.toolName === "ask_user" && call.ask !== undefined) {
      return { toolCallId: call.toolCallId, view: call.ask };
    }
  }
  return null;
}

/** The last ask_user call (with `ask`) of messages[index], or null; state from the messages after it. */
export function askCardOf(messages: readonly ChatMessage[], index: number): AskCard | null {
  const message = messages[index];
  if (message === undefined) return null;
  const found = lastAsk(message);
  if (found === null) return null;
  const reply = messages.slice(index + 1).find((later) => later.role === "user");
  if (reply === undefined) {
    return { toolCallId: found.toolCallId, view: found.view, state: "waiting", answer: null };
  }
  return {
    toolCallId: found.toolCallId,
    view: found.view,
    state: "answered",
    answer: splitActionMarker(stripLeadingNote(reply.markdown)).body.trim(),
  };
}

/** What clicking an option sends. */
export function askAnswerText(option: AskOption): string {
  return `${askStrings.answerPrefix}${option.label}`;
}

/** The waiting card of the whole transcript (only the last assistant message can wait), or null. */
export function waitingAsk(messages: readonly ChatMessage[]): AskCard | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role !== "assistant") continue;
    const card = askCardOf(messages, index);
    return card?.state === "waiting" ? card : null;
  }
  return null;
}
