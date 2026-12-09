/**
 * Folding Pi session events into one run record: counts, skills, tokens, time
 * and outcome, and never the message text.
 */

import { describe, expect, it } from "vitest";
import type { AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import type { AssistantMessage, Usage } from "@earendil-works/pi-ai";
import { createRunState, foldRunEvent, type RunContext, type RunRecord, type RunState } from "./run-log.js";

const context: RunContext = { session: "session-1", role: "course:ctm", model: "anthropic/claude" };

function usage(input: number, output: number, cacheRead: number, cacheWrite: number, total: number): Usage {
  return {
    input,
    output,
    cacheRead,
    cacheWrite,
    totalTokens: total,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  };
}

function assistantMessage(overrides: Partial<AssistantMessage> = {}): AssistantMessage {
  return {
    role: "assistant",
    content: [],
    api: "anthropic-messages",
    provider: "anthropic",
    model: "claude",
    usage: usage(0, 0, 0, 0, 0),
    stopReason: "stop",
    timestamp: 0,
    ...overrides,
  };
}

function userMessageStart(text: string): AgentSessionEvent {
  return { type: "message_start", message: { role: "user", content: text, timestamp: 0 } };
}

function assistantMessageEnd(message: AssistantMessage): AgentSessionEvent {
  return { type: "message_end", message };
}

function toolStart(toolName: string, args: unknown = {}): AgentSessionEvent {
  return { type: "tool_execution_start", toolCallId: `call-${toolName}`, toolName, args };
}

function toolEnd(toolName: string, isError: boolean): AgentSessionEvent {
  return { type: "tool_execution_end", toolCallId: `call-${toolName}`, toolName, result: null, isError };
}

/** Fold events, requiring the last one to settle a turn. */
function foldToRecord(events: Array<{ event: AgentSessionEvent; now: number }>): RunRecord {
  let state: RunState = createRunState();
  let record: RunRecord | null = null;
  for (const { event, now } of events) {
    const folded = foldRunEvent(state, event, now, context);
    state = folded.state;
    if (folded.record !== null) record = folded.record;
  }
  if (record === null) throw new Error("the events did not settle a turn");
  return record;
}

describe("foldRunEvent", () => {
  it("records one normal turn: tokens, tools, skills, time and outcome", () => {
    const record = foldToRecord([
      { event: { type: "agent_start" }, now: 1000 },
      { event: userMessageStart("帮我讲讲条件独立"), now: 1000 },
      { event: assistantMessageEnd(assistantMessage({ usage: usage(10, 20, 5, 0, 35), stopReason: "toolUse" })), now: 1500 },
      { event: toolStart("read", { path: "/x/skills/course/SKILL.md" }), now: 1600 },
      { event: toolEnd("read", false), now: 1700 },
      { event: toolStart("bash", { command: "ls" }), now: 1800 },
      { event: toolEnd("bash", true), now: 1900 },
      { event: assistantMessageEnd(assistantMessage({ usage: usage(1, 2, 0, 0, 3), stopReason: "stop" })), now: 3500 },
      { event: { type: "agent_settled", aborted: false }, now: 4000 },
    ]);

    expect(record.durationMs).toBe(3000);
    expect(record.start).toBe(new Date(1000).toISOString());
    expect(record.llmCalls).toBe(2);
    expect(record.tokens).toEqual({ input: 11, output: 22, cacheRead: 5, cacheWrite: 0, total: 38 });
    expect(record.tools).toEqual({ read: 1, bash: 1 });
    expect(record.toolErrors).toBe(1);
    expect(record.skills).toEqual(["course"]);
    expect(record.outcome).toBe("ok");
    expect("error" in record).toBe(false);
    expect(record.session).toBe("session-1");
    expect(record.role).toBe("course:ctm");
    expect(record.model).toBe("anthropic/claude");
  });

  it("takes every skill from a bash command that cats SKILL.md files", () => {
    const record = foldToRecord([
      { event: { type: "agent_start" }, now: 1000 },
      {
        event: toolStart("bash", {
          command: `cat "/x/skills/course/SKILL.md"; cat '/x/skills/teach/SKILL.md'`,
        }),
        now: 1100,
      },
      { event: toolEnd("bash", false), now: 1200 },
      { event: assistantMessageEnd(assistantMessage()), now: 2000 },
      { event: { type: "agent_settled", aborted: false }, now: 2000 },
    ]);

    expect(record.skills).toEqual(["course", "teach"]);
  });

  it("does not record a skill from a bash command that only lists a skill directory", () => {
    const record = foldToRecord([
      { event: { type: "agent_start" }, now: 1000 },
      { event: toolStart("bash", { command: "ls /x/skills/course/" }), now: 1100 },
      { event: toolEnd("bash", false), now: 1200 },
      { event: assistantMessageEnd(assistantMessage()), now: 2000 },
      { event: { type: "agent_settled", aborted: false }, now: 2000 },
    ]);

    expect(record.skills).toEqual([]);
  });

  it("takes a skill from a /skill block and does not duplicate a skill read again", () => {
    const block = '<skill name="teach" location="/x/skills/teach/SKILL.md">\nbody\n</skill>';
    const record = foldToRecord([
      { event: { type: "agent_start" }, now: 1000 },
      { event: userMessageStart(block), now: 1000 },
      { event: toolStart("read", { path: "/x/skills/teach/SKILL.md" }), now: 1100 },
      { event: toolEnd("read", false), now: 1200 },
      { event: assistantMessageEnd(assistantMessage()), now: 2000 },
      { event: { type: "agent_settled", aborted: false }, now: 2000 },
    ]);

    expect(record.skills).toEqual(["teach"]);
  });

  it("marks an aborted turn as aborted", () => {
    const record = foldToRecord([
      { event: { type: "agent_start" }, now: 1000 },
      { event: { type: "agent_settled", aborted: true }, now: 2000 },
    ]);
    expect(record.outcome).toBe("aborted");
  });

  it("marks a failed turn as error and caps the message at 200 characters", () => {
    const message = "x".repeat(300);
    const record = foldToRecord([
      { event: { type: "agent_start" }, now: 1000 },
      { event: assistantMessageEnd(assistantMessage({ stopReason: "error", errorMessage: message })), now: 1500 },
      { event: { type: "agent_settled", aborted: false }, now: 2000 },
    ]);
    expect(record.outcome).toBe("error");
    expect(record.error).toHaveLength(200);
  });

  it("counts auto retries", () => {
    const record = foldToRecord([
      { event: { type: "agent_start" }, now: 1000 },
      { event: { type: "auto_retry_start", attempt: 1, maxAttempts: 3, delayMs: 100, errorMessage: "boom" }, now: 1100 },
      { event: { type: "auto_retry_start", attempt: 2, maxAttempts: 3, delayMs: 100, errorMessage: "boom" }, now: 1200 },
      { event: { type: "agent_settled", aborted: false }, now: 2000 },
    ]);
    expect(record.retries).toBe(2);
  });

  it("keeps counting through an auto retry inside one answer", () => {
    const record = foldToRecord([
      { event: { type: "agent_start" }, now: 1000 },
      { event: assistantMessageEnd(assistantMessage({ usage: usage(0, 0, 0, 0, 10), stopReason: "error" })), now: 2000 },
      { event: { type: "auto_retry_start", attempt: 1, maxAttempts: 3, delayMs: 100, errorMessage: "Connection error" }, now: 3000 },
      { event: { type: "agent_start" }, now: 5000 },
      { event: assistantMessageEnd(assistantMessage({ usage: usage(0, 0, 0, 0, 20), stopReason: "stop" })), now: 8000 },
      { event: { type: "agent_settled", aborted: false }, now: 9000 },
    ]);
    expect(record.durationMs).toBe(8000);
    expect(record.llmCalls).toBe(2);
    expect(record.tokens.total).toBe(30);
    expect(record.retries).toBe(1);
    expect(record.outcome).toBe("ok");
  });

  it("ignores a settle that arrives before agent_start", () => {
    const folded = foldRunEvent(createRunState(), { type: "agent_settled", aborted: false }, 2000, context);
    expect(folded.record).toBeNull();
  });

  it("resets counts at the start of the next turn", () => {
    let state: RunState = createRunState();

    const first = foldRunEvent(state, { type: "agent_start" }, 1000, context);
    state = first.state;
    const firstMessage = foldRunEvent(state, assistantMessageEnd(assistantMessage()), 1200, context);
    state = firstMessage.state;
    const firstSettle = foldRunEvent(state, { type: "agent_settled", aborted: false }, 1500, context);
    state = firstSettle.state;
    expect(firstSettle.record?.llmCalls).toBe(1);

    const second = foldRunEvent(state, { type: "agent_start" }, 2000, context);
    state = second.state;
    const secondTool = foldRunEvent(state, toolStart("bash"), 2100, context);
    state = secondTool.state;
    const secondSettle = foldRunEvent(state, { type: "agent_settled", aborted: false }, 2500, context);
    const record = secondSettle.record;
    if (record === null) throw new Error("second turn did not settle");
    expect(record.llmCalls).toBe(0);
    expect(record.tools).toEqual({ bash: 1 });
    expect(record.durationMs).toBe(500);
  });

  it("never stores message text", () => {
    const secret = "only-the-user-said-this";
    const record = foldToRecord([
      { event: { type: "agent_start" }, now: 1000 },
      { event: userMessageStart(secret), now: 1000 },
      { event: assistantMessageEnd(assistantMessage({ content: [{ type: "text", text: secret }] })), now: 1500 },
      { event: { type: "agent_settled", aborted: false }, now: 2000 },
    ]);
    expect(JSON.stringify(record)).not.toContain(secret);
  });
});
