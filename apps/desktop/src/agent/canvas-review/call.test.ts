// @vitest-environment node
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentToHostEvent } from "../../shared/protocol.js";
import { createCanvas, patchCanvas, readCanvas } from "../canvas-store.js";
import type { SideCallContext } from "../side-calls.js";
import { canvasReviewCall } from "./call.js";

const { completeSimple } = vi.hoisted(() => ({ completeSimple: vi.fn() }));

vi.mock("@earendil-works/pi-ai/compat", () => ({ completeSimple }));

let base: string;
let home: string;
let vault: string;

beforeEach(() => {
  completeSimple.mockReset();
  base = mkdtempSync(join(tmpdir(), "xuegen-canvas-review-call-"));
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
  const main = { provider: "p", id: "chat-model", name: "Chat", reasoning: true };
  const reviewer = { provider: "q", id: "haiku-review", name: "Haiku Review", reasoning: false };
  return {
    sessionId: "s1",
    model: main,
    sessionManager: { getBranch: () => [], appendCustomEntry: vi.fn() },
    modelRuntime: {
      getAvailable: vi.fn().mockResolvedValue([main, reviewer]),
      getProviderAuthStatus: vi.fn().mockReturnValue({ source: "runtime", configured: true }),
      getAuth: vi.fn().mockResolvedValue({ auth: {} }),
      getModel: vi.fn((provider: string, id: string) =>
        [main, reviewer].find((model) => model.provider === provider && model.id === id),
      ),
    },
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
          x: 0,
          y: 0,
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
          x: 480,
          y: 0,
          width: 480,
          height: 200,
          text: "## 第 1 张 · 定义卡\n\n正文",
          xuegen: {
            kind: "card",
            card: { n: 1, total: 1, title: "定义卡", paragraphs: ["正文"], covers: [], terms: [] },
            summary: "小结。",
            source: { material: "m1", section: "s1", title: "整份" },
            at: "2026-12-22T00:00:00.000Z",
            lesson: "math/D9",
            review: {
              verdict: "doubt",
              issues: [{ claim: "甲", book: "乙", fix: "丙" }],
              model: "old",
              same: false,
            },
          },
        },
      ],
    },
    "2026-12-22T00:00:00.000Z",
  );
  return created.id;
}

describe("canvasReviewCall", () => {
  it("uses the review model for check and logs one standalone call", async () => {
    const canvasId = setupCanvas();
    const doc = readCanvas(vault, canvasId);
    const node = doc.nodes.find((item) => item.id === "c1")!;
    delete node.xuegen.review;
    patchCanvas(vault, canvasId, { setNodes: [{ id: "c1", xuegen: { review: undefined } }] }, "2026-12-22T00:00:00.000Z");
    completeSimple.mockResolvedValue({
      content: [{ type: "text", text: JSON.stringify({ verdict: "ok", issues: [] }) }],
    });
    const posted: AgentToHostEvent[] = [];
    await canvasReviewCall(
      { type: "canvas-review", requestId: "r1", canvasId, nodeId: "c1", action: "check" },
      context(fakeSession(), posted),
    );
    expect(posted[0]).toMatchObject({ type: "canvas-review-reply", requestId: "r1", ok: true });
    const [model] = completeSimple.mock.calls[0] ?? [];
    expect(model).toMatchObject({ provider: "q", id: "haiku-review" });
    const nodeAfter = readCanvas(vault, canvasId).nodes.find((item) => item.id === "c1")!;
    expect(nodeAfter.xuegen.review).toMatchObject({
      verdict: "ok",
      model: "haiku-review",
      same: false,
    });
    const files = readdirSync(join(home, "runs"));
    const records = readFileSync(join(home, "runs", files[0] as string), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(records[0]).toMatchObject({ llmCalls: 1, outcome: "ok" });
  });

  it("uses the teaching model for fix and the review model for the recheck", async () => {
    const canvasId = setupCanvas();
    completeSimple
      .mockResolvedValueOnce({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              card: { n: 1, total: 1, title: "定义卡", covers: [], paragraphs: ["改好的正文"], terms: [] },
              summary: "改好了。",
            }),
          },
        ],
      })
      .mockResolvedValueOnce({
        content: [{ type: "text", text: JSON.stringify({ verdict: "ok", issues: [] }) }],
      });
    const posted: AgentToHostEvent[] = [];
    await canvasReviewCall(
      { type: "canvas-review", requestId: "r2", canvasId, nodeId: "c1", action: "fix" },
      context(fakeSession(), posted),
    );
    expect(posted[0]).toMatchObject({ type: "canvas-review-reply", requestId: "r2", ok: true });
    expect(completeSimple).toHaveBeenCalledTimes(2);
    expect(completeSimple.mock.calls[0]?.[0]).toMatchObject({ provider: "p", id: "chat-model" });
    expect(completeSimple.mock.calls[1]?.[0]).toMatchObject({ provider: "q", id: "haiku-review" });
    const files = readdirSync(join(home, "runs"));
    const records = readFileSync(join(home, "runs", files[0] as string), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(records[0]).toMatchObject({ llmCalls: 2, outcome: "ok" });
  });

  it("keep does not need a model and replies error when session or vault is missing", async () => {
    const canvasId = setupCanvas();
    const posted: AgentToHostEvent[] = [];
    await canvasReviewCall(
      { type: "canvas-review", requestId: "r3", canvasId, nodeId: "c1", action: "keep" },
      context(fakeSession(), posted),
    );
    expect(completeSimple).not.toHaveBeenCalled();
    expect(posted[0]).toMatchObject({ ok: true, review: { kept: true } });
    const missing: AgentToHostEvent[] = [];
    await canvasReviewCall(
      { type: "canvas-review", requestId: "r4", canvasId: "notes", nodeId: "c1", action: "check" },
      context(null, missing),
    );
    expect(missing).toEqual([
      { type: "canvas-review-reply", requestId: "r4", ok: false, error: "会话尚未就绪" },
    ]);
  });
});
