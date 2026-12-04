/**
 * Chicago reading panel behaviour.
 *
 * Pins the 书房 book list and that the inbox / reading queue are gone.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ReadingPanel } from "./reading-panel.js";
import type { ReadingPanelProps } from "../contract.js";
import type { ShelfPanelView } from "../../core/board/shelf-view.js";
import { strings } from "../../core/strings.js";

afterEach(cleanup);

function baseProps(overrides: Partial<ReadingPanelProps> = {}): ReadingPanelProps {
  return {
    tool: "reading",
    shelf: { status: "ready", value: { planned: null, queue: [], free: null, guided: [] } },
    queue: { status: "ready", value: [] },
    sources: { status: "ready", value: [] },
    onAdd: vi.fn(() => Promise.resolve(null)),
    onClip: vi.fn(),
    onReview: vi.fn(),
    onShelfCards: vi.fn(),
    ...overrides,
  };
}

describe("ReadingPanel", () => {
  it("no longer shows the inbox form or the reading queue hint", () => {
    render(<ReadingPanel {...baseProps()} />);
    expect(screen.queryByText("文章、论文、网页放这里；整本书在上面的书房，每天一段。")).toBeNull();
    expect(screen.queryByRole("textbox", { name: strings.reading.addPlaceholder })).toBeNull();
  });

  it("shows a 书房 book's title and its 「做成卡」 button", async () => {
    const onShelfCards = vi.fn();
    const shelf: ShelfPanelView = {
      planned: {
        slug: "epp",
        title: "Discrete Mathematics with Applications",
        short: "Epp",
        position: 1,
        total: 81,
        progress: 1 / 81,
        end: "2027-01-28",
        next: strings.reading.shelfToday("Ch1 §1.1–1.4 · pp.10–18"),
        later: [],
        meta: strings.reading.shelfMeta(1, 81, "2027-01-28"),
        coreRead: [],
        extracts: [{ page: 16, text: "乙", carded: null }],
        pending: 1,
      },
      queue: [],
      free: null,
      guided: [],
    };
    render(<ReadingPanel {...baseProps({ shelf: { status: "ready", value: shelf }, onShelfCards })} />);
    expect(screen.getByText(shelf.planned?.title ?? "")).toBeTruthy();
    const button = screen.getByRole("button", { name: strings.reading.shelfCards(1) });
    await userEvent.click(button);
    expect(onShelfCards).toHaveBeenCalledWith("epp");
  });
});
