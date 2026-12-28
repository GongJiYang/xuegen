import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import type { AgentToHostMessage, HostToAgentMessage, SessionRole } from "@shared/protocol.js";
import { useChat, type ChatController } from "./useChat.js";
import { withActionMarker } from "./action-marker.js";
import * as client from "../client.js";

const MODEL = { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek V4" };
const PREFACE = withActionMarker("开始今天的课", "open", { slug: "ctm", title: "CTM" });

let captured: ChatController | null = null;

function Harness() {
  const controller = useChat();
  useEffect(() => {
    captured = controller;
  });
  return null;
}

function state(sessionFile: string, sessionId: string, role: SessionRole = { kind: "course", slug: "ctm" }) {
  return {
    cwd: "/tmp",
    model: MODEL,
    sessionFile,
    sessionId,
    role,
    streaming: false,
    queuedFollowUps: 0,
    thinkingLevel: null,
    thinkingLevels: [],
  };
}

function ready(sessionFile: string, sessionId: string, role?: SessionRole): AgentToHostMessage {
  return { type: "ready", state: state(sessionFile, sessionId, role), models: { models: [MODEL] } };
}

function setUp() {
  const sent = vi.spyOn(client, "send").mockImplementation(() => undefined);
  let listener: ((event: AgentToHostMessage) => void) | null = null;
  vi.spyOn(client, "subscribe").mockImplementation((next) => {
    listener = next;
    return () => {
      listener = null;
    };
  });
  render(<Harness />);
  return {
    controller: () => {
      if (captured === null) throw new Error("controller not captured");
      return captured;
    },
    emit: (event: AgentToHostMessage) => listener?.(event),
    sent,
  };
}

function lastPrompt(sent: ReturnType<typeof vi.spyOn>): Extract<HostToAgentMessage, { type: "prompt" }> {
  const prompts = sent.mock.calls
    .map(([message]) => message as HostToAgentMessage)
    .filter((message): message is Extract<HostToAgentMessage, { type: "prompt" }> => message.type === "prompt");
  const last = prompts.at(-1);
  if (last === undefined) throw new Error("no prompt sent");
  return last;
}

afterEach(() => {
  captured = null;
  vi.restoreAllMocks();
});

describe("useChat across an agent restart", () => {
  it("keeps a staged preface when ready reports the same session file and sends with the new session id", () => {
    const bridge = setUp();
    act(() => {
      bridge.emit(ready("/sessions/course.jsonl", "S1"));
    });
    act(() => {
      bridge.controller().setPreface(PREFACE);
      bridge.controller().sendPreface();
    });
    expect(bridge.controller().preface).toBeNull();

    act(() => {
      bridge.controller().setPreface(PREFACE);
    });
    act(() => {
      bridge.emit({ type: "agent-status", status: "restarting" });
      bridge.emit(ready("/sessions/course.jsonl", "S2"));
    });
    expect(bridge.controller().preface).toBe(PREFACE);
    bridge.sent.mockClear();
    act(() => {
      bridge.controller().sendPreface();
    });
    expect(lastPrompt(bridge.sent)).toMatchObject({ sessionId: "S2", text: expect.stringContaining(PREFACE) });
  });

  it("drops a staged preface when ready reports another session file", () => {
    const bridge = setUp();
    act(() => {
      bridge.emit(ready("/sessions/course.jsonl", "S1"));
    });
    act(() => {
      bridge.controller().setPreface(PREFACE);
    });
    act(() => {
      bridge.emit({ type: "agent-status", status: "restarting" });
      bridge.emit(ready("/sessions/control.jsonl", "S2", { kind: "control" }));
    });
    expect(bridge.controller().preface).toBeNull();
    bridge.sent.mockClear();
    act(() => {
      bridge.controller().send("你好");
    });
    expect(lastPrompt(bridge.sent).text).not.toContain(PREFACE);
  });
});
