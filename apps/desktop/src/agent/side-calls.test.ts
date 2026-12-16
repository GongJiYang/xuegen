// @vitest-environment node
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { describe, expect, it, vi } from "vitest";
import type { AgentToHostEvent } from "../shared/protocol.js";
import { findLessonCard, lessonCall, type SideCallContext } from "./side-calls.js";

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
});
