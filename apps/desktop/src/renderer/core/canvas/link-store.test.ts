import { beforeEach, describe, expect, it, vi } from "vitest";

const clientMock = vi.hoisted(() => ({
  send: vi.fn(),
  listeners: [] as ((event: unknown) => void)[],
}));

vi.mock("../client.js", () => ({
  send: clientMock.send,
  subscribe: (listener: (event: unknown) => void) => {
    clientMock.listeners.push(listener);
    return () => {
      const index = clientMock.listeners.indexOf(listener);
      if (index >= 0) clientMock.listeners.splice(index, 1);
    };
  },
}));

import {
  getLinkArrivals,
  resetLinkStore,
  startLink,
  subscribeLink,
} from "./link-store.js";

function reply(requestId: string, payload: { ok: true; edgeId: string | null } | { ok: false; error: string }): void {
  for (const listener of [...clientMock.listeners]) {
    listener({ type: "canvas-link-reply", requestId, ...payload });
  }
}

function linkCalls(): Array<{ requestId: string; canvasId: string; nodeId: string }> {
  return clientMock.send.mock.calls
    .map((call) => call[0] as Record<string, unknown>)
    .filter((message) => message?.type === "canvas-link")
    .map((message) => message as unknown as { requestId: string; canvasId: string; nodeId: string });
}

beforeEach(() => {
  resetLinkStore();
  clientMock.send.mockReset();
  clientMock.listeners.length = 0;
});

describe("canvas link store", () => {
  it("sends once per canvas and card even after success, null or failure", () => {
    startLink({ canvasId: "a", nodeId: "c1" });
    startLink({ canvasId: "a", nodeId: "c1" });
    expect(linkCalls()).toHaveLength(1);
    expect(linkCalls()[0]).toMatchObject({ canvasId: "a", nodeId: "c1" });
    reply(linkCalls()[0]!.requestId, { ok: true, edgeId: "e1" });
    startLink({ canvasId: "a", nodeId: "c1" });
    expect(linkCalls()).toHaveLength(1);

    startLink({ canvasId: "a", nodeId: "c2" });
    reply(linkCalls()[1]!.requestId, { ok: true, edgeId: null });
    startLink({ canvasId: "a", nodeId: "c2" });
    expect(linkCalls()).toHaveLength(2);

    startLink({ canvasId: "a", nodeId: "c3" });
    reply(linkCalls()[2]!.requestId, { ok: false, error: "没连出来" });
    startLink({ canvasId: "a", nodeId: "c3" });
    expect(linkCalls()).toHaveLength(3);

    startLink({ canvasId: "b", nodeId: "c1" });
    expect(linkCalls()).toHaveLength(4);
  });

  it("records arrivals only when the reply has an edge id and notifies listeners", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeLink(listener);
    startLink({ canvasId: "a", nodeId: "c1" });
    const first = linkCalls()[0]!;
    reply(first.requestId, { ok: true, edgeId: null });
    expect(getLinkArrivals()).toEqual([]);
    expect(listener).not.toHaveBeenCalled();

    startLink({ canvasId: "a", nodeId: "c2" });
    const second = linkCalls()[1]!;
    reply(second.requestId, { ok: true, edgeId: "e2" });
    expect(getLinkArrivals()).toMatchObject([{ canvasId: "a", edgeId: "e2" }]);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it("resets sent cards and arrivals", () => {
    startLink({ canvasId: "a", nodeId: "c1" });
    reply(linkCalls()[0]!.requestId, { ok: true, edgeId: "e1" });
    expect(getLinkArrivals()).toHaveLength(1);
    resetLinkStore();
    expect(getLinkArrivals()).toEqual([]);
    startLink({ canvasId: "a", nodeId: "c1" });
    expect(linkCalls()).toHaveLength(2);
  });
});
