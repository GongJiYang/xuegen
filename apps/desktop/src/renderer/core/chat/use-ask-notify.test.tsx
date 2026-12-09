import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { ChatMessage } from "@shared/protocol.js";
import type { AskView } from "../../../shared/ask.js";
import { useAskNotify } from "./use-ask-notify.js";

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

function setVisibility(hidden: boolean): void {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => (hidden ? "hidden" : "visible"),
  });
  Object.defineProperty(document, "hasFocus", {
    configurable: true,
    value: () => !hidden,
  });
}

describe("useAskNotify", () => {
  beforeEach(() => {
    setVisibility(false);
  });

  afterEach(() => {
    setVisibility(false);
  });

  it("第一次渲染已有的 waiting 不通知", () => {
    const notify = vi.fn();
    renderHook(() => useAskNotify([assistant("a1")], notify));
    expect(notify).not.toHaveBeenCalled();
  });

  it("之后新增 waiting 且窗口隐藏时通知一次", () => {
    const notify = vi.fn();
    const { rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useAskNotify(messages, notify),
      { initialProps: { messages: [] as ChatMessage[] } },
    );
    setVisibility(true);
    rerender({ messages: [assistant("a1")] });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith("学根问你一下", "还继续吗？");
    rerender({ messages: [assistant("a1")] });
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("窗口可见且有焦点时不通知", () => {
    const notify = vi.fn();
    const { rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useAskNotify(messages, notify),
      { initialProps: { messages: [] as ChatMessage[] } },
    );
    setVisibility(false);
    rerender({ messages: [assistant("a1")] });
    expect(notify).not.toHaveBeenCalled();
  });
});
