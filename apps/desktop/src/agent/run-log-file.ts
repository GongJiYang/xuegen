/**
 * The run log's file side: one JSONL line per answered turn under
 * `<home>/runs/<local date>.jsonl`. A write failure goes to stderr and never
 * breaks the turn (same rule as the guard's audit log).
 */

import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import type { SessionRole } from "../shared/protocol.js";
import { roleId } from "./guard/roles.js";
import { createRunState, foldRunEvent, type RunContext, type RunRecord } from "./run-log.js";

/** Local calendar date `YYYY-MM-DD` (not UTC: a 08:00 turn in Shanghai belongs to that day). */
export function localDate(now: Date): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Append one run record to `<home>/runs/<local YYYY-MM-DD>.jsonl`, creating the folder. */
export function appendRunRecord(home: string, record: RunRecord, now: Date = new Date()): void {
  try {
    const dir = join(home, "runs");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    appendFileSync(join(dir, `${localDate(now)}.jsonl`), `${JSON.stringify(record)}\n`, "utf8");
  } catch (error) {
    console.error(`[runs] 运行日志写入失败：${error instanceof Error ? error.message : String(error)}`);
  }
}

/** The bits of a session the run context needs. */
export interface RunSession {
  sessionId?: string | undefined;
  model?: { provider: string; id: string } | null | undefined;
}

/** Build the context for a turn: session id, stable role id and `provider/model`. */
export function runContextOf(session: RunSession | null, role: SessionRole): RunContext {
  return {
    session: session?.sessionId ?? "",
    role: roleId(role),
    model: session?.model ? `${session.model.provider}/${session.model.id}` : "",
  };
}

/** Folds session events and writes a record when a turn settles. */
export class RunLog {
  private state = createRunState();

  constructor(
    private readonly home: string,
    private readonly clock: () => number = Date.now,
  ) {}

  onEvent(event: AgentSessionEvent, context: RunContext): void {
    const folded = foldRunEvent(this.state, event, this.clock(), context);
    this.state = folded.state;
    if (folded.record !== null) appendRunRecord(this.home, folded.record);
  }
}
