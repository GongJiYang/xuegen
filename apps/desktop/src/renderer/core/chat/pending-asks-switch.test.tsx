import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { AgentToHostMessage, ChatMessage, SessionStatePayload } from "@shared/protocol.js";
import * as client from "../client.js";
import { readPendingAsks } from "./pending-asks.js";
import { useChat } from "./useChat.js";

const ask: ChatMessage = {
  id: "a1",
  role: "assistant",
  markdown: "",
  streaming: false,
  toolCalls: [
    {
      toolCallId: "call-1",
      toolName: "ask_user",
      argsSummary: "",
      status: "success",
      ask: { question: "选哪个？", options: [{ label: "甲" }, { label: "乙" }] },
    },
  ],
};
const reply: ChatMessage = { id: "u1", role: "user", markdown: "我选：甲", streaming: false, toolCalls: [] };

function session(file: string | null, id: string): SessionStatePayload {
  return {
    cwd: "/w",
    model: null,
    sessionFile: file,
    sessionId: id,
    role: { kind: "free" },
    streaming: false,
    queuedFollowUps: 0,
    thinkingLevel: null,
    thinkingLevels: [],
  };
}

function setUp() {
  vi.spyOn(client, "send").mockImplementation(() => undefined);
  let listener: ((event: AgentToHostMessage) => void) | null = null;
  vi.spyOn(client, "subscribe").mockImplementation((next) => {
    listener = next;
    return () => {
      listener = null;
    };
  });
  const view = renderHook(() => useChat());
  const emit = (event: AgentToHostMessage): void => act(() => listener?.(event));
  const ready = (file: string | null, id: string): void =>
    emit({ type: "ready", state: session(file, id), models: { models: [] } });
  const history = (messages: ChatMessage[]): void => emit({ type: "history", messages });
  return { ...view, emit, ready, history };
}

describe("待答标记跨对话和重新加载", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  const pending = { "a.json": "选哪个？" };

  it("重新加载时对话还没读回来，标记一直留着", () => {
    window.localStorage.setItem("xuegen.pendingAsks", JSON.stringify(pending));
    const chat = setUp();
    chat.ready("a.json", "A");
    expect(readPendingAsks()).toEqual(pending);
    chat.history([ask]);
    expect(readPendingAsks()).toEqual(pending);
  });

  it.each(["openSession", "newSession", "continueSession"] as const)("没答就 %s 去别的对话，标记留着，也不记到别的对话上", (how) => {
    const chat = setUp();
    chat.ready("a.json", "A");
    chat.history([ask]);
    act(() => {
      if (how === "openSession") void chat.result.current.openSession("b.json", { kind: "free" });
      else chat.result.current[how]();
    });
    expect(readPendingAsks()).toEqual(pending);
    chat.emit({ type: "state", state: session("a.json", "A") });
    expect(readPendingAsks()).toEqual(pending);
    chat.ready("b.json", "B");
    chat.history([]);
    expect(readPendingAsks()).toEqual(pending);
  });

  it("后台自己换了对话，旧消息不算到新对话上", () => {
    const chat = setUp();
    chat.ready("a.json", "A");
    chat.history([ask]);
    chat.ready("b.json", "B");
    expect(readPendingAsks()).toEqual(pending);
  });

  it("真的答了才清，读回来已经答过的也清", () => {
    const chat = setUp();
    chat.ready("a.json", "A");
    chat.history([ask]);
    chat.emit({ type: "message-start", message: reply });
    expect(readPendingAsks()).toEqual({});
    window.localStorage.setItem("xuegen.pendingAsks", JSON.stringify(pending));
    chat.history([ask, reply]);
    expect(readPendingAsks()).toEqual({});
  });
});
