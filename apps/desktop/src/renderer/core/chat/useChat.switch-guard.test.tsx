import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import type { AgentToHostMessage } from "@shared/protocol.js";
import { useChat, type ChatController } from "./useChat.js";
import * as client from "../client.js";

const MODEL = { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek V4" };

let captured: ChatController | null = null;

function Harness() {
  const controller = useChat();
  useEffect(() => {
    captured = controller;
  });
  return null;
}

/** A session snapshot carrying the given streaming flag; other fields don't matter here. */
function sessionState(streaming: boolean, queuedFollowUps = 0): AgentToHostMessage {
  return {
    type: "state",
    state: {
      cwd: "/tmp",
      model: null,
      sessionFile: null,
      sessionId: null,
      streaming,
      queuedFollowUps,
      thinkingLevel: null,
      thinkingLevels: [],
      role: { kind: "free" },
    },
  };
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
    controller: (): ChatController => {
      if (!captured) throw new Error("controller not captured");
      return captured;
    },
    emit: (event: AgentToHostMessage) => listener?.(event),
    sent,
  };
}

afterEach(() => {
  captured = null;
  vi.restoreAllMocks();
});

describe("useChat guardSwitch", () => {
  it("runs the switch at once when no answer is streaming", () => {
    const bridge = setUp();
    const run = vi.fn();
    act(() => bridge.controller().guardSwitch(run));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("runs the switch at once while 学根 is answering", () => {
    const bridge = setUp();
    act(() => bridge.emit(sessionState(true)));
    const run = vi.fn();
    act(() => bridge.controller().guardSwitch(run));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("does not stop the answer it is switching away from", () => {
    const bridge = setUp();
    act(() =>
      bridge.emit({
        type: "ready",
        state: {
          cwd: "/tmp",
          model: MODEL,
          sessionFile: null,
          sessionId: null,
          streaming: true,
          queuedFollowUps: 0,
          thinkingLevel: null,
          thinkingLevels: [],
          role: { kind: "free" },
        },
        models: { models: [MODEL] },
      }),
    );
    act(() => bridge.controller().send("排队那句"));
    act(() => bridge.controller().guardSwitch(() => undefined));
    expect(bridge.sent).not.toHaveBeenCalledWith({ type: "abort" });
    expect(bridge.sent).toHaveBeenCalledWith(expect.objectContaining({ type: "prompt" }));
  });
});
