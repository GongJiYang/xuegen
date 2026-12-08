/**
 * The flow of the turn holding a given message: which fixed steps (开课 / 收课)
 * the user message before it started, plus the turn's tool calls and whether
 * the answer already reached 今日要点. Pure; the interface asks for it per turn.
 */

import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import { splitActionMarker } from "../chat/action-marker.js";
import { flowOf } from "./flow-progress.js";
import type { FlowId } from "./steps.js";

export interface TurnFlow {
  flow: FlowId | null;
  calls: ToolCallView[];
  names: Record<string, string>;
  hasPoints: boolean;
}

const EMPTY: TurnFlow = { flow: null, calls: [], names: {}, hasPoints: false };

function flowOfUser(message: ChatMessage | undefined): { flow: FlowId | null; names: Record<string, string> } {
  if (message === undefined || message.role !== "user") return { flow: null, names: {} };
  const marker = splitActionMarker(message.markdown);
  return {
    flow: flowOf(marker.action),
    names: marker.slug && marker.courseTitle ? { [marker.slug]: marker.courseTitle } : {},
  };
}

function userBefore(messages: readonly ChatMessage[], index: number): number {
  for (let i = Math.min(index, messages.length - 1); i >= 0; i -= 1) {
    if (messages[i]?.role === "user") return i;
  }
  return -1;
}

/** The turn holding messages[index] (an assistant message): its flow from the user message before it. */
export function turnFlowAt(messages: readonly ChatMessage[], index: number): TurnFlow {
  const start = userBefore(messages, index);
  if (start < 0) return EMPTY;
  const { flow, names } = flowOfUser(messages[start]);
  let end = start + 1;
  while (end < messages.length && messages[end]?.role !== "user") end += 1;
  const calls: ToolCallView[] = [];
  let hasPoints = false;
  for (let i = start + 1; i < end; i += 1) {
    const message = messages[i];
    if (message === undefined || message.role !== "assistant") continue;
    calls.push(...message.toolCalls);
    if (message.markdown.includes("今日要点")) hasPoints = true;
  }
  return { flow, calls, names, hasPoints };
}

/** The running (or last) turn: after the last user message. */
export function lastTurnFlow(messages: readonly ChatMessage[]): TurnFlow | null {
  const last = messages[messages.length - 1];
  if (last === undefined) return null;
  if (last.role === "user") {
    const { flow, names } = flowOfUser(last);
    return { flow, calls: [], names, hasPoints: false };
  }
  return turnFlowAt(messages, messages.length - 1);
}
