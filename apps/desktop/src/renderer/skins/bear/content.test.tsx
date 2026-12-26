import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type * as HastReactModule from "../../core/content/hast-react.js";

const h = vi.hoisted(() => ({ toReact: 0 }));

vi.mock("../../core/content/hast-react.js", async (importOriginal) => {
  const actual = await importOriginal<typeof HastReactModule>();
  return {
    ...actual,
    hastToReact: (tree: Parameters<typeof actual.hastToReact>[0]) => {
      h.toReact += 1;
      return actual.hastToReact(tree);
    },
  };
});

vi.mock("mermaid", () => ({
  default: {
    initialize: vi.fn(),
    render: vi.fn().mockResolvedValue({ svg: "<svg></svg>" }),
  },
}));

import mermaid from "mermaid";
import type { ContentNode } from "../../core/content/nodes.js";
import { diagramStrings } from "../../core/content/diagram-strings.js";
import { TermIndexContext, TermPlanContext, type TermMark } from "../../core/terms/context.js";
import type { TermIndex } from "../../core/terms/term-index.js";
import { BearContentNode, ContentActionsContext, mermaidTheme } from "./content.js";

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
  it("uses the soft line colour on the light palette", () => {
    expect(mermaidTheme(false).themeVariables.lineColor).toBe("#6b6f75");
  });

  it("uses the soft line colour on the dark palette", () => {
    expect(mermaidTheme(true).themeVariables.lineColor).toBe("#8a8f96");
  });

  it("uses the card fill and coloured border for nodes", () => {
    expect(mermaidTheme(true).themeVariables.primaryColor).toBe("#1f3352");
    expect(mermaidTheme(false).themeVariables.primaryColor).toBe("#e9f4fe");
    expect(mermaidTheme(true).themeVariables.primaryBorderColor).toBe("#8ab4f8");
    expect(mermaidTheme(false).themeVariables.primaryBorderColor).toBe("#0a65a0");
  });

  it("lays flowcharts out as rounded cards", () => {
    const theme = mermaidTheme(false);
    expect(theme.flowchart).toMatchObject({
      htmlLabels: false,
      useMaxWidth: true,
      curve: "basis",
      padding: 12,
      nodeSpacing: 36,
      rankSpacing: 44,
    });
    expect(theme.themeCSS).toContain("rx: 10px");
  });

  it("paints an edge label on the card colour so the line does not cross the text", () => {
    expect(mermaidTheme(false).themeVariables.edgeLabelBackground).toBe("#ffffff");
    expect(mermaidTheme(true).themeVariables.edgeLabelBackground).toBe("#1c1c1b");
    expect(mermaidTheme(false).themeCSS).toContain(".edgeLabel rect");
    expect(mermaidTheme(false).themeCSS).toContain("opacity: 1");
  });
});

describe("MermaidBlock", () => {
  it("redraws with the dark theme when the system appearance changes", async () => {
    const media = fakeMatchMedia(false);
    render(<BearContentNode node={{ kind: "mermaid", code: "graph TD; A-->B" }} />);

    await act(async () => {});
    expect(mermaid.initialize).toHaveBeenCalledTimes(1);
    expect(mermaid.render).toHaveBeenCalledTimes(1);
    expect(vi.mocked(mermaid.initialize).mock.calls[0]?.[0]?.themeVariables?.lineColor).toBe("#6b6f75");

    await act(async () => media.set(true));

    expect(mermaid.initialize).toHaveBeenCalledTimes(2);
    expect(mermaid.render).toHaveBeenCalledTimes(2);
    expect(vi.mocked(mermaid.initialize).mock.calls[1]?.[0]?.themeVariables?.lineColor).toBe("#8a8f96");
  });

  it("wraps the diagram in a card with its title and kind", async () => {
    const { container } = render(<BearContentNode node={{ kind: "mermaid", code: "flowchart TD; A-->B" }} />);

    await act(async () => {});
    const card = container.querySelector(".bear-dgm");
    expect(card).not.toBeNull();
    expect(card?.querySelector("header b")?.textContent).toBe(diagramStrings.title);
    expect(card?.querySelector("header")?.textContent).toContain(diagramStrings.kind("流程图"));
    expect(card?.querySelector(".bear-dgm-body .bear-mermaid")).not.toBeNull();
  });

  it("saves the diagram through the session send and becomes saved", async () => {
    const send = vi.fn();
    render(
      <ContentActionsContext.Provider value={{ send }}>
        <BearContentNode node={{ kind: "mermaid", code: "flowchart TD; A-->B" }} />
      </ContentActionsContext.Provider>,
    );

    await act(async () => {});
    const save = screen.getByRole("button", { name: diagramStrings.save });
    fireEvent.click(save);

    expect(send).toHaveBeenCalledWith(
      `${diagramStrings.savePrompt("flowchart TD; A-->B")}\n⟦xuegen:save-diagram||流程图⟧`,
    );
    expect((screen.getByRole("button", { name: diagramStrings.saved }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("hides the save action in a read-only session", async () => {
    render(
      <ContentActionsContext.Provider value={{ send: vi.fn(), readOnly: true }}>
        <BearContentNode node={{ kind: "mermaid", code: "flowchart TD; A-->B" }} />
      </ContentActionsContext.Provider>,
    );

    await act(async () => {});
    expect(screen.queryByRole("button", { name: diagramStrings.save })).toBeNull();
  });

  it("renders an article-saved fence as the article card", () => {
    const { container } = render(
      <BearContentNode node={{ kind: "article-saved", title: "一篇文章", path: "wiki/articles/x.md", words: 1200 }} />,
    );
    expect(container.querySelector(".bear-art")).not.toBeNull();
  });

  it("opens a zoom dialog with the same diagram", async () => {
    const { container } = render(<BearContentNode node={{ kind: "mermaid", code: "flowchart TD; A-->B" }} />);

    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: diagramStrings.zoom }));
    await act(async () => {});

    expect(container.querySelector(".bear-dgm-dlg")).toBeNull();
    expect(document.querySelector(".bear-dgm-dlg")).not.toBeNull();
    expect(document.querySelector(".bear-dgm-dlg .bear-dgm-body .bear-mermaid")).not.toBeNull();
    expect(mermaid.render).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: diagramStrings.close }));
    await act(async () => {});
    expect(document.querySelector(".bear-dgm-dlg")).toBeNull();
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
    const plan = new Map<ContentNode, TermMark>([[TERM_NODE, { keys: new Set(["全称例示"]), index: TERM_INDEX }]]);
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

  it("keeps term marks in prose with straight quotes and a formula", () => {
    const node: ContentNode = { kind: "markdown", markdown: '他说"全称例示"和 $k$。' };
    const plan = new Map<ContentNode, TermMark>([[node, { keys: new Set(["全称例示"]), index: TERM_INDEX }]]);
    const { container } = render(
      <TermIndexContext.Provider value={TERM_INDEX}>
        <TermPlanContext.Provider value={plan}>
          <BearContentNode node={node} />
        </TermPlanContext.Provider>
      </TermIndexContext.Provider>,
    );
    expect(container.querySelectorAll('.xg-term[data-term="全称例示"]')).toHaveLength(1);
    expect(container.textContent).toContain("“全称例示”");
    expect(container.querySelector(".bear-glue")).not.toBeNull();
  });
});

describe("正文排版", () => {
  it("renders bold followed by Han and plain numeric code", () => {
    const node: ContentNode = { kind: "markdown", markdown: "**偶数就是两倍的数。**比如 `2, 4, 8, 16`" };
    const { container } = render(<BearContentNode node={node} />);
    expect(container.querySelector("strong")?.textContent).toBe("偶数就是两倍的数。");
    expect(container.querySelector("code")).toBeNull();
    expect(container.querySelector(".bear-num")?.textContent).toBe("2, 4, 8, 16");
    expect(container.textContent).not.toContain("**");
  });

  it("renders the same paragraph twice identically", () => {
    const node: ContentNode = { kind: "markdown", markdown: '他说"第 $k$ 个"，得到 `2, 4`。' };
    const first = render(<BearContentNode node={node} />);
    const markup = first.container.innerHTML;
    first.unmount();
    const second = render(<BearContentNode node={node} />);
    expect(second.container.innerHTML).toBe(markup);
  });
});

describe("MathBlock", () => {
  it("collapses doubled backslashes before KaTeX", () => {
    const node: ContentNode = {
      kind: "math-block",
      latex: String.raw`1+\\left(\\frac12\\right)^m`,
    };
    const { container } = render(<BearContentNode node={node} />);
    const html = container.querySelector(".katex-html")?.textContent ?? "";
    expect(html).not.toBe("");
    expect(html).not.toContain("left");
    expect(html).not.toContain("frac");
    expect(container.querySelector(".newline")).toBeNull();
  });
});

describe("Markdown 缓存渲染", () => {
  it("父组件重渲染而 props 不变时不再转换 HAST", () => {
    h.toReact = 0;
    const node: ContentNode = { kind: "markdown", markdown: "一段**正文**，含 $x^2$。" };
    const { rerender } = render(<BearContentNode node={node} />);
    expect(h.toReact).toBe(1);
    rerender(<BearContentNode node={{ ...node }} />);
    rerender(<BearContentNode node={{ ...node }} />);
    expect(h.toReact).toBe(1);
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
