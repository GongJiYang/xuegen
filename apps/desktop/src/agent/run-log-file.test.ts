/**
 * Writing run records as JSONL under `<home>/runs/`: one line per turn, local
 * date naming, and a write failure that never throws.
 */

import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import type { RunRecord } from "./run-log.js";
import { appendRunRecord, localDate, RunLog } from "./run-log-file.js";

const temporary: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "runlog-"));
  temporary.push(dir);
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function record(overrides: Partial<RunRecord> = {}): RunRecord {
  return {
    start: "2026-12-09T00:00:00.000Z",
    durationMs: 1000,
    session: "session-1",
    role: "free",
    model: "",
    llmCalls: 1,
    tokens: { input: 1, output: 2, cacheRead: 0, cacheWrite: 0, total: 3 },
    tools: {},
    toolErrors: 0,
    skills: [],
    retries: 0,
    outcome: "ok",
    ...overrides,
  };
}

describe("appendRunRecord", () => {
  it("creates runs/ and appends one parseable JSON line per record", () => {
    const home = tempDir();
    appendRunRecord(home, record());
    appendRunRecord(home, record({ role: "control" }));

    const file = readdirSync(join(home, "runs"))[0];
    if (file === undefined) throw new Error("no run file written");
    const lines = readFileSync(join(home, "runs", file), "utf8").trim().split("\n");
    expect(lines).toHaveLength(2);
    const first = JSON.parse(lines[0] ?? "{}") as RunRecord;
    const second = JSON.parse(lines[1] ?? "{}") as RunRecord;
    expect(first.role).toBe("free");
    expect(second.role).toBe("control");
  });
});

describe("localDate", () => {
  it("uses the local calendar date, not UTC", () => {
    expect(localDate(new Date(2026, 11, 9, 0, 30))).toBe("2026-12-09");
  });
});

describe("appendRunRecord failure", () => {
  it("does not throw when home is a file", () => {
    const home = join(tempDir(), "not-a-dir");
    writeFileSync(home, "");
    expect(() => appendRunRecord(home, record())).not.toThrow();
  });
});

describe("RunLog", () => {
  it("writes one line when a turn settles, with the clock's duration", () => {
    const home = tempDir();
    let now = 1000;
    const log = new RunLog(home, () => now);
    const context = { session: "s1", role: "free", model: "" };

    const events: AgentSessionEvent[] = [
      { type: "agent_start" },
      { type: "agent_settled", aborted: false },
    ];
    log.onEvent(events[0] as AgentSessionEvent, context);
    now = 4000;
    log.onEvent(events[1] as AgentSessionEvent, context);

    const file = readdirSync(join(home, "runs"))[0];
    if (file === undefined) throw new Error("no run file written");
    const lines = readFileSync(join(home, "runs", file), "utf8").trim().split("\n");
    expect(lines).toHaveLength(1);
    const written = JSON.parse(lines[0] ?? "{}") as RunRecord;
    expect(written.durationMs).toBe(3000);
  });
});
