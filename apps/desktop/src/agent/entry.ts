import type { AgentSession, AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import type { ChatMessage, SessionRole } from "../shared/protocol.js";
import { createAskedCardRecorder, type AskedCardRecorder } from "./asked-card.js";
import { createEventMapperState, type EventMapperState } from "./event-mapper.js";
import { historyFromEntries, withQueued, withStreamingAssistant, type HistoryReplay } from "./history.js";

export interface Entry {
  session: AgentSession;
  unsubscribe: () => void;
  mapperState: EventMapperState;
  history: HistoryReplay;
  role: SessionRole;
  asked: AskedCardRecorder;
}

export function createEntry(
  session: AgentSession,
  role: SessionRole,
  onEvent: (entry: Entry, event: AgentSessionEvent) => void,
): Entry {
  const entry: Entry = {
    session,
    unsubscribe: () => {},
    mapperState: createEventMapperState(),
    history: { messages: [], notes: [] },
    role,
    asked: createAskedCardRecorder(),
  };
  entry.unsubscribe = session.subscribe((event) => onEvent(entry, event));
  const dispose = session.dispose.bind(session);
  session.dispose = () => {
    entry.unsubscribe();
    dispose();
  };
  return entry;
}

export function refreshEntryHistory(
  entry: Entry,
  nextId: (prefix: string) => string,
  tail: readonly ChatMessage[] = [],
): void {
  const rebuilt = historyFromEntries(
    entry.session.sessionManager.getBranch(),
    nextId("session"),
    entry.session.isStreaming,
  );
  const history = withQueued(
    withStreamingAssistant(rebuilt, entry.mapperState),
    entry.mapperState.queuedTexts,
    nextId,
    entry.asked.queuedAsks(),
  );
  entry.history = { ...history, messages: [...history.messages, ...tail] };
}
