import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { TrashView } from "../../core/nav/use-trash.js";
import type { CanvasTrashView } from "../../core/canvas/use-canvas-trash.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { TrashPage } from "./trash-page.js";

afterEach(cleanup);

function trash(): TrashView {
  return {
    status: "ready",
    entries: [],
    error: null,
    restoring: null,
    errors: {},
    restore: vi.fn().mockResolvedValue(true),
    reload: vi.fn(),
  };
}

function canvasTrash(overrides: Partial<CanvasTrashView> = {}): CanvasTrashView {
  return {
    status: "ready",
    entries: [],
    error: null,
    restoring: null,
    errors: {},
    restore: vi.fn().mockResolvedValue("c1"),
    reload: vi.fn(),
    ...overrides,
  };
}

describe("TrashPage 画布组", () => {
  it("没有画布时不显示画布组", () => {
    render(<TrashPage trash={trash()} canvases={canvasTrash()} />);
    expect(screen.queryByText(canvasStrings.trashTitle)).toBeNull();
  });

  it("有画布时显示标题、说明和恢复", async () => {
    const view = canvasTrash({
      entries: [{ id: "c1", title: "代数笔记", subject: null, updated: "2026-12-22T09:00:00.000Z", nodes: 2 }],
    });
    const onRestored = vi.fn();
    render(<TrashPage trash={trash()} canvases={view} onRestored={onRestored} />);
    expect(screen.getByText(canvasStrings.trashTitle)).toBeTruthy();
    expect(screen.getByText(canvasStrings.trashNote)).toBeTruthy();
    expect(screen.getByText("代数笔记")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.trashRestore }));
    expect(view.restore).toHaveBeenCalledWith("c1");
    await waitFor(() => expect(onRestored).toHaveBeenCalledTimes(1));
  });
});
