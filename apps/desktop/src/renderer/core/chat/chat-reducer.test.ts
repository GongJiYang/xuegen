import { describe, expect, it } from "vitest";
import { chatReducer, initialChatState, isThinking, type ChatState } from "./chat-reducer.js";
import type { AgentToHostMessage, ChatMessage } from "@shared/protocol.js";
import { troubleFor } from "./state-trouble.js";
import { troubleStrings } from "./trouble-strings.js";

function reduce(state: ChatState, event: AgentToHostMessage): ChatState {
  return chatReducer(state, { kind: "agent-event", event });
}

const MODEL = { provider: "anthropic", id: "claude", name: "Claude" };
const READY: ChatState = { ...initialChatState, agentStatus: "ready", models: [MODEL] };

function sessionState(model: typeof MODEL | null = MODEL) {
  return {
    cwd: "/x",
    model,
    sessionFile: null,
    sessionId: null,
    streaming: false,
    queuedFollowUps: 0,
    thinkingLevel: null,
    thinkingLevels: [],
    role: { kind: "free" as const },
  };
}

const userMessage: ChatMessage = {
  id: "user-1",
  role: "user",
  markdown: "hi",
  streaming: false,
  toolCalls: [],
};

const assistantMessage: ChatMessage = {
  id: "assistant-1",
  role: "assistant",
  markdown: "",
  streaming: true,
  toolCalls: [],
};

describe("chatReducer agent events", () => {
  it("applies ready: session, models, and ready flag", () => {
    const state = reduce(initialChatState, {
      type: "ready",
      state: {
        cwd: "/x",
        model: null,
        sessionFile: null,
        sessionId: null,
        streaming: false,
        queuedFollowUps: 0,
        thinkingLevel: null,
        thinkingLevels: [],
        role: { kind: "free" },
      },
      models: { models: [{ provider: "anthropic", id: "claude", name: "Claude" }] },
    });
    expect(state.ready).toBe(true);
    expect(state.agentStatus).toBe("ready");
    expect(state.session?.cwd).toBe("/x");
    expect(state.models).toHaveLength(1);
    expect(state.modelsReason).toBeNull();
  });

  it("keeps the session id a snapshot names, so the next request can name it", () => {
    const state = reduce(initialChatState, {
      type: "state",
      state: {
        cwd: "/x",
        model: null,
        sessionFile: "/home/sessions/b.jsonl",
        sessionId: "B",
        streaming: false,
        queuedFollowUps: 0,
        thinkingLevel: null,
        thinkingLevels: [],
        role: { kind: "free" },
      },
    });
    expect(state.session?.sessionId).toBe("B");
    expect(state.session?.sessionFile).toBe("/home/sessions/b.jsonl");
  });

  it("records a model-list reason", () => {
    const state = reduce(initialChatState, {
      type: "models",
      models: { models: [], reason: "还没有能用的模型。" },
    });
    expect(state.modelsReason).toBe("还没有能用的模型。");
  });

  it("replaces the transcript on history", () => {
    const withOne = reduce(initialChatState, { type: "message-end", message: userMessage });
    const replaced = reduce(withOne, { type: "history", messages: [assistantMessage] });
    expect(replaced.messages).toHaveLength(1);
    expect(replaced.messages[0]?.id).toBe("assistant-1");
  });

  it("appends streaming text deltas to the matching message", () => {
    const started = reduce(initialChatState, { type: "message-start", message: assistantMessage });
    const updated = reduce(started, { type: "message-delta", messageId: "assistant-1", text: "He" });
    const more = reduce(updated, { type: "message-delta", messageId: "assistant-1", text: "llo" });
    expect(more.messages[0]?.markdown).toBe("Hello");
    expect(more.messages[0]?.streaming).toBe(true);
  });

  it("ignores a delta for an unknown message id", () => {
    const state = reduce(initialChatState, { type: "message-delta", messageId: "nope", text: "x" });
    expect(state.messages).toHaveLength(0);
  });

  it("finalizes a message on message-end", () => {
    const started = reduce(initialChatState, { type: "message-start", message: assistantMessage });
    const ended = reduce(started, {
      type: "message-end",
      message: { ...assistantMessage, markdown: "done", streaming: true },
    });
    expect(ended.messages[0]?.streaming).toBe(false);
    expect(ended.messages[0]?.markdown).toBe("done");
  });

  it("adds then updates a tool call in place", () => {
    const started = reduce(initialChatState, { type: "message-start", message: assistantMessage });
    const running = reduce(started, {
      type: "tool-call",
      messageId: "assistant-1",
      call: { toolCallId: "c1", toolName: "bash", argsSummary: "ls", status: "running" },
    });
    expect(running.messages[0]?.toolCalls).toHaveLength(1);
    const done = reduce(running, {
      type: "tool-call",
      messageId: "assistant-1",
      call: {
        toolCallId: "c1",
        toolName: "bash",
        argsSummary: "ls",
        status: "success",
        resultText: "ok",
      },
    });
    expect(done.messages[0]?.toolCalls).toHaveLength(1);
    expect(done.messages[0]?.toolCalls[0]?.status).toBe("success");
  });

  it("tracks agent status", () => {
    const restarting = reduce(initialChatState, { type: "agent-status", status: "restarting" });
    expect(restarting.agentStatus).toBe("restarting");
  });

  it("records fatal separately from errors and clears it on ready", () => {
    const first = reduce(READY, { type: "error", error: "boom" });
    const second = reduce(first, { type: "fatal", error: "crash" });
    expect(second.errors).toEqual(["boom"]);
    expect(second.fatal).toEqual({ error: "crash", gaveUp: false });
    const ready = reduce(second, { type: "ready", state: sessionState(), models: { models: [MODEL] } });
    expect(ready.fatal).toBeNull();
    expect(ready.agentStatus).toBe("ready");
  });

  it("fatal(gaveUp) shows repeated exits, starting clears it, ready removes the notice", () => {
    const fatal = reduce(READY, {
      type: "fatal",
      error: "agent 进程反复退出，已停止自动重启。",
      gaveUp: true,
    });
    expect(fatal.fatal).toEqual({ error: "agent 进程反复退出，已停止自动重启。", gaveUp: true });
    expect(troubleFor(fatal)?.text).toBe(troubleStrings.stoppedRepeated);
    const starting = reduce(fatal, { type: "agent-status", status: "starting" });
    expect(starting.fatal).toBeNull();
    expect(troubleFor(starting)).toMatchObject({ tone: "info", text: troubleStrings.starting, busy: true });
    const ready = reduce(starting, {
      type: "ready",
      state: sessionState(),
      models: { models: [MODEL] },
    });
    expect(ready.fatal).toBeNull();
    expect(troubleFor(ready)).toBeNull();
  });

  it("crashed 后自动重启途中收到 starting 仍显示重启中，直到 ready", () => {
    const crashed = reduce(READY, { type: "agent-status", status: "crashed" });
    const restarting = reduce(crashed, { type: "agent-status", status: "restarting" });
    const starting = reduce(restarting, { type: "agent-status", status: "starting" });
    expect(starting.agentStatus).toBe("restarting");
    expect(troubleFor(starting)).toMatchObject({ tone: "info", text: troubleStrings.restarting, busy: true });
    const ready = reduce(starting, { type: "ready", state: sessionState(), models: { models: [MODEL] } });
    expect(ready.agentStatus).toBe("ready");
    expect(troubleFor(ready)).toBeNull();
  });

  it("重启途中收到 fatal 显示停了，重启中下一次 crashed 仍算重启中", () => {
    const restarting = reduce(READY, { type: "agent-status", status: "restarting" });
    const starting = reduce(restarting, { type: "agent-status", status: "starting" });
    const fatal = reduce(starting, { type: "fatal", error: "boom", gaveUp: false });
    expect(troubleFor(fatal)?.text).toBe(troubleStrings.stopped);
    const crashed = reduce(restarting, { type: "agent-status", status: "crashed" });
    expect(troubleFor(crashed)?.text).toBe(troubleStrings.restarting);
  });

  it("刚打开和点重新启动后的 starting 都显示正在启动会话", () => {
    const first = reduce(initialChatState, { type: "agent-status", status: "starting" });
    expect(troubleFor(first)).toMatchObject({ tone: "info", text: troubleStrings.starting, busy: true });
    const restarted = reduce(READY, { type: "fatal", error: "boom", gaveUp: true });
    const starting = reduce(restarted, { type: "agent-status", status: "starting" });
    expect(troubleFor(starting)).toMatchObject({ tone: "info", text: troubleStrings.starting, busy: true });
  });

  it("a fatal without gaveUp after starting shows stopped with a restart button", () => {
    const starting = reduce(READY, { type: "agent-status", status: "starting" });
    const failed = reduce(starting, { type: "fatal", error: "未找到 agent 进程入口：/x" });
    expect(failed.fatal).toEqual({ error: "未找到 agent 进程入口：/x", gaveUp: false });
    expect(troubleFor(failed)).toMatchObject({
      tone: "error",
      text: troubleStrings.stopped,
      buttons: [{ kind: "restart", label: troubleStrings.restart, primary: true }],
    });
  });

  it("drops errors that arrive while the model list is empty", () => {
    const empty = reduce(initialChatState, { type: "models", models: { models: [], reason: "还没有能用的模型。" } });
    const errored = reduce(empty, { type: "error", error: "401 invalid x-api-key" });
    expect(errored.errors).toEqual([]);
  });

  it("shows a repeated error once, keeping the latest", () => {
    const limit = (id: string): string =>
      `429: {"message":"您已达到请求数限制：1分钟内最多请求1000次 (request id: ${id})"}`;
    const three = [limit("a"), limit("b"), limit("c")].reduce(
      (state, error) => reduce(state, { type: "error", error }),
      READY,
    );
    expect(three.errors).toEqual([limit("c")]);
    const mixed = reduce(reduce(three, { type: "error", error: "boom" }), { type: "error", error: "boom" });
    expect(mixed.errors).toEqual([limit("c"), "boom"]);
  });

  it("does not mutate the previous state", () => {
    const started = reduce(initialChatState, { type: "message-start", message: assistantMessage });
    reduce(started, { type: "message-delta", messageId: "assistant-1", text: "x" });
    expect(started.messages[0]?.markdown).toBe("");
  });
});

describe("chatReducer: stopped queued messages", () => {
  const u1: ChatMessage = { ...userMessage, id: "u1", markdown: "甲" };
  const a1: ChatMessage = { ...assistantMessage, id: "a1", markdown: "答甲", streaming: false };
  const u2: ChatMessage = { ...userMessage, id: "u2", markdown: "乙" };

  it("removes the messages a stop cleared out of the queue", () => {
    const state: ChatState = { ...initialChatState, messages: [u1, a1, u2], ready: true };
    const next = reduce(state, { type: "messages-removed", ids: ["u2"] });
    expect(next.messages.map((message) => message.id)).toEqual(["u1", "a1"]);
    expect(next.ready).toBe(true);
    expect(next.session).toBe(state.session);
    expect(next.errors).toBe(state.errors);
  });

  it("ignores ids that are not in the transcript", () => {
    const state: ChatState = { ...initialChatState, messages: [u1, a1] };
    const next = reduce(state, { type: "messages-removed", ids: ["nope"] });
    expect(next.messages.map((message) => message.id)).toEqual(["u1", "a1"]);
  });
});

describe("chatReducer local actions", () => {
  it("dismisses the error currently shown", () => {
    const withErrors = reduce(reduce(READY, { type: "error", error: "a" }), {
      type: "error",
      error: "b",
    });
    const dismissed = chatReducer(withErrors, { kind: "dismiss-notice" });
    expect(dismissed.errors).toEqual(["a"]);
  });

  it("dismisses a swapped notice and ignores later snapshots carrying it", () => {
    const swapped = reduce(initialChatState, {
      type: "ready",
      state: sessionState(),
      models: { models: [MODEL], swapped: true },
    });
    expect(swapped.swapped).toBe(true);
    const kept = reduce(swapped, { type: "models", models: { models: [MODEL] } });
    expect(kept.swapped).toBe(true);
    const dismissed = chatReducer(swapped, { kind: "dismiss-notice" });
    expect(dismissed.swapped).toBe(false);
    const again = reduce(dismissed, {
      type: "ready",
      state: sessionState(),
      models: { models: [MODEL], swapped: true },
    });
    expect(again.swapped).toBe(false);
  });

  it("collapses the swapped notice when the current model changes", () => {
    const swapped = reduce(initialChatState, {
      type: "ready",
      state: sessionState(),
      models: { models: [MODEL], swapped: true },
    });
    const changed = reduce(swapped, {
      type: "state",
      state: sessionState({ provider: "deepseek", id: "deepseek-chat", name: "DeepSeek" }),
    });
    expect(changed.swapped).toBe(false);
    const again = reduce(changed, {
      type: "ready",
      state: sessionState({ provider: "deepseek", id: "deepseek-chat", name: "DeepSeek" }),
      models: { models: [MODEL], swapped: true },
    });
    expect(again.swapped).toBe(false);
  });

  it("clears messages", () => {
    const withMessage = reduce(initialChatState, { type: "message-end", message: userMessage });
    const cleared = chatReducer(withMessage, { kind: "clear-messages" });
    expect(cleared.messages).toHaveLength(0);
  });
});

describe("isThinking", () => {
  it("is true only for a streaming, still-empty assistant block", () => {
    expect(isThinking([assistantMessage])).toBe(true);
    expect(isThinking([{ ...assistantMessage, markdown: "hi" }])).toBe(false);
    expect(isThinking([{ ...assistantMessage, streaming: false }])).toBe(false);
    expect(isThinking([userMessage])).toBe(false);
    expect(isThinking([userMessage, assistantMessage])).toBe(true);
    expect(isThinking([])).toBe(false);
  });
});

describe("chatReducer context usage and compaction", () => {
  it("drops the previous session's usage when a transcript is replayed", () => {
    const withUsage = reduce(initialChatState, {
      type: "context-usage",
      tokens: 10,
      contextWindow: 100,
      percent: 10,
    });
    expect(withUsage.contextUsage?.percent).toBe(10);
    const replayed = reduce(withUsage, { type: "history", messages: [], notes: [] });
    expect(replayed.contextUsage).toBeNull();
  });

  it("adds a compaction note at the end of the transcript when one finishes", () => {
    const started = reduce(initialChatState, { type: "compaction", phase: "start", reason: "threshold" });
    expect(started.compaction?.phase).toBe("start");
    const ended = reduce(started, { type: "compaction", phase: "end", reason: "threshold", aborted: false });
    expect(ended.compaction).toBeNull();
    expect(ended.systemNotes).toEqual([{ beforeIndex: 0, kind: "compaction" }]);
  });
});

describe("chatReducer automatic retry updates", () => {
  const failed: ChatMessage = {
    id: "assistant-1",
    role: "assistant",
    markdown: "",
    streaming: false,
    toolCalls: [],
    errorMessage: "terminated",
  };

  it("replaces the message when its retry marker arrives", () => {
    const ended = reduce(initialChatState, { type: "message-end", message: failed });
    const retrying = reduce(ended, {
      type: "message-end",
      message: { ...failed, retry: { attempt: 1, maxAttempts: 3 } },
    });
    const recovered = reduce(retrying, { type: "message-end", message: { ...failed, retry: "recovered" } });

    expect(retrying.messages).toHaveLength(1);
    expect(retrying.messages[0]?.retry).toEqual({ attempt: 1, maxAttempts: 3 });
    expect(recovered.messages[0]?.retry).toBe("recovered");
  });

  it("drops a malformed retry marker instead of showing it", () => {
    const state = reduce(initialChatState, {
      type: "message-end",
      message: { ...failed, retry: { attempt: "x" } as never },
    });

    expect(state.messages[0]?.retry).toBeUndefined();
    expect(state.messages[0]?.errorMessage).toBe("terminated");
  });

  it("removes a superseded failure instead of showing it", () => {
    const other: ChatMessage = { ...failed, id: "assistant-0" };
    delete other.errorMessage;
    const started = reduce(READY, { type: "message-start", message: other });
    const streaming = reduce(started, {
      type: "message-start",
      message: { ...failed, streaming: true },
    });
    const errored = reduce(streaming, { type: "error", error: "terminated" });
    const dropped = reduce(errored, {
      type: "message-end",
      message: { ...failed, retry: "superseded" },
    });

    // Only the earlier message is left, and the failure banner is gone too.
    expect(dropped.messages.map((message) => message.id)).toEqual(["assistant-0"]);
    expect(dropped.errors).toEqual([]);
  });
});

describe("chatReducer retry clears the error banner", () => {
  const failed: ChatMessage = {
    id: "assistant-1",
    role: "assistant",
    markdown: "",
    streaming: false,
    toolCalls: [],
    errorMessage: "terminated",
  };

  it("drops the banner while the connection is being retried", () => {
    const errored = reduce(READY, { type: "error", error: "terminated" });
    const retrying = reduce(errored, {
      type: "message-end",
      message: { ...failed, retry: { attempt: 1, maxAttempts: 3 } },
    });

    expect(retrying.errors).toEqual([]);
    expect(retrying.messages[0]?.retry).toEqual({ attempt: 1, maxAttempts: 3 });
  });

  it("shows a given-up failure on the answer only, not in the banner", () => {
    const errored = reduce(READY, { type: "error", error: "terminated" });
    const retrying = reduce(errored, {
      type: "message-end",
      message: { ...failed, retry: { attempt: 1, maxAttempts: 2 } },
    });
    const givenUp = reduce(retrying, { type: "message-end", message: failed });

    expect(givenUp.errors).toEqual([]);
    expect(givenUp.messages[0]?.errorMessage).toBe("terminated");
    expect(givenUp.messages[0]?.retry).toBeUndefined();
  });
});

describe("chatReducer shows an answer's error once", () => {
  const errorMessage = "401 invalid_api_key";

  it("drops the banner when the answer ends with the same error", () => {
    const errored = reduce(READY, { type: "error", error: errorMessage });
    const ended = reduce(errored, {
      type: "message-end",
      message: { ...assistantMessage, streaming: false, errorMessage },
    });

    expect(ended.errors).toEqual([]);
  });

  it("does not raise a banner for an error the last answer already shows", () => {
    const ended = reduce(READY, {
      type: "message-end",
      message: { ...assistantMessage, streaming: false, errorMessage },
    });
    const errored = reduce(ended, { type: "error", error: errorMessage });

    expect(errored.errors).toEqual([]);
  });

  it("keeps the banner for an error no answer shows", () => {
    const noAnswer = reduce(READY, { type: "error", error: "boom" });
    expect(noAnswer.errors).toEqual(["boom"]);

    const answered = reduce(READY, {
      type: "message-end",
      message: { ...assistantMessage, streaming: false, markdown: "好的" },
    });
    const later = reduce(answered, { type: "error", error: "boom" });

    expect(later.errors).toEqual(["boom"]);
  });

  it("keeps the banner for a different error than the answer's", () => {
    const ended = reduce(READY, {
      type: "message-end",
      message: { ...assistantMessage, streaming: false, errorMessage: "terminated" },
    });
    const errored = reduce(ended, { type: "error", error: "402 insufficient balance" });

    expect(errored.errors).toEqual(["402 insufficient balance"]);
  });

  it("ignores the busy-session list until the sidebar reads it", () => {
    const state = reduce(initialChatState, {
      type: "busy-sessions",
      sessionFiles: ["/sessions/a.jsonl"],
    });

    expect(state).toBe(initialChatState);
  });

  it("fatal is kept in its own field, not in errors", () => {
    const ended = reduce(READY, {
      type: "message-end",
      message: { ...assistantMessage, streaming: false, errorMessage: "boom" },
    });
    const fatal = reduce(ended, { type: "fatal", error: "boom" });

    expect(fatal.errors).toEqual([]);
    expect(fatal.fatal).toEqual({ error: "boom", gaveUp: false });
  });
});

describe("chatReducer lesson ask replies (#555 2b/7)", () => {
  it("ignores a kind ask lesson-call-reply without changing state or throwing", () => {
    const state = reduce(initialChatState, { type: "message-end", message: userMessage });
    const next = reduce(state, {
      type: "lesson-call-reply",
      requestId: "r1",
      toolCallId: "call_1",
      ok: true,
      kind: "ask",
      note: {
        paragraph: 1,
        question: "为什么？",
        answer: "因为这样。",
        at: "2026-12-16T10:00:00.000Z",
      },
    });
    expect(next).toBe(state);
    expect(next.messages).toHaveLength(1);
  });
});
