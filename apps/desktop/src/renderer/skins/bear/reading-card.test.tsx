import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReadingNode } from "../../core/content/reading.js";
import { readingStrings as s } from "../../core/content/reading-strings.js";
import { ShellNavContext, type ShellNav } from "./tiles-context.js";
import { ReadingCard } from "./reading-card.js";

afterEach(cleanup);

const WEB = {
  title: "Why Modus Ponens Is Not Enough",
  url: "https://plato.stanford.edu/entries/logic-classical/",
  site: "plato.stanford.edu",
  length: "约 25 分钟",
  why: "哲学百科里讲推理规则的经典条目，补课本没讲的「条件句」争议。",
  kind: "web" as const,
};

const ARXIV = {
  title: "Teaching Proofs with Natural Deduction",
  url: "https://arxiv.org/abs/2103.04512",
  site: "arXiv 2103.04512",
  length: "12 页",
  why: "从课堂角度讲前件式和反证法的关系，和下一节衔接。",
  kind: "arxiv" as const,
};

const NODE: ReadingNode = {
  kind: "reading",
  topic: "全称肯定前件式",
  searched: "网页搜索 3 次 · arXiv 1 次",
  items: [WEB, ARXIV],
};

function nav(askControl: (text: string) => void): ShellNav {
  return { openSubject: vi.fn(), openChat: vi.fn(), askControl };
}

describe("扩展阅读卡", () => {
  it("draws the title, source, length, and why for each item", () => {
    render(<ReadingCard node={NODE} />);
    expect(screen.getByText(s.title("全称肯定前件式"))).toBeTruthy();
    expect(screen.getByText("网页搜索 3 次 · arXiv 1 次")).toBeTruthy();
    expect(screen.getByText("plato.stanford.edu · 约 25 分钟")).toBeTruthy();
    expect(screen.getByText(WEB.why)).toBeTruthy();
    expect(screen.getByText("arXiv 2103.04512 · 12 页")).toBeTruthy();
    const link = screen.getByRole("link", { name: WEB.title });
    expect(link.getAttribute("href")).toBe(WEB.url);
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("sends the add prompt to 总控 and turns the button into a disabled 已交给总控", async () => {
    const askControl = vi.fn();
    render(
      <ShellNavContext.Provider value={nav(askControl)}>
        <ReadingCard node={NODE} />
      </ShellNavContext.Provider>,
    );
    await userEvent.click(screen.getAllByRole("button", { name: s.add })[0] as Element);
    expect(askControl).toHaveBeenCalledWith(s.addPrompt(WEB.title, WEB.url, "全称肯定前件式"));
    const done = screen.getAllByRole("button", { name: s.added })[0] as HTMLButtonElement;
    expect(done.disabled).toBe(true);
    expect(screen.getAllByRole("button", { name: s.add })).toHaveLength(1);
  });

  it("does not draw the add button without askControl", () => {
    render(<ReadingCard node={NODE} />);
    expect(screen.queryByRole("button", { name: s.add })).toBeNull();
  });

  it("shows the broken notice and the original code for an error node", () => {
    render(<ReadingCard node={{ kind: "reading", error: "{oops" }} />);
    expect(screen.getByText(s.broken)).toBeTruthy();
    expect(screen.getByText("{oops")).toBeTruthy();
  });
});
