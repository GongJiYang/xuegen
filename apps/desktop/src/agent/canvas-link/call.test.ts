// @vitest-environment node
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentToHostEvent } from "../../shared/protocol.js";
import { createCanvas, patchCanvas, readCanvas } from "../canvas-store.js";
import type { SideCallContext } from "../side-calls.js";
import { canvasLinkCall } from "./call.js";

const { completeSimple } = vi.hoisted(() => ({ completeSimple: vi.fn() }));

vi.mock("@earendil-works/pi-ai/compat", () => ({ completeSimple }));

let base: string;
let home: string;
let vault: string;

beforeEach(() => {
  completeSimple.mockReset();
  base = mkdtempSync(join(tmpdir(), "xuegen-canvas-link-call-"));
  home = join(base, "home");
  vault = join(base, "vault");
  mkdirSync(home, { recursive: true });
  mkdirSync(join(vault, "wiki"), { recursive: true });
  writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

function fakeSession(reasoning = true): AgentSession {
  const model = { provider: "p", id: "chat-model", name: "Chat", reasoning };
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

function setupCanvas(): string {
  const created = createCanvas(
    vault,
    { title: "C", subject: null, today: "2026-12-22", now: "2026-12-22T00:00:00.000Z" },
    home,
  );
  patchCanvas(
    vault,
    created.id,
    {
      addNodes: [
        {
          id: "old",
          type: "text",
          x: 10,
          y: 20,
          width: 480,
          height: 200,
          text: "旧卡正文",
          xuegen: {
            kind: "card",
            card: { n: 1, total: 1, title: "旧卡", paragraphs: ["旧卡正文"], terms: [] },
            summary: "旧卡小结。",
            source: { material: "m2", section: "s2", title: "第二节" },
            at: "2026-12-20T00:00:00.000Z",
          },
        },
        {
          id: "new",
          type: "text",
          x: 520,
          y: 20,
          width: 480,
          height: 200,
          text: "新卡正文",
          xuegen: {
            kind: "card",
            card: { n: 1, total: 1, title: "新卡", paragraphs: ["新卡正文"], terms: [] },
            summary: "新卡小结。",
            source: { material: "m1", section: "s1", title: "第一节" },
            at: "2026-12-22T00:00:00.000Z",
          },
        },
      ],
    },
    "2026-12-22T00:00:00.000Z",
  );
  return created.id;
}

describe("canvasLinkCall", () => {
  it("writes an edge and logs one standalone call", async () => {
    const canvasId = setupCanvas();
    completeSimple.mockResolvedValue({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            to: 1,
            from_quote: "旧卡一句",
            new_quote: "新卡一句",
            strength: 5,
            label: "反过来的流",
            reason: "前面讲 A，现在讲 B，正好对上。",
          }),
        },
      ],
    });
    const posted: AgentToHostEvent[] = [];
    await canvasLinkCall(
      { type: "canvas-link", requestId: "r1", canvasId, nodeId: "new" },
      context(fakeSession(), posted),
    );
    expect(posted[0]).toMatchObject({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: expect.any(String) });
    const [, , requestOptions] = completeSimple.mock.calls[0] ?? [];
    expect(requestOptions).toMatchObject({ reasoning: "low", maxTokens: 8192 });
    const doc = readCanvas(vault, canvasId);
    expect(doc.edges).toHaveLength(1);
    expect(doc.edges[0]).toMatchObject({
      fromNode: "old",
      toNode: "new",
      label: "反过来的流",
      color: "6",
      xuegen: { by: "ai", why: "前面讲 A，现在讲 B，正好对上。" },
    });
    const files = readdirSync(join(home, "runs"));
    const records = readFileSync(join(home, "runs", files[0] as string), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(records[0]).toMatchObject({ llmCalls: 1, outcome: "ok", retries: 0 });
  });

  it("does not pass reasoning when the model does not support thinking", async () => {
    const canvasId = setupCanvas();
    completeSimple.mockResolvedValue({ content: [{ type: "text", text: JSON.stringify({ to: null }) }] });
    const posted: AgentToHostEvent[] = [];
    await canvasLinkCall(
      { type: "canvas-link", requestId: "r1", canvasId, nodeId: "new" },
      context(fakeSession(false), posted),
    );
    const [, , requestOptions] = completeSimple.mock.calls[0] ?? [];
    expect(requestOptions).not.toHaveProperty("reasoning");
    expect(requestOptions).toMatchObject({ maxTokens: 8192 });
  });

  it("replies with an error when no session or vault is ready", async () => {
    const posted: AgentToHostEvent[] = [];
    await canvasLinkCall(
      { type: "canvas-link", requestId: "r1", canvasId: "notes", nodeId: "new" },
      context(null, posted),
    );
    expect(posted).toEqual([{ type: "canvas-link-reply", requestId: "r1", ok: false, error: "会话尚未就绪" }]);
  });
});
