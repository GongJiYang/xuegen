import type { ChatMessage } from "@shared/protocol.js";
import { splitActionMarker } from "./action-marker.js";
import { askCardOf, waitingAsk } from "./ask.js";

export type WrapUpPhase = "waiting" | "working" | "failed" | "done";

export interface WrapUp {
  phase: WrapUpPhase;
  report: string | null;
  end: number;
}

function continues(messages: readonly ChatMessage[], index: number): boolean {
  const message = messages[index];
  if (message === undefined || message.role !== "user") return false;
  if (splitActionMarker(message.markdown).action !== null) return false;
  const previous = messages[index - 1];
  if (previous === undefined || previous.role !== "assistant") return false;
  return askCardOf(messages, index - 1)?.state === "answered";
}

export function wrapUpOf(messages: readonly ChatMessage[], index: number, busy = false): WrapUp {
  if (messages.length === 0 || index < 0 || index >= messages.length) {
    return { phase: "working", report: null, end: Math.max(-1, Math.min(index, messages.length - 1)) };
  }
  let end = index;
  for (let cursor = index + 1; cursor < messages.length; cursor += 1) {
    const message = messages[cursor];
    if (message?.role === "user" && !continues(messages, cursor)) break;
    end = cursor;
  }
  const last = messages[end];
  const atEnd = end === messages.length - 1;
  let phase: WrapUpPhase;
  if (atEnd && waitingAsk(messages) !== null) {
    phase = "waiting";
  } else if (atEnd && (busy || last?.streaming === true)) {
    phase = "working";
  } else if (last?.role !== "assistant") {
    phase = "working";
  } else if (last.errorMessage) {
    phase = "failed";
  } else {
    phase = "done";
  }
  if (phase !== "done") return { phase, report: null, end };
  let lastUser = index;
  for (let cursor = index; cursor <= end; cursor += 1) {
    if (messages[cursor]?.role === "user") lastUser = cursor;
  }
  for (let cursor = end; cursor > lastUser; cursor -= 1) {
    const message = messages[cursor];
    if (message?.role === "assistant" && message.markdown.trim() !== "") {
      return { phase, report: message.markdown, end };
    }
  }
  return { phase, report: null, end };
}
