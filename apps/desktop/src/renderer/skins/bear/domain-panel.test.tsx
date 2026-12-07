/**
 * Bear 概念页阅读（ask-1207 ②）: the left column of a 问答 session now shows
 * only the concept page a citation link opened — the glossary and the 领域小结
 * moved out, so the conversation takes the whole centre column.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DomainPanelProps } from "../contract.js";
import type { DomainPage, DomainState } from "../../core/board/use-domain.js";
import { strings } from "../../core/strings.js";
import { DomainPanel } from "./domain-panel.js";

afterEach(cleanup);

const page: DomainPage = {
  path: "/v/wiki/knowledge/concepts/pp/100.md",
  title: "CTM：闭包与静态作用域",
  crumb: "概念页 · CTM D2",
  markdown: "正文",
  error: null,
  external: "obsidian://x",
};

function state(overrides: Partial<DomainState> = {}): DomainState {
  return {
    glossary: { subject: "pp", title: "编程范式", summary: "1. 第一条", groups: [], other: [] },
    query: "",
    setQuery: vi.fn(),
    sections: [],
    total: 0,
    page: null,
    openPage: vi.fn(),
    closePage: vi.fn(),
    step: vi.fn(),
    ...overrides,
  };
}

function props(overrides: Partial<DomainPanelProps> = {}): DomainPanelProps {
  return {
    title: "编程语言与编程范式",
    domain: state(),
    renderMarkdown: (markdown) => <div data-testid="md">{markdown}</div>,
    ...overrides,
  };
}

describe("Bear 概念页阅读", () => {
  it("reads the open concept page and draws no glossary", () => {
    const { container } = render(<DomainPanel {...props({ domain: state({ page }) })} />);

    expect(screen.getByText(page.title)).toBeTruthy();
    expect(screen.getByText(page.crumb)).toBeTruthy();
    expect(screen.getByTestId("md").textContent).toBe("正文");
    expect(container.querySelector(".bear-dp-list")).toBeNull();
    expect(container.querySelector(".bear-dp-find")).toBeNull();
    expect(container.querySelector(".bear-dp-sum")).toBeNull();
  });

  it("closes the page back to the conversation", async () => {
    const closePage = vi.fn();
    render(<DomainPanel {...props({ domain: state({ page, closePage }) })} />);
    await userEvent.click(screen.getByRole("button", { name: strings.domain.back }));
    expect(closePage).toHaveBeenCalledTimes(1);
  });

  it("shows the page's loading line and then its error", () => {
    const { unmount } = render(
      <DomainPanel {...props({ domain: state({ page: { ...page, markdown: null } }) })} />,
    );
    expect(screen.getByText(strings.domain.pageLoading)).toBeTruthy();
    unmount();

    render(<DomainPanel {...props({ domain: state({ page: { ...page, markdown: null, error: "读不到" } }) })} />);
    expect(screen.getByText("读不到")).toBeTruthy();
  });

  it("draws nothing while no page is open", () => {
    const { container } = render(<DomainPanel {...props()} />);
    expect(container.querySelector(".bear-dp-main")?.textContent).toBe("");
  });
});
