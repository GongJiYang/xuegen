import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

vi.mock("mermaid", () => ({
  default: {
    initialize: vi.fn(),
    render: vi.fn().mockResolvedValue({ svg: "<svg></svg>" }),
  },
}));

import mermaid from "mermaid";
import type { ContentNode } from "../../core/content/nodes.js";
import { TermIndexContext, TermPlanContext } from "../../core/terms/context.js";
import type { TermIndex } from "../../core/terms/term-index.js";
import { BearContentNode, mermaidTheme } from "./content.js";

/** Stub matchMedia; `set(dark)` flips `matches` and fires the change listeners. */
function fakeMatchMedia(initial: boolean): { set(dark: boolean): void } {
  let matches = initial;
  const listeners = new Set<() => void>();
  window.matchMedia = ((query: string) => ({
    get matches() {
      return matches;
    },
    media: query,
    onchange: null,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  return {
    set(dark: boolean): void {
      matches = dark;
      for (const listener of listeners) listener();
    },
  };
}

const original = window.matchMedia;

afterEach(() => {
  cleanup();
  window.matchMedia = original;
  vi.mocked(mermaid.initialize).mockClear();
  vi.mocked(mermaid.render).mockClear();
});

describe("mermaidTheme", () => {
  it("uses light ink on the light palette", () => {
    expect(mermaidTheme(false).themeVariables.lineColor).toBe("#1f2124");
  });

  it("uses light ink for lines on the dark palette", () => {
    expect(mermaidTheme(true).themeVariables.lineColor).toBe("#a9a9a3");
  });

  it("uses the dark paper as the node fill", () => {
    expect(mermaidTheme(true).themeVariables.primaryColor).toBe("#1c1c1b");
  });
});

describe("MermaidBlock", () => {
  it("redraws with the dark theme when the system appearance changes", async () => {
    const media = fakeMatchMedia(false);
    render(<BearContentNode node={{ kind: "mermaid", code: "graph TD; A-->B" }} />);

    await act(async () => {});
    expect(mermaid.initialize).toHaveBeenCalledTimes(1);
    expect(mermaid.render).toHaveBeenCalledTimes(1);
    expect(vi.mocked(mermaid.initialize).mock.calls[0]?.[0]?.themeVariables?.lineColor).toBe("#1f2124");

    await act(async () => media.set(true));

    expect(mermaid.initialize).toHaveBeenCalledTimes(2);
    expect(mermaid.render).toHaveBeenCalledTimes(2);
    expect(vi.mocked(mermaid.initialize).mock.calls[1]?.[0]?.themeVariables?.lineColor).toBe("#a9a9a3");
  });
});

const TERM_NODE: ContentNode = { kind: "markdown", markdown: "全称例示是一个重要概念。" };

const TERM_INDEX: TermIndex = {
  byKey: new Map([
    [
      "全称例示",
      {
        key: "全称例示",
        term: "全称例示",
        en: "universal instantiation",
        definition: "从全称命题推出一个实例。",
        page: "全称例示",
        path: "/wiki/discrete/全称例示.md",
        subjectId: "discrete",
        subjectTitle: "离散数学",
        lesson: "D5",
        date: "2026-11-17",
      },
    ],
  ]),
  keys: ["全称例示"],
};

describe("term marks", () => {
  it("marks a planned term in prose when the term contexts are provided", () => {
    const plan = new Map<ContentNode, Set<string>>([[TERM_NODE, new Set(["全称例示"])]]);
    const { container } = render(
      <TermIndexContext.Provider value={TERM_INDEX}>
        <TermPlanContext.Provider value={plan}>
          <BearContentNode node={TERM_NODE} />
        </TermPlanContext.Provider>
      </TermIndexContext.Provider>,
    );
    const marks = container.querySelectorAll('.xg-term[data-term="全称例示"]');
    expect(marks).toHaveLength(1);
  });

  it("does not mark anything without the term contexts", () => {
    const { container } = render(<BearContentNode node={TERM_NODE} />);
    expect(container.querySelectorAll(".xg-term")).toHaveLength(0);
  });
});

describe("BearContentNode — pending placeholder", () => {
  it("renders a pending table placeholder with its copy", () => {
    const { container } = render(<BearContentNode node={{ kind: "pending", what: "table" }} />);
    const pending = container.querySelector(".bear-pending");
    expect(pending?.getAttribute("role")).toBe("status");
    expect(pending?.textContent).toBe("表格生成中");
  });

  it("renders the formula and diagram placeholders", () => {
    const { container: math } = render(<BearContentNode node={{ kind: "pending", what: "math" }} />);
    expect(math.querySelector(".bear-pending")?.textContent).toBe("公式生成中");
    cleanup();
    const { container: mermaid } = render(<BearContentNode node={{ kind: "pending", what: "mermaid" }} />);
    expect(mermaid.querySelector(".bear-pending")?.textContent).toBe("图生成中");
  });
});
