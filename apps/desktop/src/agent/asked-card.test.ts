import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentSessionEvent, SessionManager } from "@earendil-works/pi-coding-agent";
import { LESSON_ASKED_CUSTOM_TYPE } from "../shared/lesson-asked.js";
import { AskedCardRecorder, type AskedCardSession } from "./asked-card.js";
import { historyFromEntries } from "./history.js";

function branchSession(entries: unknown[]): {
  session: AskedCardSession;
  appendCustomEntry: ReturnType<typeof vi.fn>;
} {
  const appendCustomEntry = vi.fn((customType: string, data?: unknown) => {
    entries.push({ type: "custom", customType, data });
    return `custom-${entries.length}`;
  });
  return {
    session: { sessionManager: { getBranch: () => entries, appendCustomEntry } },
    appendCustomEntry,
  };
}

function userEvent(type: "message_start" | "message_end"): AgentSessionEvent {
  return { type, message: { role: "user", content: "问" } } as unknown as AgentSessionEvent;
}

function assistantStart(): AgentSessionEvent {
  return { type: "message_start", message: { role: "assistant", content: [] } } as unknown as AgentSessionEvent;
}

describe("AskedCardRecorder", () => {
  it("writes on the event after message_end, naming the last user entry", () => {
    const entries: unknown[] = [];
    const { session, appendCustomEntry } = branchSession(entries);
    const recorder = new AskedCardRecorder();
    recorder.enqueue(1, "user-1");
    recorder.handleEvent(session, userEvent("message_end"));
    expect(appendCustomEntry).not.toHaveBeenCalled();
    entries.push({ type: "message", id: "entry-1", message: { role: "user" } });
    recorder.handleEvent(session, assistantStart());
    expect(appendCustomEntry).toHaveBeenCalledWith(LESSON_ASKED_CUSTOM_TYPE, {
      entryId: "entry-1",
      askId: "user-1",
      cardN: 1,
    });
  });

  it("matches queued prompts in order even when the middle one has no cardN", () => {
    const entries: unknown[] = [];
    const { session, appendCustomEntry } = branchSession(entries);
    const recorder = new AskedCardRecorder();
    recorder.enqueue(1, "user-1");
    recorder.enqueue(undefined, "user-2");
    recorder.enqueue(3, "user-3");
    for (const id of ["m1", "m2", "m3"]) {
      recorder.handleEvent(session, userEvent("message_end"));
      entries.push({ type: "message", id, message: { role: "user" } });
      recorder.handleEvent(session, assistantStart());
    }
    expect(appendCustomEntry).toHaveBeenCalledTimes(2);
    expect(appendCustomEntry).toHaveBeenNthCalledWith(1, LESSON_ASKED_CUSTOM_TYPE, {
      entryId: "m1",
      askId: "user-1",
      cardN: 1,
    });
    expect(appendCustomEntry).toHaveBeenNthCalledWith(2, LESSON_ASKED_CUSTOM_TYPE, {
      entryId: "m3",
      askId: "user-3",
      cardN: 3,
    });
  });

  it("writes each of two prompts queued during an answer to its own section", () => {
    const entries: unknown[] = [];
    const { session, appendCustomEntry } = branchSession(entries);
    const recorder = new AskedCardRecorder();
    recorder.enqueue(1, "user-first");
    recorder.enqueue(3, "user-second");
    recorder.handleEvent(session, userEvent("message_end"));
    entries.push({ type: "message", id: "first", message: { role: "user" } });
    recorder.handleEvent(session, assistantStart());
    recorder.handleEvent(session, userEvent("message_end"));
    entries.push({ type: "message", id: "second", message: { role: "user" } });
    recorder.handleEvent(session, assistantStart());
    expect(appendCustomEntry.mock.calls.map(([, data]) => data)).toEqual([
      { entryId: "first", askId: "user-first", cardN: 1 },
      { entryId: "second", askId: "user-second", cardN: 3 },
    ]);
  });

  it("drops a thrown prompt's slot and keeps later prompts aligned", () => {
    const entries: unknown[] = [];
    const { session, appendCustomEntry } = branchSession(entries);
    const recorder = new AskedCardRecorder();
    const failed = recorder.enqueue(1, "user-failed");
    recorder.drop(failed);
    recorder.enqueue(3, "user-2");
    recorder.handleEvent(session, userEvent("message_end"));
    entries.push({ type: "message", id: "m2", message: { role: "user" } });
    recorder.handleEvent(session, assistantStart());
    expect(appendCustomEntry).toHaveBeenCalledWith(LESSON_ASKED_CUSTOM_TYPE, {
      entryId: "m2",
      askId: "user-2",
      cardN: 3,
    });
  });

  it("drops the tail slots a stop cleared and keeps later prompts aligned", () => {
    const entries: unknown[] = [];
    const { session, appendCustomEntry } = branchSession(entries);
    const recorder = new AskedCardRecorder();
    recorder.enqueue(3, "user-3");
    recorder.enqueue(2, "user-2");
    recorder.removeLast(2);
    recorder.enqueue(1, "user-1");
    recorder.handleEvent(session, userEvent("message_end"));
    entries.push({ type: "message", id: "m3", message: { role: "user" } });
    recorder.handleEvent(session, assistantStart());
    expect(appendCustomEntry).toHaveBeenCalledWith(LESSON_ASKED_CUSTOM_TYPE, {
      entryId: "m3",
      askId: "user-1",
      cardN: 1,
    });
  });

  it("keeps each session's prompts in its own recorder and session", () => {
    const entriesA: unknown[] = [];
    const entriesB: unknown[] = [];
    const a = branchSession(entriesA);
    const b = branchSession(entriesB);
    const recorderA = new AskedCardRecorder();
    const recorderB = new AskedCardRecorder();
    recorderA.enqueue(1, "user-a");
    recorderB.enqueue(3, "user-b");
    recorderA.handleEvent(a.session, userEvent("message_end"));
    entriesA.push({ type: "message", id: "a1", message: { role: "user" } });
    recorderA.handleEvent(a.session, assistantStart());
    recorderB.handleEvent(b.session, userEvent("message_end"));
    entriesB.push({ type: "message", id: "b1", message: { role: "user" } });
    recorderB.handleEvent(b.session, assistantStart());
    expect(a.appendCustomEntry).toHaveBeenCalledWith(LESSON_ASKED_CUSTOM_TYPE, {
      entryId: "a1",
      askId: "user-a",
      cardN: 1,
    });
    expect(b.appendCustomEntry).toHaveBeenCalledWith(LESSON_ASKED_CUSTOM_TYPE, {
      entryId: "b1",
      askId: "user-b",
      cardN: 3,
    });
  });

  it("keeps going when writing the custom entry fails", () => {
    const entries: unknown[] = [];
    const { session, appendCustomEntry } = branchSession(entries);
    const recorder = new AskedCardRecorder();
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    appendCustomEntry.mockImplementationOnce(() => {
      throw new Error("disk full");
    });
    recorder.enqueue(1, "user-1");
    recorder.handleEvent(session, userEvent("message_end"));
    entries.push({ type: "message", id: "m1", message: { role: "user" } });
    expect(() => recorder.handleEvent(session, assistantStart())).not.toThrow();
    recorder.enqueue(2, "user-2");
    recorder.handleEvent(session, userEvent("message_end"));
    entries.push({ type: "message", id: "m2", message: { role: "user" } });
    recorder.handleEvent(session, assistantStart());
    expect(appendCustomEntry).toHaveBeenLastCalledWith(LESSON_ASKED_CUSTOM_TYPE, {
      entryId: "m2",
      askId: "user-2",
      cardN: 2,
    });
    error.mockRestore();
  });

  it("keeps an askId without cardN when the ticket asks to preserve it", () => {
    const entries: unknown[] = [];
    const { session, appendCustomEntry } = branchSession(entries);
    const recorder = new AskedCardRecorder();
    const kept = recorder.enqueue(undefined, "user-kept", true);
    expect(kept.cardN).toBeUndefined();
    recorder.handleEvent(session, userEvent("message_end"));
    entries.push({ type: "message", id: "m1", message: { role: "user" } });
    recorder.handleEvent(session, assistantStart());
    expect(appendCustomEntry).toHaveBeenCalledWith(LESSON_ASKED_CUSTOM_TYPE, {
      entryId: "m1",
      askId: "user-kept",
    });
  });

  it("still skips an unkept askId without cardN", () => {
    const entries: unknown[] = [];
    const { session, appendCustomEntry } = branchSession(entries);
    const recorder = new AskedCardRecorder();
    recorder.enqueue(undefined, "user-plain", false);
    recorder.handleEvent(session, userEvent("message_end"));
    entries.push({ type: "message", id: "m1", message: { role: "user" } });
    recorder.handleEvent(session, assistantStart());
    expect(appendCustomEntry).not.toHaveBeenCalled();
  });

  it("reports queued tickets as askId and cardN pairs in order", () => {
    const recorder = new AskedCardRecorder();
    const first = recorder.enqueue(1, "user-1");
    recorder.enqueue(undefined, "user-2");
    expect(recorder.queuedAsks()).toEqual([
      { askId: "user-1", cardN: 1 },
      { askId: "user-2", cardN: undefined },
    ]);
    recorder.drop(first);
    expect(recorder.queuedAsks()).toEqual([{ askId: "user-2", cardN: undefined }]);
  });
});

describe("AskedCardRecorder with a real SessionManager", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "xuegen-asked-card-"));
    process.env.XUEGEN_HOME = join(root, "home");
  });

  afterEach(() => {
    delete process.env.XUEGEN_HOME;
    rmSync(root, { recursive: true, force: true });
  });

  async function sessionManagerClass(): Promise<typeof SessionManager> {
    const { SessionManager: Manager } = await import("@earendil-works/pi-coding-agent");
    return Manager;
  }

  function appendUser(manager: SessionManager, text: string): string {
    return manager.appendMessage({
      role: "user",
      content: [{ type: "text", text }],
      timestamp: Date.now(),
    } as unknown as Parameters<SessionManager["appendMessage"]>[0]);
  }

  function appendAssistant(manager: SessionManager, text: string): string {
    return manager.appendMessage({
      role: "assistant",
      content: [{ type: "text", text }],
      stopReason: "stop",
      timestamp: Date.now(),
    } as unknown as Parameters<SessionManager["appendMessage"]>[0]);
  }

  function ask(
    manager: SessionManager,
    recorder: AskedCardRecorder,
    text: string,
    cardN: number | undefined,
    askId = `user-${text}`,
  ): string {
    const session: AskedCardSession = { sessionManager: manager };
    recorder.enqueue(cardN, askId);
    const message = { role: "user", content: [{ type: "text", text }] };
    recorder.handleEvent(session, { type: "message_start", message } as unknown as AgentSessionEvent);
    recorder.handleEvent(session, { type: "message_end", message } as unknown as AgentSessionEvent);
    const entryId = appendUser(manager, text);
    recorder.handleEvent(session, assistantStart());
    appendAssistant(manager, "答");
    return entryId;
  }

  function askedOf(manager: SessionManager): Array<number | undefined> {
    return historyFromEntries(manager.getBranch(), "s")
      .messages.filter((message) => message.role === "user")
      .map((message) => message.askedCardN);
  }

  function retractLastUser(manager: SessionManager): void {
    const branch = manager.getBranch();
    for (let index = branch.length - 1; index >= 0; index -= 1) {
      const entry = branch[index] as
        | { type?: unknown; message?: { role?: unknown }; parentId?: string | null }
        | undefined;
      if (entry?.type !== "message" || entry.message?.role !== "user") continue;
      const parentId = entry.parentId ?? null;
      if (parentId === null) manager.resetLeaf();
      else manager.branch(parentId);
      return;
    }
  }

  it("stores, reloads, retracts and stores again through the session file", async () => {
    const Manager = await sessionManagerClass();
    const cwd = join(root, "vault");
    const manager = Manager.create(cwd, join(root, "sessions"));
    const recorder = new AskedCardRecorder();
    ask(manager, recorder, "第一问", 1);
    const retractedId = ask(manager, recorder, "第二问", 3);
    expect(askedOf(manager)).toEqual([1, 3]);

    const file = manager.getSessionFile();
    if (!file) throw new Error("session file missing");
    const reopened = Manager.open(file);
    expect(askedOf(reopened)).toEqual([1, 3]);

    const context = reopened.buildSessionContext();
    expect(context.messages.map((message) => message.role)).toEqual([
      "user",
      "assistant",
      "user",
      "assistant",
    ]);
    expect(JSON.stringify(context.messages)).not.toContain("lesson-asked");
    expect(JSON.stringify(context.messages)).not.toContain(retractedId);

    retractLastUser(reopened);
    expect(askedOf(reopened)).toEqual([1]);
    ask(reopened, new AskedCardRecorder(), "撤回后重问", 2);
    expect(askedOf(reopened)).toEqual([1, 2]);

    const reopenedAgain = Manager.open(file);
    expect(askedOf(reopenedAgain)).toEqual([1, 2]);
  });

  it("keeps the askId of a card-less retry across reopening the session", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "plain-vault"), join(root, "plain-sessions"));
    const recorder = new AskedCardRecorder();
    const session: AskedCardSession = { sessionManager: manager };
    recorder.enqueue(undefined, "user-ask-1", true);
    const message = { role: "user", content: [{ type: "text", text: "旧问" }] };
    recorder.handleEvent(session, { type: "message_end", message } as unknown as AgentSessionEvent);
    const entryId = appendUser(manager, "旧问");
    recorder.handleEvent(session, assistantStart());
    appendAssistant(manager, "答");
    const file = manager.getSessionFile();
    if (!file) throw new Error("session file missing");
    const reopened = Manager.open(file);
    const messages = historyFromEntries(reopened.getBranch(), "s").messages;
    expect(messages).toHaveLength(2);
    expect(messages[0]?.id).not.toBe(entryId);
    expect(messages[0]?.askId).toBe("user-ask-1");
    expect(messages[0]?.askedCardN).toBeUndefined();
  });

  it("works the same for another course, another lesson number and an empty session", async () => {
    const Manager = await sessionManagerClass();
    const empty = Manager.create(join(root, "other-vault"), join(root, "empty-sessions"));
    expect(historyFromEntries(empty.getBranch(), "s").messages).toEqual([]);
    const entries = [
      {
        type: "message",
        id: "u1",
        message: { role: "user", content: "算法导论 第 7 讲" },
      },
      {
        type: "custom",
        customType: LESSON_ASKED_CUSTOM_TYPE,
        data: { entryId: "u1", cardN: 7 },
      },
    ];
    expect(historyFromEntries(entries, "s").messages[0]?.askedCardN).toBe(7);
    expect(historyFromEntries(entries, "s").messages[0]?.askId).toBe("u1");
  });
});
