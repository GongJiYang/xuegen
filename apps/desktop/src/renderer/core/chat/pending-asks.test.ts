import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ChatMessage } from "@shared/protocol.js";
import type { AskView } from "../../../shared/ask.js";
import { readPendingAsks, usePendingAsks, useTrackPendingAsk, writePendingAsk } from "./pending-asks.js";

const view: AskView = { question: "还继续吗？", options: [{ label: "继续" }, { label: "停" }] };

function assistant(id: string): ChatMessage {
  return {
    id,
    role: "assistant",
    markdown: "",
    streaming: false,
    toolCalls: [{ toolCallId: `t-${id}`, toolName: "ask_user", argsSummary: "", status: "success", ask: view }],
  };
}

function user(id: string): ChatMessage {
  return { id, role: "user", markdown: "我选：继续", streaming: false, toolCalls: [] };
}

describe("readPendingAsks / writePendingAsk", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("写、读、删", () => {
    writePendingAsk("a.json", "还继续吗？");
    expect(readPendingAsks()).toEqual({ "a.json": "还继续吗？" });
    writePendingAsk("a.json", null);
    expect(readPendingAsks()).toEqual({});
  });

  it("localStorage 抛错时不抛", () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(() => writePendingAsk("a.json", "问题")).not.toThrow();
    spy.mockRestore();
    const getSpy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(readPendingAsks()).toEqual({});
    getSpy.mockRestore();
  });

  it("值不变不重复派发事件", () => {
    const listener = vi.fn();
    window.addEventListener("xuegen:pending-asks", listener);
    writePendingAsk("a.json", "问题");
    writePendingAsk("a.json", "问题");
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener("xuegen:pending-asks", listener);
  });
});

describe("usePendingAsks", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("别的写入后重新渲染", () => {
    const { result } = renderHook(() => usePendingAsks());
    expect(result.current).toEqual({});
    act(() => {
      writePendingAsk("a.json", "问题");
    });
    expect(result.current).toEqual({ "a.json": "问题" });
  });
});

describe("useTrackPendingAsk", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("waiting 写入、answered 删除", () => {
    const waiting = [assistant("a1")];
    const { rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useTrackPendingAsk(messages, "a.json"),
      { initialProps: { messages: waiting } },
    );
    expect(readPendingAsks()).toEqual({ "a.json": "还继续吗？" });
    rerender({ messages: [...waiting, user("u1")] });
    expect(readPendingAsks()).toEqual({});
  });

  it("sessionFile 为 null 时跳过", () => {
    renderHook(() => useTrackPendingAsk([assistant("a1")], null));
    expect(readPendingAsks()).toEqual({});
  });

  it("值不变不重复派发事件", () => {
    const listener = vi.fn();
    window.addEventListener("xuegen:pending-asks", listener);
    const messages = [assistant("a1")];
    const { rerender } = renderHook(
      ({ list }: { list: ChatMessage[] }) => useTrackPendingAsk(list, "a.json"),
      { initialProps: { list: messages } },
    );
    rerender({ list: [...messages] });
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener("xuegen:pending-asks", listener);
  });
});
