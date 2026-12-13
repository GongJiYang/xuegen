import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { AgentToHostMessage } from "@shared/protocol.js";
import { useBusySessions } from "./use-busy-sessions.js";
import * as client from "../client.js";

function setUp() {
  let listener: ((event: AgentToHostMessage) => void) | null = null;
  const unsubscribe = vi.fn(() => {
    listener = null;
  });
  vi.spyOn(client, "subscribe").mockImplementation((next) => {
    listener = next;
    return unsubscribe;
  });
  return {
    unsubscribe,
    emit: (event: AgentToHostMessage): void => {
      act(() => {
        listener?.(event);
      });
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useBusySessions", () => {
  it("starts with no busy session", () => {
    setUp();
    const { result } = renderHook(() => useBusySessions());
    expect(result.current).toEqual([]);
  });

  it("returns the session files the agent reports as answering", () => {
    const bridge = setUp();
    const { result } = renderHook(() => useBusySessions());
    bridge.emit({ type: "busy-sessions", sessionFiles: ["/sessions/a.jsonl"] });
    expect(result.current).toEqual(["/sessions/a.jsonl"]);
  });

  it("replaces the list when a newer report arrives", () => {
    const bridge = setUp();
    const { result } = renderHook(() => useBusySessions());
    bridge.emit({ type: "busy-sessions", sessionFiles: ["/sessions/a.jsonl"] });
    bridge.emit({ type: "busy-sessions", sessionFiles: ["/sessions/b.jsonl", "/sessions/c.jsonl"] });
    expect(result.current).toEqual(["/sessions/b.jsonl", "/sessions/c.jsonl"]);
    bridge.emit({ type: "busy-sessions", sessionFiles: [] });
    expect(result.current).toEqual([]);
  });

  it("unsubscribes on unmount", () => {
    const bridge = setUp();
    const { unmount } = renderHook(() => useBusySessions());
    unmount();
    expect(bridge.unsubscribe).toHaveBeenCalledTimes(1);
  });
});
