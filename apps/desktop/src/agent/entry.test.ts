import { describe, expect, it } from "vitest";
import type { AgentSession, AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import { createEntry, refreshEntryHistory, type Entry } from "./entry.js";

interface FakeSession {
  session: AgentSession;
  calls: string[];
  emit(event: AgentSessionEvent): void;
}

function fakeSession(branch: readonly unknown[] = [], isStreaming = false): FakeSession {
  const calls: string[] = [];
  let listener: ((event: AgentSessionEvent) => void) | null = null;
  const session = {
    sessionId: "s1",
    sessionFile: "/sessions/s1.jsonl",
    isStreaming,
    sessionManager: { getBranch: () => branch },
    subscribe: (next: (event: AgentSessionEvent) => void) => {
      listener = next;
      calls.push("subscribe");
      return () => {
        calls.push("unsubscribe");
      };
    },
    dispose: () => {
      calls.push("dispose");
    },
  } as unknown as AgentSession;
  return {
    session,
    calls,
    emit: (event) => listener?.(event),
  };
}

function entryWith(
  branch: readonly unknown[] = [],
  isStreaming = false,
): { fake: FakeSession; entry: Entry } {
  const fake = fakeSession(branch, isStreaming);
  return { fake, entry: createEntry(fake.session, { kind: "free" }, () => {}) };
}

const nextId = (prefix: string): string => `${prefix}-1`;

describe("createEntry", () => {
  it("hands the session's events to the host with their entry", () => {
    const fake = fakeSession();
    const seen: Array<{ entry: Entry; event: AgentSessionEvent }> = [];
    const entry = createEntry(fake.session, { kind: "course", slug: "discrete-math" }, (e, event) => {
      seen.push({ entry: e, event });
    });
    const event = { type: "agent_start" } as AgentSessionEvent;

    fake.emit(event);

    expect(seen).toEqual([{ entry, event }]);
    expect(entry.role).toEqual({ kind: "course", slug: "discrete-math" });
    expect(entry.mapperState.queuedFollowUps).toBe(0);
  });

  it("unsubscribes before disposing the session", () => {
    const { fake, entry } = entryWith();

    entry.session.dispose();

    expect(fake.calls).toEqual(["subscribe", "unsubscribe", "dispose"]);
  });
});

describe("refreshEntryHistory", () => {
  it("rebuilds the transcript from the session branch", () => {
    const { entry } = entryWith([{ type: "message", message: { role: "user", content: "问题" } }]);

    refreshEntryHistory(entry, nextId);

    expect(entry.history.messages.map((message) => message.markdown)).toEqual(["问题"]);
  });

  it("puts the resent question at the end of the rebuilt transcript", () => {
    const { entry } = entryWith([
      { type: "message", id: "e1", message: { role: "user", content: [{ type: "text", text: "先前的" }] } },
    ]);
    const resent = { id: "ask-1", role: "user" as const, markdown: "重发的", streaming: false, toolCalls: [] };
    refreshEntryHistory(entry, nextId, [resent]);
    expect(entry.history.messages.map((message) => message.markdown)).toEqual(["先前的", "重发的"]);
    expect(entry.history.messages.at(-1)).toEqual(resent);
  });

  it("keeps the answer still streaming, before the queued prompts", () => {
    const { entry } = entryWith([{ type: "message", message: { role: "user", content: "问题" } }]);
    entry.mapperState = {
      ...entry.mapperState,
      currentAssistantId: "assistant-1",
      assistantMarkdown: "半句",
      queuedTexts: ["排队"],
    };

    refreshEntryHistory(entry, nextId);

    expect(entry.history.messages.map((message) => message.markdown)).toEqual([
      "问题",
      "半句",
      "排队",
    ]);
    expect(entry.history.messages[1]).toEqual({
      id: "assistant-1",
      role: "assistant",
      markdown: "半句",
      streaming: true,
      toolCalls: [],
    });
  });

  it("marks the last rebuilt question unanswered when the session is not answering", () => {
    const { entry } = entryWith(
      [{ type: "message", message: { role: "user", content: "第 4 张为什么这样？" } }],
      false,
    );

    refreshEntryHistory(entry, nextId);

    expect(entry.history.messages[0]?.unanswered).toBe(true);
  });

  it("leaves the last rebuilt question unmarked while the session is answering", () => {
    const { entry } = entryWith(
      [{ type: "message", message: { role: "user", content: "第 4 张为什么这样？" } }],
      true,
    );

    refreshEntryHistory(entry, nextId);

    expect(entry.history.messages[0]).not.toHaveProperty("unanswered");
  });

  it("does not mark queued prompts unanswered", () => {
    const { entry } = entryWith(
      [{ type: "message", message: { role: "user", content: "原来的问题" } }],
      true,
    );
    entry.mapperState = { ...entry.mapperState, queuedTexts: ["排队的问题"] };

    refreshEntryHistory(entry, nextId);

    expect(entry.history.messages.at(-1)?.markdown).toBe("排队的问题");
    expect(entry.history.messages.at(-1)).not.toHaveProperty("unanswered");
  });

  it("carries each queued prompt's askedCardN into the rebuilt transcript", () => {
    const { entry } = entryWith([{ type: "message", message: { role: "user", content: "问题" } }]);
    entry.mapperState = { ...entry.mapperState, queuedTexts: ["排队一", "排队二"] };
    entry.asked.enqueue(1, "user-queued-1");
    entry.asked.enqueue(undefined, "user-queued-2");

    refreshEntryHistory(entry, nextId);

    expect(entry.history.messages.slice(1).map((message) => message.askedCardN)).toEqual([1, undefined]);
    expect(entry.history.messages.slice(1).map((message) => message.id)).toEqual([
      "user-queued-1",
      "user-queued-2",
    ]);
  });
});
