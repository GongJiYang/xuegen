import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import { AskContext } from "../chat/ask-context.js";
import { useArticle } from "./use-article.js";

function card(n: number): LessonCardView {
  return { n, title: `卡 ${n}`, covers: [], paragraphs: ["…"], terms: [] };
}

function call(n: number): ToolCallView {
  return { toolCallId: `t${n}`, toolName: "lesson_card", argsSummary: "", status: "success", card: card(n) };
}

function messagesOf(...ns: number[]): ChatMessage[] {
  if (ns.length === 0) return [];
  return [{ id: "a1", role: "assistant", markdown: "", streaming: false, toolCalls: ns.map(call) }];
}

function makeWrapper(send: ReturnType<typeof vi.fn>) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <AskContext.Provider value={{ messages: [], answer: vi.fn(), send }}>{children}</AskContext.Provider>
    );
  };
}

describe("useArticle — 当前卡、下一张与回看", () => {
  it("没有卡时 view 为 null、writing 为 false，next/show 什么都不做", () => {
    const send = vi.fn();
    const { result } = renderHook(() => useArticle([]), { wrapper: makeWrapper(send) });
    expect(result.current.view).toBeNull();
    expect(result.current.writing).toBe(false);
    act(() => {
      result.current.next();
      result.current.show(1);
    });
    expect(send).not.toHaveBeenCalled();
    expect(result.current.view).toBeNull();
  });

  it("初次给 3 张卡时当前是第 3 张", () => {
    const { result } = renderHook(() => useArticle(messagesOf(1, 2, 3)), { wrapper: makeWrapper(vi.fn()) });
    expect(result.current.view?.current?.card.n).toBe(3);
    expect(result.current.view?.ahead).toBe(0);
    expect(result.current.writing).toBe(false);
  });

  it("先给 1 张再变成 3 张，当前仍是第 1 张，ahead 为 2", () => {
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages),
      { initialProps: { messages: messagesOf(1) }, wrapper: makeWrapper(vi.fn()) },
    );
    expect(result.current.view?.current?.card.n).toBe(1);
    rerender({ messages: messagesOf(1, 2, 3) });
    expect(result.current.view?.current?.card.n).toBe(1);
    expect(result.current.view?.ahead).toBe(2);
  });

  it("next() 前进到第 2 张", () => {
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages),
      { initialProps: { messages: messagesOf(1) }, wrapper: makeWrapper(vi.fn()) },
    );
    rerender({ messages: messagesOf(1, 2, 3) });
    act(() => result.current.next());
    expect(result.current.view?.current?.card.n).toBe(2);
    expect(result.current.view?.ahead).toBe(1);
  });

  it("最后一张时 next() 发送下一张且只发一次，writing 为 true", () => {
    const send = vi.fn();
    const { result } = renderHook(() => useArticle(messagesOf(1, 2, 3)), { wrapper: makeWrapper(send) });
    act(() => result.current.next());
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("下一张");
    expect(result.current.writing).toBe(true);
    act(() => result.current.next());
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.current.writing).toBe(true);
  });

  it("等待中来了下一张卡，当前自动跳到新卡且 writing 为 false", () => {
    const send = vi.fn();
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages),
      { initialProps: { messages: messagesOf(1, 2, 3) }, wrapper: makeWrapper(send) },
    );
    act(() => result.current.next());
    expect(result.current.writing).toBe(true);
    rerender({ messages: messagesOf(1, 2, 3, 4) });
    expect(result.current.view?.current?.card.n).toBe(4);
    expect(result.current.writing).toBe(false);
  });

  it("show(1) 回看第 1 张，没有的 n 忽略", () => {
    const { result } = renderHook(() => useArticle(messagesOf(1, 2, 3)), { wrapper: makeWrapper(vi.fn()) });
    act(() => result.current.show(1));
    expect(result.current.view?.current?.card.n).toBe(1);
    expect(result.current.view?.ahead).toBe(2);
    act(() => result.current.show(9));
    expect(result.current.view?.current?.card.n).toBe(1);
  });

  it("没有 AskContext 时 next() 不报错、不置 writing", () => {
    const { result } = renderHook(() => useArticle(messagesOf(1)));
    expect(() => act(() => result.current.next())).not.toThrow();
    expect(result.current.writing).toBe(false);
    expect(result.current.view?.current?.card.n).toBe(1);
  });
});

describe("useArticle — 预先多写一张", () => {
  it("只有 1 张卡、空闲时自动发一次「下一张」", () => {
    const send = vi.fn();
    const { result, rerender } = renderHook(() => useArticle(messagesOf(1)), { wrapper: makeWrapper(send) });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("下一张");
    expect(result.current.view?.current?.card.n).toBe(1);
    expect(result.current.view?.ahead).toBe(0);
    expect(result.current.writing).toBe(false);
    rerender();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("StrictMode 下也只自动发一次", () => {
    const send = vi.fn();
    function Wrapper({ children }: { children: ReactNode }) {
      return (
        <StrictMode>
          <AskContext.Provider value={{ messages: [], answer: vi.fn(), send }}>{children}</AskContext.Provider>
        </StrictMode>
      );
    }
    renderHook(() => useArticle(messagesOf(1)), { wrapper: Wrapper });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("预发的新卡到了不自动翻，点了下一张才翻，翻完再预发下一张", () => {
    const send = vi.fn();
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages),
      { initialProps: { messages: messagesOf(1) }, wrapper: makeWrapper(send) },
    );
    expect(send).toHaveBeenCalledTimes(1);
    rerender({ messages: messagesOf(1, 2) });
    expect(result.current.view?.current?.card.n).toBe(1);
    expect(result.current.view?.ahead).toBe(1);
    expect(send).toHaveBeenCalledTimes(1);
    act(() => result.current.next());
    expect(result.current.view?.current?.card.n).toBe(2);
    expect(result.current.view?.ahead).toBe(0);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith("下一张");
  });

  it("最后一条还在流式回答时不发", () => {
    const send = vi.fn();
    const streaming = messagesOf(1).map((message) => ({ ...message, streaming: true }));
    const idle = messagesOf(1);
    const { rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages),
      { initialProps: { messages: streaming }, wrapper: makeWrapper(send) },
    );
    expect(send).not.toHaveBeenCalled();
    rerender({ messages: idle });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("同一张卡只预发一次，回复没带新卡也不会反复发", () => {
    const send = vi.fn();
    const initial = messagesOf(1);
    const askNext: ChatMessage = { id: "u1", role: "user", markdown: "下一张", streaming: false, toolCalls: [] };
    const reply = (streaming: boolean): ChatMessage => ({
      id: "a2",
      role: "assistant",
      markdown: "写完了",
      streaming,
      toolCalls: [],
    });
    const { rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages),
      { initialProps: { messages: initial }, wrapper: makeWrapper(send) },
    );
    expect(send).toHaveBeenCalledTimes(1);
    rerender({ messages: [...initial, askNext, reply(true)] });
    rerender({ messages: [...initial, askNext, reply(false)] });
    rerender({ messages: [...initial, askNext, reply(false)] });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("预发途中点下一张显示在写，下一张到了自动翻过去", () => {
    const send = vi.fn();
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages),
      { initialProps: { messages: messagesOf(1, 2) }, wrapper: makeWrapper(send) },
    );
    expect(send).toHaveBeenCalledTimes(1);
    act(() => result.current.next());
    expect(result.current.writing).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    rerender({ messages: messagesOf(1, 2, 3) });
    expect(result.current.view?.current?.card.n).toBe(3);
    expect(result.current.writing).toBe(false);
  });

  it("切开会话后预发记录和点击状态一起清掉", () => {
    const send = vi.fn();
    const sessionA = messagesOf(1);
    const sessionB: ChatMessage[] = [
      { id: "b1", role: "assistant", markdown: "", streaming: true, toolCalls: [call(1)] },
    ];
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages),
      { initialProps: { messages: sessionA }, wrapper: makeWrapper(send) },
    );
    act(() => result.current.next());
    expect(result.current.writing).toBe(true);
    rerender({ messages: sessionB });
    expect(result.current.writing).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
    rerender({ messages: sessionB.map((message) => ({ ...message, streaming: false })) });
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("useArticle — 切会话与「下一张」恢复", () => {
  it("换会话后按新会话的卡重新定当前卡", () => {
    const sessionB1 = (ns: number[]): ChatMessage[] => [
      { id: "b1", role: "assistant", markdown: "", streaming: false, toolCalls: ns.map(call) },
    ];
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages),
      { initialProps: { messages: messagesOf(1, 2, 3, 4) }, wrapper: makeWrapper(vi.fn()) },
    );
    expect(result.current.view?.current?.card.n).toBe(4);
    rerender({ messages: sessionB1([1]) });
    expect(result.current.view?.current?.card.n).toBe(1);
    rerender({ messages: sessionB1([1, 2]) });
    expect(result.current.view?.current?.card.n).toBe(1);
    expect(result.current.view?.ahead).toBe(1);
  });

  it("点了下一张但回复没带来新卡且已结束，按钮恢复可再点", () => {
    const send = vi.fn();
    const initial = messagesOf(1, 2, 3);
    const userAsk: ChatMessage = { id: "u2", role: "user", markdown: "下一张", streaming: false, toolCalls: [] };
    const reply = (streaming: boolean): ChatMessage => ({
      id: "a2",
      role: "assistant",
      markdown: "",
      streaming,
      toolCalls: [],
    });
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages),
      { initialProps: { messages: initial }, wrapper: makeWrapper(send) },
    );
    act(() => result.current.next());
    expect(send).toHaveBeenCalledTimes(1);
    rerender({ messages: [...initial, userAsk, reply(true)] });
    expect(result.current.writing).toBe(true);
    rerender({ messages: [...initial, userAsk, reply(false)] });
    expect(result.current.writing).toBe(false);
    act(() => result.current.next());
    expect(send).toHaveBeenCalledTimes(2);
  });
});
