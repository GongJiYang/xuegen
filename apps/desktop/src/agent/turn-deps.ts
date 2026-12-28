/**
 * Wire the host's session, transport, and transcript cache into the dependencies
 * a session-scoped request uses.
 *
 * Split from `index.ts` (whose size budget is tight) while keeping the cache
 * mutation rules next to the requests that rely on them: a queued or withdrawn
 * question must leave the cached transcript exactly as it leaves the session.
 */

import type { AgentToHostEvent, ChatMessage } from "../shared/protocol.js";
import type { AskedCardRecorder } from "./asked-card.js";
import type { TurnDeps, TurnSession } from "./turn.js";

/** The host pieces a turn reads and updates. */
export interface TurnDepsHost {
  session: TurnSession | null;
  post(event: AgentToHostEvent): void;
  nextId(prefix: string): string;
  emitState(): void;
  refreshHistory(tail?: readonly ChatMessage[]): void;
  /** Snapshot of the transcript cache's messages. */
  historyMessages(): ChatMessage[];
  /** Replace the transcript cache's messages, keeping its notes. */
  setHistoryMessages(messages: ChatMessage[]): void;
  asked: AskedCardRecorder | null;
}

export function createTurnDeps(host: TurnDepsHost): TurnDeps {
  return {
    session: host.session,
    post: host.post,
    nextId: host.nextId,
    appendUserMessage: (message) => {
      host.setHistoryMessages([...host.historyMessages(), message]);
    },
    removeLastUserMessages: (count) => {
      // A stop drops what Pi never started: those messages are the tail of the
      // sent-but-unanswered run, so walk back over the user ones only.
      const messages = host.historyMessages();
      const doomed = new Set<number>();
      for (let index = messages.length - 1; index >= 0 && doomed.size < count; index -= 1) {
        if (messages[index]?.role === "user") doomed.add(index);
      }
      const ids = [...doomed].sort((a, b) => a - b).map((index) => messages[index]?.id ?? "");
      if (ids.length === 0) return [];
      host.setHistoryMessages(messages.filter((_, index) => !doomed.has(index)));
      return ids;
    },
    emitState: host.emitState,
    refreshHistory: host.refreshHistory,
    asked: host.asked,
  };
}
