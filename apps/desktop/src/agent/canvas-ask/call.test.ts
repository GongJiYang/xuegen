// @vitest-environment node
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentToHostEvent } from "../../shared/protocol.js";
import { createCanvas, patchCanvas, readCanvas } from "../canvas-store.js";
import { canvasAskCall, canvasGradeCall, type SideCallContext } from "../side-calls.js";

const { completeSimple } = vi.hoisted(() => ({ completeSimple: vi.fn() }));

vi.mock("@earendil-works/pi-ai/compat", () => ({ completeSimple }));

let base: string;
let home: string;
let vault: string;

beforeEach(() => {
  completeSimple.mockReset();
  base = mkdtempSync(join(tmpdir(), "xuegen-canvas-ask-call-"));
  home = join(base, "home");
  vault = join(base, "vault");
  mkdirSync(home, { recursive: true });
  mkdirSync(join(vault, "wiki"), { recursive: true });
  mkdirSync(join(vault, "raw", "articles"), { recursive: true });
  writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
  writeFileSync(join(vault, "raw", "articles", "a.md"), "line1\nline2\nline3", "utf8");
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
        {
          id: "c1",
          type: "text",
          x: 426,
          y: 20,
          width: 480,
          height: 200,
          text: "## 第 1 张 · 定义卡\n\n正文\n\n想一想：为什么？",
          xuegen: {
            kind: "card",
            card: { n: 1, total: 1, title: "定义卡", paragraphs: ["正文"], check: "为什么？", covers: [], terms: [] },
            summary: "讲清定义。",
            source: { material: "m1", section: "s1", title: "整份" },
            at: "2026-12-22T00:00:00.000Z",
          },
        },
      ],
    },
    "2026-12-22T00:00:00.000Z",
  );
  return created.id;
}

describe("canvasAskCall / canvasGradeCall", () => {
  it("writes an answer and logs one standalone call", async () => {
    const canvasId = setupCanvas();
    completeSimple.mockResolvedValue({
      content: [{ type: "text", text: JSON.stringify({ title: "答", paragraphs: ["第一段。"], summary: "小结。" }) }],
    });
    const posted: AgentToHostEvent[] = [];
    await canvasAskCall(
      { type: "canvas-ask", requestId: "r1", canvasId, nodeId: "c1", question: "为什么？" },
      context(fakeSession(), posted),
    );
    expect(posted[0]).toMatchObject({ type: "canvas-ask-reply", requestId: "r1", ok: true });
    const [, , askOptions] = completeSimple.mock.calls[0] ?? [];
    expect(askOptions).not.toHaveProperty("reasoning");
    expect(askOptions).toMatchObject({ maxTokens: 4096 });
    const files = readdirSync(join(home, "runs"));
    const records = readFileSync(join(home, "runs", files[0] as string), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(records[0]).toMatchObject({ llmCalls: 1, outcome: "ok", retries: 0 });
  });

  it("saves a grade try and logs one standalone call", async () => {
    const canvasId = setupCanvas();
    completeSimple.mockResolvedValue({
      content: [{ type: "text", text: JSON.stringify({ verdict: "right", text: "抓住了关键。" }) }],
    });
    const posted: AgentToHostEvent[] = [];
    await canvasGradeCall(
      { type: "canvas-grade", requestId: "r2", canvasId, nodeId: "c1", answer: "因为定义。" },
      context(fakeSession(), posted),
    );
    expect(posted[0]).toEqual({
      type: "canvas-grade-reply",
      requestId: "r2",
      ok: true,
      verdict: "right",
      text: "抓住了关键。",
    });
    const node = readCanvas(vault, canvasId).nodes.find((item) => item.id === "c1");
    expect(node?.xuegen.tries).toHaveLength(1);
    const [, , gradeOptions] = completeSimple.mock.calls[0] ?? [];
    expect(gradeOptions).not.toHaveProperty("reasoning");
    expect(gradeOptions).toMatchObject({ maxTokens: 4096 });
    const files = readdirSync(join(home, "runs"));
    const records = readFileSync(join(home, "runs", files[0] as string), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(records[0]).toMatchObject({ llmCalls: 1, outcome: "ok" });
  });

  it("replies with an error when no session or vault is ready", async () => {
    const posted: AgentToHostEvent[] = [];
    await canvasAskCall(
      { type: "canvas-ask", requestId: "r1", canvasId: "notes", nodeId: null, question: "问" },
      context(null, posted),
    );
    expect(posted).toEqual([{ type: "canvas-ask-reply", requestId: "r1", ok: false, error: "会话尚未就绪" }]);
  });
});
