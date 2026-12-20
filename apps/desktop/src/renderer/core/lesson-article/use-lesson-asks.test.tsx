import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ArticleCard } from "./cards.js";

const h = vi.hoisted(() => ({ requestLessonCall: vi.fn() }));

vi.mock("./request.js", () => ({ requestLessonCall: h.requestLessonCall }));

import { useLessonAsks } from "./use-lesson-asks.js";

function card(n = 1, notes?: ArticleCard["card"]["notes"]): ArticleCard {
  return {
    toolCallId: `t${n}`,
    messageId: "a1",
    status: "success",
    card: {
      n,
      title: `卡 ${n}`,
      covers: [],
      paragraphs: ["甲", "乙"],
      terms: [],
      ...(notes !== undefined ? { notes } : {}),
    },
  };
}

describe("useLessonAsks", () => {
  beforeEach(() => {
    h.requestLessonCall.mockReset();
  });

  it("notesOf 把历史 notes 转成问答，按 at 排序", () => {
    const history = [
      { paragraph: 1, question: "晚的", answer: "晚答", at: "2026-12-20T02:00:00.000Z" },
      { paragraph: 0, question: "早的", answer: "早答", at: "2026-12-20T01:00:00.000Z" },
    ];
    const { result } = renderHook(() => useLessonAsks("s1", null));
    expect(result.current.notesOf(card(1, history))).toEqual([
      { paragraph: 0, question: "早的", answer: "早答", error: null, at: "2026-12-20T01:00:00.000Z" },
      { paragraph: 1, question: "晚的", answer: "晚答", error: null, at: "2026-12-20T02:00:00.000Z" },
    ]);
  });

  it("ask 先放一条在回答的，再按回复的 note 替换；带 sessionId", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    h.requestLessonCall.mockReturnValue(
      new Promise((resolver) => {
        resolve = resolver;
      }),
    );
    const { result } = renderHook(() => useLessonAsks("s1", "sid-1"));
    const entry = card(1);
    act(() => result.current.ask(entry, 1, "  为什么？ "));
    expect(h.requestLessonCall).toHaveBeenCalledWith({
      kind: "ask",
      toolCallId: "t1",
      paragraph: 1,
      question: "为什么？",
      sessionId: "sid-1",
    });
    expect(result.current.busy(entry, 1)).toBe(true);
    expect(result.current.notesOf(entry)).toEqual([
      expect.objectContaining({ paragraph: 1, question: "为什么？", answer: null, error: null }),
    ]);
    act(() => result.current.ask(entry, 1, "再问"));
    expect(h.requestLessonCall).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolve({
        type: "lesson-call-reply",
        requestId: "x",
        toolCallId: "t1",
        ok: true,
        kind: "ask",
        note: { paragraph: 1, question: "为什么？", answer: "因为", at: "2026-12-20T03:00:00.000Z" },
      });
    });
    await waitFor(() => expect(result.current.busy(entry, 1)).toBe(false));
    expect(result.current.notesOf(entry)).toEqual([
      {
        paragraph: 1,
        question: "为什么？",
        answer: "因为",
        error: null,
        at: "2026-12-20T03:00:00.000Z",
      },
    ]);
  });

  it("空问题或正在问时不发请求；失败记在 error", async () => {
    h.requestLessonCall.mockResolvedValue({
      type: "lesson-call-reply",
      requestId: "x",
      toolCallId: "t1",
      ok: false,
      error: "超时",
    });
    const { result } = renderHook(() => useLessonAsks("s1", null));
    const entry = card(1);
    act(() => result.current.ask(entry, 0, "   "));
    expect(h.requestLessonCall).not.toHaveBeenCalled();
    act(() => result.current.ask(entry, 0, "问一下"));
    await waitFor(() => expect(result.current.busy(entry, 0)).toBe(false));
    expect(result.current.notesOf(entry)[0]).toEqual(
      expect.objectContaining({ paragraph: 0, question: "问一下", answer: null, error: "超时" }),
    );
  });

  it("同一个 at 同一段同一问题只留一条", async () => {
    const note = {
      paragraph: 0,
      question: "为什么？",
      answer: "因为",
      at: "2026-12-20T03:00:00.000Z",
    };
    h.requestLessonCall.mockResolvedValue({
      type: "lesson-call-reply",
      requestId: "x",
      toolCallId: "t1",
      ok: true,
      kind: "ask",
      note,
    });
    const { result } = renderHook(() => useLessonAsks("s1", null));
    const entry = card(1);
    act(() => result.current.ask(entry, 0, "为什么？"));
    await waitFor(() => expect(result.current.busy(entry, 0)).toBe(false));
    const reopened = card(1, [note]);
    expect(result.current.notesOf(reopened)).toHaveLength(1);
  });

  it("sessionKey 变了清空本地新问的", () => {
    h.requestLessonCall.mockReturnValue(new Promise(() => undefined));
    const { result, rerender } = renderHook(
      ({ key }: { key: string }) => useLessonAsks(key, null),
      { initialProps: { key: "s1" } },
    );
    const entry = card(1);
    act(() => result.current.ask(entry, 0, "问一下"));
    expect(result.current.notesOf(entry)).toHaveLength(1);
    rerender({ key: "s2" });
    expect(result.current.notesOf(entry)).toEqual([]);
  });
});
