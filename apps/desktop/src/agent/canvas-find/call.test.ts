// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import type { AgentToHostEvent } from "../../shared/protocol.js";
import { createCanvas } from "../canvas-store.js";
import type { SideCallContext } from "../side-calls.js";
import { canvasFindCall } from "./call.js";

let base: string;
let home: string;
let vault: string;
let canvasId: string;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "xuegen-canvas-find-call-"));
  home = join(base, "home");
  vault = join(base, "vault");
  mkdirSync(home, { recursive: true });
  mkdirSync(join(vault, "wiki"), { recursive: true });
  writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
  const created = createCanvas(
    vault,
    { title: "C", subject: null, today: "2026-12-22", now: "2026-12-22T00:00:00.000Z" },
    home,
  );
  canvasId = created.id;
  delete process.env.XUEGEN_FIND_SAMPLE;
  delete process.env.XUEGEN_KEY_EXA_API_KEY;
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
  delete process.env.XUEGEN_FIND_SAMPLE;
  delete process.env.XUEGEN_KEY_EXA_API_KEY;
});

function fakeSession(): AgentSession {
  const model = { provider: "p", id: "chat-model", name: "Chat", reasoning: true };
  return {
    sessionId: "s1",
    model,
    sessionManager: { getBranch: () => [], appendCustomEntry: vi.fn() },
    modelRuntime: { getAuth: vi.fn().mockResolvedValue({ auth: {} }) },
  } as unknown as AgentSession;
}

function context(session: AgentSession | null, posted: AgentToHostEvent[]): SideCallContext {
  return { session, role: { kind: "free" }, home, post: (event) => posted.push(event) };
}

function request(overrides: Record<string, unknown> = {}) {
  return {
    type: "canvas-find" as const,
    requestId: "r1",
    canvasId,
    nodeId: null,
    text: "什么是闭包",
    prefer: "auto" as const,
    exclude: [],
    ...overrides,
  };
}

describe("canvasFindCall", () => {
  it("replies no-key when no provider and no Exa key, without needing a session", async () => {
    const posted: AgentToHostEvent[] = [];
    await canvasFindCall(request(), context(null, posted));
    expect(posted[0]).toMatchObject({
      type: "canvas-find-reply",
      requestId: "r1",
      ok: false,
      code: "no-key",
    });
  });

  it("replies not-ready when Exa key is set but provider is not connected", async () => {
    process.env.XUEGEN_KEY_EXA_API_KEY = "exa-key-123456";
    const posted: AgentToHostEvent[] = [];
    await canvasFindCall(request(), context(fakeSession(), posted));
    expect(posted[0]).toMatchObject({
      type: "canvas-find-reply",
      requestId: "r1",
      ok: false,
      code: "not-ready",
    });
    expect(JSON.stringify(posted)).not.toContain("exa-key-123456");
  });

  it("fails when there is no vault configured", async () => {
    rmSync(join(home, "wiki.json"));
    const posted: AgentToHostEvent[] = [];
    await canvasFindCall(request(), context(fakeSession(), posted));
    expect(posted[0]).toEqual({
      type: "canvas-find-reply",
      requestId: "r1",
      ok: false,
      code: "failed",
      error: "还没有设置学习库",
    });
  });
});
