/**
 * Shared message protocol.
 *
 * One definition, used by the renderer, the main process, and the agent process.
 * Renderer -> main and main -> agent traffic carries `HostToAgentMessage`; the
 * reverse carries `AgentToHostMessage`. Both are enveloped so a single transport
 * (utilityProcess `postMessage` on one side, Electron IPC on the other) carries
 * every kind of traffic.
 *
 * Renderer settings use a separate, small channel pair (`DesktopSettings`) so
 * they never mix with the agent conversation stream; the main process owns the
 * file and is the only writer. Vault reads/writes use the data channel
 * (`data-protocol.ts`), which the main process owns end to end.
 */

import type { AskView } from "./ask.js";
import type { BusySessionsEvent } from "./busy-sessions.js";
import type { DataRequest, DataResultFor } from "./data-protocol.js";
import type { ExerciseReply, ExerciseRequest } from "./exercise.js";
import type { LessonCallReply, LessonCallRequest } from "./lesson-calls.js";
import type { LessonCardView } from "./lesson-card.js";
import type { RouteReadReply, RouteReadRequest } from "./route-read.js";
import type { MaterialSplitReply, MaterialSplitRequest } from "./material-split.js";
import type { CanvasTeachReply, CanvasTeachRequest } from "./canvas-teach.js";
import type { CanvasAskReply, CanvasAskRequest, CanvasGradeReply, CanvasGradeRequest } from "./canvas-ask.js";
import type { CanvasLinkReply, CanvasLinkRequest } from "./canvas-link.js";
import type { CanvasReviewReply, CanvasReviewRequest } from "./canvas-review.js";
import type { CanvasFindReply, CanvasFindRequest } from "./canvas-find.js";
import type { CanvasFinishReply, CanvasFinishRequest } from "./canvas-finish.js";
import { isSideCallRequest } from "./side-calls.js";
import { isThinkingLevel, type ThinkingLevel } from "./thinking-level.js";
import type { UpdateStatus } from "./update.js";
import type { DesktopSettings } from "./desktop-settings.js";

export {
  normalizeBookShorts,
  normalizeCourseLessonSessions,
  normalizeCourseSessions,
  normalizeCourseStartedOn,
  normalizeDisabledSkills,
  normalizeSkinOptions,
} from "./settings-normalize.js";

export {
  BODY_FONTS,
  BODY_SCALE_MAX,
  BODY_SCALE_MIN,
  DEFAULT_DESKTOP_SETTINGS,
  isBodyFont,
  isDesktopSettings,
  normalizeDesktopSettings,
  type BodyFont,
  type CourseLessonSessions,
  type DesktopSettings,
} from "./desktop-settings.js";

export { THINKING_LEVEL_LABELS, isThinkingLevel, type ThinkingLevel } from "./thinking-level.js";

/** The Electron IPC channel name for agent traffic, shared by main and preload. */
export const IPC_CHANNEL = "xuegen";

/** The Electron IPC channel name for desktop settings, shared by main and preload. */
export const SETTINGS_CHANNEL = "xuegen:settings";

/** The Electron IPC channel name for vault data requests, shared by main and preload. */
export const DATA_CHANNEL = "xuegen:data";

/** A configured model that the session can switch to. */
export interface ModelInfo {
  provider: string;
  id: string;
  name: string;
}

/** Tool-call card state, keyed by the Pi tool call id. */
export interface ToolCallView {
  toolCallId: string;
  toolName: string;
  /** Compact one-line argument summary derived from the tool arguments. */
  argsSummary: string;
  status: "running" | "success" | "error";
  /** Result text or error message, once the call finished. */
  resultText?: string;
  /** Set for ask_user calls (#196): the question card's content. */
  ask?: AskView | undefined;
  card?: LessonCardView | undefined;
}

/** One message in the conversation, as the renderer needs it. */
export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  /** Authoritative Markdown for the message. */
  markdown: string;
  /** True while text is still streaming into `markdown`. */
  streaming: boolean;
  /** Tool calls made by this assistant message, in emission order. */
  toolCalls: ToolCallView[];
  provider?: string;
  /** Stop reason when the assistant message ended abnormally. */
  errorMessage?: string;
  /**
   * Automatic retry state of a failed answer.
   *
   * `{ attempt, maxAttempts }` while Pi is retrying the connection, `"recovered"`
   * once a retry produced a normal answer, `"superseded"` for a later failure of
   * the same round (not shown: only the round's first failure message stays). The
   * `errorMessage` stays on the message either way, so a transcript restored from
   * the session file can be re-judged; the renderer decides what to show from
   * `retry`.
   */
  retry?: { attempt: number; maxAttempts: number } | "recovered" | "superseded" | undefined;
  /** With `retry: "recovered"`: how many times the connection dropped in that round (absent = 1). */
  retryCount?: number;
  /** ISO time the session file recorded it (restored history only; live messages leave it unset). */
  at?: string;
  askedCardN?: number | undefined;
  askId?: string | undefined;
  unanswered?: true;
}

/**
 * Estimated context usage for the active session.
 *
 * `tokens` and `percent` are null right after a compaction, until a fresh model
 * response provides authoritative usage again (Pi's `getContextUsage` contract).
 */
export interface ContextUsagePayload {
  tokens: number | null;
  contextWindow: number;
  percent: number | null;
}

/** Why Pi compacted the conversation. */
export type CompactionReason = "manual" | "threshold" | "overflow";

/**
 * One compaction lifecycle event.
 *
 * `start` has no outcome fields; `end` carries whether it aborted or failed.
 */
export interface CompactionPayload {
  phase: "start" | "end";
  reason: CompactionReason;
  aborted?: boolean;
  errorMessage?: string;
}

/**
 * A local-only transcript annotation (never written to the session file and
 * never sent to the model). The renderer maps `kind` to its own copy.
 */
export interface SystemNote {
  /** Insert before the message at this index; equal to the length means last. */
  beforeIndex: number;
  kind: "compaction";
}

/** A model list plus the reason it may be empty. */
export interface ModelListPayload {
  models: ModelInfo[];
  /** Set when no credentials are configured, so the UI can prompt for /login. */
  reason?: string;
  swapped?: true;
}

/**
 * The session's permission role, chosen by the interface when it opens a
 * session and enforced by the agent's tool guard
 * (docs/platform/ROUTE-1109.md 阶段 2). `control` is the 总控 session, `course`
 * one course's session, `domain` one subject's read-only 领域 session
 * (docs/desktop/mockups/domain.html ③), `free` everything else,
 * `book` one book's session (shelf-1206 ②).
 */
export type SessionRole =
  | { kind: "control" }
  | { kind: "course"; slug: string }
  | { kind: "domain"; subject: string }
  | { kind: "free" }
  | { kind: "book"; slug: string };

/** Runtime guard for a `SessionRole` crossing a process boundary. */
export function isSessionRole(value: unknown): value is SessionRole {
  if (!isRecord(value)) return false;
  if (value.kind === "control" || value.kind === "free") return true;
  if (value.kind === "course" || value.kind === "book") return typeof value.slug === "string" && /^[a-z0-9-]+$/.test(value.slug);
  return value.kind === "domain" && typeof value.subject === "string" && /^[a-z0-9][a-z0-9-]*$/.test(value.subject);
}

/** The role a message carries, or `free` when it is absent or malformed. */
export function sessionRoleOrFree(value: unknown): SessionRole {
  return isSessionRole(value) ? value : { kind: "free" };
}

/** Session status snapshot sent to the renderer. */
export interface SessionStatePayload {
  cwd: string;
  model: ModelInfo | null;
  sessionFile: string | null;
  /** Pi's id for the active session; null before the first session is ready. */
  sessionId: string | null;
  /** The session's permission role (see {@link SessionRole}). */
  role: SessionRole;
  streaming: boolean;
  /** Number of follow-up messages waiting behind the current run. */
  queuedFollowUps: number;
  /**
   * The session's current thinking level, so the 模型 menu can show a tick.
   *
   * Null when the active model does not support thinking, in which case the
   * 思考强度 items are disabled.
   */
  thinkingLevel: string | null;
  /** Levels the active model accepts (empty when it has no thinking). */
  thinkingLevels: string[];
}

/** Lifecycle of the agent process, as reported to the renderer. */
export type AgentStatus = "starting" | "ready" | "restarting" | "crashed" | "stopped";

/** Requests the renderer (via main) sends to the agent process. */
export type HostToAgentMessage =
  | { type: "init" }
  /** `sessionId`, when given, must name the active session; a stale one is dropped with an error (see agent/index.ts). */
  | { type: "prompt"; text: string; sessionId?: string | undefined; cardN?: number | undefined; retryAskId?: string | undefined }
  | { type: "abort"; sessionId?: string | undefined }
  /** Withdraw the last question: rewind the session tree and return its text. */
  | { type: "retract"; sessionId?: string | undefined }
  /** `role` picks the guard's permission set; absent means `free`. */
  | { type: "new-session"; role?: SessionRole }
  | { type: "continue-session" }
  | { type: "set-model"; provider: string; id: string }
  /** Set the thinking level and remember it as the default (B4). */
  | { type: "set-thinking-level"; level: ThinkingLevel }
  | { type: "list-models" }
  | { type: "list-commands"; disabledSkills: string[] }
  /** Compact the conversation now (the 「立即压缩」 button). */
  /** `sessionId`, when given, must name the active session; a stale one is dropped with an error (see agent/index.ts). */
  | { type: "compact"; sessionId?: string | undefined }
  /**
   * Switch to a specific session: the file of an earlier session to resume, or
   * null for a brand-new one. Each course keeps its own session so contexts never
   * mix. The agent answers with `session-opened` carrying the same `requestId`.
   */
  | { type: "open-session"; requestId: string; sessionFile: string | null; role?: SessionRole }
  | ExerciseRequest
  | RouteReadRequest
  | MaterialSplitRequest
  | CanvasTeachRequest
  | CanvasAskRequest
  | CanvasGradeRequest
  | CanvasLinkRequest
  | CanvasReviewRequest
  | CanvasFindRequest
  | CanvasFinishRequest
  | LessonCallRequest;

/** Events the agent process sends back to the host. */
export type AgentToHostEvent =
  | { type: "ready"; state: SessionStatePayload; models: ModelListPayload }
  /** Reply to `open-session`: the session now active (its file, once known). */
  | { type: "session-opened"; requestId: string; sessionFile: string | null }
  | { type: "state"; state: SessionStatePayload }
  | BusySessionsEvent
  | { type: "message-start"; message: ChatMessage }
  | { type: "message-delta"; messageId: string; text: string }
  | { type: "message-end"; message: ChatMessage }
  | { type: "tool-call"; messageId: string; call: ToolCallView }
  /** 停止时清掉的排队用户消息：从对话里撤掉（fix18，用户 11-11 定）。 */
  | { type: "messages-removed"; ids: string[] }
  /** 撤回的提问回填输入框：原文由 agent 从会话树取回。 */
  | { type: "retracted"; text: string }
  | { type: "models"; models: ModelListPayload }
  | { type: "models-changed" }
  /** Full conversation snapshot, sent on start and after a session switch. */
  | { type: "history"; messages: ChatMessage[]; notes?: SystemNote[] }
  /** Estimated context usage; sent after each turn, session switch, compaction. */
  | ({ type: "context-usage" } & ContextUsagePayload)
  /** Pi began or finished compacting old messages. */
  | ({ type: "compaction" } & CompactionPayload)
  | { type: "agent-status"; status: AgentStatus }
  /** Commands the composer's `/` menu offers, sourced from the loaded skills. */
  | { type: "commands"; commands: CommandInfo[] }
  | { type: "vault-changed"; scope?: "canvas" }
  /** Sent by the main process (not the agent): the in-app update's state changed. */
  | { type: "update-status"; status: UpdateStatus }
  | { type: "fatal"; error: string; gaveUp?: true }
  | { type: "error"; error: string }
  | ExerciseReply
  | RouteReadReply
  | MaterialSplitReply
  | CanvasTeachReply
  | CanvasAskReply
  | CanvasGradeReply
  | CanvasLinkReply
  | CanvasReviewReply
  | CanvasFindReply
  | CanvasFinishReply
  | LessonCallReply;

/**
 * What actually crosses the agent → host boundary: an event plus the id of the
 * session it came from (null before a session exists, and for messages the main
 * process originates itself, such as `update-status` / `agent-status`).
 * Routing by it waits for the multi-process stage; today it is recorded only.
 */
export type AgentToHostMessage = AgentToHostEvent & { sessionId?: string | null };

/** One entry in the composer's `/` command menu. */
export interface CommandInfo {
  name: string;
  description: string;
  source: "skill";
}

/** Envelope for messages crossing the renderer <-> main boundary. */
export interface IpcEnvelope<T> {
  channel: typeof IPC_CHANNEL;
  payload: T;
}

/**
 * Exhaustiveness guard for discriminated unions: TypeScript rejects the call when
 * a new variant is added but not handled.
 */
export function assertNever(value: never): never {
  throw new Error(`Unhandled variant: ${JSON.stringify(value)}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Runtime guard for a message's automatic-retry marker. */
export function isRetryState(value: unknown): value is NonNullable<ChatMessage["retry"]> {
  if (value === "recovered" || value === "superseded") return true;
  return isRecord(value) && isFiniteNumber(value.attempt) && isFiniteNumber(value.maxAttempts);
}

/** True for a positive whole number (the only shape `retryCount` may take). */
function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/**
 * Drop a `retry` marker that does not have a valid shape.
 *
 * The marker crosses the agent -> main -> renderer boundary, where it is
 * validated. A malformed value must not reach the UI, but losing the whole
 * message would lose the answer too: only the hint is dropped.
 */
export function withValidRetry(message: ChatMessage): ChatMessage {
  const retryOk = message.retry === undefined || isRetryState(message.retry);
  const countOk = message.retryCount === undefined || isPositiveInteger(message.retryCount);
  if (retryOk && countOk) return message;
  const plain = { ...message };
  if (!retryOk) delete plain.retry;
  if (!countOk) delete plain.retryCount;
  return plain;
}

/** Runtime guard for a `context-usage` payload (nulls are valid, NaN is not). */
export function isContextUsagePayload(value: unknown): value is ContextUsagePayload {
  if (!isRecord(value)) return false;
  const tokensOk = value.tokens === null || isFiniteNumber(value.tokens);
  const percentOk = value.percent === null || isFiniteNumber(value.percent);
  return tokensOk && percentOk && isFiniteNumber(value.contextWindow);
}

/** Runtime guard for a `compaction` payload. */
export function isCompactionPayload(value: unknown): value is CompactionPayload {
  if (!isRecord(value)) return false;
  if (value.phase !== "start" && value.phase !== "end") return false;
  if (value.reason !== "manual" && value.reason !== "threshold" && value.reason !== "overflow") return false;
  if (value.aborted !== undefined && typeof value.aborted !== "boolean") return false;
  return value.errorMessage === undefined || typeof value.errorMessage === "string";
}

/**
 * Runtime guard for renderer -> main requests.
 *
 * The renderer runs untrusted-ish code (model output reaches it), so the main
 * process validates the shape before forwarding to the agent process.
 */
export function isHostToAgentMessage(value: unknown): value is HostToAgentMessage {
  if (!isRecord(value)) return false;
  switch (value.type) {
    case "init":
    case "continue-session":
    case "list-models":
      return true;
    case "abort":
    case "compact":
    case "retract":
      return value.sessionId === undefined || typeof value.sessionId === "string";
    case "new-session":
      return value.role === undefined || isSessionRole(value.role);
    case "list-commands":
      return Array.isArray(value.disabledSkills) && value.disabledSkills.every((name) => typeof name === "string");
    case "open-session":
      return (
        typeof value.requestId === "string" &&
        (value.sessionFile === null || typeof value.sessionFile === "string") &&
        (value.role === undefined || isSessionRole(value.role))
      );
    case "prompt":
      return (
        typeof value.text === "string" &&
        (value.sessionId === undefined || typeof value.sessionId === "string") &&
        (value.cardN === undefined || isPositiveInteger(value.cardN)) && (value.retryAskId === undefined || (typeof value.retryAskId === "string" && value.retryAskId.trim() !== ""))
      );
    case "set-model":
      return typeof value.provider === "string" && typeof value.id === "string";
    case "set-thinking-level":
      return isThinkingLevel(value.level);
    case "exercise":
    case "route-read":
    case "material-split":
    case "canvas-teach":
    case "canvas-ask":
    case "canvas-grade":
    case "canvas-link":
    case "canvas-review":
    case "canvas-find":
    case "canvas-finish":
    case "lesson-call":
      return isSideCallRequest(value);
    default:
      return false;
  }
}

/** The typed API the preload exposes on `window.xuegen`. */
export interface XuegenBridge {
  /** Host OS; skins reserve space for macOS window controls. */
  readonly platform: string;
  pathForFile(file: File): string;
  /** Send a request to the agent process. */
  send(request: HostToAgentMessage): void;
  /** Subscribe to agent events. Returns an unsubscribe function. */
  subscribe(listener: (event: AgentToHostMessage) => void): () => void;
  /** Read the persisted desktop settings (defaults when the file is absent). */
  getSettings(): Promise<DesktopSettings>;
  /** Persist a partial settings update; resolves with the stored settings. */
  setSettings(patch: Partial<DesktopSettings>): Promise<DesktopSettings>;
  /** Send a vault data request; always resolves, with `{ok:false}` on failure. */
  data<K extends DataRequest["kind"]>(request: Extract<DataRequest, { kind: K }>): Promise<DataResultFor<K>>;
}
