import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { AssistantMessage } from "./slots.js";
import type { AssistantMessageProps } from "../contract.js";

afterEach(cleanup);

function props(streaming: boolean): AssistantMessageProps {
  return {
    message: {
      id: "a1",
      role: "assistant",
      markdown: "正文",
      streaming,
      toolCalls: [],
    },
    thinking: false,
    activity: null,
    onCopy: vi.fn(),
    copied: false,
    onRetry: vi.fn(),
    nodes: [{ kind: "markdown", markdown: "正文" }],
    streaming,
    renderContent: () => <p>正文</p>,
    renderToolCall: () => null,
  };
}

describe("AssistantMessage streaming attribute", () => {
  it("marks a streaming answer with data-streaming", () => {
    const { container } = render(<AssistantMessage {...props(true)} />);
    expect(container.querySelector(".bear-answer")?.hasAttribute("data-streaming")).toBe(true);
  });

  it("does not mark a finished answer", () => {
    const { container } = render(<AssistantMessage {...props(false)} />);
    expect(container.querySelector(".bear-answer")?.hasAttribute("data-streaming")).toBe(false);
  });
});
