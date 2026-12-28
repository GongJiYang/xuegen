/**
 * The four requests that act on the *active* session: prompt, compact, abort,
 * retract. A stop or retract also clears whatever is still queued behind the
 * running turn, since those messages were drawn into the conversation before Pi
 * ever accepted them.
 *
 * Split from `index.ts` so the host file stays within its size limit, and so the
 * request path can be tested against a small structural session instead of Pi.
 * A failure is reported as a protocol `error` rather than thrown: the window
 * must show why nothing happened, and the agent must keep running.
 *
 * The stale-session check lives here rather than in the host switch: it guards
 * exactly these requests, and keeping it on the same path as the calls it
 * protects is what makes "a stale request never reaches the session" testable.
 */

import type { AgentToHostEvent, ChatMessage } from "../shared/protocol.js";
import type { AskedCardRecorder } from "./asked-card.js";
import { rewindLastAsk } from "./rewind.js";
import { STALE_REQUEST_ERROR, isStaleRequest } from "./session-request.js";

export type PromptDisposition = "handled" | "queued" | "started";

/** The parts of a Pi session these requests use. */
export interface TurnSession {
  readonly sessionId: string;
  readonly isStreaming: boolean;
  prompt(
    text: string,
    options?: {
      streamingBehavior?: "followUp";
      preflightResult?: (disposition: PromptDisposition) => void;
    },
  ): Promise<void>;
  compact(): Promise<unknown>;
  abort(): Promise<void>;
  /** Drop steering and follow-up messages Pi has not started yet, and report them. */
  clearQueue(): { steering: string[]; followUp: string[] };
  /** Rewind the session tree to before one user message; returns its text. */
  navigateTree(targetId: string): Promise<{ editorText?: string; cancelled: boolean }>;
  readonly sessionManager: {
    getBranch(): readonly unknown[];
    appendCustomEntry(customType: string, data?: unknown): string;
  };
}

/** What the host lends to a turn: its session, transport, and transcript cache. */
export interface TurnDeps {
  session: TurnSession | null;
  post(event: AgentToHostEvent): void;
  nextId(prefix: string): string;
  /** Keep the renderer's replayed transcript in step with what was sent. */
  appendUserMessage(message: ChatMessage): void;
  /** 从转写缓存删掉最后 count 条用户消息，返回它们的 id。 */
  removeLastUserMessages(count: number): string[];
  emitState(): void;
  /** Rebuild the transcript cache after the session tree moved. */
  refreshHistory(tail?: readonly ChatMessage[]): void;
  asked: AskedCardRecorder | null;
}

/** The four requests that act on the active session. */
export type SessionRequest =
  | { type: "prompt"; text: string; sessionId?: string | undefined; cardN?: number | undefined; retryAskId?: string | undefined }
  | { type: "compact"; sessionId?: string | undefined }
  | { type: "abort"; sessionId?: string | undefined }
  | { type: "retract"; sessionId?: string | undefined };

/**
 * Send a user prompt, streaming or as a follow-up when the session is busy.
 *
 * The user's words are posted before Pi echoes anything back, so the transcript
 * shows them while the answer is still being produced.
 */
async function runPromptTurn(
  deps: TurnDeps,
  text: string,
  cardN?: number,
  retryAskId?: string,
): Promise<void> {
  const session = deps.session;
  if (!session) throw new Error("会话尚未就绪");
  const messageId = retryAskId ?? deps.nextId("user");
  const ticket = deps.asked?.enqueue(cardN, messageId, retryAskId !== undefined) ?? null;
  const message: ChatMessage = {
    id: messageId,
    role: "user",
    markdown: text,
    streaming: false,
    toolCalls: [],
    ...(cardN !== undefined ? { askedCardN: cardN } : {}),
  };
  if (retryAskId !== undefined) {
    deps.refreshHistory([message]);
  } else {
    deps.post({ type: "message-start", message });
    deps.post({ type: "message-end", message });
    deps.appendUserMessage(message);
  }

  const streaming = session.isStreaming;
  let disposition: PromptDisposition | undefined;
  try {
    if (streaming) {
      await session.prompt(text, {
        streamingBehavior: "followUp",
        preflightResult: (result) => {
          disposition = result;
        },
      });
    } else {
      await session.prompt(text);
    }
  } catch (error) {
    if (ticket !== null) deps.asked?.drop(ticket);
    throw error;
  }
  if (ticket !== null && (disposition === "handled" || !streaming)) {
    deps.asked?.drop(ticket);
  }
  deps.emitState();
}

/**
 * Drop messages queued behind the running turn: they reached the transcript
 * before Pi accepted them, and are always the last queued user messages.
 */
function clearQueuedMessages(deps: TurnDeps, session: TurnSession): void {
  const cleared = session.clearQueue();
  const count = cleared.steering.length + cleared.followUp.length;
  if (count === 0) return;
  deps.asked?.removeLast(count);
  const ids = deps.removeLastUserMessages(count);
  if (ids.length) deps.post({ type: "messages-removed", ids });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function lastBranchMessage(branch: readonly unknown[]): Record<string, unknown> | null {
  for (let index = branch.length - 1; index >= 0; index -= 1) {
    const entry = branch[index];
    if (!isRecord(entry) || entry.type !== "message") continue;
    return isRecord(entry.message) ? entry.message : null;
  }
  return null;
}

function lastAnswerFailed(session: TurnSession): boolean {
  const message = lastBranchMessage(session.sessionManager.getBranch());
  return (
    message !== null &&
    message.role === "assistant" &&
    (message.stopReason === "error" || message.stopReason === "aborted")
  );
}

function questionWrittenSince(session: TurnSession, branchLength: number): boolean {
  const fresh = session.sessionManager.getBranch().slice(branchLength);
  return fresh.some((raw) => {
    if (!isRecord(raw) || raw.type !== "message") return false;
    return isRecord(raw.message) && raw.message.role === "user";
  });
}

const RETRY_IN_PROGRESS = new WeakSet<TurnSession>();
const RETRACT_IN_PROGRESS = new WeakSet<TurnSession>();

/**
 * Withdraw the last question: stop the answer, rewind the session tree to just
 * before it, and return its text so the composer can put it back.
 */
async function runRetractTurn(deps: TurnDeps): Promise<void> {
  const session = deps.session;
  if (!session) throw new Error("会话尚未就绪");
  clearQueuedMessages(deps, session);
  if (session.isStreaming) await session.abort();
  const result = await rewindLastAsk(session);
  if (result.status === "empty") {
    deps.post({ type: "error", error: "没有可以撤回的提问" });
    return;
  }
  if (result.status === "cancelled") {
    deps.post({ type: "error", error: "撤回没成功" });
    return;
  }
  deps.refreshHistory();
  deps.emitState();
  deps.post({ type: "retracted", text: result.text });
}

async function runRetryTurn(
  deps: TurnDeps,
  text: string,
  cardN: number | undefined,
  retryAskId: string,
): Promise<void> {
  const session = deps.session;
  if (!session) throw new Error("会话尚未就绪");
  if (session.isStreaming || RETRY_IN_PROGRESS.has(session)) return;
  RETRY_IN_PROGRESS.add(session);
  try {
    if (!lastAnswerFailed(session)) {
      await runPromptTurn(deps, text, cardN);
      return;
    }
    const result = await rewindLastAsk(session);
    if (result.status !== "ok") {
      deps.post({ type: "error", error: "重试没成功" });
      return;
    }
    const branchLength = session.sessionManager.getBranch().length;
    try {
      await runPromptTurn(deps, text, cardN, retryAskId);
    } catch (error) {
      if (!questionWrittenSince(session, branchLength)) {
        deps.refreshHistory();
        deps.post({ type: "retracted", text: result.text });
      }
      throw error;
    }
  } finally {
    RETRY_IN_PROGRESS.delete(session);
  }
}

/** The user-facing label for a failed request. */
function failureLabel(type: SessionRequest["type"]): string {
  switch (type) {
    case "prompt":
      return "发送失败";
    case "compact":
      return "压缩失败";
    case "abort":
      return "停止失败";
    case "retract":
      return "撤回失败";
  }
}

/**
 * Run one session-scoped request.
 *
 * A request aimed at another session is dropped with an error before anything
 * touches the active one; any failure is reported instead of thrown.
 */
export async function runSessionRequest(deps: TurnDeps, request: SessionRequest): Promise<void> {
  if (isStaleRequest(request, deps.session?.sessionId ?? null)) {
    deps.post({ type: "error", error: STALE_REQUEST_ERROR });
    return;
  }
  try {
    switch (request.type) {
      case "prompt":
        if (request.text.trim()) {
          if (request.retryAskId !== undefined) {
            await runRetryTurn(deps, request.text, request.cardN, request.retryAskId);
          } else {
            await runPromptTurn(deps, request.text, request.cardN);
          }
        }
        return;
      case "compact":
        await deps.session?.compact();
        return;
      case "abort": {
        const session = deps.session;
        if (session) clearQueuedMessages(deps, session);
        await session?.abort();
        deps.emitState();
        return;
      }
      case "retract": {
        const session = deps.session;
        if (session !== null && RETRACT_IN_PROGRESS.has(session)) return;
        if (session !== null) RETRACT_IN_PROGRESS.add(session);
        try {
          await runRetractTurn(deps);
        } finally {
          if (session !== null) RETRACT_IN_PROGRESS.delete(session);
        }
        return;
      }
    }
  } catch (error) {
    deps.post({
      type: "error",
      error: `${failureLabel(request.type)}：${error instanceof Error ? error.message : String(error)}`,
    });
  }
}
