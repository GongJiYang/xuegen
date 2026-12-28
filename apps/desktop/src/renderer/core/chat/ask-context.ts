/**
 * The transcript and the answer actions the question card needs (#196).
 *
 * The card lives under an assistant message, but the messages and the send
 * actions live in the chat controller above it; this context carries them down
 * without threading new props through every skin layer.
 */

import { createContext } from "react";
import type { ChatMessage } from "@shared/protocol.js";
import type { AskOption } from "../../../shared/ask.js";
import type { AskCard } from "./ask.js";

/** The transcript and the answer actions the question card needs (#196). */
export interface AskScopeValue {
  messages: readonly ChatMessage[];
  answer(option: AskOption): void;
  send(text: string): void;
  sessionId?: string | null;
  streaming?: boolean;
}

/** What the AssistantMessage slot receives to draw a question card (#196). */
export interface AskCardSlot {
  card: AskCard;
  onPick(option: AskOption): void;
  onSend(text: string): void;
}

export interface AskSessionScope {
  messages: readonly ChatMessage[];
  sessionId?: string | null | undefined;
}

export function sessionKeyOf(scope: AskSessionScope | null | undefined): string | null {
  return scope?.sessionId ?? scope?.messages[0]?.id ?? null;
}

export const AskContext = createContext<AskScopeValue | null>(null);
