// @vitest-environment node
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentToHostEvent } from "../../shared/protocol.js";
import { createCanvas, patchCanvas, readCanvas } from "../canvas-store.js";
import { canvasTeachCall, type SideCallContext } from "../side-calls.js";

const { completeSimple } = vi.hoisted(() => ({ completeSimple: vi.fn() }));

vi.mock("@earendil-works/pi-ai/compat", () => ({ completeSimple }));

let base: string;
let home: string;
let vault: string;

beforeEach(() => {
  completeSimple.mockReset();
  base = mkdtempSync(join(tmpdir(), "xuegen-canvas-teach-call-"));
  home = join(base, "home");
  vault = join(base, "vault");
  mkdirSync(home, { recursive: true });
  mkdirSync(join(vault, "wiki"), { recursive: true });
  mkdirSync(join(vault, "raw", "articles"), { recursive: true });
  writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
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

describe("canvasTeachCall", () => {
  it("writes a card with one standalone call and logs a run record", async () => {
    const created = createCanvas(
      vault,
      { title: "C", subject: null, today: "2026-12-22", now: "2026-12-22T00:00:00.000Z" },
      home,
    );
    writeFileSync(join(vault, "raw", "articles", "a.md"), "line1\nline2\nline3", "utf8");
    patchCanvas(
      vault,
      created.id,
      {
        addNodes: [
          {
            id: "m1",
            type: "text",
            x: 10,
            y: 20,
            width: 320,
            height: 200,
            text: "# Book",
            xuegen: {
              kind: "material",
              format: "md",
              title: "Book",
              file: "raw/articles/a.md",
              status: "ready",
              sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 3 }],
            },
          },
        ],
      },
      "2026-12-22T00:00:00.000Z",
    );
    completeSimple.mockResolvedValue({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            plan: [{ title: "定义", from: 1, to: 3 }],
            card: {
              n: 1,
              total: 1,
              title: "定义卡",
              paragraphs: ["这是定义。"],
              check: "想一想？",
              terms: ["定义"],
            },
            summary: "讲清定义。",
          }),
        },
      ],
    });
    const posted: AgentToHostEvent[] = [];
    await canvasTeachCall(
      {
        type: "canvas-teach",
        requestId: "r1",
        canvasId: created.id,
        materialId: "m1",
        sectionId: "s1",
        action: "next",
      },
      context(fakeSession(), posted),
    );
    const [, , requestOptions] = completeSimple.mock.calls[0] ?? [];
    expect(requestOptions).not.toHaveProperty("reasoning");
    expect(requestOptions).toMatchObject({ maxTokens: 4096 });
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ type: "canvas-teach-reply", requestId: "r1", ok: true, done: true });
    const reply = posted[0] as Extract<AgentToHostEvent, { type: "canvas-teach-reply" }>;
    if (!reply.ok) throw new Error("expected ok");
    expect(readCanvas(vault, created.id).nodes.some((node) => node.id === reply.nodeId)).toBe(true);
    const files = readdirSync(join(home, "runs"));
    expect(files).toHaveLength(1);
    const records = readFileSync(join(home, "runs", files[0] as string), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(records[0]).toMatchObject({
      session: "s1",
      role: "free",
      model: "p/chat-model",
      llmCalls: 1,
      outcome: "ok",
    });
  });

  it("replies with an error when no session or vault is ready", async () => {
    const posted: AgentToHostEvent[] = [];
    await canvasTeachCall(
      {
        type: "canvas-teach",
        requestId: "r1",
        canvasId: "notes",
        materialId: "m1",
        sectionId: "s1",
        action: "next",
      },
      context(null, posted),
    );
    expect(posted).toEqual([
      { type: "canvas-teach-reply", requestId: "r1", ok: false, error: "会话尚未就绪" },
    ]);
  });
});
