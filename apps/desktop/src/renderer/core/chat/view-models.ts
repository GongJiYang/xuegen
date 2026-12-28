import type { ChatState } from "./chat-reducer.js";
import { troubleFor } from "./state-trouble.js";
import type { NoticeItem } from "../../skins/contract.js";

export function noticesFor(state: ChatState): NoticeItem[] {
  const trouble = troubleFor(state);
  return trouble === null ? [] : [trouble];
}

export function isComposerDisabled(state: ChatState): boolean {
  return state.agentStatus !== "ready" || state.fatal !== null || state.models.length === 0;
}

export type NoticeDismiss = { kind: "none" } | { kind: "chat" } | { kind: "freshness" };

export function routeDismiss(index: number, skinCount: number, chatCount: number, hasFreshness: boolean): NoticeDismiss {
  if (index < skinCount) return { kind: "none" };
  if (index < skinCount + chatCount) return { kind: "chat" };
  if (hasFreshness && index === skinCount + chatCount) return { kind: "freshness" };
  return { kind: "none" };
}
