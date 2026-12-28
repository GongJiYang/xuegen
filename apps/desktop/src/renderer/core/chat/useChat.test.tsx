/**
 * Skin switching must not reset the conversation.
 *
 * The chat controller lives above the skins, so changing the active skin only
 * swaps the presentation. This test drives the controller with a synthetic agent
 * event, changes the "skin" prop, and asserts the message survives.
 */

import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { AgentToHostMessage, HostToAgentMessage } from "@shared/protocol.js";
import { useChat } from "./useChat.js";
import { strings } from "../strings.js";
import {
  clearAskedCardN,
  publishAskedCardN,
  readAskedCardN,
} from "../lesson-article/asked-card.js";
import { articleStrings } from "../lesson-article/strings.js";
import { withActionMarker, withPreface } from "./action-marker.js";
import { composeOutgoing } from "./compose-outgoing.js";
import * as client from "../client.js";

/** Capture the subscriber so the test can push agent events. */
function stubBridge(): { emit: (event: AgentToHostMessage) => void } {
  let listener: ((event: AgentToHostMessage) => void) | null = null;
  vi.spyOn(client, "send").mockImplementation(() => undefined);
  vi.spyOn(client, "subscribe").mockImplementation((next) => {
    listener = next;
    return () => {
      listener = null;
    };
  });
  return {
    emit: (event) => listener?.(event),
  };
}

function Harness({ skin }: { skin: string }) {
  const controller = useChat();
  return (
    <div data-skin-id={skin}>
      <span data-testid="count">{controller.messages.length}</span>
      <span data-testid="first">{controller.messages[0]?.markdown ?? ""}</span>
    </div>
  );
}

describe("useChat state across skin switches", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps the transcript when the skin changes", () => {
    const bridge = stubBridge();
    const { rerender } = render(<Harness skin="bare" />);

    act(() => {
      bridge.emit({
        type: "message-start",
        message: { id: "u1", role: "user", markdown: "hello", streaming: false, toolCalls: [] },
      });
    });
    expect(screen.getByTestId("count").textContent).toBe("1");

    rerender(<Harness skin="chicago" />);
    expect(screen.getByTestId("count").textContent).toBe("1");
    expect(screen.getByTestId("first").textContent).toBe("hello");
  });
});

/** A harness that exposes the controller so a test can call send/sendCommand. */
let captured: ReturnType<typeof useChat> | null = null;
function ActionsHarness() {
  const controller = useChat();
  useEffect(() => {
    captured = controller;
  });
  return null;
}

function readyEvent(): AgentToHostMessage {
  const model = { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek V4" };
  return {
    type: "ready",
    state: {
      cwd: "/tmp",
      model,
      sessionFile: null,
      sessionId: null,
      streaming: false,
      queuedFollowUps: 0,
      thinkingLevel: null,
      thinkingLevels: [],
      role: { kind: "free" },
    },
    models: { models: [model] },
  };
}

function renderReady(): void {
  let listener: ((event: AgentToHostMessage) => void) | null = null;
  vi.spyOn(client, "subscribe").mockImplementation((next) => {
    listener = next;
    return () => {
      listener = null;
    };
  });
  render(<ActionsHarness />);
  act(() => {
    listener?.(readyEvent());
  });
}

describe("useChat sends the user's words", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends an ordinary message exactly as typed, with no style prefix", () => {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    renderReady();
    act(() => {
      captured?.send("继续");
    });
    expect(send).toHaveBeenCalledWith({ type: "prompt", text: "继续" });
  });

  it("sends a command prompt with no style prefix", () => {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    renderReady();
    act(() => {
      captured?.sendCommand("把这次学到的内容起草成卡片");
    });
    expect(send).toHaveBeenCalledWith({ type: "prompt", text: "把这次学到的内容起草成卡片" });
  });

  it("prepends the refresh note until it is cleared", () => {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    renderReady();
    act(() => {
      captured?.setRefreshNote("[N]");
      captured?.send("hi");
    });
    expect(send).toHaveBeenCalledWith({ type: "prompt", text: expect.stringContaining("[N] hi") });

    act(() => {
      captured?.setRefreshNote(null);
      captured?.send("hi");
    });
    expect(send).toHaveBeenLastCalledWith({ type: "prompt", text: expect.not.stringContaining("[N]") });
  });

  it("a once note rides only the next prompt, instead of the refresh note, and survives the refresh note being reset", () => {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    renderReady();
    act(() => {
      captured?.setOnceNote("[撤销]");
      captured?.setRefreshNote(null);
      captured?.setRefreshNote("[N]");
      captured?.send("D5 在哪天");
    });
    expect(send).toHaveBeenLastCalledWith({ type: "prompt", text: expect.stringContaining("[撤销] D5 在哪天") });
    expect(send).toHaveBeenLastCalledWith({ type: "prompt", text: expect.not.stringContaining("[N]") });
    act(() => {
      captured?.send("再问");
    });
    expect(send).toHaveBeenLastCalledWith({ type: "prompt", text: expect.stringContaining("[N] 再问") });
  });

  it("drops a once note when the user switches to another session", () => {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    renderReady();
    act(() => {
      captured?.setOnceNote("[撤销]");
    });
    act(() => {
      void captured?.openSession("/home/sessions/domain.jsonl", { kind: "domain", subject: "paradigm" });
    });
    act(() => {
      captured?.sendCommand("hi");
    });
    expect(send).toHaveBeenLastCalledWith({ type: "prompt", text: "hi" });
  });

  it("drops a once note on a fresh or a continued session", () => {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    renderReady();
    act(() => {
      captured?.setOnceNote("[撤销]");
      captured?.newSession();
      captured?.sendCommand("hi");
    });
    expect(send).toHaveBeenLastCalledWith({ type: "prompt", text: "hi" });
    act(() => {
      captured?.setOnceNote("[撤销]");
      captured?.continueSession();
      captured?.sendCommand("hi");
    });
    expect(send).toHaveBeenLastCalledWith({ type: "prompt", text: "hi" });
  });
});

describe("useChat openSession", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Subscribe a listener and capture the `open-session` requestId. */
  function setUp(): {
    emit(event: AgentToHostMessage): void;
    requestId(): string;
    openMessages(): Array<Extract<HostToAgentMessage, { type: "open-session" }>>;
  } {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    let listener: ((event: AgentToHostMessage) => void) | null = null;
    vi.spyOn(client, "subscribe").mockImplementation((next) => {
      listener = next;
      return () => {
        listener = null;
      };
    });
    return {
      emit: (event) => listener?.(event),
      requestId: () => {
        const call = send.mock.calls.find(([message]) => message.type === "open-session");
        if (!call || call[0].type !== "open-session") throw new Error("no open-session sent");
        return call[0].requestId;
      },
      openMessages: () =>
        send.mock.calls
          .flatMap(([message]) => (message.type === "open-session" ? [message] : [])),
    };
  }

  it("resolves only for the matching requestId", async () => {
    const bridge = setUp();
    render(<ActionsHarness />);
    const controller = captured;
    if (!controller) throw new Error("controller not captured");

    let promise: Promise<string | null> = Promise.resolve(null);
    act(() => {
      promise = controller.openSession("/home/sessions/course.jsonl", { kind: "course", slug: "ctm" });
    });

    let resolved: string | null | undefined;
    void promise.then((value) => {
      resolved = value;
    });

    act(() => {
      bridge.emit({ type: "session-opened", requestId: "other-request", sessionFile: "/elsewhere.jsonl" });
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(resolved).toBeUndefined();

    act(() => {
      bridge.emit({
        type: "session-opened",
        requestId: bridge.requestId(),
        sessionFile: "/home/sessions/course.jsonl",
      });
    });
    await expect(promise).resolves.toBe("/home/sessions/course.jsonl");
  });

  it("sends the role with the open-session request, so the agent can pick the permission set", () => {
    const bridge = setUp();
    render(<ActionsHarness />);
    const controller = captured;
    if (!controller) throw new Error("controller not captured");

    act(() => {
      void controller.openSession(null, { kind: "course", slug: "discrete-math-epp" });
    });
    expect(bridge.openMessages()).toHaveLength(1);
    expect(bridge.openMessages()[0]?.role).toEqual({ kind: "course", slug: "discrete-math-epp" });
    expect(bridge.openMessages()[0]?.sessionFile).toBeNull();
  });
});

describe("useChat stop hands back only queued messages", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A controller harness plus a way to push agent events at it. */
  function setUp(): {
    controller(): ReturnType<typeof useChat>;
    emit(event: AgentToHostMessage): void;
    sent: ReturnType<typeof vi.spyOn>;
  } {
    const sent = vi.spyOn(client, "send").mockImplementation(() => undefined);
    let listener: ((event: AgentToHostMessage) => void) | null = null;
    vi.spyOn(client, "subscribe").mockImplementation((next) => {
      listener = next;
      return () => {
        listener = null;
      };
    });
    render(<ActionsHarness />);
    act(() => {
      listener?.(readyEvent());
    });
    const capturedController = captured;
    if (!capturedController) throw new Error("controller not captured");
    return { controller: () => capturedController, emit: (event) => listener?.(event), sent };
  }

  /**
   * A session snapshot with the given streaming flag and queue depth; other
   * fields don't matter here.
   */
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

  it("does not hand back the prompt being answered", () => {
    const bridge = setUp();
    act(() => {
      bridge.controller().send("你好");
    });
    let back: string | null = "not asked";
    act(() => {
      back = bridge.controller().stop();
    });
    expect(back).toBeNull();
    expect(bridge.sent).toHaveBeenCalledWith({ type: "abort" });

    let again: string | null = "not asked";
    act(() => {
      again = bridge.controller().stop();
    });
    expect(again).toBeNull();
  });

  it("returns the user's own words, without the refresh note", () => {
    const bridge = setUp();
    act(() => {
      bridge.emit(sessionState(true));
    });
    act(() => {
      bridge.controller().setRefreshNote("[N]");
      bridge.controller().send("继续");
    });
    // The wire text carries the refresh note; what comes back must not.
    expect(bridge.sent).toHaveBeenCalledWith({ type: "prompt", text: expect.stringContaining("[N] 继续") });
    let back: string | null = null;
    act(() => {
      back = bridge.controller().stop();
    });
    expect(back).toBe("继续");
  });

  it("does not hand back a slash command", () => {
    const bridge = setUp();
    act(() => {
      bridge.controller().sendCommand("把这次学到的内容起草成卡片");
    });
    let back: string | null = "not asked";
    act(() => {
      back = bridge.controller().stop();
    });
    expect(back).toBeNull();
  });

  it("does not hand back a marked action the UI sent (开课)", () => {
    const bridge = setUp();
    act(() => {
      bridge.controller().send(withActionMarker("开始今天的 C 语言", "open", { slug: "c-language", title: "C 语言" }));
    });
    let back: string | null = "not asked";
    act(() => {
      back = bridge.controller().stop();
    });
    expect(back).toBeNull();
  });

  it("hands back every queued message a stop withdraws, oldest first", () => {
    const bridge = setUp();
    act(() => {
      bridge.emit(sessionState(true));
    });
    act(() => {
      bridge.controller().send("B");
      bridge.controller().send("C");
    });
    let back: string | null = null;
    act(() => {
      back = bridge.controller().stop();
    });
    expect(back).toBe("B\n\nC");

    let again: string | null = "not asked";
    act(() => {
      again = bridge.controller().stop();
    });
    expect(again).toBeNull();
  });

  it("gives up a queued message once the agent has taken it", () => {
    const bridge = setUp();
    act(() => {
      bridge.emit(sessionState(true));
    });
    act(() => {
      bridge.controller().send("B");
    });
    // B left the queue: the agent is answering it now, so a stop does not hand it back.
    act(() => {
      bridge.emit(sessionState(true, 0));
    });
    let back: string | null = null;
    act(() => {
      back = bridge.controller().stop();
    });
    expect(back).toBeNull();
  });

  it("hands back nothing when nothing was queued", () => {
    const bridge = setUp();
    act(() => {
      bridge.controller().send("A");
    });
    let back: string | null = null;
    act(() => {
      back = bridge.controller().stop();
    });
    expect(back).toBeNull();
  });

  it("does not hand back a command queued while answering", () => {
    const bridge = setUp();
    act(() => {
      bridge.emit(sessionState(true));
    });
    act(() => {
      bridge.controller().sendCommand("/skill:x");
    });
    let back: string | null = "not asked";
    act(() => {
      back = bridge.controller().stop();
    });
    expect(back).toBeNull();
  });

  it("forgets the prompt once its turn settles on its own", () => {
    const bridge = setUp();
    act(() => {
      bridge.controller().send("你好");
    });
    act(() => {
      bridge.emit(sessionState(true));
      bridge.emit(sessionState(false));
    });
    let back: string | null = "not asked";
    act(() => {
      back = bridge.controller().stop();
    });
    expect(back).toBeNull();
  });
});

describe("useChat retract", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A controller harness plus a way to push agent events at it. */
  function setUp(): {
    controller(): ReturnType<typeof useChat>;
    emit(event: AgentToHostMessage): void;
    sent: ReturnType<typeof vi.spyOn>;
  } {
    const sent = vi.spyOn(client, "send").mockImplementation(() => undefined);
    let listener: ((event: AgentToHostMessage) => void) | null = null;
    vi.spyOn(client, "subscribe").mockImplementation((next) => {
      listener = next;
      return () => {
        listener = null;
      };
    });
    render(<ActionsHarness />);
    act(() => {
      listener?.(readyEvent());
    });
    return {
      controller: () => {
        if (!captured) throw new Error("controller not captured");
        return captured;
      },
      emit: (event) => listener?.(event),
      sent,
    };
  }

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

  it("sends a retract with the session id and hands back nothing when idle", () => {
    const bridge = setUp();
    let back: string | null = "not asked";
    act(() => {
      back = bridge.controller().retract();
    });
    expect(back).toBeNull();
    expect(bridge.sent).toHaveBeenCalledWith({ type: "retract" });
  });

  it("hands back queued words and clears them", () => {
    const bridge = setUp();
    act(() => {
      bridge.emit(sessionState(true));
    });
    act(() => {
      bridge.controller().send("B");
      bridge.controller().send("C");
    });
    let back: string | null = null;
    act(() => {
      back = bridge.controller().retract();
    });
    expect(back).toBe("B\n\nC");

    let again: string | null = "not asked";
    act(() => {
      again = bridge.controller().retract();
    });
    expect(again).toBeNull();
  });

  it("carries the retracted words after the agent confirms", () => {
    const bridge = setUp();
    act(() => {
      bridge.emit({ type: "retracted", text: "原话" });
    });
    expect(bridge.controller().retractedDraft).toBe("原话");
    act(() => {
      bridge.controller().takeRetractedDraft();
    });
    expect(bridge.controller().retractedDraft).toBeNull();
  });

  it("puts back only the user's own words, without style prefix, note, preface or marker", () => {
    const bridge = setUp();
    const preface = withActionMarker("开始今天的课", "open", { slug: "epp", title: "离散" });
    const onWire = composeOutgoing("为什么？", strings.chat.refreshNote, preface);
    act(() => {
      bridge.emit({ type: "retracted", text: `[风格：细讲] ${onWire}` });
    });
    expect(bridge.controller().retractedDraft).toBe("为什么？");
  });

  it("keeps a /skill: command in the retracted draft", () => {
    const bridge = setUp();
    act(() => {
      bridge.emit({ type: "retracted", text: "/skill:reading 陪读这一章" });
    });
    expect(bridge.controller().retractedDraft).toBe("/skill:reading 陪读这一章");
  });

  it("hands back nothing for marked messages sent for the learner", () => {
    const bridge = setUp();
    act(() => {
      bridge.emit({ type: "retracted", text: withActionMarker("下一张", "answers") });
    });
    expect(bridge.controller().retractedDraft).toBeNull();
    act(() => {
      bridge.emit({ type: "retracted", text: withActionMarker("下课了", "close-finish") });
    });
    expect(bridge.controller().retractedDraft).toBeNull();
  });

  it("names the last answer's id only when the last message is an answer", () => {
    const bridge = setUp();
    act(() => {
      bridge.emit({
        type: "message-start",
        message: { id: "u1", role: "user", markdown: "问", streaming: false, toolCalls: [] },
      });
    });
    expect(bridge.controller().lastAnswerId).toBeNull();
    act(() => {
      bridge.emit({
        type: "message-start",
        message: { id: "a1", role: "assistant", markdown: "", streaming: true, toolCalls: [] },
      });
    });
    expect(bridge.controller().lastAnswerId).toBe("a1");
  });
});

describe("useChat preface", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const preface = withActionMarker("开始今天的课", "open", { slug: "epp", title: "离散" });

  function openSetUp(): {
    emit(event: AgentToHostMessage): void;
    lastRequestId(): string;
  } {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    let listener: ((event: AgentToHostMessage) => void) | null = null;
    vi.spyOn(client, "subscribe").mockImplementation((next) => {
      listener = next;
      return () => {
        listener = null;
      };
    });
    render(<ActionsHarness />);
    act(() => {
      listener?.(readyEvent());
    });
    return {
      emit: (event) => {
        listener?.(event);
      },
      lastRequestId: () => {
        const calls = send.mock.calls.flatMap(([message]) => (message.type === "open-session" ? [message] : []));
        const call = calls.at(-1);
        if (!call) throw new Error("no open-session sent");
        return call.requestId;
      },
    };
  }

  it("attaches a staged preface to the next send and clears it", () => {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    renderReady();
    act(() => {
      captured?.setPreface(preface);
    });
    expect(captured?.preface).toBe(preface);
    act(() => {
      captured?.send("你好");
    });
    expect(send).toHaveBeenLastCalledWith({
      type: "prompt",
      text: expect.stringContaining(withPreface(preface, "你好")),
      sessionId: undefined,
    });
    expect(captured?.preface).toBeNull();
  });

  it("sendPreface sends only the staged preface", () => {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    renderReady();
    act(() => {
      captured?.setPreface(preface);
      captured?.sendPreface();
    });
    expect(send).toHaveBeenLastCalledWith({
      type: "prompt",
      text: expect.stringContaining(preface),
      sessionId: undefined,
    });
    expect(send.mock.calls.filter(([message]) => message.type === "prompt")).toHaveLength(1);
    expect(captured?.preface).toBeNull();
  });

  it("drops a staged preface when switching sessions", () => {
    vi.spyOn(client, "send").mockImplementation(() => undefined);
    render(<ActionsHarness />);
    act(() => {
      captured?.setPreface(preface);
    });
    act(() => {
      void captured?.openSession("/home/sessions/course.jsonl", { kind: "course", slug: "epp" });
    });
    expect(captured?.preface).toBeNull();
  });

  it("keeps a preface staged for the session it was set in", () => {
    const bridge = openSetUp();
    act(() => {
      void captured?.openSession("/home/sessions/A.jsonl", { kind: "free" });
    });
    act(() => {
      bridge.emit({
        type: "session-opened",
        requestId: bridge.lastRequestId(),
        sessionFile: "/home/sessions/A.jsonl",
      });
    });
    act(() => {
      captured?.setPreface("x", "/home/sessions/A.jsonl");
    });
    expect(captured?.preface).toBe("x");
  });

  it("drops a preface staged for a session the user switched away from", () => {
    const bridge = openSetUp();
    act(() => {
      void captured?.openSession("/home/sessions/A.jsonl", { kind: "free" });
    });
    act(() => {
      bridge.emit({
        type: "session-opened",
        requestId: bridge.lastRequestId(),
        sessionFile: "/home/sessions/A.jsonl",
      });
    });
    act(() => {
      void captured?.openSession("/home/sessions/B.jsonl", { kind: "free" });
    });
    act(() => {
      captured?.setPreface("x", "/home/sessions/A.jsonl");
    });
    expect(captured?.preface).toBeNull();
    act(() => {
      captured?.send("hi");
    });
    const message = vi.mocked(client.send).mock.calls.at(-1)?.[0];
    if (message?.type !== "prompt") throw new Error("no prompt sent");
    expect(message.text).not.toContain("x");
  });

  it("ignores a stale state snapshot from the old session while switching", () => {
    const bridge = openSetUp();
    act(() => {
      void captured?.openSession("/home/sessions/A.jsonl", { kind: "free" });
    });
    act(() => {
      bridge.emit({
        type: "session-opened",
        requestId: bridge.lastRequestId(),
        sessionFile: "/home/sessions/A.jsonl",
      });
    });
    act(() => {
      void captured?.openSession("/home/sessions/B.jsonl", { kind: "free" });
    });
    act(() => {
      bridge.emit({
        type: "state",
        state: {
          cwd: "/tmp",
          model: null,
          sessionFile: "/home/sessions/A.jsonl",
          sessionId: "a",
          streaming: false,
          queuedFollowUps: 0,
          thinkingLevel: null,
          thinkingLevels: [],
          role: { kind: "free" },
        },
      });
    });
    act(() => {
      captured?.setPreface("x", "/home/sessions/A.jsonl");
    });
    expect(captured?.preface).toBeNull();
    act(() => {
      bridge.emit({
        type: "session-opened",
        requestId: bridge.lastRequestId(),
        sessionFile: "/home/sessions/B.jsonl",
      });
    });
    act(() => {
      captured?.setPreface("y", "/home/sessions/B.jsonl");
    });
    expect(captured?.preface).toBe("y");
  });
});

describe("useChat keeps /skill at the front of the wire text", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("puts a once note after the command, not in front of it", () => {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    renderReady();
    act(() => {
      captured?.setOnceNote(strings.chat.undoneNote);
      captured?.sendCommand("/skill:cycle-plan 给出今天的简报");
    });
    const text = send.mock.calls.at(-1)?.[0];
    expect(text?.type).toBe("prompt");
    if (text?.type !== "prompt") throw new Error("no prompt sent");
    expect(text.text).toBe(`/skill:cycle-plan ${strings.chat.undoneNote} 给出今天的简报`);
  });

  it("puts a staged handoff preface after the command", () => {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    const handoff = withActionMarker("（以下是脚本整理的昨天交接）", "handoff");
    const brief = withActionMarker("/skill:cycle-plan 给出今天的简报", "brief");
    renderReady();
    act(() => {
      captured?.setPreface(handoff);
      captured?.sendCommand(brief);
    });
    const text = send.mock.calls.at(-1)?.[0];
    if (text?.type !== "prompt") throw new Error("no prompt sent");
    expect(text.text.startsWith("/skill:cycle-plan ")).toBe(true);
    expect(text.text).toContain(withPreface(handoff, "给出今天的简报\n⟦xuegen:brief⟧"));
  });
});

describe("useChat sends the viewed lesson card", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    const current = readAskedCardN();
    if (current !== null) clearAskedCardN(publishAskedCardN(current));
  });

  function sentPrompts(send: ReturnType<typeof vi.spyOn>): Array<Extract<HostToAgentMessage, { type: "prompt" }>> {
    return send.mock.calls
      .map(([message]) => message as HostToAgentMessage)
      .filter((message): message is Extract<HostToAgentMessage, { type: "prompt" }> => message.type === "prompt");
  }

  function sentPrompt(send: ReturnType<typeof vi.spyOn>): Extract<HostToAgentMessage, { type: "prompt" }> {
    const message = sentPrompts(send).at(-1);
    if (!message) throw new Error("no prompt sent");
    return message;
  }

  it("carries cardN while viewing section 1, and moving later leaves the sent one unchanged", () => {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    renderReady();
    const first = publishAskedCardN(1);
    act(() => captured?.send("为什么？"));
    expect(sentPrompt(send)).toEqual({ type: "prompt", text: "为什么？", cardN: 1 });
    clearAskedCardN(first);
    const second = publishAskedCardN(2);
    act(() => captured?.send("然后呢？"));
    expect(sentPrompts(send)[0]).toEqual({ type: "prompt", text: "为什么？", cardN: 1 });
    expect(sentPrompt(send)).toEqual({ type: "prompt", text: "然后呢？", cardN: 2 });
    clearAskedCardN(second);
  });

  it("does not carry cardN for 下一张, marked messages, or commands", () => {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    renderReady();
    const published = publishAskedCardN(1);
    act(() => captured?.send(articleStrings.nextPrompt));
    expect(sentPrompt(send)).not.toHaveProperty("cardN");
    act(() => captured?.send(withActionMarker("开始今天的课", "open", { slug: "epp", title: "离散" })));
    expect(sentPrompt(send)).not.toHaveProperty("cardN");
    act(() => captured?.sendCommand("/skill:cycle-plan 给出今天的简报"));
    expect(sentPrompt(send)).not.toHaveProperty("cardN");
    clearAskedCardN(published);
  });

  it("does not carry cardN when no lesson card is being viewed", () => {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    renderReady();
    act(() => captured?.send("为什么？"));
    expect(sentPrompt(send)).not.toHaveProperty("cardN");
  });

  it("retry reuses the last user message's askedCardN, or omits it when there was none", () => {
    const bridge = stubBridge();
    const send = vi.mocked(client.send);
    render(<ActionsHarness />);
    act(() => {
      bridge.emit(readyEvent());
    });
    send.mockClear();
    act(() => {
      bridge.emit({
        type: "history",
        messages: [
          { id: "u1", role: "user", markdown: "为什么？", streaming: false, toolCalls: [], askedCardN: 1 },
        ],
      });
    });
    const published = publishAskedCardN(2);
    act(() => captured?.retry());
    expect(sentPrompt(send)).toMatchObject({ type: "prompt", text: "为什么？", cardN: 1 });
    clearAskedCardN(published);
    act(() => {
      bridge.emit({
        type: "history",
        messages: [{ id: "u2", role: "user", markdown: "再问", streaming: false, toolCalls: [] }],
      });
    });
    act(() => captured?.retry());
    expect(sentPrompt(send)).not.toHaveProperty("cardN");
  });
});

describe("useChat retry after a failed answer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function sessionState(streaming: boolean): AgentToHostMessage {
    return {
      type: "state",
      state: {
        cwd: "/tmp",
        model: null,
        sessionFile: null,
        sessionId: "S1",
        streaming,
        queuedFollowUps: 0,
        thinkingLevel: null,
        thinkingLevels: [],
        role: { kind: "free" },
      },
    };
  }

  function lastPrompt(send: ReturnType<typeof vi.spyOn>): Extract<HostToAgentMessage, { type: "prompt" }> {
    const messages = send.mock.calls
      .map(([message]) => message as HostToAgentMessage)
      .filter((message): message is Extract<HostToAgentMessage, { type: "prompt" }> => message.type === "prompt");
    const last = messages.at(-1);
    if (!last) throw new Error("no prompt sent");
    return last;
  }

  it("sends retryAskId with the last user's askId when the last message failed", () => {
    const bridge = stubBridge();
    const send = vi.mocked(client.send);
    render(<ActionsHarness />);
    act(() => {
      bridge.emit(readyEvent());
    });
    send.mockClear();
    act(() => {
      bridge.emit({
        type: "history",
        messages: [
          { id: "u1", role: "user", markdown: "为什么？", streaming: false, toolCalls: [], askedCardN: 1 },
          { id: "a1", role: "assistant", markdown: "", streaming: false, toolCalls: [], errorMessage: "模型返回错误" },
        ],
      });
    });
    act(() => captured?.retry());
    expect(lastPrompt(send)).toMatchObject({
      type: "prompt",
      text: "为什么？",
      cardN: 1,
      retryAskId: "u1",
    });
  });

  it("prefers askId over id for retryAskId", () => {
    const bridge = stubBridge();
    const send = vi.mocked(client.send);
    render(<ActionsHarness />);
    act(() => {
      bridge.emit(readyEvent());
    });
    send.mockClear();
    act(() => {
      bridge.emit({
        type: "history",
        messages: [
          { id: "m-history-1", role: "user", markdown: "为什么？", streaming: false, toolCalls: [], askId: "ask-original" },
          { id: "a1", role: "assistant", markdown: "", streaming: false, toolCalls: [], errorMessage: "已中止" },
        ],
      });
    });
    act(() => captured?.retry());
    expect(lastPrompt(send)).toMatchObject({ retryAskId: "ask-original" });
    expect(lastPrompt(send)).not.toHaveProperty("cardN");
  });

  it("does not send retryAskId when the last message is a good answer", () => {
    const bridge = stubBridge();
    const send = vi.mocked(client.send);
    render(<ActionsHarness />);
    act(() => {
      bridge.emit(readyEvent());
    });
    send.mockClear();
    act(() => {
      bridge.emit({
        type: "history",
        messages: [
          { id: "u1", role: "user", markdown: "先问", streaming: false, toolCalls: [] },
          { id: "a1", role: "assistant", markdown: "", streaming: false, toolCalls: [], errorMessage: "模型返回错误" },
          { id: "u2", role: "user", markdown: "后问", streaming: false, toolCalls: [] },
          { id: "a2", role: "assistant", markdown: "答好了", streaming: false, toolCalls: [] },
        ],
      });
    });
    act(() => captured?.retry());
    expect(lastPrompt(send)).toMatchObject({ type: "prompt", text: "后问" });
    expect(lastPrompt(send)).not.toHaveProperty("retryAskId");
  });

  it("sends nothing while the session is answering", () => {
    const bridge = stubBridge();
    const send = vi.mocked(client.send);
    render(<ActionsHarness />);
    act(() => {
      bridge.emit(readyEvent());
      bridge.emit(sessionState(true));
      bridge.emit({
        type: "history",
        messages: [
          { id: "u1", role: "user", markdown: "为什么？", streaming: false, toolCalls: [] },
          { id: "a1", role: "assistant", markdown: "", streaming: false, toolCalls: [], errorMessage: "模型返回错误" },
        ],
      });
    });
    send.mockClear();
    act(() => captured?.retry());
    expect(send).not.toHaveBeenCalled();
  });

  const opening = withActionMarker("开始今天的离散数学", "open", { slug: "epp", title: "离散数学" });

  function showFailedOpening(bridge: ReturnType<typeof stubBridge>, markdown = opening): void {
    bridge.emit({
      type: "history",
      messages: [
        { id: "u1", role: "user", markdown, streaming: false, toolCalls: [] },
        { id: "a1", role: "assistant", markdown: "", streaming: false, toolCalls: [], errorMessage: "模型返回错误" },
      ],
    });
  }

  it("clears a matching staged opening when retrying the failed opening", () => {
    const bridge = stubBridge();
    const send = vi.mocked(client.send);
    render(<ActionsHarness />);
    act(() => {
      bridge.emit(readyEvent());
    });
    send.mockClear();
    act(() => {
      showFailedOpening(bridge);
    });
    act(() => {
      captured?.setPreface(opening);
    });
    expect(captured?.preface).toBe(opening);
    act(() => {
      captured?.retry();
    });
    expect(lastPrompt(send).text).toBe(opening);
    expect(captured?.preface).toBeNull();
    act(() => {
      captured?.send("下一张");
    });
    expect(lastPrompt(send).text).toBe("下一张");
    expect(lastPrompt(send).text).not.toContain("开始今天的离散数学");
  });

  it("keeps a staged opening for another course when retrying a failed opening", () => {
    const bridge = stubBridge();
    const send = vi.mocked(client.send);
    render(<ActionsHarness />);
    act(() => {
      bridge.emit(readyEvent());
    });
    send.mockClear();
    act(() => {
      showFailedOpening(bridge);
    });
    const otherCourse = withActionMarker("开始今天的计算理论", "open", { slug: "ctm", title: "计算理论" });
    act(() => {
      captured?.setPreface(otherCourse);
    });
    act(() => {
      captured?.retry();
    });
    expect(lastPrompt(send).text).toBe(opening);
    expect(captured?.preface).toBe(otherCourse);
  });

  it("keeps a staged opening when retrying an ordinary question", () => {
    const bridge = stubBridge();
    const send = vi.mocked(client.send);
    render(<ActionsHarness />);
    act(() => {
      bridge.emit(readyEvent());
    });
    send.mockClear();
    act(() => {
      showFailedOpening(bridge, "为什么？");
    });
    act(() => {
      captured?.setPreface(opening);
    });
    act(() => {
      captured?.retry();
    });
    expect(lastPrompt(send).text).toBe("为什么？");
    expect(captured?.preface).toBe(opening);
  });

  it("keeps a matching staged opening when retry returns early while disabled", () => {
    const bridge = stubBridge();
    const send = vi.mocked(client.send);
    render(<ActionsHarness />);
    send.mockClear();
    act(() => {
      showFailedOpening(bridge);
    });
    act(() => {
      captured?.setPreface(opening);
    });
    act(() => {
      captured?.retry();
    });
    expect(send.mock.calls.filter(([message]) => message.type === "prompt")).toHaveLength(0);
    expect(captured?.preface).toBe(opening);
  });
});

describe("useChat cannot send while disabled", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function lastPrompt(send: ReturnType<typeof vi.spyOn>): Extract<HostToAgentMessage, { type: "prompt" }> {
    const messages = send.mock.calls
      .map(([message]) => message as HostToAgentMessage)
      .filter((message): message is Extract<HostToAgentMessage, { type: "prompt" }> => message.type === "prompt");
    const last = messages.at(-1);
    if (!last) throw new Error("no prompt sent");
    return last;
  }

  it("does not send or consume the preface and notes until ready with a model", () => {
    const bridge = stubBridge();
    const send = vi.mocked(client.send);
    render(<ActionsHarness />);
    const preface = withActionMarker("开始今天的课", "open", { slug: "epp", title: "离散" });
    act(() => {
      captured?.setPreface(preface);
      captured?.setOnceNote("[撤销]");
      captured?.setRefreshNote("[N]");
    });
    send.mockClear();
    act(() => {
      captured?.send("你好");
      captured?.sendCommand("命令");
      captured?.sendPreface();
      captured?.answerAsk({ label: "A", value: "A" } as never);
      captured?.retry();
    });
    expect(send.mock.calls.filter(([message]) => message.type === "prompt")).toHaveLength(0);
    expect(captured?.preface).toBe(preface);

    act(() => {
      bridge.emit(readyEvent());
    });
    send.mockClear();
    act(() => {
      captured?.send("你好");
    });
    const first = lastPrompt(send);
    expect(first.text).toContain(preface);
    expect(first.text).toContain("[撤销]");
    expect(first.text).toContain("你好");
    expect(captured?.preface).toBeNull();

    act(() => {
      captured?.send("再问");
    });
    const second = lastPrompt(send);
    expect(second.text).toContain("[N] 再问");
    expect(second.text).not.toContain("[撤销]");
  });

  it("blocks again while restarting or fatally stopped, and sends again after ready", () => {
    const bridge = stubBridge();
    const send = vi.mocked(client.send);
    render(<ActionsHarness />);
    act(() => {
      bridge.emit(readyEvent());
    });
    send.mockClear();
    act(() => {
      bridge.emit({ type: "agent-status", status: "restarting" });
      captured?.send("重启中");
      bridge.emit({ type: "fatal", error: "boom" });
      captured?.sendCommand("停了");
    });
    expect(send.mock.calls.filter(([message]) => message.type === "prompt")).toHaveLength(0);
    act(() => {
      bridge.emit(readyEvent());
    });
    send.mockClear();
    act(() => {
      captured?.send("好了");
    });
    expect(lastPrompt(send).text).toBe("好了");
  });

  it("does not retry while disabled, and retries once ready with a model", () => {
    const bridge = stubBridge();
    const send = vi.mocked(client.send);
    render(<ActionsHarness />);
    act(() => {
      bridge.emit({
        type: "history",
        messages: [
          { id: "u1", role: "user", markdown: "为什么？", streaming: false, toolCalls: [] },
          { id: "a1", role: "assistant", markdown: "", streaming: false, toolCalls: [], errorMessage: "模型返回错误" },
        ],
      });
    });
    send.mockClear();
    act(() => {
      captured?.retry();
    });
    expect(send.mock.calls.filter(([message]) => message.type === "prompt")).toHaveLength(0);

    act(() => {
      bridge.emit(readyEvent());
    });
    send.mockClear();
    act(() => {
      captured?.retry();
    });
    expect(lastPrompt(send).text).toBe("为什么？");
  });
});
