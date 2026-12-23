import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { MaterialSection } from "@shared/material.js";
import { canvasStrings } from "../../core/canvas/strings.js";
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
    expect(container.textContent).toContain("资料 · 书");
    expect(screen.getByText("CTM 第 4 章")).toBeTruthy();
    expect(screen.getByText("3 节 · 共 40 页")).toBeTruthy();
    expect(screen.getByText("Ch1")).toBeTruthy();
    expect(screen.getByText("Ch2")).toBeTruthy();
    expect(screen.queryByText("Sec 1.1")).toBeNull();
    expect(container.textContent).toContain("p.1–19");
    expect(container.textContent).not.toContain("讲这节");
    expect(container.querySelectorAll(".bear-mat-sec[data-level=\"1\"]").length).toBe(2);
    const triangle = screen.getByRole("button", { name: canvasStrings.expandSection("Ch1") });
    fireEvent.click(triangle);
    expect(screen.getByText("Sec 1.1")).toBeTruthy();
    expect(container.textContent).toContain("p.3–8");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.collapseSection("Ch1") }));
    expect(screen.queryByText("Sec 1.1")).toBeNull();
  });

  it("only shows a triangle when a first-level section has children", () => {
    renderNode(materialNode());
    expect(screen.queryByRole("button", { name: canvasStrings.expandSection("Ch2") })).toBeNull();
  });

  it("stops wheel events inside the section list", () => {
    const { container } = renderNode(materialNode());
    const parentWheel = vi.fn();
    const parent = container.querySelector(".bear-mat-list")?.parentElement?.parentElement;
    parent?.addEventListener("wheel", parentWheel);
    const list = container.querySelector<HTMLElement>(".bear-mat-list")!;
    fireEvent.wheel(list, { deltaY: 120 });
    expect(parentWheel).not.toHaveBeenCalled();
  });

  it("labels paper, web and article kinds", () => {
    const paper = renderNode(materialNode({ file: "raw/papers/p.pdf" }));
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

  it("no-text shows the scan message without a split button", () => {
    renderNode(materialNode({ status: "no-text" }));
    expect(screen.getByText(canvasStrings.materialNoText)).toBeTruthy();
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

  it("renders sections with level two indented under expanded first level", () => {
    const sections: MaterialSection[] = [
      { id: "s1", level: 1, title: "Ch1", from: 1, to: 9 },
      { id: "s2", level: 2, title: "Sec 1", from: 2, to: 4 },
    ];
    const { container } = renderNode(materialNode({ sections }));
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.expandSection("Ch1") }));
    expect(container.querySelectorAll(".bear-mat-sec[data-level=\"2\"]").length).toBe(1);
  });
});
