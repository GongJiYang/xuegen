import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildConceptNode } from "@shared/canvas-concept.js";
import { VaultReloadProvider, useVaultReloadAll } from "../../core/board/reload-registry.js";
import { conceptStrings } from "../../core/canvas/concept-strings.js";
import { ConceptNode } from "./canvas-concept-node.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../../core/client.js", () => ({ data: clientMock.data }));

const PATH = "wiki/knowledge/concepts/demo/010-alpha.md";

function node(over: Record<string, unknown> = {}) {
  return buildConceptNode({
    id: "k1",
    x: 0,
    y: 0,
    path: PATH,
    title: "旧标题",
    summary: "旧定义。",
    course: "demo",
    chapter: "Ch1",
    section: "§4.1",
    pages: "pp.235–236",
    lesson: "D5",
    lessonDate: "2026-12-01",
    ...over,
  });
}

function page(markdown: string, title = "新标题") {
  return { ok: true, data: { path: PATH, title, markdown } };
}

function renderNode(props: Partial<Parameters<typeof ConceptNode>[0]> = {}) {
  return render(
    <ConceptNode
      node={node()}
      selected={false}
      color={null}
      tone={1}
      onRemove={vi.fn()}
      {...props}
    />,
  );
}

beforeEach(() => {
  clientMock.data.mockReset();
  clientMock.data.mockResolvedValue(
    page(
      [
        "# 新标题",
        "",
        "## Definition",
        "",
        "新定义。",
        "",
        "## How It Works",
        "",
        "正文里的 [[knowledge/concepts/demo/020-beta|乙概念]]。",
        "",
        "## Related Concepts",
        "",
        "- [[knowledge/concepts/demo/030-gamma|丙概念]]",
      ].join("\n"),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ConceptNode", () => {
  it("shows meta, current page title/definition, and reads the page", async () => {
    const { container } = renderNode();
    expect(await screen.findByText("新标题")).toBeTruthy();
    expect(container.querySelector(".bear-concept-meta")?.textContent).toBe("§4.1 · D5 学的 · p.235–236");
    expect(container.querySelector(".bear-concept-def")?.textContent).toContain("新定义。");
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "wiki.read", path: PATH });
  });

  it("expands from the current page, renders markdown and wikilinks, and writes open", async () => {
    const onSetOpen = vi.fn();
    const onRelated = vi.fn();
    renderNode({ onSetOpen, onRelated });
    await screen.findByText("新标题");
    await waitFor(() =>
      expect(onRelated).toHaveBeenCalledWith("k1", [
        "wiki/knowledge/concepts/demo/020-beta.md",
        "wiki/knowledge/concepts/demo/030-gamma.md",
      ]),
    );
    const calls = clientMock.data.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: conceptStrings.expand }));
    expect(onSetOpen).toHaveBeenCalledWith("k1", true);
    await waitFor(() => expect(clientMock.data.mock.calls.length).toBe(calls + 1));
    const expanded = renderNode({ node: { ...node(), xuegen: { ...node().xuegen, open: true } } });
    expect(await screen.findByText(/正文里的/)).toBeTruthy();
    expect(expanded.container.querySelector("a.xg-wikilink")?.textContent).toBe("乙概念");
    expect(expanded.container.querySelector(".bear-concept-body")?.textContent).toContain("How It Works");
    expect(expanded.container.querySelector(".bear-concept-def")).toBeNull();
    expect(expanded.container.querySelector(".bear-concept-body")?.textContent).toContain("新定义。");
    fireEvent.click(screen.getByRole("button", { name: conceptStrings.collapse }));
  });

  it("hides the leading course source quote in the expanded body while keeping the definition once", async () => {
    clientMock.data.mockResolvedValue(
      page(
        [
          "# 新标题",
          "",
          "> 来源课程：[[courses/discrete-math-epp|离散数学]] D1",
          "",
          "## Definition",
          "",
          "新定义。",
          "",
          "## How It Works",
          "",
          "正文。",
        ].join("\n"),
      ),
    );
    const { container } = renderNode({
      node: { ...node(), xuegen: { ...node().xuegen, open: true } },
    });
    expect(await screen.findByText("正文。")).toBeTruthy();
    expect(container.querySelector(".bear-concept-def")).toBeNull();
    const body = container.querySelector(".bear-concept-body")?.textContent ?? "";
    expect(body).toContain("新定义。");
    expect(body).not.toContain("来源课程");
    expect(body).not.toContain("courses/");
  });

  it("missing page shows the message and remove button, without crashing", async () => {
    clientMock.data.mockResolvedValue({ ok: false, code: "invalid-request", error: "这一页不在了。" });
    const onRemove = vi.fn();
    renderNode({ onRemove });
    expect(await screen.findByText(conceptStrings.pageMissing)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: conceptStrings.removeCard }));
    expect(onRemove).toHaveBeenCalledWith("k1");
  });

  it("offers original book and lesson conversation, without an Obsidian link", async () => {
    const onOpenMaterial = vi.fn();
    const onOpenSession = vi.fn();
    const { container } = renderNode({
      materialFile: "raw/books/book.pdf",
      materialKind: "book",
      sessionFile: "sess.md",
      onOpenMaterial,
      onOpenSession,
    });
    await screen.findByText("新标题");
    fireEvent.click(screen.getByRole("button", { name: "看原书 p.235–236" }));
    expect(onOpenMaterial).toHaveBeenCalledWith("raw/books/book.pdf");
    fireEvent.click(screen.getByRole("button", { name: conceptStrings.openLessonSession }));
    expect(onOpenSession).toHaveBeenCalledWith("sess.md");
    expect(container.querySelector(".bear-concept-obsidian")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
  });

  it("clips a long lesson in the meta and keeps the full text in title", async () => {
    const { container } = renderNode({
      node: node({ section: "§1.6", lesson: "D5 排期日、实讲 D6、补 D7", pages: null }),
    });
    await screen.findByText("新标题");
    const meta = container.querySelector(".bear-concept-meta");
    expect(meta?.textContent).toBe("§1.6 · D5 排期日、实讲 D… 学的");
    expect(meta?.getAttribute("title")).toBe("§1.6 · D5 排期日、实讲 D6、补 D7 学的");
  });

  it("renders math in the title and uses plain math for data-title and far view", async () => {
    const title = String.raw`求和公式：$1+2+\u22ef+n$ 的完整归纳证明`;
    clientMock.data.mockResolvedValue(page("# 标题\n\n## Definition\n\n新定义。", title));
    const { container } = renderNode({ far: true });
    const heading = await waitFor(() => {
      const found = container.querySelector<HTMLElement>(".bear-node-title");
      if (found === null || found.querySelector(".katex") === null) {
        throw new Error("title formula not rendered");
      }
      return found;
    });
    expect(heading.textContent).not.toContain("$");
    expect(heading.textContent).not.toContain("\\u");
    const plain = "求和公式：1+2+⋯+n 的完整归纳证明";
    expect(heading.getAttribute("data-title")).toBe(plain);
    expect(container.querySelector(".bear-lesson-far-title")?.getAttribute("data-title")).toBe(plain);
  });

  it("far view shows title and definition and hides near controls", async () => {
    const { container } = renderNode({ far: true });
    await screen.findByText("新标题");
    const far = container.querySelector(".bear-lesson-far");
    expect(far?.querySelector(".bear-lesson-far-title")?.getAttribute("data-title")).toBe("新标题");
    expect(far?.textContent).toContain("新定义。");
    expect(container.querySelector(".bear-concept-foot")).toBeNull();
  });

  it("updates title, definition and body when the vault changes", async () => {
    let version = 0;
    clientMock.data.mockImplementation(() => {
      version += 1;
      return Promise.resolve(
        page(
          ["# 标题" + version, "", "## Definition", "", "定义" + version + "。", "", "## Body", "", "正文" + version].join("\n"),
          "标题" + version,
        ),
      );
    });
    function Reloader() {
      const reload = useVaultReloadAll();
      return <button type="button" className="reload-vault" onClick={() => reload()}>reload</button>;
    }
    const { container } = render(
      <VaultReloadProvider>
        <ConceptNode
          node={{ ...node(), xuegen: { ...node().xuegen, open: true } }}
          selected={false}
          color={null}
          tone={1}
          onRemove={vi.fn()}
        />
        <Reloader />
      </VaultReloadProvider>,
    );
    expect(await screen.findByText("标题1")).toBeTruthy();
    expect(container.querySelector(".bear-concept-def")).toBeNull();
    expect(container.querySelector(".bear-concept-body")?.textContent).toContain("定义1。");
    expect(container.querySelector(".bear-concept-body")?.textContent).toContain("正文1");
    await act(async () => {
      container.querySelector<HTMLButtonElement>(".reload-vault")?.click();
      await Promise.resolve();
    });
    expect(await screen.findByText("标题2")).toBeTruthy();
    expect(container.querySelector(".bear-concept-def")).toBeNull();
    expect(container.querySelector(".bear-concept-body")?.textContent).toContain("定义2。");
    expect(container.querySelector(".bear-concept-body")?.textContent).toContain("正文2");
  });
});
