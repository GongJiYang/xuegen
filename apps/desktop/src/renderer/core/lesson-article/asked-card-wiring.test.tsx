import { useEffect, useMemo } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import type { ChatMessage, HostToAgentMessage } from "@shared/protocol.js";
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
    vi.spyOn(client, "subscribe").mockImplementation(() => () => undefined);
    render(<Harness messages={messagesOf([1, 2, 3])} />);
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
    vi.spyOn(client, "subscribe").mockImplementation(() => () => undefined);
    const { rerender } = render(<Harness messages={messagesOf([1, 2, 3])} />);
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
