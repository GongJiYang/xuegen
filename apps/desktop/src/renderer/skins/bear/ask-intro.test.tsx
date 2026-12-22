/**
 * Bear 问答会话顶上（ask-1207 ①）: the scope line, and the empty session's
 * three 问法. The conversation itself is the ordinary chat column beside it.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AskIntroProps } from "../../core/domain/ask-intro.js";
import { askStrings } from "../../core/domain/ask-strings.js";
import { ShellNavContext, type ShellNav } from "./tiles-context.js";
import { AskIntro } from "./ask-intro.js";

afterEach(cleanup);

const SUGGESTIONS = ["声明性是什么意思？", "迭代计算和递归计算差在哪？", "差异列表解决了什么问题？"];

function props(overrides: Partial<AskIntroProps> = {}): AskIntroProps {
  return {
    title: "离散数学",
    subjectId: "discrete-math",
    scope: askStrings.scope(15),
    suggestions: SUGGESTIONS,
    empty: true,
    onAsk: vi.fn(),
    ...overrides,
  };
}

describe("Bear 问答会话顶上", () => {
  it("shows the scope line and three 问法 while nothing has been asked", async () => {
    const onAsk = vi.fn();
    const { container } = render(<AskIntro {...props({ onAsk })} />);

    expect(screen.getByText(askStrings.scopePill)).toBeTruthy();
    expect(screen.getByText(askStrings.scope(15))).toBeTruthy();
    const chips = [...container.querySelectorAll(".bear-ask-chip")];
    expect(chips.map((chip) => chip.textContent)).toEqual(SUGGESTIONS);

    await userEvent.click(chips[1] as Element);
    expect(onAsk).toHaveBeenCalledWith("迭代计算和递归计算差在哪？");
  });

  it("does not wrap the intro in the content-card primitive", () => {
    const { container } = render(<AskIntro {...props()} />);
    const root = container.querySelector(".bear-ask");
    expect(root?.tagName).toBe("DIV");
    expect(root?.classList.contains("bear-card")).toBe(false);
  });

  it("keeps the scope line but drops the empty state once the session has messages", () => {
    const { container } = render(<AskIntro {...props({ empty: false, suggestions: [] })} />);
    expect(container.querySelector(".bear-ask-empty")).toBeNull();
    expect(container.querySelector(".bear-ask-chip")).toBeNull();
    expect(container.querySelector(".bear-ask-scope")?.textContent).toContain(askStrings.scopePill);
  });

  it("shows only the 「只答这一科」 pill while the glossary is still reading", () => {
    const { container } = render(<AskIntro {...props({ scope: null })} />);
    const scope = container.querySelector(".bear-ask-scope");
    expect(scope?.textContent).toBe(askStrings.scopePill);
  });

  it("opens the subject's 知识点 tab from 「知识点表 →」 when the shell offers navigation", async () => {
    const nav: ShellNav = { openSubject: vi.fn(), openChat: vi.fn() };
    render(
      <ShellNavContext.Provider value={nav}>
        <AskIntro {...props()} />
      </ShellNavContext.Provider>,
    );
    await userEvent.click(screen.getByRole("button", { name: askStrings.concepts }));
    expect(nav.openSubject).toHaveBeenCalledWith("discrete-math", "concepts");
  });

  it("draws no 「知识点表 →」 without a shell to navigate", () => {
    const { container } = render(<AskIntro {...props()} />);
    expect(container.querySelector(".bear-ask-concepts")).toBeNull();
  });
});
