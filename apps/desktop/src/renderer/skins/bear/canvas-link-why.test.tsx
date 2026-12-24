import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CanvasDocEdge, CanvasDocNode } from "@shared/canvas-doc.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { CanvasLinkWhy } from "./canvas-link-why.js";

afterEach(cleanup);

function node(id: string, title: string): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 340,
    height: 80,
    text: id,
    xuegen: {
      kind: "card",
      card: { n: 1, total: 1, title, covers: [], paragraphs: ["正文"], terms: [] },
      summary: "",
      source: { material: "m1", section: "s1", title: "节" },
      at: "t1",
    },
  };
}

const edge: CanvasDocEdge = {
  id: "e1",
  fromNode: "old",
  toNode: "new",
  label: "反过来的流",
  color: "6",
  xuegen: { by: "ai", why: "**两边** 都在讲生成与使用分开。", at: "2026-12-22T10:00:00.000Z" },
};

function renderWhy(other: CanvasDocNode | undefined, originNodeId: string | null = null) {
  const onGo = vi.fn();
  const onRemove = vi.fn();
  const view = render(
    <CanvasLinkWhy
      edge={edge}
      originNodeId={originNodeId}
      otherNode={other}
      anchor={{ mid: { x: 400, y: 300 } }}
      viewport={{ w: 800, h: 600 }}
      insets={{ top: 56, right: 16, bottom: 120, left: 16 }}
      onGo={onGo}
      onRemove={onRemove}
    />,
  );
  return { ...view, onGo, onRemove };
}

describe("CanvasLinkWhy", () => {
  it("renders the label, markdown reason, go and remove buttons in a dialog", () => {
    const { container, onGo, onRemove } = renderWhy(node("old", "旧卡标题"));
    const dialog = screen.getByRole("dialog", { name: canvasStrings.linkWhyTitle });
    expect(dialog.classList.contains("bear-pop")).toBe(true);
    expect(dialog.classList.contains("bear-canvas-float")).toBe(true);
    expect(dialog.classList.contains("bear-canvas-why")).toBe(true);
    expect(dialog.textContent).toContain("✦");
    expect(dialog.textContent).toContain("反过来的流");
    expect(dialog.querySelector("strong")?.textContent).toBe("两边");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.linkGo("旧卡标题") }));
    expect(onGo).toHaveBeenCalledWith("old");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.linkWhyRemove }));
    expect(onRemove).toHaveBeenCalledWith("e1");
    expect(container.querySelector(".bear-canvas-why")?.getAttribute("style")).toContain("left");
  });

  it("uses the opposite card when opened from a card badge", () => {
    renderWhy(node("new", "新卡标题"), "old");
    expect(screen.getByRole("button", { name: canvasStrings.linkGo("新卡标题") })).toBeTruthy();
  });

  it("truncates a long other title and keeps the full name in title", () => {
    const long = "一二三四五六七八九十十一十二";
    renderWhy(node("old", long));
    const button = screen.getByRole("button", { name: canvasStrings.linkGo("一二三四五六七八九十十…") });
    expect(button.getAttribute("title")).toBe(long);
  });

  it("keeps the book-title brackets outside the shrinkable title span", () => {
    renderWhy(node("old", "旧卡标题"));
    const button = screen.getByRole("button", { name: "去看《旧卡标题》" });
    expect(button.querySelector(".bear-canvas-why-go-prefix")?.textContent).toBe("去看《");
    expect(button.querySelector(".bear-canvas-why-go-title")?.textContent).toBe("旧卡标题");
    expect(button.querySelector(".bear-canvas-why-go-suffix")?.textContent).toBe("》");
  });

  it("让开正在看的线，平移时不换位置，换一条线才重选", async () => {
    const heightSpy = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(200);
    const sloped = Array.from({ length: 25 }, (_, index) => {
      const t = index / 24;
      return { x: 100 + 600 * t, y: 450 - 300 * t };
    });
    const flat = Array.from({ length: 25 }, (_, index) => ({
      x: 100 + 600 * (index / 24),
      y: 300,
    }));
    const props = {
      originNodeId: null,
      otherNode: node("old", "旧卡标题"),
      viewport: { w: 800, h: 800 },
      insets: { top: 56, right: 16, bottom: 120, left: 16 },
      onGo: vi.fn(),
      onRemove: vi.fn(),
    };
    const { container, rerender } = render(
      <CanvasLinkWhy
        {...props}
        edge={edge}
        anchor={{ mid: { x: 400, y: 300 }, avoid: { curve: sloped, rects: [] } }}
      />,
    );
    const dialog = container.querySelector<HTMLElement>(".bear-canvas-why")!;
    await waitFor(() => expect(dialog.style.top).toBe("591px"));
    rerender(
      <CanvasLinkWhy
        {...props}
        edge={edge}
        anchor={{ mid: { x: 400, y: 300 }, avoid: { curve: flat, rects: [] } }}
      />,
    );
    await waitFor(() => expect(dialog.style.top).toBe("516px"));
    rerender(
      <CanvasLinkWhy
        {...props}
        edge={{ ...edge, id: "e2" }}
        anchor={{ mid: { x: 400, y: 300 }, avoid: { curve: flat, rects: [] } }}
      />,
    );
    await waitFor(() => expect(dialog.style.top).toBe("300px"));
    heightSpy.mockRestore();
  });

  it("places the why card below and right-aligned to a badge anchor", () => {
    const heightSpy = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(200);
    const { container } = render(
      <CanvasLinkWhy
        edge={edge}
        originNodeId="old"
        otherNode={node("old", "旧卡标题")}
        anchor={{ badge: { left: 400, right: 500, top: 60, bottom: 80 } }}
        viewport={{ w: 800, h: 600 }}
        insets={{ top: 56, right: 16, bottom: 120, left: 16 }}
        onGo={vi.fn()}
        onRemove={vi.fn()}
      />,
    );
    const dialog = container.querySelector<HTMLElement>(".bear-canvas-why")!;
    expect(dialog.style.left).toBe("340px");
    expect(dialog.style.top).toBe("296px");
    heightSpy.mockRestore();
  });
});
