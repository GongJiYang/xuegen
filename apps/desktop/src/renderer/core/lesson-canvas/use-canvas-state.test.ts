import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LessonCallReply } from "@shared/lesson-calls.js";
import { emptyCanvasState, type CanvasState } from "@shared/lesson-canvas.js";
import { canvasStrings } from "./strings.js";

const h = vi.hoisted(() => ({ requestLessonCall: vi.fn() }));

vi.mock("../lesson-article/request.js", () => ({ requestLessonCall: h.requestLessonCall }));

import { CANVAS_SAVE_DELAY, useCanvasState } from "./use-canvas-state.js";

const loaded: CanvasState = {
  version: 1,
  positions: { "note:1": { x: 10, y: 20 } },
  colors: { "note:1": "2" },
  notes: [{ id: "note:1", parent: null, paragraph: 0, quote: null, text: "甲", shape: "box" }],
  links: [],
};

function loadReply(state: CanvasState): LessonCallReply {
  return {
    type: "lesson-call-reply",
    requestId: "x",
    toolCallId: "canvas",
    ok: true,
    kind: "canvas",
    state,
  };
}

function saveReply(state: CanvasState): LessonCallReply {
  return loadReply(state);
}

function failReply(): LessonCallReply {
  return {
    type: "lesson-call-reply",
    requestId: "x",
    toolCallId: "canvas",
    ok: false,
    error: "没存上",
  };
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

function callsOfKind(kind: string): Array<[Record<string, unknown>, number?]> {
  return h.requestLessonCall.mock.calls.filter((args) => args[0]?.kind === kind) as Array<
    [Record<string, unknown>, number?]
  >;
}

describe("useCanvasState", () => {
  beforeEach(() => {
    h.requestLessonCall.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("未启用或没有会话时不发请求，直接是空的 ready 状态", () => {
    const disabled = renderHook(() => useCanvasState("s1", false, null));
    expect(disabled.result.current.state).toEqual(emptyCanvasState());
    expect(disabled.result.current.ready).toBe(true);
    const noSession = renderHook(() => useCanvasState(null, true, null));
    expect(noSession.result.current.state).toEqual(emptyCanvasState());
    expect(noSession.result.current.ready).toBe(true);
    expect(h.requestLessonCall).not.toHaveBeenCalled();
  });

  it("启用后发 canvas-load，拿到状态后 ready", async () => {
    h.requestLessonCall.mockResolvedValue(loadReply(loaded));
    const { result } = renderHook(() => useCanvasState("s1", true, null));
    expect(result.current.ready).toBe(false);
    expect(result.current.state).toEqual(emptyCanvasState());
    expect(h.requestLessonCall).toHaveBeenCalledWith(
      { kind: "canvas-load", toolCallId: "canvas" },
      10000,
    );
    await settle();
    expect(result.current.ready).toBe(true);
    expect(result.current.state).toEqual(loaded);
  });

  it("加载失败回到空状态且 ready", async () => {
    h.requestLessonCall.mockResolvedValue(failReply());
    const { result } = renderHook(() => useCanvasState("s1", true, null));
    await settle();
    expect(result.current.ready).toBe(true);
    expect(result.current.state).toEqual(emptyCanvasState());
  });

  it("旧会话的回复被丢掉，新会话的回复生效", async () => {
    const resolvers: Array<(reply: LessonCallReply) => void> = [];
    h.requestLessonCall.mockImplementation(
      () =>
        new Promise<LessonCallReply>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const { result, rerender } = renderHook(
      ({ key }: { key: string }) => useCanvasState(key, true, null),
      { initialProps: { key: "s1" } },
    );
    rerender({ key: "s2" });
    const nextState: CanvasState = { ...emptyCanvasState(), colors: { "note:1": "3" } };
    await act(async () => {
      resolvers[0]?.(loadReply(loaded));
      await Promise.resolve();
    });
    expect(result.current.ready).toBe(false);
    expect(result.current.state).toEqual(emptyCanvasState());
    await act(async () => {
      resolvers[1]?.(loadReply(nextState));
      await Promise.resolve();
    });
    expect(result.current.ready).toBe(true);
    expect(result.current.state).toEqual(nextState);
  });

  it("dispatch 立即更新，1500ms 后只发一次 save", async () => {
    vi.useFakeTimers();
    h.requestLessonCall.mockImplementation((request: { kind: string }) =>
      Promise.resolve(request.kind === "canvas-load" ? loadReply(loaded) : saveReply(loaded)),
    );
    const { result } = renderHook(() => useCanvasState("s1", true, null));
    await settle();
    act(() => result.current.dispatch({ type: "move", id: "note:1", to: { x: 5, y: 6 } }));
    const moved = { ...loaded, positions: { "note:1": { x: 5, y: 6 } } };
    expect(result.current.state).toEqual(moved);
    expect(callsOfKind("canvas-save")).toHaveLength(0);
    act(() => vi.advanceTimersByTime(CANVAS_SAVE_DELAY - 1));
    expect(callsOfKind("canvas-save")).toHaveLength(0);
    await act(async () => {
      vi.advanceTimersByTime(1);
      await Promise.resolve();
    });
    expect(callsOfKind("canvas-save")).toHaveLength(1);
    expect(callsOfKind("canvas-save")[0]?.[0]).toEqual({
      kind: "canvas-save",
      toolCallId: "canvas",
      state: moved,
    });
  });

  it("连续 dispatch 合并成一次，发最后一个状态", async () => {
    vi.useFakeTimers();
    h.requestLessonCall.mockImplementation((request: { kind: string }) =>
      Promise.resolve(request.kind === "canvas-load" ? loadReply(loaded) : saveReply(loaded)),
    );
    const { result } = renderHook(() => useCanvasState("s1", true, null));
    await settle();
    act(() => result.current.dispatch({ type: "move", id: "note:1", to: { x: 1, y: 1 } }));
    act(() => vi.advanceTimersByTime(1000));
    act(() => result.current.dispatch({ type: "color", id: "note:1", color: "4" }));
    act(() => vi.advanceTimersByTime(1000));
    expect(callsOfKind("canvas-save")).toHaveLength(0);
    await act(async () => {
      vi.advanceTimersByTime(CANVAS_SAVE_DELAY - 1000);
      await Promise.resolve();
    });
    const saves = callsOfKind("canvas-save");
    expect(saves).toHaveLength(1);
    expect(saves[0]?.[0]?.state).toEqual({
      ...loaded,
      positions: { "note:1": { x: 1, y: 1 } },
      colors: { "note:1": "4" },
    });
  });

  it("卸载时把没发出去的改动立刻存一次", async () => {
    vi.useFakeTimers();
    h.requestLessonCall.mockImplementation((request: { kind: string }) =>
      Promise.resolve(request.kind === "canvas-load" ? loadReply(loaded) : saveReply(loaded)),
    );
    const { result, unmount } = renderHook(() => useCanvasState("s1", true, null));
    await settle();
    act(() => result.current.dispatch({ type: "move", id: "note:1", to: { x: 7, y: 8 } }));
    expect(callsOfKind("canvas-save")).toHaveLength(0);
    unmount();
    const saves = callsOfKind("canvas-save");
    expect(saves).toHaveLength(1);
    expect(saves[0]?.[0]).toEqual({
      kind: "canvas-save",
      toolCallId: "canvas",
      state: { ...loaded, positions: { "note:1": { x: 7, y: 8 } } },
    });
  });

  it("切会话时把旧会话没发出去的改动立刻存一次，再加载新会话", async () => {
    vi.useFakeTimers();
    h.requestLessonCall.mockImplementation((request: { kind: string }) =>
      Promise.resolve(request.kind === "canvas-load" ? loadReply(loaded) : saveReply(loaded)),
    );
    const { result, rerender } = renderHook(
      ({ key }: { key: string }) => useCanvasState(key, true, null),
      { initialProps: { key: "s1" } },
    );
    await settle();
    act(() => result.current.dispatch({ type: "move", id: "note:1", to: { x: 9, y: 9 } }));
    rerender({ key: "s2" });
    expect(callsOfKind("canvas-save")).toHaveLength(1);
    expect(callsOfKind("canvas-load")).toHaveLength(2);
    expect(result.current.state).toEqual(emptyCanvasState());
  });

  it("canvas-load 和 canvas-save 带上当前 sessionId", async () => {
    vi.useFakeTimers();
    h.requestLessonCall.mockImplementation((request: { kind: string }) =>
      Promise.resolve(request.kind === "canvas-load" ? loadReply(loaded) : saveReply(loaded)),
    );
    const { result } = renderHook(() => useCanvasState("s1", true, "sid-1"));
    expect(h.requestLessonCall).toHaveBeenCalledWith(
      { kind: "canvas-load", toolCallId: "canvas", sessionId: "sid-1" },
      10000,
    );
    await settle();
    act(() => result.current.dispatch({ type: "move", id: "note:1", to: { x: 5, y: 6 } }));
    await act(async () => {
      vi.advanceTimersByTime(CANVAS_SAVE_DELAY);
      await Promise.resolve();
    });
    const saves = callsOfKind("canvas-save");
    expect(saves).toHaveLength(1);
    expect(saves[0]?.[0]?.sessionId).toBe("sid-1");
  });

  it("dispatch 后 sessionId 变了再 flush，发出去的是旧 sessionId", async () => {
    vi.useFakeTimers();
    h.requestLessonCall.mockImplementation((request: { kind: string }) =>
      Promise.resolve(request.kind === "canvas-load" ? loadReply(loaded) : saveReply(loaded)),
    );
    const { result, rerender, unmount } = renderHook(
      ({ sid }: { sid: string | null }) => useCanvasState("s1", true, sid),
      { initialProps: { sid: "sid-1" } },
    );
    await settle();
    act(() => result.current.dispatch({ type: "move", id: "note:1", to: { x: 9, y: 9 } }));
    rerender({ sid: "sid-2" });
    unmount();
    const saves = callsOfKind("canvas-save");
    expect(saves).toHaveLength(1);
    expect(saves[0]?.[0]?.sessionId).toBe("sid-1");
  });

  it("save 失败显示错误，下一次成功清掉；进行中 saving 为真", async () => {
    vi.useFakeTimers();
    const resolvers: Array<(reply: LessonCallReply) => void> = [];
    h.requestLessonCall.mockImplementation((request: { kind: string }) => {
      if (request.kind === "canvas-load") return Promise.resolve(loadReply(loaded));
      return new Promise<LessonCallReply>((resolve) => {
        resolvers.push(resolve);
      });
    });
    const { result } = renderHook(() => useCanvasState("s1", true, null));
    await settle();
    act(() => result.current.dispatch({ type: "move", id: "note:1", to: { x: 1, y: 2 } }));
    act(() => vi.advanceTimersByTime(CANVAS_SAVE_DELAY));
    expect(result.current.saving).toBe(true);
    await act(async () => {
      resolvers[0]?.(failReply());
      await Promise.resolve();
    });
    expect(result.current.saving).toBe(false);
    expect(result.current.error).toBe(canvasStrings.saveFailed);
    const moved = result.current.state;
    act(() => result.current.dispatch({ type: "color", id: "note:1", color: "5" }));
    act(() => vi.advanceTimersByTime(CANVAS_SAVE_DELAY));
    await act(async () => {
      resolvers[1]?.(saveReply(moved));
      await Promise.resolve();
    });
    expect(result.current.error).toBeNull();
  });

  it("ready 之前 dispatch 只改界面，不发 save", async () => {
    vi.useFakeTimers();
    h.requestLessonCall.mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useCanvasState("s1", true, null));
    act(() => result.current.dispatch({ type: "move", id: "note:1", to: { x: 1, y: 1 } }));
    act(() => vi.advanceTimersByTime(CANVAS_SAVE_DELAY * 2));
    expect(callsOfKind("canvas-save")).toHaveLength(0);
    expect(result.current.state.positions["note:1"]).toEqual({ x: 1, y: 1 });
  });
});
