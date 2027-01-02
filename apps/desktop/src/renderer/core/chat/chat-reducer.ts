/**
 * Pure chat state reducer.
 *
 * Owns every transition of the renderer's chat state so it can be unit-tested
 * without React or the preload bridge. `useChat` wires it to `useReducer`. The
 * reducer knows nothing about skins, motion, or the DOM.
 */

import type {
  AgentStatus,
  AgentToHostMessage,
  ChatMessage,
  CommandInfo,
  CompactionPayload,
  ContextUsagePayload,
  ModelInfo,
  ModelListPayload,
  SessionStatePayload,
  SystemNote,
  ToolCallView,
} from "@shared/protocol.js";
import { assertNever, withValidRetry } from "@shared/protocol.js";
import { strings } from "../strings.js";
import { errorKey, lastAnswerShows, troubleFor, visibleError } from "./state-trouble.js";

export interface ChatState {
  messages: ChatMessage[];
  transcriptLoaded: boolean;
  models: ModelInfo[];
  modelsReason: string | null;
  session: SessionStatePayload | null;
  /** Lifecycle of the agent process, shown when it is not `ready`. */
  agentStatus: AgentStatus;
  /** Errors the user should see: model errors, agent crashes, missing login. */
  errors: string[];
  fatal: { error: string; gaveUp: boolean } | null;
  swapped: boolean;
  swappedSettled: boolean;
  ready: boolean;
  /** Skills the agent offers as `/skill:<name>` commands (already enabled-only). */
  commands: CommandInfo[];
  /** Latest context usage snapshot, or null before the agent reports one. */
  contextUsage: ContextUsagePayload | null;
  /** The live compaction event, while one is running; null otherwise. */
  compaction: CompactionPayload | null;
  /** Local-only transcript lines (e.g. where a compaction happened). */
  systemNotes: SystemNote[];
}

export const initialChatState: ChatState = {
  messages: [],
  transcriptLoaded: false,
  models: [],
  modelsReason: null,
  session: null,
  agentStatus: "starting",
  errors: [],
  fatal: null,
  swapped: false,
  swappedSettled: false,
  ready: false,
  commands: [],
  contextUsage: null,
  compaction: null,
  systemNotes: [],
};

/** Events the reducer accepts: agent messages plus local-only actions. */
export type ChatAction =
  | { kind: "agent-event"; event: AgentToHostMessage }
  | { kind: "dismiss-notice" }
  | { kind: "clear-messages" };

function applyCompaction(state: ChatState, event: CompactionPayload): ChatState {
  if (event.phase === "start") return { ...state, compaction: event };
  const next: ChatState = { ...state, compaction: null };
  if (event.aborted) return next;
  if (event.errorMessage) {
    return appendError(next, strings.chat.compactionFailed(event.errorMessage));
  }
  return {
    ...next,
    systemNotes: [
      ...next.systemNotes,
      { beforeIndex: next.messages.length, kind: "compaction" },
    ],
  };
}

function applyModels(state: ChatState, payload: ModelListPayload): ChatState {
  const next = { ...state, models: payload.models, modelsReason: payload.reason ?? null };
  if (payload.swapped === true && !state.swappedSettled) return { ...next, swapped: true };
  return next;
}

function withSession(state: ChatState, session: SessionStatePayload): ChatState {
  const before = state.session?.model ?? null;
  const after = session.model;
  const changed =
    state.swapped &&
    before !== null &&
    (after === null || before.provider !== after.provider || before.id !== after.id);
  const transcriptLoaded = state.transcriptLoaded && state.session?.sessionId === session.sessionId;
  if (!changed) return { ...state, session, transcriptLoaded };
  return { ...state, session, transcriptLoaded, swapped: false, swappedSettled: true };
}

/** Add an error; a repeat of one already shown replaces it, so each shows once (with the latest detail). */
function appendError(state: ChatState, error: string): ChatState {
  const key = errorKey(error);
  return { ...state, errors: [...state.errors.filter((entry) => errorKey(entry) !== key), error] };
}

/** Drop the notice for one error, so a retried connection leaves no "failed" banner behind. */
function withoutError(state: ChatState, error: string | undefined): ChatState {
  if (error === undefined) return state;
  const key = errorKey(error);
  return { ...state, errors: state.errors.filter((entry) => errorKey(entry) !== key) };
}

function upsertMessage(state: ChatState, message: ChatMessage): ChatState {
  const index = state.messages.findIndex((entry) => entry.id === message.id);
  if (index === -1) return { ...state, messages: [...state.messages, message] };
  const messages = [...state.messages];
  messages[index] = message;
  return { ...state, messages };
}

function applyDelta(state: ChatState, messageId: string, text: string): ChatState {
  const index = state.messages.findIndex((entry) => entry.id === messageId);
  const current = index === -1 ? undefined : state.messages[index];
  if (index === -1 || !current) return state;
  const messages = [...state.messages];
  messages[index] = { ...current, markdown: current.markdown + text, streaming: true };
  return { ...state, messages };
}

function applyToolCall(state: ChatState, messageId: string, call: ToolCallView): ChatState {
  const index = state.messages.findIndex((entry) => entry.id === messageId);
  const current = index === -1 ? undefined : state.messages[index];
  if (index === -1 || !current) return state;
  const toolCalls: ToolCallView[] = current.toolCalls.some(
    (entry) => entry.toolCallId === call.toolCallId,
  )
    ? current.toolCalls.map((entry) => (entry.toolCallId === call.toolCallId ? call : entry))
    : [...current.toolCalls, call];
  const messages = [...state.messages];
  messages[index] = { ...current, toolCalls };
  return { ...state, messages };
}

/** Fold one agent event into the chat state. */
export function reduceAgentEvent(state: ChatState, event: AgentToHostMessage): ChatState {
  switch (event.type) {
    case "ready": {
      const next = withSession(
        { ...state, ready: true, agentStatus: "ready", fatal: null },
        event.state,
      );
      return applyModels(next, event.models);
    }
    case "state":
      return withSession(state, event.state);
    case "models":
      return applyModels(state, event.models);
    case "history":
      // A replayed transcript belongs to a (possibly different) session: drop the
      // previous session's usage until the agent reports this one's.
      return { ...state, messages: event.messages, transcriptLoaded: true, systemNotes: event.notes ?? [], contextUsage: null };
    case "message-start":
      return upsertMessage(state, event.message);
    case "message-delta":
      return applyDelta(state, event.messageId, event.text);
    case "message-end": {
      // The retry hint is presentation-only: a malformed one is dropped here
      // rather than trusted, and never breaks the answer it annotates.
      const message = { ...withValidRetry(event.message), streaming: false };
      // A later failure of the same retry round is not shown: only the round's
      // first failure keeps a line. Drop the bubble it may have started and the
      // banner its failure raised.
      if (message.retry === "superseded") {
        const kept = state.messages.filter((entry) => entry.id !== message.id);
        return withoutError(
          kept.length === state.messages.length ? state : { ...state, messages: kept },
          message.errorMessage,
        );
      }
      const next = upsertMessage(state, message);
      // A retried connection is not a failure the user must act on: the banner
      // that the failed attempt raised goes away while Pi retries; if the retries
      // give up, the answer's status line says so (below), never the banner.
      if (message.retry !== undefined) return withoutError(next, message.errorMessage);
      // The answer shows its own error in its status line (11-17, error-once.html):
      // the banner must not say it again, so drop one the `error` event raised.
      return withoutError(next, message.errorMessage);
    }
    case "tool-call":
      return applyToolCall(state, event.messageId, event.call);
    case "messages-removed":
      // A stop cleared these queued user messages before Pi ever answered them.
      return { ...state, messages: state.messages.filter((m) => !event.ids.includes(m.id)) };
    case "retracted":
      // useChat puts the words back into the composer; history already rebuilt the thread.
      return state;
    case "context-usage":
      return { ...state, contextUsage: event };
    case "compaction":
      return applyCompaction(state, event);
    case "agent-status":
      if (event.status === "starting") {
        if (state.agentStatus === "restarting" && state.fatal === null) return state;
        return { ...state, agentStatus: event.status, fatal: null };
      }
      return { ...state, agentStatus: event.status };
    case "error":
      if (state.models.length === 0) return state;
      if (lastAnswerShows(state, event.error)) return state;
      return appendError(state, event.error);
    case "fatal":
      return { ...state, fatal: { error: event.error, gaveUp: event.gaveUp === true } };
    case "models-changed":
    case "session-opened":
      // The new session's transcript arrives as its own `history` event;
      // `useChat.openSession` resolves its promise from this reply.
      return state;
    case "busy-sessions":
      return state;
    case "vault-changed":
    case "update-status":
      // The update bar listens to this itself (core/update/use-update).
      return state;
    case "exercise-reply":
    case "route-read-reply":
    case "material-split-reply":
    case "canvas-teach-reply":
    case "canvas-ask-reply":
    case "canvas-grade-reply":
    case "canvas-link-reply":
    case "canvas-review-reply":
    case "canvas-find-reply":
    case "canvas-finish-reply":
    case "lesson-call-reply":
      // The answer panel consumes these in a later batch; they never enter chat.
      return state;
    case "commands":
      // The agent lists `/skill:<name>` entries, filtered to enabled skills at
      // query time; the composer's `/` menu appends them to its built-ins.
      return { ...state, commands: event.commands };
    default:
      return assertNever(event);
  }
}

/** The reducer wired into `useReducer`. */
export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.kind) {
    case "agent-event":
      return reduceAgentEvent(state, action.event);
    case "dismiss-notice": {
      const trouble = troubleFor(state);
      if (trouble?.buttons?.some((button) => button.kind === "dismiss") !== true) return state;
      if (state.swapped) return { ...state, swapped: false, swappedSettled: true };
      const error = visibleError(state);
      if (error === null) return state;
      let index = -1;
      for (let position = state.errors.length - 1; position >= 0; position -= 1) {
        if (state.errors[position] === error) {
          index = position;
          break;
        }
      }
      return { ...state, errors: state.errors.filter((_, position) => position !== index) };
    }
    case "clear-messages":
      return { ...state, messages: [], transcriptLoaded: false, systemNotes: [] };
    default:
      return assertNever(action);
  }
}

/**
 * Whether the assistant is "thinking": the last block is a streaming assistant
 * message with no text yet.
 *
 * This window is between `message-start` and the first `message-delta`, and it
 * is exactly when the thinking indicator should be visible. The check rests on
 * the message's own `streaming` flag rather than the session-wide one, so it is
 * correct even if the session snapshot still reports `streaming: false`.
 */
export function isThinking(messages: ChatMessage[]): boolean {
  const last = messages[messages.length - 1];
  return last?.role === "assistant" && last.streaming && last.markdown.length === 0;
}
