// @vitest-environment node
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentToHostEvent } from "../shared/protocol.js";
import { findLessonCard, lessonCall, type SideCallContext } from "./side-calls.js";

const { completeSimple } = vi.hoisted(() => ({ completeSimple: vi.fn() }));

vi.mock("@earendil-works/pi-ai/compat", () => ({ completeSimple }));

beforeEach(() => {
  completeSimple.mockReset();
});

const cardCall = {
  type: "message",
  message: {
    role: "assistant",
    content: [
      {
        type: "toolCall",
        id: "call_1",
        name: "lesson_card",
        arguments: { n: 1, title: "乘积记号", paragraphs: ["正文。"], covers: [], terms: [] },
      },
    ],
  },
};

function fakeSession(options: { entries?: unknown[]; sessionId?: string } = {}): {
  session: AgentSession;
  appendCustomEntry: ReturnType<typeof vi.fn>;
} {
  const appendCustomEntry = vi.fn();
  const main = { provider: "p", id: "deepseek-chat", name: "Chat" };
  const reviewer = { provider: "q", id: "haiku-review", name: "Haiku Review" };
  const session = {
    sessionId: options.sessionId ?? "s1",
    model: main,
    messages: [],
    sessionManager: {
      getBranch: () => options.entries ?? [],
      appendCustomEntry,
    },
    modelRuntime: {
      getAvailable: vi.fn().mockResolvedValue([main, reviewer]),
      getProviderAuthStatus: vi.fn().mockReturnValue({ source: "runtime", configured: true }),
      getAuth: vi.fn().mockResolvedValue({ auth: {} }),
      getModel: vi.fn((provider: string, id: string) =>
        [main, reviewer].find((model) => model.provider === provider && model.id === id),
      ),
    },
  } as unknown as AgentSession;
  return { session, appendCustomEntry };
}

function context(session: AgentSession | null, posted: AgentToHostEvent[]): SideCallContext {
  return {
    session,
    role: { kind: "free" },
    home: "/tmp/xuegen-side-calls-no-home",
    post: (event) => posted.push(event),
  };
}

describe("findLessonCard", () => {
  it("finds a lesson_card by toolCallId in the session branch", () => {
    const { session } = fakeSession({ entries: [cardCall] });
    expect(findLessonCard(session, "call_1")).toEqual({
      n: 1,
      title: "乘积记号",
      covers: [],
      paragraphs: ["正文。"],
      terms: [],
    });
  });

  it("returns null for another id or an invalid card", () => {
    const { session } = fakeSession({ entries: [cardCall] });
    expect(findLessonCard(session, "other")).toBeNull();
    const bad = fakeSession({
      entries: [
        {
          type: "message",
          message: {
            role: "assistant",
            content: [{ type: "toolCall", id: "call_2", name: "lesson_card", arguments: { n: 0 } }],
          },
        },
      ],
    });
    expect(findLessonCard(bad.session, "call_2")).toBeNull();
  });

  it("attaches ask notes recorded for the same toolCallId, in order", () => {
    const askEntry = (paragraph: number, question: string, answer: string, at: string) => ({
      type: "custom",
      customType: "xuegen.lesson-ask",
      data: { toolCallId: "call_1", note: { paragraph, question, answer, at } },
    });
    const { session } = fakeSession({
      entries: [
        cardCall,
        askEntry(0, "第一问", "第一答", "2026-12-16T10:00:00.000Z"),
        { type: "custom", customType: "xuegen.lesson-ask", data: { toolCallId: "call_1", note: {} } },
        askEntry(1, "第二问", "第二答", "2026-12-16T10:01:00.000Z"),
      ],
    });
    expect(findLessonCard(session, "call_1")).toEqual({
      n: 1,
      title: "乘积记号",
      covers: [],
      paragraphs: ["正文。"],
      terms: [],
      notes: [
        { paragraph: 0, question: "第一问", answer: "第一答", at: "2026-12-16T10:00:00.000Z" },
        { paragraph: 1, question: "第二问", answer: "第二答", at: "2026-12-16T10:01:00.000Z" },
      ],
    });
  });
});

describe("lessonCall", () => {
  const request = {
    type: "lesson-call" as const,
    requestId: "r1",
    kind: "review" as const,
    toolCallId: "call_1",
  };

  it("replies 会话已切换 when the session is missing or different", async () => {
    const posted: AgentToHostEvent[] = [];
    await lessonCall(
      { ...request, sessionId: "other" },
      context(fakeSession({ entries: [cardCall] }).session, posted),
    );
    expect(posted).toEqual([
      { type: "lesson-call-reply", requestId: "r1", toolCallId: "call_1", ok: false, error: "会话已切换" },
    ]);
    const missing: AgentToHostEvent[] = [];
    await lessonCall(request, context(null, missing));
    expect(missing).toEqual([
      { type: "lesson-call-reply", requestId: "r1", toolCallId: "call_1", ok: false, error: "会话已切换" },
    ]);
  });

  it("replies 找不到这张卡 when the card is not in the branch", async () => {
    const posted: AgentToHostEvent[] = [];
    const { session } = fakeSession({ entries: [] });
    await lessonCall(request, context(session, posted));
    expect(posted).toEqual([
      { type: "lesson-call-reply", requestId: "r1", toolCallId: "call_1", ok: false, error: "找不到这张卡" },
    ]);
  });

  it("picks a Haiku model, marks unchecked without pages, and saves a custom entry", async () => {
    const posted: AgentToHostEvent[] = [];
    const { session, appendCustomEntry } = fakeSession({ entries: [cardCall] });
    await lessonCall(request, context(session, posted));
    expect(posted).toEqual([
      {
        type: "lesson-call-reply",
        requestId: "r1",
        toolCallId: "call_1",
        ok: true,
        kind: "review",
        review: {
          verdict: "unchecked",
          issues: [],
          reason: "卡片没有页码",
          model: "haiku-review",
          same: false,
        },
      },
    ]);
    expect(appendCustomEntry).toHaveBeenCalledWith("xuegen.lesson-review", {
      toolCallId: "call_1",
      review: {
        verdict: "unchecked",
        issues: [],
        reason: "卡片没有页码",
        model: "haiku-review",
        same: false,
      },
    });
  });

  it("answers an ask on the main model and saves a lesson-ask custom entry", async () => {
    completeSimple.mockResolvedValue({ content: [{ type: "text", text: "  因为要对任意 n 说话。  " }] });
    const posted: AgentToHostEvent[] = [];
    const { session, appendCustomEntry } = fakeSession({ entries: [cardCall] });
    await lessonCall(
      {
        type: "lesson-call",
        requestId: "r2",
        kind: "ask",
        toolCallId: "call_1",
        paragraph: 0,
        question: "为什么？",
      },
      context(session, posted),
    );
    expect(completeSimple).toHaveBeenCalledTimes(1);
    const [model, request] = completeSimple.mock.calls[0] ?? [];
    expect(model).toMatchObject({ provider: "p", id: "deepseek-chat" });
    expect(request.systemPrompt).toContain("你在学习卡的页边回答读者对某一段的提问。");
    expect(posted).toHaveLength(1);
    const reply = posted[0] as Extract<AgentToHostEvent, { type: "lesson-call-reply" }>;
    expect(reply).toMatchObject({
      type: "lesson-call-reply",
      requestId: "r2",
      toolCallId: "call_1",
      ok: true,
      kind: "ask",
      note: { paragraph: 0, question: "为什么？", answer: "因为要对任意 n 说话。" },
    });
    if (reply.ok && reply.kind === "ask") {
      expect(new Date(reply.note.at).toISOString()).toBe(reply.note.at);
      expect(appendCustomEntry).toHaveBeenCalledWith("xuegen.lesson-ask", {
        toolCallId: "call_1",
        note: reply.note,
      });
    }
  });
});

describe("lessonCall canvas", () => {
  const canvasState = {
    version: 1 as const,
    positions: { "note:1": { x: 10, y: 20 } },
    colors: { "note:1": "2" as const },
    notes: [{ id: "note:1", parent: null, paragraph: 0, quote: null, text: "甲", shape: "box" as const }],
    links: [],
  };
  const entry = (state: unknown) => ({
    type: "custom",
    customType: "xuegen.lesson-canvas",
    data: { state },
  });

  it("loads the last canvas entry, or an empty canvas", async () => {
    const emptyPosted: AgentToHostEvent[] = [];
    await lessonCall(
      { type: "lesson-call", requestId: "r1", kind: "canvas-load", toolCallId: "canvas" },
      context(fakeSession({ entries: [cardCall] }).session, emptyPosted),
    );
    expect(emptyPosted).toEqual([
      {
        type: "lesson-call-reply",
        requestId: "r1",
        toolCallId: "canvas",
        ok: true,
        kind: "canvas",
        state: { version: 1, positions: {}, colors: {}, notes: [], links: [] },
      },
    ]);
    const posted: AgentToHostEvent[] = [];
    const first = { ...canvasState, colors: { "note:1": "1" as const } };
    await lessonCall(
      { type: "lesson-call", requestId: "r2", kind: "canvas-load", toolCallId: "canvas" },
      context(fakeSession({ entries: [entry(first), entry(canvasState)] }).session, posted),
    );
    expect(posted[0]).toMatchObject({ ok: true, kind: "canvas", state: canvasState });
  });

  it("saves a new canvas state and skips identical saves", async () => {
    const posted: AgentToHostEvent[] = [];
    const fresh = fakeSession({ entries: [cardCall] });
    await lessonCall(
      { type: "lesson-call", requestId: "r1", kind: "canvas-save", toolCallId: "canvas", state: canvasState },
      context(fresh.session, posted),
    );
    expect(fresh.appendCustomEntry).toHaveBeenCalledWith("xuegen.lesson-canvas", { state: canvasState });
    expect(posted[0]).toMatchObject({ ok: true, kind: "canvas", state: canvasState });

    const repeatedPosted: AgentToHostEvent[] = [];
    const repeated = fakeSession({ entries: [entry(canvasState)] });
    await lessonCall(
      { type: "lesson-call", requestId: "r2", kind: "canvas-save", toolCallId: "canvas", state: canvasState },
      context(repeated.session, repeatedPosted),
    );
    expect(repeated.appendCustomEntry).not.toHaveBeenCalled();
    expect(repeatedPosted[0]).toMatchObject({ ok: true, kind: "canvas", state: canvasState });
  });

  it("cleans a bad canvas state before saving and replying", async () => {
    const posted: AgentToHostEvent[] = [];
    const { session, appendCustomEntry } = fakeSession({ entries: [cardCall] });
    const badState = {
      ...canvasState,
      positions: { ...canvasState.positions, "note:2": { x: "bad", y: 0 } },
      colors: { "note:1": "2", "note:2": "9" },
    } as unknown as typeof canvasState;
    await lessonCall(
      {
        type: "lesson-call",
        requestId: "r1",
        kind: "canvas-save",
        toolCallId: "canvas",
        state: badState,
      },
      context(session, posted),
    );
    expect(appendCustomEntry).toHaveBeenCalledWith("xuegen.lesson-canvas", { state: canvasState });
    expect(posted[0]).toMatchObject({ ok: true, kind: "canvas", state: canvasState });
  });

  it("reports 没存上 when saving throws", async () => {
    const posted: AgentToHostEvent[] = [];
    const { session, appendCustomEntry } = fakeSession({ entries: [cardCall] });
    appendCustomEntry.mockImplementation(() => {
      throw new Error("disk");
    });
    await lessonCall(
      { type: "lesson-call", requestId: "r1", kind: "canvas-save", toolCallId: "canvas", state: canvasState },
      context(session, posted),
    );
    expect(posted).toEqual([
      {
        type: "lesson-call-reply",
        requestId: "r1",
        toolCallId: "canvas",
        ok: false,
        error: "没存上",
      },
    ]);
  });

  it("rejects canvas calls for another session", async () => {
    const posted: AgentToHostEvent[] = [];
    const { session, appendCustomEntry } = fakeSession({ entries: [cardCall] });
    await lessonCall(
      {
        type: "lesson-call",
        requestId: "r1",
        kind: "canvas-save",
        toolCallId: "canvas",
        sessionId: "other",
        state: canvasState,
      },
      context(session, posted),
    );
    expect(posted).toEqual([
      {
        type: "lesson-call-reply",
        requestId: "r1",
        toolCallId: "canvas",
        ok: false,
        error: "会话已切换",
      },
    ]);
    expect(appendCustomEntry).not.toHaveBeenCalled();
  });
});
