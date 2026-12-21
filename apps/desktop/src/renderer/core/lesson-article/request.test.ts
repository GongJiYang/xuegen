import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  listener: null as null | ((event: unknown) => void),
  unsubscribe: vi.fn(),
  send: vi.fn(),
}));

vi.mock("../client.js", () => ({
  subscribe: (listener: (event: unknown) => void) => {
    h.listener = listener;
    return h.unsubscribe;
  },
  send: h.send,
}));

import { requestLessonCall } from "./request.js";

function sentRequestId(): string {
  const request = h.send.mock.calls[0]?.[0] as { requestId: string } | undefined;
  if (!request) throw new Error("no request sent");
  return request.requestId;
}

function askRequest(): { kind: "ask"; toolCallId: string; paragraph: number; question: string } {
  return { kind: "ask", toolCallId: "t1", paragraph: 0, question: "为什么？" };
}

describe("requestLessonCall", () => {
  beforeEach(() => {
    h.listener = null;
    h.unsubscribe.mockReset();
    h.send.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves the reply that carries the same requestId", async () => {
    const result = requestLessonCall(askRequest());
    const requestId = sentRequestId();
    expect(requestId.startsWith("lc-")).toBe(true);
    const note = { paragraph: 0, question: "为什么？", answer: "因为", at: "2026-12-20T00:00:00.000Z" };
    h.listener?.({
      type: "lesson-call-reply",
      requestId,
      toolCallId: "t1",
      ok: true,
      kind: "ask",
      note,
    });
    await expect(result).resolves.toEqual({
      type: "lesson-call-reply",
      requestId,
      toolCallId: "t1",
      ok: true,
      kind: "ask",
      note,
    });
    expect(h.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("ignores replies for another requestId", async () => {
    requestLessonCall(askRequest());
    h.listener?.({
      type: "lesson-call-reply",
      requestId: "other",
      toolCallId: "t1",
      ok: false,
      error: "坏了",
    });
    expect(h.unsubscribe).not.toHaveBeenCalled();
  });

  it("resolves a timeout error with the request's toolCallId and unsubscribes", async () => {
    vi.useFakeTimers();
    const result = requestLessonCall(askRequest(), 1000);
    vi.advanceTimersByTime(1000);
    await expect(result).resolves.toEqual({
      type: "lesson-call-reply",
      requestId: sentRequestId(),
      toolCallId: "t1",
      ok: false,
      error: "超时",
    });
    expect(h.unsubscribe).toHaveBeenCalledTimes(1);
  });
});
