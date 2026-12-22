import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { LessonReview, LessonReviewIssue } from "@shared/lesson-calls.js";
import type { ArticleCard } from "./cards.js";
import { AskContext } from "../chat/ask-context.js";

const h = vi.hoisted(() => ({ requestLessonCall: vi.fn() }));

vi.mock("./request.js", () => ({ requestLessonCall: h.requestLessonCall }));

import { useReviews } from "./use-reviews.js";

function issue(claim: string): LessonReviewIssue {
  return { claim, book: "原书对照", fix: "按原书改" };
}

function review(verdict: LessonReview["verdict"], issues: LessonReviewIssue[] = []): LessonReview {
  return { verdict, issues, model: "m", same: false };
}

function card(
  n: number,
  options: { toolCallId?: string; review?: LessonReview; status?: ArticleCard["status"] } = {},
): ArticleCard {
  return {
    toolCallId: options.toolCallId ?? `t${n}`,
    messageId: "a1",
    status: options.status ?? "success",
    card: {
      n,
      title: `卡 ${n}`,
      covers: [],
      paragraphs: ["甲"],
      terms: [],
      ...(options.review !== undefined ? { review: options.review } : {}),
    },
  };
}

function makeWrapper(send: ReturnType<typeof vi.fn>) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <AskContext.Provider value={{ messages: [], answer: vi.fn(), send }}>{children}</AskContext.Provider>
    );
  };
}

describe("useReviews", () => {
  beforeEach(() => {
    h.requestLessonCall.mockReset();
  });

  it("成功卡自动发一次审核，不重复发", async () => {
    h.requestLessonCall.mockReturnValue(new Promise(() => undefined));
    const entry = card(1);
    const { result, rerender } = renderHook(
      ({ list }: { list: ArticleCard[] }) => useReviews(list, "s1", "sid-1"),
      { initialProps: { list: [entry] } },
    );
    await waitFor(() => expect(h.requestLessonCall).toHaveBeenCalledTimes(1));
    expect(h.requestLessonCall).toHaveBeenCalledWith(
      { kind: "review", toolCallId: "t1", sessionId: "sid-1" },
      180000,
    );
    expect(result.current.stateOf(entry)).toEqual({ status: "checking" });
    rerender({ list: [card(1)] });
    expect(h.requestLessonCall).toHaveBeenCalledTimes(1);
  });

  it("没成功的卡不发；有历史 review 的卡不发，状态是 done", async () => {
    h.requestLessonCall.mockReturnValue(new Promise(() => undefined));
    const running = card(1, { status: "running" });
    const historyReview = review("ok");
    const reviewed = card(2, { review: historyReview });
    const { result } = renderHook(() => useReviews([running, reviewed], "s1", null));
    expect(h.requestLessonCall).not.toHaveBeenCalled();
    expect(result.current.stateOf(running)).toEqual({ status: "none" });
    expect(result.current.stateOf(reviewed)).toEqual({ status: "done", review: historyReview });
  });

  it("同时最多审核 2 张，其余排队，完成一张再发下一张", async () => {
    const resolvers: Array<(value: unknown) => void> = [];
    h.requestLessonCall.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const entries = [card(1), card(2), card(3)];
    const { result } = renderHook(() => useReviews(entries, "s1", null));
    expect(h.requestLessonCall).toHaveBeenCalledTimes(2);
    expect(h.requestLessonCall.mock.calls.map((call) => call[0])).toEqual([
      { kind: "review", toolCallId: "t1" },
      { kind: "review", toolCallId: "t2" },
    ]);
    expect(result.current.stateOf(entries[2]!)).toEqual({ status: "checking" });
    const ok = review("ok");
    await act(async () => {
      resolvers[0]?.({
        type: "lesson-call-reply",
        requestId: "x",
        toolCallId: "t1",
        ok: true,
        kind: "review",
        review: ok,
      });
    });
    await waitFor(() => expect(h.requestLessonCall).toHaveBeenCalledTimes(3));
    expect(h.requestLessonCall.mock.calls[2]?.[0]).toEqual({ kind: "review", toolCallId: "t3" });
    expect(result.current.stateOf(entries[0]!)).toEqual({ status: "done", review: ok });
  });

  it("fix 发出的文本含存疑句子和「n 不变」，同一张卡连点只发一次", () => {
    const send = vi.fn();
    const entry = card(2, {
      review: review("doubt", [
        { claim: "上下限可以不同", book: "同一组上下限 m、n", fix: "三条都用同一组上下限" },
      ]),
    });
    const { result } = renderHook(() => useReviews([entry], "s1", null), {
      wrapper: makeWrapper(send),
    });
    act(() => {
      result.current.fix(entry);
      result.current.fix(entry);
    });
    expect(send).toHaveBeenCalledTimes(1);
    const text = String(send.mock.calls[0]?.[0]);
    expect(text).toContain("第 2 张学习卡对照原书有存疑");
    expect(text).toContain("卡里写「上下限可以不同」");
    expect(text).toContain("同一组上下限 m、n");
    expect(text).toContain("三条都用同一组上下限");
    expect(text).toContain("重新交第 2 张（n 不变）");
    expect(text).toContain("⟦xuegen:answers||按原书改第 2 张⟧");
  });

  it("模型重交新卡（新 toolCallId、没有 review）后自动再审", async () => {
    h.requestLessonCall.mockReturnValue(new Promise(() => undefined));
    const send = vi.fn();
    const oldCard = card(1, { review: review("doubt", [issue("甲")]) });
    const { result, rerender } = renderHook(
      ({ list }: { list: ArticleCard[] }) => useReviews(list, "s1", null),
      { initialProps: { list: [oldCard] }, wrapper: makeWrapper(send) },
    );
    expect(h.requestLessonCall).not.toHaveBeenCalled();
    act(() => result.current.fix(oldCard));
    expect(send).toHaveBeenCalledTimes(1);
    const fresh = card(1, { toolCallId: "t1b" });
    rerender({ list: [fresh] });
    await waitFor(() => expect(h.requestLessonCall).toHaveBeenCalledTimes(1));
    expect(h.requestLessonCall.mock.calls[0]?.[0]).toEqual({ kind: "review", toolCallId: "t1b" });
    expect(result.current.stateOf(fresh)).toEqual({ status: "checking" });
  });

  it("失败记成 failed；dismiss 记住卡片", async () => {
    h.requestLessonCall.mockResolvedValue({
      type: "lesson-call-reply",
      requestId: "x",
      toolCallId: "t1",
      ok: false,
      error: "超时",
    });
    const entry = card(1);
    const { result } = renderHook(() => useReviews([entry], "s1", null));
    await waitFor(() => expect(result.current.stateOf(entry)).toEqual({ status: "failed", error: "超时" }));
    expect(result.current.dismissed(entry)).toBe(false);
    act(() => result.current.dismiss(entry));
    expect(result.current.dismissed(entry)).toBe(true);
  });

  it("sessionKey 变了清空本地记录，重新发起审核", async () => {
    h.requestLessonCall.mockReturnValue(new Promise(() => undefined));
    const entry = card(1);
    const { result, rerender } = renderHook(
      ({ key }: { key: string }) => useReviews([entry], key, null),
      { initialProps: { key: "s1" } },
    );
    await waitFor(() => expect(h.requestLessonCall).toHaveBeenCalledTimes(1));
    act(() => result.current.dismiss(entry));
    expect(result.current.dismissed(entry)).toBe(true);
    rerender({ key: "s2" });
    await waitFor(() => expect(h.requestLessonCall).toHaveBeenCalledTimes(2));
    expect(result.current.dismissed(entry)).toBe(false);
  });
});

describe("useReviews — 学习设定 review", () => {
  beforeEach(() => {
    h.requestLessonCall.mockReset();
  });

  it("关着：不发审核请求，状态保持 none；已有审核结果的卡照旧显示", () => {
    h.requestLessonCall.mockReturnValue(new Promise(() => undefined));
    const fresh = card(1);
    const ok = review("ok");
    const reviewed = card(2, { review: ok });
    const { result, rerender } = renderHook(
      ({ list }: { list: ArticleCard[] }) => useReviews(list, "s1", null, false),
      { initialProps: { list: [fresh, reviewed] } },
    );
    expect(h.requestLessonCall).not.toHaveBeenCalled();
    expect(result.current.stateOf(fresh)).toEqual({ status: "none" });
    expect(result.current.stateOf(reviewed)).toEqual({ status: "done", review: ok });
    const later = card(3);
    rerender({ list: [fresh, reviewed, later] });
    expect(h.requestLessonCall).not.toHaveBeenCalled();
    expect(result.current.stateOf(later)).toEqual({ status: "none" });
  });

  it("关变开：只审之后新出现的卡，不补审以前的", async () => {
    h.requestLessonCall.mockReturnValue(new Promise(() => undefined));
    const old = card(1);
    const { result, rerender } = renderHook(
      ({ list, enabled }: { list: ArticleCard[]; enabled: boolean }) =>
        useReviews(list, "s1", null, enabled),
      { initialProps: { list: [old], enabled: false } },
    );
    expect(h.requestLessonCall).not.toHaveBeenCalled();
    rerender({ list: [old], enabled: true });
    expect(h.requestLessonCall).not.toHaveBeenCalled();
    expect(result.current.stateOf(old)).toEqual({ status: "none" });
    const fresh = card(2);
    rerender({ list: [old, fresh], enabled: true });
    await waitFor(() => expect(h.requestLessonCall).toHaveBeenCalledTimes(1));
    expect(h.requestLessonCall.mock.calls[0]?.[0]).toEqual({ kind: "review", toolCallId: "t2" });
    expect(result.current.stateOf(old)).toEqual({ status: "none" });
    expect(result.current.stateOf(fresh)).toEqual({ status: "checking" });
  });

  it("开变关：排队没发的丢掉，已发的照收", async () => {
    const resolvers: Array<(value: unknown) => void> = [];
    h.requestLessonCall.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const entries = [card(1), card(2), card(3)];
    const { result, rerender } = renderHook(
      ({ list, enabled }: { list: ArticleCard[]; enabled: boolean }) =>
        useReviews(list, "s1", null, enabled),
      { initialProps: { list: entries, enabled: true } },
    );
    expect(h.requestLessonCall).toHaveBeenCalledTimes(2);
    expect(result.current.stateOf(entries[2]!)).toEqual({ status: "checking" });
    rerender({ list: entries, enabled: false });
    expect(result.current.stateOf(entries[2]!)).toEqual({ status: "none" });
    const ok = review("ok");
    await act(async () => {
      resolvers[0]?.({
        type: "lesson-call-reply",
        requestId: "x",
        toolCallId: "t1",
        ok: true,
        kind: "review",
        review: ok,
      });
    });
    expect(h.requestLessonCall).toHaveBeenCalledTimes(2);
    expect(result.current.stateOf(entries[0]!)).toEqual({ status: "done", review: ok });
    expect(result.current.stateOf(entries[2]!)).toEqual({ status: "none" });
  });
});
