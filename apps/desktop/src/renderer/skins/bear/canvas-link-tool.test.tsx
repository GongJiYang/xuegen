import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CanvasColor, CanvasLink } from "@shared/lesson-canvas.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { CanvasLinkTool } from "./canvas-link-tool.js";

afterEach(cleanup);

function linkOf(overrides: Partial<CanvasLink> = {}): CanvasLink {
  return { id: "link:n1", from: "card:1", to: "card:2", color: null, label: "", ...overrides };
}

function renderTool(dispatch: ReturnType<typeof vi.fn>, link = linkOf()) {
  return render(
    <CanvasLinkTool
      link={link}
      anchor={{ left: 300, top: 200 }}
      onColor={(color: CanvasColor | null) => dispatch({ type: "link-color", id: link.id, color })}
      onLabel={(label) => dispatch({ type: "link-label", id: link.id, label })}
      onRemove={() => dispatch({ type: "unlink", id: link.id })}
    />,
  );
}

describe("CanvasLinkTool", () => {
  it("色块和不上色 dispatch link-color", () => {
    const dispatch = vi.fn();
    renderTool(dispatch, linkOf({ color: "2" }));
    expect(
      screen.getByRole("button", { name: canvasStrings.colorNames["2"] }).getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.colorNames["4"] }));
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.noColor }));
    expect(dispatch.mock.calls.map(([action]) => action)).toEqual([
      { type: "link-color", id: "link:n1", color: "4" },
      { type: "link-color", id: "link:n1", color: null },
    ]);
  });

  it("加字输入回车 dispatch link-label", () => {
    const dispatch = vi.fn();
    renderTool(dispatch);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.linkAddLabel }));
    const input = screen.getByPlaceholderText(canvasStrings.linkLabelPlaceholder);
    fireEvent.change(input, { target: { value: "相关" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(dispatch).toHaveBeenCalledWith({ type: "link-label", id: "link:n1", label: "相关" });
  });

  it("改字输入 Esc 不发，按钮文案变成改字", () => {
    const dispatch = vi.fn();
    renderTool(dispatch, linkOf({ label: "旧字" }));
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.linkEditLabel }));
    const input = screen.getByPlaceholderText(canvasStrings.linkLabelPlaceholder);
    fireEvent.change(input, { target: { value: "新字" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(dispatch).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: canvasStrings.linkEditLabel })).not.toBeNull();
  });

  it("容器同时挂基础浮条类", () => {
    const { container } = renderTool(vi.fn());
    expect(container.querySelector(".bear-float.bear-canvas-float")).not.toBeNull();
  });

  it("删除 dispatch unlink", () => {
    const dispatch = vi.fn();
    renderTool(dispatch);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.linkRemove }));
    const calls = dispatch.mock.calls.map(([action]) => action as CanvasAction);
    expect(calls).toEqual([{ type: "unlink", id: "link:n1" }]);
  });
});
