import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { LessonCardView } from "@shared/lesson-card.js";
import { withActionMarker } from "../chat/action-marker.js";
import { AskContext } from "../chat/ask-context.js";
import { readAskedCardN } from "./asked-card.js";
import { useArticle } from "./use-article.js";

const h = vi.hoisted(() => ({ requestExercise: vi.fn(), requestLessonCall: vi.fn() }));

vi.mock("../exercise/request.js", () => ({ requestExercise: h.requestExercise }));
vi.mock("./request.js", () => ({ requestLessonCall: h.requestLessonCall }));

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

beforeEach(() => {
  h.requestLessonCall.mockReset();
  h.requestLessonCall.mockReturnValue(new Promise(() => undefined));
});

afterEach(() => {
  cleanup();
});

describe("useArticle — 当前卡、下一张与回看", () => {
  it("AskContext 的 sessionId 传给页边提问和对照原书", () => {
    function Wrapper({ children }: { children: ReactNode }) {
      return (
        <AskContext.Provider value={{ messages: [], answer: vi.fn(), send: vi.fn(), sessionId: "sid-9" }}>
          {children}
        </AskContext.Provider>
      );
    }
    const { result } = renderHook(() => useArticle(messagesOf(1), { prefetch: false }), {
      wrapper: Wrapper,
    });
    expect(h.requestLessonCall).toHaveBeenCalledWith(
      { kind: "review", toolCallId: "t1", sessionId: "sid-9" },
      180000,
    );
    const entry = result.current.view?.current;
    if (entry === null || entry === undefined) throw new Error("no current card");
    act(() => result.current.asks.ask(entry, 0, "为什么？"));
    expect(h.requestLessonCall).toHaveBeenCalledWith({
      kind: "ask",
      toolCallId: "t1",
      paragraph: 0,
      question: "为什么？",
      sessionId: "sid-9",
    });
  });

  it("带 reviews，成功卡自动进入对照原书", () => {
    const { result } = renderHook(() => useArticle(messagesOf(1)), { wrapper: makeWrapper(vi.fn()) });
    const current = result.current.view?.current ?? null;
    expect(current).not.toBeNull();
    if (current !== null) {
      expect(result.current.reviews.stateOf(current)).toEqual({ status: "checking" });
    }
  });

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

  it("prefetch 为 false 时不自动多写一张", () => {
    const send = vi.fn();
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages, { prefetch: false }),
      { initialProps: { messages: messagesOf(1) }, wrapper: makeWrapper(send) },
    );
    expect(send).not.toHaveBeenCalled();
    rerender({ messages: messagesOf(1, 2) });
    expect(send).not.toHaveBeenCalled();
    expect(result.current.view?.current?.card.n).toBe(1);
    expect(result.current.view?.ahead).toBe(1);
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

describe("useArticle — 页边问答挂到提问时正在读的卡", () => {
  const user = (id: string, markdown: string, askedCardN?: number): ChatMessage => ({
    id,
    role: "user",
    markdown,
    streaming: false,
    toolCalls: [],
    ...(askedCardN !== undefined ? { askedCardN } : {}),
  });

  it("当前看 1 时来消息记 1，翻到 2 后再来记 2", () => {
    const send = vi.fn();
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages, { prefetch: false }),
      { initialProps: { messages: messagesOf(1, 2) }, wrapper: makeWrapper(send) },
    );
    act(() => result.current.show(1));
    expect(readAskedCardN()).toBe(1);
    rerender({ messages: [...messagesOf(1, 2), user("u1", "为什么？", 1)] });
    expect(result.current.view?.current?.card.n).toBe(1);
    expect(result.current.layout.notes.map((note) => note.cardN)).toEqual([1]);
    act(() => result.current.next());
    expect(result.current.view?.current?.card.n).toBe(2);
    expect(readAskedCardN()).toBe(2);
    rerender({
      messages: [...messagesOf(1, 2), user("u1", "为什么？", 1), user("u2", "然后呢？", 2)],
    });
    expect(result.current.layout.notes.map((note) => note.cardN)).toEqual([1, 2]);
  });

  it("focus(1) 后来一条用户消息记到 1（即使当前显示到 2），新卡显示后 focusN 回到 null", () => {
    const send = vi.fn();
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages, { prefetch: false }),
      { initialProps: { messages: messagesOf(1, 2) }, wrapper: makeWrapper(send) },
    );
    expect(result.current.view?.current?.card.n).toBe(2);
    act(() => result.current.focus(1));
    expect(result.current.focusN).toBe(1);
    expect(readAskedCardN()).toBe(1);
    rerender({ messages: [...messagesOf(1, 2), user("u1", "为什么？", 1)] });
    expect(result.current.view?.current?.card.n).toBe(2);
    expect(result.current.layout.notes.map((note) => note.cardN)).toEqual([1]);
    act(() => result.current.next());
    rerender({ messages: messagesOf(1, 2, 3) });
    expect(result.current.view?.current?.card.n).toBe(3);
    expect(result.current.focusN).toBeNull();
    expect(readAskedCardN()).toBe(3);
  });

  it("focus(n) 前后 view 是同一个引用", () => {
    const messages = messagesOf(1, 2, 3);
    const { result } = renderHook(
      () => useArticle(messages, { prefetch: false }),
      { wrapper: makeWrapper(vi.fn()) },
    );
    const before = result.current.view;
    act(() => result.current.focus(1));
    expect(result.current.focusN).toBe(1);
    expect(result.current.view).toBe(before);
  });

  it("focus 只接受已交的卡号，切会话清空", () => {
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages, { prefetch: false }),
      { initialProps: { messages: messagesOf(1, 2) }, wrapper: makeWrapper(vi.fn()) },
    );
    act(() => result.current.focus(9));
    expect(result.current.focusN).toBeNull();
    act(() => result.current.focus(1));
    expect(result.current.focusN).toBe(1);
    const other = messagesOf(1).map((message) => ({ ...message, id: "b1" }));
    rerender({ messages: other });
    expect(result.current.focusN).toBeNull();
  });

  it("切会话后旧消息和切过来时已有的消息都不带旧位置", () => {
    const sessionA: ChatMessage[] = [...messagesOf(1), user("u1", "为什么？", 1)];
    const sessionB: ChatMessage[] = [
      { id: "b1", role: "assistant", markdown: "", streaming: false, toolCalls: [call(1), call(2)] },
      user("b2", "旧问题"),
    ];
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages, { prefetch: false }),
      { initialProps: { messages: sessionA }, wrapper: makeWrapper(vi.fn()) },
    );
    act(() => result.current.show(1));
    rerender({ messages: [...sessionA, user("u1b", "再问", 1)] });
    expect(result.current.layout.notes.find((note) => note.key === "u1b")?.cardN).toBe(1);
    rerender({ messages: sessionA });
    expect(result.current.layout.notes.find((note) => note.key === "u1")?.cardN).toBe(1);
    rerender({ messages: sessionB });
    expect(readAskedCardN()).toBe(2);
    expect(result.current.layout.notes.map((note) => [note.key, note.cardN])).toEqual([["b2", 1]]);
    rerender({ messages: [...sessionB, user("b3", "新问题", 2)] });
    expect(result.current.layout.notes.map((note) => [note.key, note.cardN])).toEqual([
      ["b2", 1],
      ["b3", 2],
    ]);
  });

  it("画布挂上时消息已经在、都没存过位置，4 节三条提问不全堆到第 4 节", () => {
    const messages: ChatMessage[] = [
      ...messagesOf(1, 2),
      user("q1", "第一问"),
      { id: "a2", role: "assistant", markdown: "", streaming: false, toolCalls: [call(3)] },
      user("q2", "第二问"),
      { id: "a3", role: "assistant", markdown: "", streaming: false, toolCalls: [call(4)] },
      user("q3", "第三问"),
    ];
    const { result } = renderHook(
      () => useArticle(messages, { prefetch: false }),
      { wrapper: makeWrapper(vi.fn()) },
    );
    expect(result.current.view?.current?.card.n).toBe(4);
    expect(result.current.layout.notes.map((note) => note.cardN)).toEqual([1, 2, 3]);
  });

  it("没有讲解卡时发布为空，有卡时发布正在看的节，卸载后清空", () => {
    const empty = renderHook(() => useArticle([], { prefetch: false }), {
      wrapper: makeWrapper(vi.fn()),
    });
    expect(readAskedCardN()).toBeNull();
    empty.unmount();
    const lesson = renderHook(() => useArticle(messagesOf(1, 2, 3), { prefetch: false }), {
      wrapper: makeWrapper(vi.fn()),
    });
    expect(readAskedCardN()).toBe(3);
    act(() => lesson.result.current.show(1));
    expect(readAskedCardN()).toBe(1);
    lesson.unmount();
    expect(readAskedCardN()).toBeNull();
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

describe("useArticle — 小题结果随下一张告诉学根", () => {
  it("答完第 1 张点下一张带上结果和 answers 标记，再发一次不重复报告", async () => {
    h.requestExercise.mockReset();
    h.requestExercise.mockResolvedValue({
      type: "exercise-reply",
      requestId: "x",
      ok: true,
      verdict: "right",
      text: "很好",
    });
    const send = vi.fn();
    const initial: ChatMessage[] = [
      { id: "a1", role: "assistant", markdown: "", streaming: true, toolCalls: [call(1)] },
    ];
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages),
      { initialProps: { messages: initial }, wrapper: makeWrapper(send) },
    );
    expect(send).not.toHaveBeenCalled();
    act(() => result.current.checks.setDraft(1, "卡 1 的小题", "我的答案"));
    act(() => result.current.checks.submit(1, "卡 1 的小题"));
    await waitFor(() => expect(result.current.checks.get(1, "卡 1 的小题").status).toBe("right"));
    act(() => result.current.next());
    expect(send).toHaveBeenCalledTimes(1);
    const first = String(send.mock.calls[0]?.[0]);
    expect(first).toContain("学习卡小题的结果");
    expect(first).toContain("下一张");
    expect(first).toContain("⟦xuegen:answers||学习卡小题⟧");
    const userAsk: ChatMessage = {
      id: "u1",
      role: "user",
      markdown: "下一张",
      streaming: false,
      toolCalls: [],
    };
    const reply: ChatMessage = {
      id: "a2",
      role: "assistant",
      markdown: "继续",
      streaming: false,
      toolCalls: [],
    };
    rerender({ messages: [...initial, userAsk, reply] });
    expect(result.current.writing).toBe(false);
    act(() => result.current.next());
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith("下一张");
  });

  it("没答题时照旧只发下一张", () => {
    const send = vi.fn();
    const initial: ChatMessage[] = [
      { id: "a1", role: "assistant", markdown: "", streaming: true, toolCalls: [call(1)] },
    ];
    const { result } = renderHook(() => useArticle(initial), { wrapper: makeWrapper(send) });
    act(() => result.current.next());
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("下一张");
  });
});

describe("useArticle — 学习设定 review 与 ahead", () => {
  it("review 关着时不发审核请求，状态保持 none", () => {
    h.requestLessonCall.mockReset();
    h.requestLessonCall.mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(
      () => useArticle(messagesOf(1), { prefetch: false, review: false }),
      { wrapper: makeWrapper(vi.fn()) },
    );
    expect(h.requestLessonCall).not.toHaveBeenCalled();
    const current = result.current.view?.current ?? null;
    if (current === null) throw new Error("no current card");
    expect(result.current.reviews.stateOf(current)).toEqual({ status: "none" });
  });

  it("review 关变开只审之后新出现的卡", async () => {
    h.requestLessonCall.mockReset();
    h.requestLessonCall.mockReturnValue(new Promise(() => undefined));
    const { result, rerender } = renderHook(
      ({ messages, review }: { messages: ChatMessage[]; review: boolean }) =>
        useArticle(messages, { prefetch: false, review }),
      { initialProps: { messages: messagesOf(1), review: false }, wrapper: makeWrapper(vi.fn()) },
    );
    expect(h.requestLessonCall).not.toHaveBeenCalled();
    rerender({ messages: messagesOf(1), review: true });
    expect(h.requestLessonCall).not.toHaveBeenCalled();
    const old = result.current.view?.current ?? null;
    if (old === null) throw new Error("no current card");
    expect(result.current.reviews.stateOf(old)).toEqual({ status: "none" });
    rerender({ messages: messagesOf(1, 2), review: true });
    await waitFor(() => expect(h.requestLessonCall).toHaveBeenCalledTimes(1));
    expect(h.requestLessonCall.mock.calls[0]?.[0]).toEqual({ kind: "review", toolCallId: "t2" });
  });

  it("prefetch 关着时点下一张照常发送", () => {
    const send = vi.fn();
    const { result } = renderHook(() => useArticle(messagesOf(1), { prefetch: false }), {
      wrapper: makeWrapper(send),
    });
    expect(send).not.toHaveBeenCalled();
    act(() => result.current.next());
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("下一张");
    expect(result.current.writing).toBe(true);
  });

  it("prefetch 从关变开立即补发一次，不重复发", () => {
    const send = vi.fn();
    const { rerender } = renderHook(
      ({ prefetch }: { prefetch: boolean }) => useArticle(messagesOf(1), { prefetch }),
      { initialProps: { prefetch: false }, wrapper: makeWrapper(send) },
    );
    expect(send).not.toHaveBeenCalled();
    rerender({ prefetch: true });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("下一张");
    rerender({ prefetch: true });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("prefetch 从开变关不再自动发，之后新卡也不发", () => {
    const send = vi.fn();
    const { rerender } = renderHook(
      ({ messages, prefetch }: { messages: ChatMessage[]; prefetch: boolean }) =>
        useArticle(messages, { prefetch }),
      { initialProps: { messages: messagesOf(1), prefetch: true }, wrapper: makeWrapper(send) },
    );
    expect(send).toHaveBeenCalledTimes(1);
    rerender({ messages: messagesOf(1), prefetch: false });
    rerender({ messages: messagesOf(1, 2), prefetch: false });
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("useArticle — 等回答和下课以后不自动写下一张", () => {
  const ASK: ToolCallView = {
    toolCallId: "ask-1",
    toolName: "ask_user",
    argsSummary: "",
    status: "success",
    ask: { question: "先走哪条？", options: [{ label: "甲" }, { label: "乙" }] },
  };
  const asked: ChatMessage = { id: "a2", role: "assistant", markdown: "", streaming: false, toolCalls: [ASK] };

  it("学根在等回答时不预发，点下一张也不发，免得被当成回答", () => {
    const send = vi.fn();
    const { result } = renderHook(() => useArticle([...messagesOf(1), asked]), { wrapper: makeWrapper(send) });
    act(() => result.current.next());
    expect(send).not.toHaveBeenCalled();
    expect(result.current.writing).toBe(false);
  });

  it("等回答时已经写好的下一张照样能翻", () => {
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages),
      { initialProps: { messages: messagesOf(1) }, wrapper: makeWrapper(vi.fn()) },
    );
    rerender({ messages: [...messagesOf(1, 2), asked] });
    act(() => result.current.next());
    expect(result.current.view?.current?.card.n).toBe(2);
  });

  it("下课以后重新打开不预发；撤销下课后恢复；自己点下一张仍会发", () => {
    const send = vi.fn();
    const close: ChatMessage = { id: "u1", role: "user", markdown: withActionMarker("下课了", "close-finish"), streaming: false, toolCalls: [] };
    const done: ChatMessage = { id: "a3", role: "assistant", markdown: "写完了", streaming: false, toolCalls: [] };
    const undo: ChatMessage = { id: "u2", role: "user", markdown: withActionMarker("撤销", "undo-close"), streaming: false, toolCalls: [] };
    const closed = [...messagesOf(1), close, done];
    const first = renderHook(() => useArticle(closed), { wrapper: makeWrapper(send) });
    expect(send).not.toHaveBeenCalled();
    act(() => first.result.current.next());
    expect(send).toHaveBeenCalledTimes(1);
    first.unmount();
    renderHook(() => useArticle([...closed, undo, { ...done, id: "a4" }]), { wrapper: makeWrapper(send) });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("学根还在忙时不把下一张排进队，空下来且没在问才补发", () => {
    const send = vi.fn();
    let streaming = true;
    function Wrapper({ children }: { children: ReactNode }) {
      return <AskContext.Provider value={{ messages: [], answer: vi.fn(), send, streaming }}>{children}</AskContext.Provider>;
    }
    const { rerender } = renderHook(({ messages }: { messages: ChatMessage[] }) => useArticle(messages), {
      initialProps: { messages: messagesOf(1) },
      wrapper: Wrapper,
    });
    expect(send).not.toHaveBeenCalled();
    streaming = false;
    rerender({ messages: [...messagesOf(1), asked] });
    expect(send).not.toHaveBeenCalled();
    const answered: ChatMessage = { id: "u9", role: "user", markdown: "我选：甲", streaming: false, toolCalls: [] };
    rerender({ messages: [...messagesOf(1), asked, answered, { ...asked, id: "a9", toolCalls: [], markdown: "好" }] });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("下课还没写完时点下一张不发", () => {
    const send = vi.fn();
    const close: ChatMessage = { id: "u1", role: "user", markdown: withActionMarker("下课了", "close-finish"), streaming: false, toolCalls: [] };
    function Wrapper({ children }: { children: ReactNode }) {
      return <AskContext.Provider value={{ messages: [], answer: vi.fn(), send, streaming: true }}>{children}</AskContext.Provider>;
    }
    const { result } = renderHook(() => useArticle([...messagesOf(1), close]), { wrapper: Wrapper });
    act(() => result.current.next());
    expect(send).not.toHaveBeenCalled();
    expect(result.current.writing).toBe(false);
  });
});

function sessionWrapper(sessionId: () => string | null, send: ReturnType<typeof vi.fn>) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <AskContext.Provider value={{ messages: [], answer: vi.fn(), send, sessionId: sessionId() }}>
        {children}
      </AskContext.Provider>
    );
  };
}

describe("useArticle — 历史重建、换课与撤回下一张 (#647)", () => {
  it("会话编号不变、历史重建换新消息编号：当前卡、作答、提示、批改、书和术语都还在，也不多发下一张", async () => {
    h.requestExercise.mockReset();
    h.requestExercise.mockImplementation((request: { kind: string }) =>
      Promise.resolve(
        request.kind === "hint"
          ? { type: "exercise-reply", requestId: "x", ok: true, text: "提示一" }
          : { type: "exercise-reply", requestId: "x", ok: true, verdict: "right", text: "很好" },
      ),
    );
    const send = vi.fn();
    const first = messagesOf(1, 2, 3);
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages, { review: false }),
      { initialProps: { messages: first }, wrapper: sessionWrapper(() => "S1", send) },
    );
    expect(send).toHaveBeenCalledTimes(1);
    act(() => result.current.show(1));
    const entry1 = result.current.view?.cards.find((entry) => entry.card.n === 1);
    if (entry1 === undefined) throw new Error("missing card 1");
    act(() => result.current.checks.setDraft(2, "第二题", "没交的草稿"));
    act(() => result.current.checks.hint(1, "第一题"));
    await waitFor(() => expect(result.current.checks.get(1, "第一题").hints).toEqual(["提示一"]));
    act(() => result.current.checks.setDraft(1, "第一题", "我的答案"));
    act(() => result.current.checks.submit(1, "第一题"));
    await waitFor(() => expect(result.current.checks.get(1, "第一题").status).toBe("right"));
    expect(result.current.checks.get(1, "第一题").feedback).toBe("很好");
    act(() => result.current.stack.open({ kind: "term", term: "空积", subject: null }, -1, "p:1"));
    act(() => result.current.stack.open({ kind: "card", n: 2 }, 0, "c:2"));
    act(() => result.current.reviews.dismiss(entry1));
    expect(result.current.reviews.dismissed(entry1)).toBe(true);
    const rebuilt = first.map((message) => ({ ...message, id: `${message.id}-new` }));
    rerender({ messages: rebuilt });
    expect(result.current.view?.current?.card.n).toBe(1);
    expect(result.current.checks.get(2, "第二题").draft).toBe("没交的草稿");
    expect(result.current.checks.get(1, "第一题").hints).toEqual(["提示一"]);
    expect(result.current.checks.get(1, "第一题").status).toBe("right");
    expect(result.current.checks.get(1, "第一题").feedback).toBe("很好");
    expect(result.current.stack.panes.map((pane) => pane.key)).toEqual(["term::空积", "card:2"]);
    const rebuilt1 = result.current.view?.cards.find((entry) => entry.card.n === 1);
    if (rebuilt1 === undefined) throw new Error("missing rebuilt card 1");
    expect(result.current.reviews.dismissed(rebuilt1)).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("段落小问答：等回答时重建编号也不丢，回答到了填上；历史也带着同一条时只显示一条", async () => {
    h.requestLessonCall.mockReset();
    let resolveAsk: (value: unknown) => void = () => undefined;
    h.requestLessonCall.mockReturnValue(
      new Promise((resolver) => {
        resolveAsk = resolver;
      }),
    );
    const send = vi.fn();
    const first = messagesOf(1);
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) =>
        useArticle(messages, { prefetch: false, review: false }),
      { initialProps: { messages: first }, wrapper: sessionWrapper(() => "S1", send) },
    );
    const entry = result.current.view?.current;
    if (entry === null || entry === undefined) throw new Error("missing card");
    act(() => result.current.asks.ask(entry, 0, "为什么？"));
    expect(result.current.asks.busy(entry, 0)).toBe(true);
    const rebuilt = first.map((message) => ({ ...message, id: `${message.id}-rebuilt` }));
    rerender({ messages: rebuilt });
    const entryAfter = result.current.view?.current;
    if (entryAfter === null || entryAfter === undefined) throw new Error("missing rebuilt card");
    expect(result.current.asks.busy(entryAfter, 0)).toBe(true);
    const note = {
      paragraph: 0,
      question: "为什么？",
      answer: "因为",
      at: "2026-12-20T03:00:00.000Z",
    };
    await act(async () => {
      resolveAsk({
        type: "lesson-call-reply",
        requestId: "x",
        toolCallId: entry.toolCallId,
        ok: true,
        kind: "ask",
        note,
      });
    });
    await waitFor(() => expect(result.current.asks.busy(entryAfter, 0)).toBe(false));
    expect(result.current.asks.notesOf(entryAfter)).toEqual([{ ...note, error: null }]);
    const withHistory = rebuilt.map((message) => ({
      ...message,
      id: `${message.id}-with-note`,
      toolCalls: message.toolCalls.map((call) =>
        call.card === undefined ? call : { ...call, card: { ...call.card, notes: [note] } },
      ),
    }));
    rerender({ messages: withHistory });
    const entryHistory = result.current.view?.current;
    if (entryHistory === null || entryHistory === undefined) throw new Error("missing history card");
    expect(result.current.asks.notesOf(entryHistory)).toHaveLength(1);
    expect(result.current.asks.notesOf(entryHistory)[0]).toMatchObject({
      question: "为什么？",
      answer: "因为",
    });
  });

  it("换到另一节课（会话编号变）清干净，当前卡是新课时最后一张", () => {
    let sessionId: string | null = "S1";
    const send = vi.fn();
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) =>
        useArticle(messages, { prefetch: false, review: false }),
      { initialProps: { messages: messagesOf(1, 2, 3) }, wrapper: sessionWrapper(() => sessionId, send) },
    );
    act(() => result.current.show(1));
    act(() => result.current.checks.setDraft(1, "题干", "草稿"));
    act(() => result.current.stack.open({ kind: "term", term: "空积", subject: null }, -1, "p:1"));
    const newLesson: ChatMessage[] = [
      { id: "b1", role: "assistant", markdown: "", streaming: false, toolCalls: [call(5), call(6)] },
    ];
    sessionId = "S2";
    rerender({ messages: newLesson });
    expect(result.current.view?.current?.card.n).toBe(6);
    expect(result.current.checks.get(1, "题干").draft).toBe("");
    expect(result.current.stack.panes).toEqual([]);
  });

  it("先换编号、后到消息：中间是旧消息时不清旧卡，也不自动预写", () => {
    let sessionId: string | null = "S1";
    const send = vi.fn();
    const first = messagesOf(1, 2, 3);
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages, { review: false }),
      { initialProps: { messages: first }, wrapper: sessionWrapper(() => sessionId, send) },
    );
    act(() => result.current.show(1));
    act(() => result.current.checks.setDraft(1, "题干", "草稿"));
    send.mockClear();
    sessionId = "S2";
    rerender({ messages: first });
    expect(send).not.toHaveBeenCalled();
    expect(result.current.checks.get(1, "题干").draft).toBe("");
    expect(result.current.view?.current?.card.n).toBe(3);
    const newLesson: ChatMessage[] = [
      { id: "b1", role: "assistant", markdown: "", streaming: false, toolCalls: [call(5), call(6)] },
    ];
    rerender({ messages: newLesson });
    expect(result.current.view?.current?.card.n).toBe(6);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("下一张");
  });

  it("先换编号、后到消息：中间是空消息时同样不预写，到了才是新课最后一张", () => {
    let sessionId: string | null = "S1";
    const send = vi.fn();
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages, { review: false }),
      { initialProps: { messages: messagesOf(1, 2, 3) }, wrapper: sessionWrapper(() => sessionId, send) },
    );
    send.mockClear();
    sessionId = "S2";
    rerender({ messages: [] });
    expect(send).not.toHaveBeenCalled();
    expect(result.current.view).toBeNull();
    const newLesson: ChatMessage[] = [
      { id: "b1", role: "assistant", markdown: "", streaming: false, toolCalls: [call(5), call(6)] },
    ];
    rerender({ messages: newLesson });
    expect(result.current.view?.current?.card.n).toBe(6);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("没有会话编号时仍按第一条消息编号：重建编号就算换课，当前卡到最后一张", () => {
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) =>
        useArticle(messages, { prefetch: false, review: false }),
      { initialProps: { messages: messagesOf(1, 2, 3) }, wrapper: sessionWrapper(() => null, vi.fn()) },
    );
    act(() => result.current.show(1));
    act(() => result.current.checks.setDraft(1, "题干", "草稿"));
    rerender({ messages: messagesOf(1, 2, 3).map((message) => ({ ...message, id: "a2" })) });
    expect(result.current.view?.current?.card.n).toBe(3);
    expect(result.current.checks.get(1, "题干").draft).toBe("");
  });

  it("自动预写的下一张被撤回后不自动重发，点生成下一节能再发", () => {
    const send = vi.fn();
    const initial = messagesOf(1);
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages, { review: false }),
      { initialProps: { messages: initial }, wrapper: sessionWrapper(() => "S1", send) },
    );
    expect(send).toHaveBeenCalledTimes(1);
    const askedNext: ChatMessage = {
      id: "u-next",
      role: "user",
      markdown: "下一张",
      streaming: false,
      toolCalls: [],
    };
    const streamingReply: ChatMessage = {
      id: "a-next",
      role: "assistant",
      markdown: "",
      streaming: true,
      toolCalls: [],
    };
    rerender({ messages: [...initial, askedNext, streamingReply] });
    const back = messagesOf(1).map((message) => ({ ...message, id: "a1-rebuilt" }));
    rerender({ messages: back });
    expect(send).toHaveBeenCalledTimes(1);
    act(() => result.current.next());
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith("下一张");
    expect(result.current.writing).toBe(true);
  });

  it("刚发出下一张、还没回显时不误清 pending", () => {
    const send = vi.fn();
    const initial = messagesOf(1);
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages, { review: false }),
      { initialProps: { messages: initial }, wrapper: makeWrapper(send) },
    );
    expect(send).toHaveBeenCalledTimes(1);
    rerender({ messages: messagesOf(1) });
    act(() => result.current.next());
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.current.writing).toBe(true);
    rerender({ messages: messagesOf(1, 2) });
    expect(result.current.view?.current?.card.n).toBe(2);
    expect(result.current.writing).toBe(false);
  });

  it("点生成下一节发出的下一张被撤回后也能再点", () => {
    const send = vi.fn();
    const initial = messagesOf(1);
    const { result, rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) =>
        useArticle(messages, { prefetch: false, review: false }),
      { initialProps: { messages: initial }, wrapper: sessionWrapper(() => "S1", send) },
    );
    act(() => result.current.next());
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.current.writing).toBe(true);
    rerender({
      messages: [
        ...initial,
        { id: "u-next", role: "user", markdown: "下一张", streaming: false, toolCalls: [] },
      ],
    });
    rerender({
      messages: [
        ...initial,
        { id: "u-next", role: "user", markdown: "下一张", streaming: false, toolCalls: [] },
        { id: "a-next", role: "assistant", markdown: "", streaming: true, toolCalls: [] },
      ],
    });
    rerender({ messages: messagesOf(1).map((message) => ({ ...message, id: "a1-rebuilt" })) });
    expect(result.current.writing).toBe(false);
    act(() => result.current.next());
    expect(send).toHaveBeenCalledTimes(2);
    expect(result.current.writing).toBe(true);
  });

  it("最后一条回答带 errorMessage 时不自动预写，重试答好以后恢复", () => {
    const send = vi.fn();
    const question = (id: string): ChatMessage => ({
      id,
      role: "user",
      markdown: "为什么？",
      streaming: false,
      toolCalls: [],
    });
    const error = (id: string): ChatMessage => ({
      id,
      role: "assistant",
      markdown: "",
      streaming: false,
      toolCalls: [],
      errorMessage: "模型返回错误",
    });
    const failed = [...messagesOf(1), question("u1"), error("a2")];
    const { rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages, { review: false }),
      { initialProps: { messages: failed }, wrapper: sessionWrapper(() => "S1", send) },
    );
    expect(send).not.toHaveBeenCalled();
    const rebuilt = failed.map((message, index) => ({ ...message, id: `${message.id}-${index}` }));
    rerender({ messages: rebuilt });
    expect(send).not.toHaveBeenCalled();
    const good: ChatMessage[] = [
      ...messagesOf(1),
      question("u2"),
      { id: "a3", role: "assistant", markdown: "答好了", streaming: false, toolCalls: [] },
    ];
    rerender({ messages: good });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("下一张");
  });

  it("重开后最后一条是失败时不自动预写下一张", () => {
    const send = vi.fn();
    const messages: ChatMessage[] = [
      ...messagesOf(1, 2),
      { id: "u9", role: "user", markdown: "第 2 张为什么这样？", streaming: false, toolCalls: [], askedCardN: 2 },
      {
        id: "a9",
        role: "assistant",
        markdown: "",
        streaming: false,
        toolCalls: [],
        errorMessage: "模型返回错误",
        provider: "deepseek",
      },
    ];
    renderHook(() => useArticle(messages, { review: false }), { wrapper: makeWrapper(send) });
    expect(send).not.toHaveBeenCalled();
  });

  it("重开后最后一条提问 unanswered 时不自动预写下一张", () => {
    const send = vi.fn();
    const messages: ChatMessage[] = [
      ...messagesOf(1, 2),
      {
        id: "u8",
        role: "user",
        markdown: "第 2 张这句怎么理解？",
        streaming: false,
        toolCalls: [],
        askedCardN: 2,
        unanswered: true,
      },
    ];
    const { result } = renderHook(() => useArticle(messages, { review: false }), {
      wrapper: makeWrapper(send),
    });
    expect(send).not.toHaveBeenCalled();
    expect(result.current.layout.notes[0]?.streaming).toBe(false);
  });

  it("提问出错后翻到最后一张再重试：退回重发的空当里不自动预写，答好才预写", () => {
    const send = vi.fn();
    const question: ChatMessage = { id: "u1", role: "user", markdown: "为什么？", streaming: false, toolCalls: [] };
    const answer = (extra: Partial<ChatMessage>): ChatMessage => ({
      id: "a2",
      role: "assistant",
      markdown: "",
      streaming: false,
      toolCalls: [],
      ...extra,
    });
    const { rerender } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) => useArticle(messages, { review: false }),
      {
        initialProps: { messages: [...messagesOf(1, 2), question, answer({ errorMessage: "模型返回错误" })] },
        wrapper: sessionWrapper(() => "S1", send),
      },
    );
    rerender({ messages: [...messagesOf(1, 2), question] });
    expect(send).not.toHaveBeenCalled();
    rerender({ messages: [...messagesOf(1, 2), question, answer({ streaming: true })] });
    expect(send).not.toHaveBeenCalled();
    rerender({ messages: [...messagesOf(1, 2), question, answer({ markdown: "答好了" })] });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("最后一条出错时自己点生成下一节照发", () => {
    const send = vi.fn();
    const failed: ChatMessage[] = [
      ...messagesOf(1),
      { id: "u1", role: "user", markdown: "为什么？", streaming: false, toolCalls: [] },
      { id: "a2", role: "assistant", markdown: "", streaming: false, toolCalls: [], errorMessage: "模型返回错误" },
    ];
    const { result } = renderHook(
      ({ messages }: { messages: ChatMessage[] }) =>
        useArticle(messages, { prefetch: false, review: false }),
      { initialProps: { messages: failed }, wrapper: sessionWrapper(() => "S1", send) },
    );
    act(() => result.current.next());
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("下一张");
  });
});

describe("useArticle — 问不了时不发下一张，好了恢复", () => {
  it("canAsk 为 false 时自动预写不发，恢复后发一次", () => {
    const send = vi.fn();
    const { rerender } = renderHook(
      ({ canAsk }: { canAsk: boolean }) =>
        useArticle(messagesOf(1), { prefetch: true, review: false, canAsk }),
      { initialProps: { canAsk: false }, wrapper: makeWrapper(send) },
    );
    expect(send).not.toHaveBeenCalled();
    rerender({ canAsk: false });
    expect(send).not.toHaveBeenCalled();
    rerender({ canAsk: true });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("下一张");
  });

  it("canAsk 为 false 时 next 不发也不停在正在写，恢复后能点", () => {
    const send = vi.fn();
    const { result, rerender } = renderHook(
      ({ canAsk }: { canAsk: boolean }) =>
        useArticle(messagesOf(1), { prefetch: false, review: false, canAsk }),
      { initialProps: { canAsk: false }, wrapper: makeWrapper(send) },
    );
    act(() => result.current.next());
    expect(send).not.toHaveBeenCalled();
    expect(result.current.writing).toBe(false);
    rerender({ canAsk: true });
    act(() => result.current.next());
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("下一张");
    expect(result.current.writing).toBe(true);
  });
});
