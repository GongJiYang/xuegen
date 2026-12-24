import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { conceptStrings } from "../../core/canvas/concept-strings.js";
import { CanvasAskBox } from "./canvas-ask-box.js";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function renderBox(overrides: Partial<Parameters<typeof CanvasAskBox>[0]> = {}) {
  const onGoRelated = vi.fn();
  const onFind = vi.fn();
  const rendered = render(
    <CanvasAskBox
      canvasId="c1"
      context={{ kind: "node", title: "甲" }}
      onClearContext={vi.fn()}
      onSend={vi.fn()}
      onFind={onFind}
      focusRequest={0}
      related={[
        { id: "b", title: "乙概念" },
        { id: "c", title: "丙概念" },
      ]}
      onGoRelated={onGoRelated}
      {...overrides}
    />,
  );
  return { ...rendered, onGoRelated, onFind };
}

describe("CanvasAskBox related menu", () => {
  it("shows 相关 N before 找资料 and opens a .bear-menu", async () => {
    const { container } = renderBox();
    const related = screen.getByRole("button", { name: conceptStrings.related(2) });
    const find = screen.getByRole("button", { name: "找资料" });
    expect(related.compareDocumentPosition(find) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(related);
    const menu = container.querySelector(".bear-menu");
    expect(menu).not.toBeNull();
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["乙概念", "丙概念"]);
  });

  it("clicking a row moves and selects it; keyboard up/down and Esc work", () => {
    const { onGoRelated } = renderBox();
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
    renderBox({ related: [] });
    expect(screen.queryByRole("button", { name: /相关/ })).toBeNull();
  });
});
