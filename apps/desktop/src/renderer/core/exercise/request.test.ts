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

import { requestExercise } from "./request.js";

function sentRequestId(): string {
  const request = h.send.mock.calls[0]?.[0] as { requestId: string } | undefined;
  if (!request) throw new Error("no request sent");
  return request.requestId;
}

describe("requestExercise", () => {
  beforeEach(() => {
    h.listener = null;
    h.unsubscribe.mockReset();
    h.send.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves the reply that carries the same requestId", async () => {
    const result = requestExercise({ kind: "grade", question: "q", answer: "a" });
    const requestId = sentRequestId();
    expect(requestId.startsWith("ex-")).toBe(true);

    h.listener?.({ type: "exercise-reply", requestId, ok: true, text: "好" });
    await expect(result).resolves.toEqual({ type: "exercise-reply", requestId, ok: true, text: "好" });
    expect(h.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("ignores replies for another requestId", async () => {
    requestExercise({ kind: "grade", question: "q", answer: "a" });
    h.listener?.({ type: "exercise-reply", requestId: "other", ok: true, text: "错" });
    expect(h.unsubscribe).not.toHaveBeenCalled();
  });

  it("resolves a timeout error and unsubscribes", async () => {
    vi.useFakeTimers();
    const result = requestExercise({ kind: "hint", question: "q" }, 1000);
    vi.advanceTimersByTime(1000);
    await expect(result).resolves.toEqual({
      type: "exercise-reply",
      requestId: sentRequestId(),
      ok: false,
      error: "批改超时",
    });
    expect(h.unsubscribe).toHaveBeenCalledTimes(1);
  });
});
