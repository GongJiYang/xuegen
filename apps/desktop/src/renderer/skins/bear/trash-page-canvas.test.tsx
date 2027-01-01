import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { TrashView } from "../../core/nav/use-trash.js";
import type { CanvasTrashView } from "../../core/canvas/use-canvas-trash.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { trashStrings } from "../../core/nav/trash-strings.js";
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

  it("会话为空但有画布时不显示回收站是空的", () => {
    const view = canvasTrash({
      entries: [{ id: "c1", title: "代数笔记", subject: null, type: "note", created: "2026-12-22T09:00:00.000Z", updated: "2026-12-22T09:00:00.000Z", worked: "2026-12-22T09:00:00.000Z", nodes: 2 }],
    });
    render(<TrashPage trash={trash()} canvases={view} />);
    expect(screen.queryByText(trashStrings.empty)).toBeNull();
    expect(screen.getByText("代数笔记")).toBeTruthy();
  });

  it("两组都有时会话组上面有小标题「会话」", () => {
    const sessions = trash();
    sessions.entries = [
      {
        file: "/home/sessions/a.jsonl",
        title: "一条会话",
        trashedAt: "2026-12-22T09:00:00.000Z",
        daysLeft: 29,
      },
    ];
    const view = canvasTrash({
      entries: [{ id: "c1", title: "代数笔记", subject: null, type: "note", created: "2026-12-22T09:00:00.000Z", updated: "2026-12-22T09:00:00.000Z", worked: "2026-12-22T09:00:00.000Z", nodes: 2 }],
    });
    render(<TrashPage trash={sessions} canvases={view} />);
    expect(screen.getByText("会话")).toBeTruthy();
    expect(screen.getByText(canvasStrings.trashTitle)).toBeTruthy();
  });

  it("有画布时显示标题、说明和恢复，恢复后用返回的新号打开", async () => {
    const view = canvasTrash({
      entries: [{ id: "c1", title: "代数笔记", subject: null, type: "note", created: "2026-12-22T09:00:00.000Z", updated: "2026-12-22T09:00:00.000Z", worked: "2026-12-22T09:00:00.000Z", nodes: 2 }],
      restore: vi.fn().mockResolvedValue("c2"),
    });
    const onRestored = vi.fn();
    const onOpenCanvas = vi.fn();
    render(<TrashPage trash={trash()} canvases={view} onRestored={onRestored} onOpenCanvas={onOpenCanvas} />);
    expect(screen.getByText(canvasStrings.trashTitle)).toBeTruthy();
    expect(screen.getByText(canvasStrings.trashNote)).toBeTruthy();
    expect(screen.getByText("代数笔记")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.trashRestore }));
    expect(view.restore).toHaveBeenCalledWith("c1");
    await waitFor(() => expect(onRestored).toHaveBeenCalledTimes(1));
    expect(onOpenCanvas).toHaveBeenCalledWith("c2");
  });
});
