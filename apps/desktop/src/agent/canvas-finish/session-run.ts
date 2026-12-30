import type { AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import {
  createRunState,
  finalizeRunRecord,
  foldRunEvent,
  type RunContext,
  type RunRecord,
} from "../run-log.js";
import type { BackgroundSession } from "./deps.js";
import { cleanReason, reasonFromAssistantError, reasonFromToolError } from "./reason.js";

export interface DriveOptions {
  timeoutMs: number;
  setTimer: (ms: number, fn: () => void) => () => void;
  now: () => number;
  context: RunContext;
}

export interface DriveResult {
  timedOut: boolean;
  lastError: string | null;
  calls: number;
  record: RunRecord;
}

export async function driveBackgroundSession(
  session: BackgroundSession,
  prompt: string,
  options: DriveOptions,
): Promise<DriveResult> {
  let lastError: string | null = null;
  let timedOut = false;
  let state = createRunState();
  let settled: RunRecord | null = null;
  const foldedStart = foldRunEvent(
    state,
    { type: "agent_start" } as AgentSessionEvent,
    options.now(),
    options.context,
  );
  state = foldedStart.state;
  const fold = (event: unknown): void => {
    const folded = foldRunEvent(state, event as AgentSessionEvent, options.now(), options.context);
    state = folded.state;
    if (folded.record !== null) settled = folded.record;
  };
  const unsubscribe = session.subscribe((event) => {
    fold(event);
    const entry = event as {
      type?: string;
      message?: unknown;
      toolName?: string;
      isError?: boolean;
      result?: unknown;
    };
    if (entry.type === "message_end") {
      const message = entry.message as { role?: unknown; stopReason?: unknown } | null | undefined;
      if (message?.role === "assistant" && message.stopReason === "error") {
        const reason = reasonFromAssistantError(message);
        if (reason !== null) lastError = reason;
      }
      return;
    }
    if (entry.type === "tool_execution_end" && entry.isError === true && typeof entry.toolName === "string") {
      const reason = reasonFromToolError(entry.result);
      if (reason !== null) lastError = reason;
    }
  });
  let stopTimer = (): void => {};
  try {
    stopTimer = options.setTimer(options.timeoutMs, () => {
      timedOut = true;
      void session.abort().catch(() => {});
    });
    await session.prompt(prompt);
  } catch (error) {
    const reason = cleanReason(error instanceof Error ? error.message : String(error));
    if (reason !== "") lastError = reason;
  } finally {
    stopTimer();
    unsubscribe();
  }
  const record = settled ?? finalizeRunRecord(state, timedOut, options.now(), options.context);
  return { timedOut, lastError, calls: record.llmCalls, record };
}
