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

import { resetLinkStore } from "./link-store.js";
import { resetTeachStore, startTeachNext } from "./teach-store.js";

function callsOf(type: string): Array<Record<string, unknown>> {
  return clientMock.send.mock.calls
    .map((call) => call[0] as Record<string, unknown>)
    .filter((message) => message?.type === type);
}

function replyTeach(requestId: string, reply: Record<string, unknown>): void {
  for (const listener of [...clientMock.listeners]) {
    listener({ type: "canvas-teach-reply", requestId, ...reply });
  }
}

beforeEach(() => {
  resetTeachStore();
  resetLinkStore();
  clientMock.send.mockReset();
  clientMock.listeners.length = 0;
});

describe("canvas teach store plugin gating", () => {
  it("link 关、teach 开：回复后发 prepare、不发 canvas-link", () => {
    startTeachNext({
      canvasId: "a",
      materialId: "m1",
      sectionId: "s1",
      skeleton: false,
      ahead: true,
      canLink: () => false,
    });
    const next = callsOf("canvas-teach")[0]!;
    expect(next.action).toBe("next");
    replyTeach(String(next.requestId), { ok: true, nodeId: "c2", done: false });
    expect(callsOf("canvas-teach").some((call) => call.action === "prepare")).toBe(true);
    expect(callsOf("canvas-link")).toHaveLength(0);
  });

  it("teach 关、link 开：不发 prepare、照发 canvas-link", () => {
    startTeachNext({
      canvasId: "a",
      materialId: "m1",
      sectionId: "s1",
      skeleton: false,
      ahead: false,
      canLink: () => true,
    });
    const next = callsOf("canvas-teach")[0]!;
    replyTeach(String(next.requestId), { ok: true, nodeId: "c2", done: false });
    expect(callsOf("canvas-teach").some((call) => call.action === "prepare")).toBe(false);
    const links = callsOf("canvas-link");
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ canvasId: "a", nodeId: "c2" });
  });
});
