/**
 * Session-scoped request handling.
 *
 * The turn module talks to a structural session (`TurnSession`) rather than the
 * real Pi `AgentSession`, so a stale request can be shown to touch nothing.
 */

import { describe, expect, it, vi } from "vitest";
import { emptyCanvasState, type CanvasState } from "../shared/lesson-canvas.js";
import type { AgentToHostMessage, ChatMessage } from "../shared/protocol.js";
import { AskedCardRecorder } from "./asked-card.js";
import { STALE_REQUEST_ERROR, withSessionId } from "./session-request.js";
import { runSessionRequest, type TurnDeps, type TurnSession } from "./turn.js";

interface Harness {
  deps: TurnDeps;
  posted: AgentToHostMessage[];
  appended: ChatMessage[];
  session: TurnSession & {
    prompt: ReturnType<typeof vi.fn>;
    compact: ReturnType<typeof vi.fn>;
    abort: ReturnType<typeof vi.fn>;
    clearQueue: ReturnType<typeof vi.fn>;
    navigateTree: ReturnType<typeof vi.fn>;
    sessionManager: {
      getBranch: ReturnType<typeof vi.fn>;
      appendCustomEntry: ReturnType<typeof vi.fn>;
    };
  };
  removed: ReturnType<typeof vi.fn>;
  nextId: ReturnType<typeof vi.fn>;
  asked: AskedCardRecorder;
  refreshed: () => number;
  tails: ChatMessage[][];
  emitted: () => number;
}

/** The ids the fake transcript cache hands back for the last `count` user messages. */
function queuedIds(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `queued-${index + 1}`);
}

function userEntry(id: string, text: string): unknown {
  return { type: "message", id, message: { role: "user", content: [{ type: "text", text }] } };
}

function assistantEntry(id: string, stopReason: string, text = "答"): unknown {
  return { type: "message", id, message: { role: "assistant", content: [{ type: "text", text }], stopReason } };
}

function harness(options: { sessionId?: string | null; isStreaming?: boolean } = {}): Harness {
  const sessionId = options.sessionId === undefined ? "S1" : options.sessionId;
  const sessionManager = {
    getBranch: vi.fn(() => [userEntry("entry-1", "原文")] as unknown[]),
    appendCustomEntry: vi.fn(),
  };
  const session = {
    sessionId: sessionId ?? "",
    isStreaming: options.isStreaming ?? false,
    prompt: vi.fn(async () => undefined),
    compact: vi.fn(async () => undefined),
    abort: vi.fn(async () => undefined),
    clearQueue: vi.fn(() => ({ steering: [] as string[], followUp: [] as string[] })),
    navigateTree: vi.fn(async () => ({ editorText: "原文", cancelled: false })),
    sessionManager,
  };
  const posted: AgentToHostMessage[] = [];
  const appended: ChatMessage[] = [];
  const removed = vi.fn((count: number) => queuedIds(count));
  const nextId = vi.fn((prefix: string) => `${prefix}-1`);
  const asked = new AskedCardRecorder();
  let refreshes = 0;
  const tails: ChatMessage[][] = [];
  let emissions = 0;
  const deps: TurnDeps = {
    session: sessionId === null ? null : session,
    // The host stamps every event with the session it belongs to; mirror that
    // here so the messages this test inspects are shaped like the real ones.
    post: (event) => posted.push(withSessionId(event, sessionId)),
    nextId,
    appendUserMessage: (message) => appended.push(message),
    removeLastUserMessages: removed,
    asked,
    refreshHistory: (tail = []) => {
      refreshes += 1;
      tails.push([...tail]);
    },
    emitState: () => {
      emissions += 1;
    },
  };
  return {
    deps,
    posted,
    appended,
    removed,
    nextId,
    asked,
    session,
    refreshed: () => refreshes,
    tails,
    emitted: () => emissions,
  };
}

/** Posted events of one type, for assertions that do not care about other chatter. */
function eventsOfType<T extends AgentToHostMessage["type"]>(
  posted: AgentToHostMessage[],
  type: T,
): Extract<AgentToHostMessage, { type: T }>[] {
  return posted.filter((message) => message.type === type) as Extract<
    AgentToHostMessage,
    { type: T }
  >[];
}

function canvasEntry(color: "2"): unknown {
  const state: CanvasState = { ...emptyCanvasState(), colors: { "card:1": color } };
  return { type: "custom", customType: "xuegen.lesson-canvas", data: { state } };
}

describe("runSessionRequest: stale session ids", () => {
  it("drops a prompt naming another session, without touching the active one", async () => {
    const h = harness();
    await runSessionRequest(h.deps, { type: "prompt", text: "你好", sessionId: "S2" });
    expect(h.session.prompt).not.toHaveBeenCalled();
    expect(h.appended).toEqual([]);
    expect(h.posted).toEqual([{ type: "error", error: STALE_REQUEST_ERROR, sessionId: "S1" }]);
  });

  it("drops a retry naming another session", async () => {
    const h = harness({ isStreaming: false });
    h.session.sessionManager.getBranch.mockReturnValue([
      userEntry("entry-1", "原文"),
      assistantEntry("a1", "error", ""),
    ]);
    await runSessionRequest(h.deps, { type: "prompt", text: "原文", sessionId: "S2", retryAskId: "user-1" });
    expect(h.session.navigateTree).not.toHaveBeenCalled();
    expect(h.session.prompt).not.toHaveBeenCalled();
    expect(h.posted).toEqual([{ type: "error", error: STALE_REQUEST_ERROR, sessionId: "S1" }]);
  });

  it("drops a compact naming another session", async () => {
    const h = harness();
    await runSessionRequest(h.deps, { type: "compact", sessionId: "S2" });
    expect(h.session.compact).not.toHaveBeenCalled();
    expect(h.posted).toHaveLength(1);
    expect(h.posted[0]).toMatchObject({ type: "error", error: STALE_REQUEST_ERROR });
  });

  it("drops an abort naming another session", async () => {
    const h = harness();
    await runSessionRequest(h.deps, { type: "abort", sessionId: "S2" });
    expect(h.session.abort).not.toHaveBeenCalled();
    expect(h.posted[0]).toMatchObject({ type: "error", error: STALE_REQUEST_ERROR });
  });

  it("drops a retract naming another session", async () => {
    const h = harness();
    await runSessionRequest(h.deps, { type: "retract", sessionId: "S2" });
    expect(h.session.navigateTree).not.toHaveBeenCalled();
    expect(h.posted[0]).toMatchObject({ type: "error", error: STALE_REQUEST_ERROR });
  });

  it("drops a request carrying an id when no session is active at all", async () => {
    const h = harness({ sessionId: null });
    await runSessionRequest(h.deps, { type: "prompt", text: "你好", sessionId: "S1" });
    expect(h.posted).toEqual([{ type: "error", error: STALE_REQUEST_ERROR, sessionId: null }]);
    expect(h.session.prompt).not.toHaveBeenCalled();
  });
});

describe("runSessionRequest: current or unaddressed requests", () => {
  it("runs a prompt that names the active session", async () => {
    const h = harness();
    await runSessionRequest(h.deps, { type: "prompt", text: "你好", sessionId: "S1" });
    expect(h.session.prompt).toHaveBeenCalledWith("你好");
    expect(h.session.prompt).toHaveBeenCalledTimes(1);
    expect(h.posted.some((message) => message.type === "error")).toBe(false);
  });

  it("runs a prompt that carries no session id", async () => {
    const h = harness();
    await runSessionRequest(h.deps, { type: "prompt", text: "你好" });
    expect(h.session.prompt).toHaveBeenCalledWith("你好");
  });

  it("runs compact and abort that carry no session id", async () => {
    const h = harness();
    await runSessionRequest(h.deps, { type: "compact" });
    await runSessionRequest(h.deps, { type: "abort" });
    expect(h.session.compact).toHaveBeenCalledTimes(1);
    expect(h.session.abort).toHaveBeenCalledTimes(1);
  });

  it("sends a follow-up prompt while the session is busy", async () => {
    const h = harness({ isStreaming: true });
    await runSessionRequest(h.deps, { type: "prompt", text: "接着讲", sessionId: "S1" });
    expect(h.session.prompt).toHaveBeenCalledWith(
      "接着讲",
      expect.objectContaining({ streamingBehavior: "followUp", preflightResult: expect.any(Function) }),
    );
  });

  it("ignores blank text instead of starting an empty turn", async () => {
    const h = harness();
    await runSessionRequest(h.deps, { type: "prompt", text: "   " });
    expect(h.session.prompt).not.toHaveBeenCalled();
    expect(h.posted).toEqual([]);
  });
});

describe("runSessionRequest: stopping clears the queue", () => {
  it("drops a queued follow-up from the conversation before aborting", async () => {
    const h = harness({ isStreaming: true });
    h.session.clearQueue.mockReturnValueOnce({ steering: [], followUp: ["B"] });
    await runSessionRequest(h.deps, { type: "abort", sessionId: "S1" });
    expect(h.session.clearQueue).toHaveBeenCalledTimes(1);
    expect(h.session.clearQueue.mock.invocationCallOrder[0]).toBeLessThan(
      h.session.abort.mock.invocationCallOrder[0] ?? 0,
    );
    expect(h.removed).toHaveBeenCalledWith(1);
    expect(eventsOfType(h.posted, "messages-removed")).toEqual([
      expect.objectContaining({ ids: ["queued-1"] }),
    ]);
    expect(h.session.abort).toHaveBeenCalledTimes(1);
  });

  it("leaves the transcript alone when nothing was queued", async () => {
    const h = harness();
    await runSessionRequest(h.deps, { type: "abort" });
    expect(h.removed).not.toHaveBeenCalled();
    expect(eventsOfType(h.posted, "messages-removed")).toEqual([]);
    expect(h.session.abort).toHaveBeenCalledTimes(1);
  });

  it("counts steering and follow-ups together", async () => {
    const h = harness({ isStreaming: true });
    h.session.clearQueue.mockReturnValueOnce({ steering: ["改主意"], followUp: ["B"] });
    await runSessionRequest(h.deps, { type: "abort" });
    expect(h.removed).toHaveBeenCalledWith(2);
    expect(eventsOfType(h.posted, "messages-removed")).toEqual([
      expect.objectContaining({ ids: ["queued-1", "queued-2"] }),
    ]);
  });
});

describe("runSessionRequest: retract returns the last question", () => {
  it("aborts the running answer, rewinds the tree, and reports the original text", async () => {
    const h = harness({ isStreaming: true });
    await runSessionRequest(h.deps, { type: "retract", sessionId: "S1" });
    expect(h.session.abort).toHaveBeenCalledTimes(1);
    expect(h.session.navigateTree).toHaveBeenCalledWith("entry-1");
    expect(h.refreshed()).toBe(1);
    expect(eventsOfType(h.posted, "retracted")).toEqual([
      expect.objectContaining({ text: "原文" }),
    ]);
  });

  it("does not abort when nothing is streaming", async () => {
    const h = harness();
    await runSessionRequest(h.deps, { type: "retract" });
    expect(h.session.abort).not.toHaveBeenCalled();
    expect(h.session.navigateTree).toHaveBeenCalledWith("entry-1");
    expect(eventsOfType(h.posted, "retracted")).toEqual([
      expect.objectContaining({ text: "原文" }),
    ]);
  });

  it("drops queued messages before retracting the sent question", async () => {
    const h = harness({ isStreaming: true });
    h.session.clearQueue.mockReturnValueOnce({ steering: [], followUp: ["B"] });
    await runSessionRequest(h.deps, { type: "retract" });
    expect(h.removed).toHaveBeenCalledWith(1);
    const kinds = h.posted.map((message) => message.type);
    expect(kinds.indexOf("messages-removed")).toBeLessThan(kinds.indexOf("retracted"));
    expect(h.session.navigateTree).toHaveBeenCalledWith("entry-1");
  });

  it("refuses to retract when there is no question to return", async () => {
    const h = harness();
    h.session.sessionManager.getBranch.mockReturnValueOnce([]);
    await runSessionRequest(h.deps, { type: "retract" });
    expect(h.session.navigateTree).not.toHaveBeenCalled();
    expect(h.posted.at(-1)).toMatchObject({ type: "error", error: "没有可以撤回的提问" });
  });

  it("reports a cancelled navigation instead of returning text", async () => {
    const h = harness();
    h.session.navigateTree.mockResolvedValueOnce({ editorText: "原文", cancelled: true });
    await runSessionRequest(h.deps, { type: "retract" });
    expect(h.posted.at(-1)).toMatchObject({ type: "error", error: "撤回没成功" });
    expect(eventsOfType(h.posted, "retracted")).toEqual([]);
    expect(h.refreshed()).toBe(0);
  });

  it("uses the original text when the navigation returns none", async () => {
    const h = harness();
    h.session.navigateTree.mockResolvedValueOnce({ cancelled: false });
    await runSessionRequest(h.deps, { type: "retract" });
    expect(eventsOfType(h.posted, "retracted")).toEqual([
      expect.objectContaining({ text: "原文" }),
    ]);
  });

  it("does not write a canvas entry when navigation is cancelled", async () => {
    const h = harness();
    h.session.sessionManager.getBranch
      .mockReturnValueOnce([canvasEntry("2"), userEntry("entry-1", "原文")])
      .mockReturnValue([]);
    h.session.navigateTree.mockResolvedValueOnce({ editorText: "原文", cancelled: true });
    await runSessionRequest(h.deps, { type: "retract" });
    expect(h.session.sessionManager.appendCustomEntry).not.toHaveBeenCalled();
  });

  it("keeps retracting and reports the text when restoring the canvas fails", async () => {
    const h = harness();
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.session.sessionManager.getBranch
      .mockReturnValueOnce([canvasEntry("2"), userEntry("entry-1", "原文")])
      .mockReturnValue([]);
    h.session.sessionManager.appendCustomEntry.mockImplementationOnce(() => {
      throw new Error("disk full");
    });
    await runSessionRequest(h.deps, { type: "retract" });
    expect(h.session.sessionManager.appendCustomEntry).toHaveBeenCalledWith("xuegen.lesson-canvas", {
      state: { ...emptyCanvasState(), colors: { "card:1": "2" } },
    });
    expect(h.refreshed()).toBe(1);
    expect(eventsOfType(h.posted, "retracted")).toEqual([
      expect.objectContaining({ text: "原文" }),
    ]);
    expect(eventsOfType(h.posted, "error")).toEqual([]);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe("runSessionRequest: retry rewinds before resending", () => {
  it("rewinds to before the last question, refreshes history, and reuses its id", async () => {
    const h = harness();
    h.session.sessionManager.getBranch.mockReturnValue([
      userEntry("entry-1", "原文"),
      assistantEntry("a1", "error", ""),
    ]);
    const enqueue = vi.spyOn(h.asked, "enqueue");
    await runSessionRequest(h.deps, { type: "prompt", text: "原文", retryAskId: "user-original" });
    expect(h.session.navigateTree).toHaveBeenCalledWith("entry-1");
    expect(h.refreshed()).toBe(1);
    expect(h.nextId).not.toHaveBeenCalled();
    expect(enqueue).toHaveBeenCalledWith(undefined, "user-original", true);
    expect(h.tails).toHaveLength(1);
    expect(h.tails[0]).toMatchObject([{ id: "user-original", role: "user", markdown: "原文" }]);
    expect(h.appended).toEqual([]);
    expect(eventsOfType(h.posted, "message-start")).toEqual([]);
    expect(h.session.prompt).toHaveBeenCalledWith("原文");
    expect(eventsOfType(h.posted, "retracted")).toEqual([]);
  });

  it("treats an aborted last answer as retryable", async () => {
    const h = harness();
    h.session.sessionManager.getBranch.mockReturnValue([
      userEntry("entry-1", "原文"),
      assistantEntry("a1", "aborted", "已停下"),
    ]);
    await runSessionRequest(h.deps, { type: "prompt", text: "原文", retryAskId: "user-original" });
    expect(h.session.navigateTree).toHaveBeenCalledWith("entry-1");
    expect(h.session.prompt).toHaveBeenCalledTimes(1);
  });

  it("does not rewind when the branch's last message is a normal answer", async () => {
    const h = harness();
    h.session.sessionManager.getBranch.mockReturnValue([
      userEntry("entry-1", "原文"),
      assistantEntry("a1", "stop", "答好了"),
    ]);
    await runSessionRequest(h.deps, { type: "prompt", text: "原文", retryAskId: "user-original" });
    expect(h.session.navigateTree).not.toHaveBeenCalled();
    expect(h.nextId).toHaveBeenCalled();
    expect(h.appended[0]?.id).toBe("user-1");
    expect(h.refreshed()).toBe(0);
  });

  it("ignores a retry while the session is streaming", async () => {
    const h = harness({ isStreaming: true });
    h.session.sessionManager.getBranch.mockReturnValue([
      userEntry("entry-1", "原文"),
      assistantEntry("a1", "error", ""),
    ]);
    await runSessionRequest(h.deps, { type: "prompt", text: "原文", retryAskId: "user-original" });
    expect(h.session.prompt).not.toHaveBeenCalled();
    expect(h.session.navigateTree).not.toHaveBeenCalled();
    expect(h.posted).toEqual([]);
  });

  it("runs a double-clicked retry only once", async () => {
    const h = harness();
    h.session.sessionManager.getBranch.mockReturnValue([
      userEntry("entry-1", "原文"),
      assistantEntry("a1", "error", ""),
    ]);
    let release: (() => void) | undefined;
    h.session.navigateTree.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ editorText: "原文", cancelled: false });
        }),
    );
    const first = runSessionRequest(h.deps, { type: "prompt", text: "原文", retryAskId: "user-original" });
    const second = runSessionRequest(h.deps, { type: "prompt", text: "原文", retryAskId: "user-original" });
    expect(release).toBeTypeOf("function");
    release?.();
    await Promise.all([first, second]);
    expect(h.session.navigateTree).toHaveBeenCalledTimes(1);
    expect(h.session.prompt).toHaveBeenCalledTimes(1);
  });

  it("reports 重试没成功 and sends nothing when the rewind is cancelled", async () => {
    const h = harness();
    h.session.sessionManager.getBranch.mockReturnValue([
      userEntry("entry-1", "原文"),
      assistantEntry("a1", "error", ""),
    ]);
    h.session.navigateTree.mockResolvedValueOnce({ editorText: "原文", cancelled: true });
    await runSessionRequest(h.deps, { type: "prompt", text: "原文", retryAskId: "user-original" });
    expect(h.posted.at(-1)).toMatchObject({ type: "error", error: "重试没成功" });
    expect(h.session.prompt).not.toHaveBeenCalled();
    expect(h.refreshed()).toBe(0);
  });

  it("hands the words back when prompting fails without writing to the branch", async () => {
    const h = harness();
    h.session.sessionManager.getBranch.mockReturnValue([
      userEntry("entry-1", "原文"),
      assistantEntry("a1", "error", ""),
    ]);
    h.session.prompt.mockRejectedValueOnce(new Error("模型不可用"));
    await runSessionRequest(h.deps, { type: "prompt", text: "原文", retryAskId: "user-original" });
    expect(h.refreshed()).toBe(2);
    expect(eventsOfType(h.posted, "retracted")).toEqual([
      expect.objectContaining({ text: "原文" }),
    ]);
    expect(h.posted.at(-1)).toMatchObject({ type: "error", error: "发送失败：模型不可用" });
  });

  it("does not hand the words back when the failed prompt already wrote the question", async () => {
    const h = harness();
    const branch = [userEntry("entry-1", "原文"), assistantEntry("a1", "error", "")];
    h.session.sessionManager.getBranch.mockReturnValue(branch);
    h.session.prompt.mockImplementationOnce(async () => {
      branch.push(userEntry("entry-2", "原文") as never);
      throw new Error("模型不可用");
    });
    await runSessionRequest(h.deps, { type: "prompt", text: "原文", retryAskId: "user-original" });
    expect(eventsOfType(h.posted, "retracted")).toEqual([]);
    expect(h.posted.at(-1)).toMatchObject({ type: "error", error: "发送失败：模型不可用" });
  });

  it("ignores a double-clicked retract while the first is still running", async () => {
    const h = harness();
    let release: (() => void) | undefined;
    h.session.navigateTree.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ editorText: "原文", cancelled: false });
        }),
    );
    const first = runSessionRequest(h.deps, { type: "retract" });
    const second = runSessionRequest(h.deps, { type: "retract" });
    expect(release).toBeTypeOf("function");
    release?.();
    await Promise.all([first, second]);
    expect(h.session.navigateTree).toHaveBeenCalledTimes(1);
    expect(eventsOfType(h.posted, "retracted")).toHaveLength(1);
  });

  it("still allows a retract while a retry is in progress", async () => {
    const h = harness();
    h.session.sessionManager.getBranch.mockReturnValue([
      userEntry("entry-1", "原文"),
      assistantEntry("a1", "error", ""),
    ]);
    let release: (() => void) | undefined;
    h.session.navigateTree
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve({ editorText: "原文", cancelled: false });
          }),
      )
      .mockResolvedValue({ editorText: "原文", cancelled: false });
    const retry = runSessionRequest(h.deps, { type: "prompt", text: "原文", retryAskId: "user-original" });
    await runSessionRequest(h.deps, { type: "retract" });
    expect(h.session.navigateTree).toHaveBeenCalledTimes(2);
    release?.();
    await retry;
  });
});

describe("runSessionRequest: asked card wiring", () => {
  it("posts and caches the user message with askedCardN, and omits it without cardN", async () => {
    const h = harness();
    await runSessionRequest(h.deps, { type: "prompt", text: "为什么？", cardN: 2 });
    const ended = eventsOfType(h.posted, "message-end")[0]?.message;
    expect(ended?.askedCardN).toBe(2);
    expect(h.appended[0]?.askedCardN).toBe(2);
    expect(h.appended[0]?.id).toBe("user-1");
    await runSessionRequest(h.deps, { type: "prompt", text: "再问" });
    expect(h.appended[1]).not.toHaveProperty("askedCardN");
  });

  it("queues the posted message id with the asked ticket", async () => {
    const h = harness({ isStreaming: true });
    h.session.prompt.mockImplementationOnce(async (_text, options) => {
      options?.preflightResult?.("queued");
    });
    await runSessionRequest(h.deps, { type: "prompt", text: "为什么？", cardN: 2 });
    expect(h.appended[0]?.id).toBe("user-1");
    expect(h.asked.queuedAsks()).toEqual([{ askId: "user-1", cardN: 2 }]);
  });

  it("drops the queued slot when a prompt fails", async () => {
    const h = harness();
    h.session.prompt.mockRejectedValueOnce(new Error("模型不可用"));
    await runSessionRequest(h.deps, { type: "prompt", text: "为什么？", cardN: 1 });
    expect(h.asked.queuedAsks()).toEqual([]);
  });

  it("removes the same number of queued slots from the tail when stopping clears the Pi queue", async () => {
    const h = harness({ isStreaming: true });
    h.asked.enqueue(1, "user-1");
    h.asked.enqueue(3, "user-2");
    h.asked.enqueue(2, "user-3");
    h.session.clearQueue.mockReturnValueOnce({ steering: [], followUp: ["B", "C"] });
    await runSessionRequest(h.deps, { type: "abort" });
    expect(h.asked.queuedAsks()).toEqual([{ askId: "user-1", cardN: 1 }]);
  });
});

describe("runSessionRequest: what the transcript sees", () => {
  it("posts the user's message before prompting, and refreshes state after", async () => {
    const h = harness();
    await runSessionRequest(h.deps, { type: "prompt", text: "你好" });
    expect(h.posted.map((message) => message.type)).toEqual(["message-start", "message-end"]);
    expect(h.appended).toHaveLength(1);
    expect(h.appended[0]).toMatchObject({ id: "user-1", role: "user", markdown: "你好" });
    expect(h.emitted()).toBe(1);
  });

  it("stamps every posted message with the session id", async () => {
    const h = harness();
    await runSessionRequest(h.deps, { type: "prompt", text: "你好" });
    await runSessionRequest(h.deps, { type: "compact" });
    for (const message of h.posted) expect(message.sessionId).toBe("S1");
  });

  it("reports a failed prompt as an error naming what failed, and keeps the session alive", async () => {
    const h = harness();
    h.session.prompt.mockRejectedValueOnce(new Error("模型不可用"));
    await runSessionRequest(h.deps, { type: "prompt", text: "你好" });
    expect(h.posted.at(-1)).toMatchObject({
      type: "error",
      error: "发送失败：模型不可用",
    });
  });

  it("reports failed compaction and failed aborts with their own labels", async () => {
    const h = harness();
    h.session.compact.mockRejectedValueOnce(new Error("压缩炸了"));
    h.session.abort.mockRejectedValueOnce(new Error("停止炸了"));
    await runSessionRequest(h.deps, { type: "compact" });
    await runSessionRequest(h.deps, { type: "abort" });
    const errors = h.posted.flatMap((message) => (message.type === "error" ? [message.error] : []));
    expect(errors[0]).toContain("压缩失败：压缩炸了");
    expect(errors[1]).toContain("停止失败：停止炸了");
  });

  it("posts nothing for compact or abort when no session exists", async () => {
    const h = harness({ sessionId: null });
    await runSessionRequest(h.deps, { type: "compact" });
    await runSessionRequest(h.deps, { type: "abort" });
    expect(h.posted).toEqual([]);
  });

  it("reports a prompt sent with no session as an error rather than throwing", async () => {
    const h = harness({ sessionId: null });
    await runSessionRequest(h.deps, { type: "prompt", text: "你好" });
    expect(h.posted).toEqual([{ type: "error", error: "发送失败：会话尚未就绪", sessionId: null }]);
  });
});
