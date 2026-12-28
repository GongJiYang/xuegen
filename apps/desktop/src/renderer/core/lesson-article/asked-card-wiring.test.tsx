import { useEffect, useMemo } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import type { AgentToHostMessage, ChatMessage, HostToAgentMessage } from "@shared/protocol.js";
import { AskContext, type AskScopeValue } from "../chat/ask-context.js";
import { useChat } from "../chat/useChat.js";
import { withActionMarker } from "../chat/action-marker.js";
import * as client from "../client.js";
import { readAskedCardN, publishAskedCardN, clearAskedCardN } from "./asked-card.js";
import { articleStrings } from "./strings.js";
import { useArticle, type ArticleState } from "./use-article.js";

vi.mock("../exercise/request.js", () => ({ requestExercise: vi.fn() }));
vi.mock("./request.js", () => ({ requestLessonCall: vi.fn(() => new Promise(() => undefined)) }));

const messagesOf = (ns: number[]): ChatMessage[] => [
  {
    id: "a1",
    role: "assistant",
    markdown: "",
    streaming: false,
    toolCalls: ns.map((n) => ({
      toolCallId: `t${n}`,
      toolName: "lesson_card",
      argsSummary: "",
      status: "success" as const,
      card: { n, title: `卡 ${n}`, covers: [], paragraphs: ["…"], terms: [] },
    })),
  },
];

const MODEL = { provider: "deepseek", id: "deepseek-chat", name: "DeepSeek V4" };

function readyEvent(): AgentToHostMessage {
  return {
    type: "ready",
    state: {
      cwd: "/tmp",
      model: MODEL,
      sessionFile: null,
      sessionId: null,
      streaming: false,
      queuedFollowUps: 0,
      thinkingLevel: null,
      thinkingLevels: [],
      role: { kind: "free" },
    },
    models: { models: [MODEL] },
  };
}

let article: ArticleState | null = null;
let controller: ReturnType<typeof useChat> | null = null;

function Probe({ messages }: { messages: ChatMessage[] }) {
  const current = useArticle(messages, { prefetch: false, review: false });
  useEffect(() => {
    article = current;
  });
  return null;
}

function Harness({ messages }: { messages: ChatMessage[] }) {
  const chat = useChat();
  useEffect(() => {
    controller = chat;
  });
  const ask = useMemo<AskScopeValue>(
    () => ({ messages, answer: vi.fn(), send: chat.send }),
    [messages, chat.send],
  );
  return (
    <AskContext.Provider value={ask}>
      <Probe messages={messages} />
    </AskContext.Provider>
  );
}

function prompts(send: ReturnType<typeof vi.spyOn>): Array<Extract<HostToAgentMessage, { type: "prompt" }>> {
  return send.mock.calls
    .map(([message]) => message as HostToAgentMessage)
    .filter((message): message is Extract<HostToAgentMessage, { type: "prompt" }> => message.type === "prompt");
}

afterEach(() => {
  cleanup();
  article = null;
  controller = null;
  vi.restoreAllMocks();
  const current = readAskedCardN();
  if (current !== null) clearAskedCardN(publishAskedCardN(current));
});

describe("useArticle publishes the viewed section for useChat", () => {
  it("sends cardN for questions on section 1, keeps sent ones, and moves to 2 after flipping", () => {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    let listener: ((event: AgentToHostMessage) => void) | null = null;
    vi.spyOn(client, "subscribe").mockImplementation((next) => {
      listener = next;
      return () => {
        listener = null;
      };
    });
    render(<Harness messages={messagesOf([1, 2, 3])} />);
    act(() => {
      listener?.(readyEvent());
    });
    if (!article || !controller) throw new Error("not captured");
    act(() => article?.show(1));
    expect(readAskedCardN()).toBe(1);
    act(() => controller?.send("为什么？"));
    expect(prompts(send)).toEqual([expect.objectContaining({ type: "prompt", text: "为什么？", cardN: 1 })]);
    act(() => article?.next());
    act(() => controller?.send("然后呢？"));
    expect(prompts(send)[0]).toMatchObject({ text: "为什么？", cardN: 1 });
    expect(prompts(send)[1]).toMatchObject({ text: "然后呢？", cardN: 2 });
  });

  it("omits cardN for 下一张, marked messages, commands, and a session without cards", () => {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    let listener: ((event: AgentToHostMessage) => void) | null = null;
    vi.spyOn(client, "subscribe").mockImplementation((next) => {
      listener = next;
      return () => {
        listener = null;
      };
    });
    const { rerender } = render(<Harness messages={messagesOf([1, 2, 3])} />);
    act(() => {
      listener?.(readyEvent());
    });
    if (!article || !controller) throw new Error("not captured");
    act(() => controller?.send(articleStrings.nextPrompt));
    act(() => controller?.send(withActionMarker("开始今天的课", "open", { slug: "epp", title: "离散" })));
    act(() => controller?.sendCommand("把这次学到的内容起草成卡片"));
    expect(prompts(send)).toHaveLength(3);
    for (const message of prompts(send)) expect(message).not.toHaveProperty("cardN");
    rerender(<Harness messages={[]} />);
    act(() => controller?.send("为什么？"));
    expect(prompts(send).at(-1)).not.toHaveProperty("cardN");
  });
});

function PrefetchProbe({ messages }: { messages: ChatMessage[] }) {
  useArticle(messages, { prefetch: true, review: false });
  return null;
}

function PrefetchHarness() {
  const chat = useChat();
  useEffect(() => {
    controller = chat;
  });
  const ask = useMemo<AskScopeValue>(
    () => ({
      messages: chat.messages,
      answer: vi.fn(),
      send: chat.send,
      sessionId: chat.sessionId,
      streaming: chat.streaming,
    }),
    [chat.messages, chat.sessionId, chat.send, chat.streaming],
  );
  return (
    <AskContext.Provider value={ask}>
      <PrefetchProbe messages={chat.messages} />
    </AskContext.Provider>
  );
}

describe("提问失败后重试又失败不自动预写下一张 (#647)", () => {
  it("历史重建两次，发出去的只有用户的重试，没有下一张", () => {
    const send = vi.spyOn(client, "send").mockImplementation(() => undefined);
    let listener: ((event: AgentToHostMessage) => void) | null = null;
    vi.spyOn(client, "subscribe").mockImplementation((next) => {
      listener = next;
      return () => {
        listener = null;
      };
    });
    render(<PrefetchHarness />);
    const emit = (event: AgentToHostMessage): void => {
      act(() => {
        listener?.(event);
      });
    };
    emit({
      type: "ready",
      state: {
        cwd: "/tmp",
        model: MODEL,
        sessionFile: null,
        sessionId: "S1",
        streaming: false,
        queuedFollowUps: 0,
        thinkingLevel: null,
        thinkingLevels: [],
        role: { kind: "free" },
      },
      models: { models: [MODEL] },
    });
    const failed = (prefix: string): ChatMessage[] => [
      { id: `${prefix}-a1`, role: "assistant", markdown: "", streaming: false, toolCalls: messagesOf([1])[0]!.toolCalls },
      { id: `${prefix}-u1`, role: "user", markdown: "为什么？", streaming: false, toolCalls: [], askedCardN: 1 },
      { id: `${prefix}-e1`, role: "assistant", markdown: "", streaming: false, toolCalls: [], errorMessage: "模型返回错误" },
    ];
    emit({ type: "history", messages: failed("h1") });
    expect(prompts(send)).toHaveLength(0);
    act(() => controller?.retry());
    expect(prompts(send)).toHaveLength(1);
    emit({ type: "history", messages: failed("h2") });
    expect(prompts(send)).toHaveLength(1);
    act(() => controller?.retry());
    expect(prompts(send)).toHaveLength(2);
    emit({ type: "history", messages: failed("h3") });
    expect(prompts(send)).toHaveLength(2);
    for (const message of prompts(send)) expect(message.text).toBe("为什么？");
  });
});
