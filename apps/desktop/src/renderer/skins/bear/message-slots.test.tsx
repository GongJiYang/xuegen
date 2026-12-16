import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { UserMessage } from "./slots.js";
import type { UserMessageProps } from "../contract.js";

afterEach(cleanup);

function props(body: string): UserMessageProps {
  return {
    message: {
      id: "u1",
      role: "user",
      markdown: body,
      streaming: false,
      toolCalls: [],
    },
    body,
    styleTag: null,
    actionLabel: null,
  };
}

describe("Bear user message math", () => {
  it("排公式，其余文字原样", () => {
    const { container } = render(<UserMessage {...props("求 $x^2$")} />);
    expect(container.querySelector(".bear-you .katex")).not.toBeNull();
    expect(container.querySelector(".bear-you")?.textContent).toContain("求");
  });

  it("不当 Markdown 排", () => {
    const { container } = render(<UserMessage {...props("*不是* [[链接]]")} />);
    expect(container.querySelector(".bear-you em")).toBeNull();
    expect(container.querySelector(".bear-you")?.textContent).toBe("*不是* [[链接]]");
  });
});
