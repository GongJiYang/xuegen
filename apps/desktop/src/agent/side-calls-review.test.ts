// @vitest-environment node
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentToHostEvent } from "../shared/protocol.js";

const { completeSimple } = vi.hoisted(() => ({ completeSimple: vi.fn() }));

vi.mock("@earendil-works/pi-ai/compat", () => ({ completeSimple }));
vi.mock("./book-text.js", () => ({
  courseBook: () => "epp",
  bookText: () => Promise.resolve({ ok: true, text: "原书文字", label: "《epp》书内 pp.1–2" }),
}));

import { lessonCall, type SideCallContext } from "./side-calls.js";
import { resetReviewModelFailures } from "./lesson-review-call.js";

const cardCall = {
  type: "message",
  message: {
    role: "assistant",
    content: [
      {
        type: "toolCall",
        id: "call_1",
        name: "lesson_card",
        arguments: {
          n: 1,
          title: "乘积记号",
          pages: { from: 1, to: 2 },
          paragraphs: ["正文。"],
          covers: [],
          terms: [],
        },
      },
    ],
  },
};

const bases: string[] = [];

afterEach(() => {
  for (const base of bases.splice(0)) rmSync(base, { recursive: true, force: true });
});

function fakeSession(): AgentSession {
  const main = { provider: "p", id: "deepseek-chat", name: "Chat" };
  const reviewer = { provider: "q", id: "haiku-review", name: "Haiku Review" };
  return {
    sessionId: "s1",
    model: main,
    messages: [],
    sessionManager: { getBranch: () => [cardCall], appendCustomEntry: vi.fn() },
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

function context(session: AgentSession, posted: AgentToHostEvent[]): SideCallContext {
  const base = mkdtempSync(join(tmpdir(), "xuegen-side-review-"));
  bases.push(base);
  const vault = join(base, "vault");
  mkdirSync(join(vault, "wiki", "courses"), { recursive: true });
  writeFileSync(join(vault, "wiki", "courses", "math.md"), "[[shelf/epp|离散数学]]", "utf8");
  writeFileSync(join(base, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
  return {
    session,
    role: { kind: "course", slug: "math" },
    home: base,
    post: (event) => posted.push(event),
  };
}

beforeEach(() => {
  resetReviewModelFailures();
  completeSimple.mockReset();
});

describe("lessonCall review model fallback", () => {
  it("falls back to the teaching model when the picked review model errors", async () => {
    completeSimple.mockImplementation((model: { id: string }) =>
      Promise.resolve(
        model.id === "haiku-review"
          ? { content: [], stopReason: "error", errorMessage: "401 bad key" }
          : { content: [{ type: "text", text: '{"verdict":"ok","issues":[]}' }] },
      ),
    );
    const posted: AgentToHostEvent[] = [];
    await lessonCall(
      { type: "lesson-call", requestId: "r1", kind: "review", toolCallId: "call_1" },
      context(fakeSession(), posted),
    );
    expect(posted[0]).toEqual({
      type: "lesson-call-reply",
      requestId: "r1",
      toolCallId: "call_1",
      ok: true,
      kind: "review",
      review: { verdict: "ok", issues: [], model: "deepseek-chat", same: true },
    });
    expect(completeSimple.mock.calls.map((call) => call[0].id)).toEqual([
      "haiku-review",
      "deepseek-chat",
    ]);
  });

  it("does not swap models when the reply is unreadable, and retries the same one once", async () => {
    completeSimple.mockResolvedValue({ content: [{ type: "text", text: "{}" }] });
    const posted: AgentToHostEvent[] = [];
    await lessonCall(
      { type: "lesson-call", requestId: "r2", kind: "review", toolCallId: "call_1" },
      context(fakeSession(), posted),
    );
    expect(posted[0]).toMatchObject({ ok: false, error: "审核结果看不懂" });
    expect(completeSimple.mock.calls.map((call) => call[0].id)).toEqual([
      "haiku-review",
      "haiku-review",
    ]);
  });
});
