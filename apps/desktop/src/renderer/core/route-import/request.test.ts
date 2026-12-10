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

import { requestRouteRead } from "./request.js";

function sentRequestId(): string {
  const request = h.send.mock.calls[0]?.[0] as { requestId: string } | undefined;
  if (!request) throw new Error("no request sent");
  return request.requestId;
}

describe("requestRouteRead", () => {
  beforeEach(() => {
    h.listener = null;
    h.unsubscribe.mockReset();
    h.send.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends a route-read request with the slug and path", () => {
    requestRouteRead({ slug: "my-plan", path: "/tmp/plan.md" });
    const request = h.send.mock.calls[0]?.[0];
    expect(request).toMatchObject({ type: "route-read", slug: "my-plan", path: "/tmp/plan.md" });
    expect(sentRequestId().startsWith("rr-")).toBe(true);
  });

  it("resolves the reply that carries the same requestId", async () => {
    const result = requestRouteRead({ slug: "my-plan", text: "计划" });
    const requestId = sentRequestId();
    h.listener?.({ type: "route-read-reply", requestId, ok: true, slug: "my-plan" });
    await expect(result).resolves.toEqual({
      type: "route-read-reply",
      requestId,
      ok: true,
      slug: "my-plan",
    });
    expect(h.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("ignores replies for another requestId", async () => {
    requestRouteRead({ slug: "my-plan", text: "计划" });
    h.listener?.({ type: "route-read-reply", requestId: "other", ok: true, slug: "my-plan" });
    expect(h.unsubscribe).not.toHaveBeenCalled();
  });

  it("resolves a timeout error after 180 seconds and unsubscribes", async () => {
    vi.useFakeTimers();
    const result = requestRouteRead({ slug: "my-plan", text: "计划" });
    vi.advanceTimersByTime(179999);
    expect(h.unsubscribe).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    await expect(result).resolves.toEqual({
      type: "route-read-reply",
      requestId: sentRequestId(),
      ok: false,
      error: "读计划超时",
    });
    expect(h.unsubscribe).toHaveBeenCalledTimes(1);
  });
});
