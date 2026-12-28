/**
 * Pure helpers that turn a restored Pi transcript into renderer messages.
 *
 * Only user and assistant messages survive; system entries are dropped;
 * tool-result entries are folded into the tool calls of the assistant message
 * that made them, so an old session shows the same「学根做了 N 步操作」line as
 * a live one.
 *
 * `historyFromEntries` replays the session *branch* (the raw persisted entries)
 * rather than Pi's projected context. That keeps the original messages visible
 * after a compaction — the session file still stores them — and lets a local
 * marker sit exactly where the `CompactionEntry` was appended. The model itself
 * sees the summary plus the kept messages, not this full transcript.
 */

import { lessonAskFrom, lessonReviewFrom } from "../shared/lesson-calls.js";
import { lessonAskedFrom, type LessonAskedEntry } from "../shared/lesson-asked.js";
import type { ChatMessage, SystemNote, ToolCallView } from "../shared/protocol.js";
import {
  resultTextOf,
  summarizeArgs,
  textFromContent,
  toolPayloadFrom,
  type EventMapperState,
} from "./event-mapper.js";

/** A restored transcript plus the local-only notes to render between messages. */
export interface HistoryReplay {
  messages: ChatMessage[];
  notes: SystemNote[];
}

/**
 * One restored message, plus the failure text it ended with.
 *
 * The failure is kept beside the message rather than inside it: only a failure
 * that a later answer recovered from is shown, so an old session with an
 * unanswered failure reads exactly as it did before.
 */
interface RestoredEntry {
  message: ChatMessage;
  errorMessage: string | undefined;
  provider: string | undefined;
}

/** The tool calls recorded in an assistant message's content, in order. */
function toolCallsFrom(content: unknown): ToolCallView[] {
  if (!Array.isArray(content)) return [];
  const calls: ToolCallView[] = [];
  for (const block of content) {
    if (typeof block !== "object" || block === null) continue;
    const candidate = block as { type?: unknown; id?: unknown; name?: unknown; arguments?: unknown };
    if (candidate.type !== "toolCall") continue;
    if (typeof candidate.id !== "string" || typeof candidate.name !== "string") continue;
    const payload = toolPayloadFrom(candidate.name, candidate.arguments);
    calls.push({
      toolCallId: candidate.id,
      toolName: candidate.name,
      argsSummary: summarizeArgs(candidate.arguments),
      status: "success",
      ...payload,
    });
  }
  return calls;
}

function askedCardsByEntry(entries: readonly unknown[]): Map<string, LessonAskedEntry> {
  const cards = new Map<string, LessonAskedEntry>();
  for (const entry of entries) {
    const asked = lessonAskedFrom(entry);
    if (asked !== null) cards.set(asked.entryId, asked);
  }
  return cards;
}

/** Restore one Pi message value, or null when it is neither user nor assistant. */
function messageFrom(
  value: unknown,
  id: string,
  at: string | undefined,
  askedCardN?: number,
  askId?: string,
): RestoredEntry | null {
  const message = value as { role?: unknown; content?: unknown; stopReason?: unknown; errorMessage?: unknown; provider?: unknown } | undefined;
  if (!message || (message.role !== "user" && message.role !== "assistant")) return null;
  return {
    message: {
      id,
      role: message.role,
      markdown: textFromContent(message.content),
      streaming: false,
      toolCalls: message.role === "assistant" ? toolCallsFrom(message.content) : [],
      ...(at !== undefined ? { at } : {}),
      ...(message.role === "user" && askedCardN !== undefined ? { askedCardN } : {}),
      ...(message.role === "user" && askId !== undefined ? { askId } : {}),
    },
    errorMessage: errorOf(message),
    provider: typeof message.provider === "string" && message.provider !== "" ? message.provider : undefined,
  };
}

/**
 * Fold a tool-result entry into the call that produced it.
 *
 * The result carries only the `toolCallId`, so the match walks back through the
 * restored entries to the most recent call with that id. A result with no call
 * (e.g. a truncated session) is simply ignored.
 */
function applyToolResult(restored: RestoredEntry[], value: unknown): void {
  const result = value as { toolCallId?: unknown; isError?: unknown } | undefined;
  if (!result || typeof result.toolCallId !== "string") return;
  for (let index = restored.length - 1; index >= 0; index -= 1) {
    const entry = restored[index];
    if (!entry) continue;
    const callIndex = entry.message.toolCalls.findIndex((call) => call.toolCallId === result.toolCallId);
    if (callIndex === -1) continue;
    const existing = entry.message.toolCalls[callIndex];
    if (!existing) continue;
    const toolCalls = [...entry.message.toolCalls];
    toolCalls[callIndex] = {
      ...existing,
      status: result.isError === true ? "error" : "success",
      resultText: resultTextOf(value),
    };
    restored[index] = { ...entry, message: { ...entry.message, toolCalls } };
    return;
  }
}


function applyLessonAsk(restored: RestoredEntry[], value: unknown): void {
  const ask = lessonAskFrom(value);
  if (ask === null) return;
  for (let index = restored.length - 1; index >= 0; index -= 1) {
    const entry = restored[index];
    if (!entry) continue;
    const callIndex = entry.message.toolCalls.findIndex((call) => call.toolCallId === ask.toolCallId);
    if (callIndex === -1) continue;
    const existing = entry.message.toolCalls[callIndex];
    if (!existing || existing.card === undefined) return;
    const toolCalls = [...entry.message.toolCalls];
    const notes = [...(existing.card.notes ?? []), ask.note];
    toolCalls[callIndex] = { ...existing, card: { ...existing.card, notes } };
    restored[index] = { ...entry, message: { ...entry.message, toolCalls } };
    return;
  }
}

function applyLessonReview(restored: RestoredEntry[], value: unknown): void {
  const record = value as { customType?: unknown; data?: unknown } | null | undefined;
  if (!record || record.customType !== "xuegen.lesson-review") return;
  const data = record.data as { toolCallId?: unknown; review?: unknown } | null | undefined;
  if (!data || typeof data.toolCallId !== "string") return;
  const review = lessonReviewFrom(data.review);
  if (review === null) return;
  for (let index = restored.length - 1; index >= 0; index -= 1) {
    const entry = restored[index];
    if (!entry) continue;
    const callIndex = entry.message.toolCalls.findIndex((call) => call.toolCallId === data.toolCallId);
    if (callIndex === -1) continue;
    const existing = entry.message.toolCalls[callIndex];
    if (!existing || existing.card === undefined) return;
    const toolCalls = [...entry.message.toolCalls];
    toolCalls[callIndex] = { ...existing, card: { ...existing.card, review } };
    restored[index] = { ...entry, message: { ...entry.message, toolCalls } };
    return;
  }
}

/** A failed message's own error text, or undefined when it did not fail. */
function errorOf(message: { stopReason?: unknown; errorMessage?: unknown }): string | undefined {
  // A user stop is not a failure, and Pi never retries it.
  if (message.stopReason !== "error") return undefined;
  return typeof message.errorMessage === "string" && message.errorMessage !== ""
    ? message.errorMessage
    : "模型返回错误";
}

/** True for an assistant entry that answered normally: text, no failure. */
function isNormalAnswer(entry: RestoredEntry): boolean {
  return (
    entry.message.role === "assistant" &&
    entry.message.markdown.trim() !== "" &&
    entry.errorMessage === undefined
  );
}

/** True for an assistant entry that ended with a failure. */
function isFailure(entry: RestoredEntry): boolean {
  return entry.message.role === "assistant" && entry.errorMessage !== undefined;
}

/**
 * The failure text when a normal answer follows before the next user message.
 *
 * Only an answer to the *same* prompt counts: a failure followed by a new user
 * question simply stood, and the user asked again. Skimming past the failed
 * attempt itself covers the case where a retry produced its own failure first.
 */
function recoveredFrom(
  entry: RestoredEntry,
  following: readonly RestoredEntry[],
): string | undefined {
  if (entry.errorMessage === undefined) return undefined;
  return following.some(isNormalAnswer) ? entry.errorMessage : undefined;
}

/**
 * How many attempts failed in this turn before the first normal answer.
 *
 * `entry` itself counts as one, so a single drop reports 1.
 */
function failuresBeforeAnswer(entry: RestoredEntry, following: readonly RestoredEntry[]): number {
  const answerAt = following.findIndex(isNormalAnswer);
  const beforeAnswer = answerAt === -1 ? following : following.slice(0, answerAt);
  return beforeAnswer.filter(isFailure).length + (isFailure(entry) ? 1 : 0);
}

/** The entries after `index`, up to the next user message: the rest of this turn. */
function restOfTurn(restored: readonly RestoredEntry[], index: number): readonly RestoredEntry[] {
  const following = restored.slice(index + 1);
  const userAt = following.findIndex((candidate) => candidate.message.role === "user");
  return userAt === -1 ? following : following.slice(0, userAt);
}

/**
 * The transcript to show, plus where each restored entry landed in it.
 *
 * A failed answer that a normal answer followed (same turn) was retried
 * automatically: the session file keeps the failed attempt, which Pi omits from
 * the model's context. Only the round's *first* failure stays, marked
 * `"recovered"` with the number of failed attempts, and it reads as one soft line
 * instead of an error block under the real answer; the later failures of the
 * same round are dropped. Everything else keeps its old behaviour: entries
 * without text or tool calls are dropped (a tool-only message stays, so its
 * steps still count), and a failure no retry recovered from still shows nothing
 * in history.
 */
function buildTranscript(
  restored: readonly RestoredEntry[],
  answering = false,
): {
  messages: ChatMessage[];
  /** Index in `messages` of each restored entry, or -1 when it is not shown. */
  shownAt: number[];
} {
  const messages: ChatMessage[] = [];
  const shownAt: number[] = [];
  /** True once the current turn's first recovered failure took a line. */
  let roundShown = false;
  const lastIndex = restored.length - 1;
  const lastEntry = restored[lastIndex];
  const keepLastFailure = !answering && lastEntry !== undefined && isFailure(lastEntry);
  restored.forEach((entry, index) => {
    // A new prompt, or a normal answer, ends the round: a later drop in the same
    // turn is a round of its own.
    if (entry.message.role === "user" || isNormalAnswer(entry)) roundShown = false;
    const following = restOfTurn(restored, index);
    const recovered = recoveredFrom(entry, following);
    if (recovered !== undefined) {
      // One line for the whole retry round: the first failure carries the count.
      if (roundShown) {
        shownAt.push(-1);
        return;
      }
      roundShown = true;
      shownAt.push(messages.length);
      messages.push({
        ...entry.message,
        errorMessage: recovered,
        retry: "recovered",
        retryCount: failuresBeforeAnswer(entry, following),
      });
      return;
    }
    if (keepLastFailure && index === lastIndex && entry.errorMessage !== undefined) {
      shownAt.push(messages.length);
      messages.push({
        ...entry.message,
        errorMessage: entry.errorMessage,
        ...(entry.provider !== undefined ? { provider: entry.provider } : {}),
      });
      return;
    }
    // Keep a tool-only assistant message: its calls are what the turn's
    // 「学根做了 N 步操作」line counts, even when the model wrote no text.
    if (entry.message.markdown.trim() === "" && entry.message.toolCalls.length === 0) {
      shownAt.push(-1);
      return;
    }
    shownAt.push(messages.length);
    messages.push(entry.message);
  });
  const lastUser = messages.findLastIndex((message) => message.role === "user");
  messages.forEach((message, index) => {
    if (message.role !== "user" || messages[index + 1]?.role === "assistant") return;
    if (!answering || index !== lastUser) messages[index] = { ...message, unanswered: true };
  });
  return { messages, shownAt };
}

/**
 * Replay raw session entries, inserting a local compaction marker where the
 * session file recorded one. Notes are renderer-only and never persisted.
 */
export function historyFromEntries(entries: readonly unknown[], idPrefix: string, answering = false): HistoryReplay {
  const restored: RestoredEntry[] = [];
  const askedCards = askedCardsByEntry(entries);
  /** Insertion point of each compaction note, as a restored-entry index. */
  const notePositions: number[] = [];
  entries.forEach((entry, index) => {
    const record = entry as { type?: unknown; id?: unknown; message?: unknown; timestamp?: unknown } | null | undefined;
    if (!record) return;
    if (record.type === "compaction") {
      notePositions.push(restored.length);
      return;
    }
    if (record.type === "custom") {
      applyLessonReview(restored, entry);
      applyLessonAsk(restored, entry);
      return;
    }
    if (record.type !== "message") return;
    if ((record.message as { role?: unknown } | null | undefined)?.role === "toolResult") {
      applyToolResult(restored, record.message);
      return;
    }
    const entryId = typeof record.id === "string" ? record.id : "";
    const asked = askedCards.get(entryId);
    const askId = asked?.askId ?? (entryId !== "" ? entryId : undefined);
    const restoredEntry = messageFrom(
      record.message,
      `${idPrefix}-history-${index}`,
      typeof record.timestamp === "string" ? record.timestamp : undefined,
      asked?.cardN,
      askId,
    );
    if (restoredEntry) restored.push(restoredEntry);
  });

  const { messages, shownAt } = buildTranscript(restored, answering);
  return {
    messages,
    // A note sits before the first shown message at or after its entry.
    notes: notePositions.map((position) => ({
      beforeIndex: shownAt.slice(0, position).filter((index) => index !== -1).length,
      kind: "compaction" as const,
    })),
  };
}

/**
 * Build renderer messages from a Pi transcript.
 *
 * `idPrefix` keeps restored ids distinct from live ones so the renderer never
 * merges a restored message with a streaming one.
 */
export function historyFromMessages(messages: readonly unknown[], idPrefix: string): ChatMessage[] {
  const restored: RestoredEntry[] = [];
  messages.forEach((entry, index) => {
    const restoredEntry = messageFrom(entry, `${idPrefix}-history-${index}`, undefined);
    if (restoredEntry) restored.push(restoredEntry);
  });
  return buildTranscript(restored).messages;
}

/**
 * Append the prompts that are still waiting in Pi's queue to a rebuilt transcript.
 *
 * A queued prompt has not reached Pi's session record yet, so rebuilding the
 * transcript from the branch loses it. Without it, a stop's "drop the last n user
 * messages" walks back over the wrong prompt (fix18d). Steering messages run
 * before follow-ups, matching the order `queue_update` reports them in.
 */
export function withQueued(
  history: HistoryReplay,
  queued: readonly string[],
  nextId: (prefix: string) => string,
  queuedAsks: readonly { readonly askId: string; readonly cardN: number | undefined }[] = [],
): HistoryReplay {
  if (queued.length === 0) return history;
  const appended: ChatMessage[] = queued.map((markdown, index) => {
    const ask = queuedAsks[index];
    const askedCardN = ask?.cardN;
    return {
      id: ask?.askId ?? nextId("user"),
      role: "user",
      markdown,
      streaming: false,
      toolCalls: [],
      ...(askedCardN !== undefined ? { askedCardN } : {}),
    };
  });
  return { ...history, messages: [...history.messages, ...appended] };
}

export function withStreamingAssistant(history: HistoryReplay, state: EventMapperState): HistoryReplay {
  const id = state.currentAssistantId;
  if (id === null) return history;
  const message: ChatMessage = {
    id,
    role: "assistant",
    markdown: state.assistantMarkdown,
    streaming: true,
    toolCalls: state.toolCalls,
  };
  return { ...history, messages: [...history.messages, message] };
}
