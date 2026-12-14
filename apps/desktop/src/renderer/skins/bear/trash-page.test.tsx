import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SessionTrashEntry } from "@shared/session-trash.js";
import type { TrashView } from "../../core/nav/use-trash.js";
import { trashStrings } from "../../core/nav/trash-strings.js";
import { TrashPage } from "./trash-page.js";

const entry: SessionTrashEntry = {
  file: "/home/sessions/--vault--/.trash/2026-12-13T09-00-00.jsonl",
  title: "从全称肯定前件式到反证法",
  trashedAt: "2026-12-14T10:00:00.000Z",
  daysLeft: 29,
};

function trash(overrides: Partial<TrashView> = {}): TrashView {
  return {
    status: "ready",
    entries: [entry],
    error: null,
    restoring: null,
    errors: {},
    restore: vi.fn().mockResolvedValue(true),
    reload: vi.fn(),
    ...overrides,
  };
}

afterEach(cleanup);

describe("TrashPage", () => {
  it("shows the title, the 30-day note and each session", () => {
    render(<TrashPage trash={trash()} />);

    expect(screen.getByText(trashStrings.title)).toBeTruthy();
    expect(screen.getByText(trashStrings.intro)).toBeTruthy();
    expect(screen.getByText(entry.title)).toBeTruthy();
    expect(screen.getByText(trashStrings.daysLeft(29))).toBeTruthy();
  });

  it("restores a session and tells the shell to reload the list", async () => {
    const view = trash();
    const onRestored = vi.fn();
    render(<TrashPage trash={view} onRestored={onRestored} />);

    await userEvent.click(screen.getByRole("button", { name: trashStrings.restore }));

    expect(view.restore).toHaveBeenCalledWith(entry.file);
    await waitFor(() => expect(onRestored).toHaveBeenCalledTimes(1));
  });

  it("does not reload when restoring fails", async () => {
    const view = trash({ restore: vi.fn().mockResolvedValue(false) });
    const onRestored = vi.fn();
    render(<TrashPage trash={view} onRestored={onRestored} />);

    await userEvent.click(screen.getByRole("button", { name: trashStrings.restore }));

    await waitFor(() => expect(view.restore).toHaveBeenCalledTimes(1));
    expect(onRestored).not.toHaveBeenCalled();
  });

  it("shows the empty state", () => {
    render(<TrashPage trash={trash({ entries: [] })} />);

    expect(screen.getByText(trashStrings.empty)).toBeTruthy();
    expect(screen.queryByRole("button", { name: trashStrings.restore })).toBeNull();
  });

  it("shows a row's restore error", () => {
    render(<TrashPage trash={trash({ errors: { [entry.file]: "这个文件不在回收站里。" } })} />);

    expect(screen.getByText("这个文件不在回收站里。")).toBeTruthy();
  });

  it("shows the load error", () => {
    render(<TrashPage trash={trash({ status: "error", entries: [], error: "读不到" })} />);

    expect(screen.getByText(trashStrings.loadFailed("读不到"))).toBeTruthy();
  });

  it("disables the button of the row being restored", () => {
    render(<TrashPage trash={trash({ restoring: entry.file })} />);

    expect((screen.getByRole("button", { name: trashStrings.restore }) as HTMLButtonElement).disabled).toBe(true);
  });
});
