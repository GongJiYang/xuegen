import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { conceptStrings } from "../../core/canvas/concept-strings.js";
import { CanvasNodeTool } from "./canvas-node-tool.js";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function renderTool(related = [{ id: "b", title: "乙概念" }, { id: "c", title: "丙概念" }]) {
  const onGoRelated = vi.fn();
  const onFind = vi.fn();
  const rendered = render(
    <CanvasNodeTool
      mode="page"
      node={{ id: "a", kind: "concept" }}
      color={null}
      pinned={false}
      anchor={{ left: 200, top: 100 }}
      onColor={vi.fn()}
      onRemove={vi.fn()}
      onFind={onFind}
      related={related}
      onGoRelated={onGoRelated}
    />,
  );
  return { ...rendered, onGoRelated, onFind };
}

describe("CanvasNodeTool related menu", () => {
  it("shows 相关 N before 找资料 inside the node toolbar and opens a .bear-menu", () => {
    const { container } = renderTool();
    const tool = container.querySelector(".bear-canvas-node-tool")!;
    const related = screen.getByRole("button", { name: conceptStrings.related(2) });
    const find = screen.getByRole("button", { name: "找资料" });
    expect(tool.contains(related)).toBe(true);
    expect(related.compareDocumentPosition(find) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(related);
    const menu = container.querySelector(".bear-menu");
    expect(menu).not.toBeNull();
    expect(tool.contains(menu)).toBe(true);
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["乙概念", "丙概念"]);
  });

  it("clicking a row moves and selects it; keyboard up/down and Esc work", () => {
    const { onGoRelated } = renderTool();
    const trigger = screen.getByRole("button", { name: conceptStrings.related(2) });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: "乙概念" }));
    expect(onGoRelated).toHaveBeenCalledWith("b");
    fireEvent.click(trigger);
    const items = screen.getAllByRole("menuitem");
    items[0]!.focus();
    fireEvent.keyDown(items[0]!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1]!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0]!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1]!, { key: "Enter" });
    expect(onGoRelated).toHaveBeenCalledWith("c");
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("hides the trigger when there are no related cards", () => {
    renderTool([]);
    expect(screen.queryByRole("button", { name: /相关/ })).toBeNull();
  });
});
