import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { MaterialSection } from "@shared/material.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { scrollOwner } from "../../core/lesson-canvas/wheel-owner.js";
import { CanvasPluginsProvider } from "../../core/canvas/plugins-context.js";
import { MaterialNode, materialNodePropsEqual } from "./material-node.js";

afterEach(cleanup);

function materialNode(over: Record<string, unknown> = {}): CanvasDocNode {
  return {
    id: "m1",
    type: "text",
    x: 0,
    y: 0,
    width: 320,
    height: 300,
    text: "# Book",
    xuegen: {
      kind: "material",
      format: "pdf",
      title: "CTM 第 4 章",
      file: "raw/books/ctm.pdf",
      pages: 40,
      status: "ready",
      sections: [
        { id: "s1", level: 1, title: "Ch1", from: 1, to: 19 },
        { id: "s2", level: 2, title: "Sec 1.1", from: 3, to: 8 },
        { id: "s3", level: 1, title: "Ch2", from: 20, to: 40 },
      ],
      ...over,
    },
  };
}

function renderNode(node: CanvasDocNode, over: Partial<Parameters<typeof MaterialNode>[0]> = {}) {
  const onOpen = vi.fn();
  const onSplit = vi.fn(async () => ({ ok: true as const }));
  const view = render(
    <MaterialNode node={node} selected={false} color={null} onOpen={onOpen} onSplit={onSplit} {...over} />,
  );
  return { ...view, onOpen, onSplit };
}

describe("MaterialNode", () => {
  it("shows kind, title, meta and page ranges, and keeps second level collapsed", async () => {
    const { container } = renderNode(materialNode());
    expect(container.textContent).toContain("资料 · 论文");
    expect(screen.getByText("CTM 第 4 章")).toBeTruthy();
    expect(screen.getByText("3 节 · 共 40 页")).toBeTruthy();
    expect(screen.getByText("Ch1")).toBeTruthy();
    expect(screen.getByText("Ch2")).toBeTruthy();
    expect(screen.queryByText("Sec 1.1")).toBeNull();
    expect(container.textContent).toContain("PDF pp.1–19");
    const rows = container.querySelectorAll<HTMLElement>(".bear-mat-sec");
    expect(rows[0]?.textContent).not.toContain("讲这节");
    expect(rows[1]?.textContent).toContain("讲这节");
    expect(container.querySelectorAll(".bear-mat-sec[data-level=\"1\"]").length).toBe(2);
    const triangle = screen.getByRole("button", { name: canvasStrings.expandSection("Ch1") });
    fireEvent.click(triangle);
    expect(screen.getByText("Sec 1.1")).toBeTruthy();
    expect(container.textContent).toContain("PDF pp.3–8");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.collapseSection("Ch1") }));
    expect(screen.queryByText("Sec 1.1")).toBeNull();
  });

  it("only shows a triangle when a first-level section has children", () => {
    renderNode(materialNode());
    expect(screen.queryByRole("button", { name: canvasStrings.expandSection("Ch2") })).toBeNull();
  });

  it("长列表归列表、短列表归画布", () => {
    const { container } = renderNode(materialNode());
    const list = container.querySelector<HTMLElement>(".bear-mat-list")!;
    const row = list.querySelector<HTMLElement>(".bear-mat-sec")!;
    list.style.overflowY = "auto";
    Object.defineProperty(list, "scrollHeight", { value: 600, configurable: true });
    Object.defineProperty(list, "clientHeight", { value: 300, configurable: true });
    expect(scrollOwner(row, container, 0, 120)).toBe(list);
    Object.defineProperty(list, "scrollHeight", { value: 100, configurable: true });
    expect(scrollOwner(row, container, 0, 120)).toBeNull();
  });

  it("labels web md, epub, long pdf, short pdf and article kinds", () => {
    const book = renderNode(materialNode({ file: "raw/books/b.pdf", pages: 61 }));
    expect(book.container.textContent).toContain("资料 · 书");
    book.unmount();
    const epub = renderNode(materialNode({ file: "raw/books/b.epub", format: "epub", pages: undefined }));
    expect(epub.container.textContent).toContain("资料 · 书");
    epub.unmount();
    const paper = renderNode(materialNode({ file: "raw/books/p.pdf", pages: 40 }));
    expect(paper.container.textContent).toContain("资料 · 论文");
    paper.unmount();
    const web = renderNode(materialNode({ file: "raw/articles/a.md", format: "md", url: "https://example.com/a" }));
    expect(web.container.textContent).toContain("资料 · 网页");
    web.unmount();
    const article = renderNode(materialNode({ file: "raw/articles/a.md", format: "md" }));
    expect(article.container.textContent).toContain("资料 · 文章");
  });

  it("needs-model offers split, shows 正在拆… while waiting, and keeps the failure reason", async () => {
    let resolveSplit: (value: { ok: true } | { ok: false; error: string }) => void = () => undefined;
    const onSplit = vi.fn(
      () =>
        new Promise<{ ok: true } | { ok: false; error: string }>((resolve) => {
          resolveSplit = resolve;
        }),
    );
    const { container } = renderNode(materialNode({ status: "needs-model" }), { onSplit });
    expect(screen.getByText(canvasStrings.materialNoOutline)).toBeTruthy();
    const button = screen.getByRole("button", { name: canvasStrings.materialSplit });
    fireEvent.click(button);
    expect(onSplit).toHaveBeenCalledWith("m1");
    const busy = screen.getByRole("button", { name: canvasStrings.materialSplitting }) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    fireEvent.click(busy);
    expect(onSplit).toHaveBeenCalledTimes(1);
    resolveSplit({ ok: false, error: "没拆出来：页码不对" });
    await waitFor(() => expect(container.textContent).toContain("没拆出来：页码不对"));
    expect((screen.getByRole("button", { name: canvasStrings.materialSplit }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("hides the section list and omits 1 节 for single-section web and PDF materials", () => {
    const web = renderNode(
      materialNode({
        file: "raw/articles/a.md",
        format: "md",
        url: "https://example.com/a",
        pages: undefined,
        sections: [{ id: "s1", level: 1, title: "A", from: 1, to: 5 }],
      }),
    );
    expect(web.container.textContent).toContain("网页");
    expect(web.container.textContent).not.toContain("1 节");
    expect(web.container.querySelector(".bear-mat-list")).toBeNull();
    web.unmount();
    const pdf = renderNode(
      materialNode({
        pages: 40,
        sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 40 }],
      }),
    );
    expect(pdf.container.textContent).toContain("共 40 页");
    expect(pdf.container.textContent).not.toContain("1 节");
    expect(pdf.container.querySelector(".bear-mat-list")).toBeNull();
  });

  it("讲课关时 needs-model 不出让学根拆，保留没有自带目录和打开原文", () => {
    const onOpen = vi.fn();
    const onSplit = vi.fn(async () => ({ ok: true as const }));
    render(
      <CanvasPluginsProvider plugins={{ teach: false }}>
        <MaterialNode
          node={materialNode({ status: "needs-model" })}
          selected={false}
          color={null}
          onOpen={onOpen}
          onSplit={onSplit}
        />
      </CanvasPluginsProvider>,
    );
    expect(screen.getByText(canvasStrings.materialNoOutline)).toBeTruthy();
    expect(screen.queryByRole("button", { name: canvasStrings.materialSplit })).toBeNull();
    expect(screen.getByRole("button", { name: canvasStrings.materialOpenOriginal })).toBeTruthy();
    expect(onSplit).not.toHaveBeenCalled();
  });

  it("讲课开时 needs-model 的让学根拆照常发请求", () => {
    const onSplit = vi.fn(async () => ({ ok: true as const }));
    render(
      <CanvasPluginsProvider plugins={{ teach: true }}>
        <MaterialNode
          node={materialNode({ status: "needs-model" })}
          selected={false}
          color={null}
          onOpen={vi.fn()}
          onSplit={onSplit}
        />
      </CanvasPluginsProvider>,
    );
    const button = screen.getByRole("button", { name: canvasStrings.materialSplit });
    fireEvent.click(button);
    expect(onSplit).toHaveBeenCalledWith("m1");
  });

  it("needs-model does not write 1 节", () => {
    const { container } = renderNode(materialNode({ status: "needs-model", pages: 40, sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 40 }] }));
    expect(container.textContent).toContain("共 40 页");
    expect(container.textContent).not.toContain("1 节");
  });

  it("no-text shows only the page count and scan message without a split button", () => {
    const { container } = renderNode(materialNode({ status: "no-text", pages: 316 }));
    expect(screen.getByText(canvasStrings.materialNoText)).toBeTruthy();
    expect(screen.getByText("共 316 页")).toBeTruthy();
    expect(container.textContent).not.toContain("1 节");
    expect(screen.queryByRole("button", { name: canvasStrings.materialSplit })).toBeNull();
  });

  it("open original asks for the vault file", () => {
    const { onOpen } = renderNode(materialNode());
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.materialOpenOriginal }));
    expect(onOpen).toHaveBeenCalledWith("raw/books/ctm.pdf");
  });

  it("compares only material fields so moving another node does not rerender the card", () => {
    const node = materialNode();
    const onOpen = vi.fn();
    const onSplit = vi.fn(async () => ({ ok: true as const }));
    const moved: CanvasDocNode = { ...JSON.parse(JSON.stringify(node)), x: 120, y: 80 };
    expect(
      materialNodePropsEqual(
        { node, selected: false, color: null, onOpen, onSplit },
        { node: moved, selected: false, color: null, onOpen, onSplit },
      ),
    ).toBe(true);
    const colored: CanvasDocNode = { ...moved, color: "2" };
    expect(
      materialNodePropsEqual(
        { node, selected: false, color: null, onOpen, onSplit },
        { node: colored, selected: false, color: "2", onOpen, onSplit },
      ),
    ).toBe(false);
  });

  it("keeps expanded rows and scroll position through a remount with the same list store", () => {
    const saved = new Map<string, { expanded: ReadonlySet<string>; scrollTop: number }>();
    const listStore = {
      get: (id: string) => saved.get(id),
      set: (id: string, state: { expanded: ReadonlySet<string>; scrollTop: number }) => {
        saved.set(id, state);
      },
    };
    const first = renderNode(materialNode(), { canvasId: "a", listStore });
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.expandSection("Ch1") }));
    expect(screen.getByText("Sec 1.1")).toBeTruthy();
    const list = first.container.querySelector<HTMLElement>(".bear-mat-list")!;
    Object.defineProperty(list, "scrollTop", { configurable: true, writable: true, value: 120 });
    first.unmount();
    const second = renderNode(materialNode(), { canvasId: "a", listStore });
    expect(screen.getByText("Sec 1.1")).toBeTruthy();
    expect(second.container.querySelector<HTMLElement>(".bear-mat-list")?.scrollTop).toBe(120);
  });

  it("renders three levels, lets second level expand, and aligns rows without a triangle", () => {
    const sections: MaterialSection[] = [
      { id: "s1", level: 1, title: "Part 1", from: 1, to: 20 },
      { id: "s2", level: 2, title: "Ch1", from: 1, to: 10 },
      { id: "s3", level: 3, title: "Sec 1.1", from: 2, to: 4 },
      { id: "s4", level: 2, title: "Ch2", from: 11, to: 20 },
      { id: "s5", level: 1, title: "Part 2", from: 21, to: 40 },
    ];
    const { container } = renderNode(materialNode({ sections }));
    const partRows = container.querySelectorAll<HTMLElement>('.bear-mat-sec[data-level="1"]');
    expect(partRows[0]?.querySelector(".bear-mat-tri")).not.toBeNull();
    expect(partRows[1]?.querySelector(".bear-mat-tri-gap")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.expandSection("Part 1") }));
    expect(container.querySelectorAll('.bear-mat-sec[data-level="2"]').length).toBe(2);
    const secondTriangle = screen.getByRole("button", { name: canvasStrings.expandSection("Ch1") });
    expect(secondTriangle).toBeTruthy();
    expect(container.querySelector('.bear-mat-sec[data-level="2"] .bear-mat-tri-gap')).not.toBeNull();
    fireEvent.click(secondTriangle);
    const sub = container.querySelector('.bear-mat-sec[data-level="3"]');
    expect(sub?.textContent).toContain("Sec 1.1");
    expect(sub?.querySelector(".bear-mat-tri-gap")).not.toBeNull();
    expect(container.querySelectorAll(".bear-mat-sec .bear-mat-tri-gap").length).toBeGreaterThan(0);
  });
});
