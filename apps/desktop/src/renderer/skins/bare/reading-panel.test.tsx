/**
 * Bare reading panel: the reference skin shows the 书房 books without any
 * styling. One test only — the contract test already renders it; this pins that
 * a book with pending extracts shows its title and the 「做成卡」 button.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReadingPanelProps } from "../contract.js";
import type { ShelfBookView } from "../../core/board/shelf-view.js";
import type { ShelfOverview } from "@shared/shelf-overview.js";
import { shelfOverviewView } from "../../core/shelf-overview/view.js";
import { strings } from "../../core/strings.js";
import { ReadingPanel } from "./panels.js";

afterEach(cleanup);

const BOOK: ShelfBookView = {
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
};

const OVERVIEW: ShelfOverview = {
  slug: "bt", title: "Book Title", short: "BT", slot: "planned", status: "reading",
  today: "2026-11-30",
  axis: { from: 1, to: 10 },
  chapters: [{ label: "Ch1", page: 1 }],
  nowPage: 1, target: null, targetPage: null, coreRead: [],
  sections: [{
    index: 1, title: "Ch1", from: 1, to: 10, lessons: [], afterReads: [],
    blocks: { total: 1, read: 0, first: "2026-11-30", last: "2026-11-30", today: null },
  }],
  skips: [],
};

const TABLE = shelfOverviewView(OVERVIEW);

function baseProps(overrides: Partial<ReadingPanelProps> = {}): ReadingPanelProps {
  return {
    tool: "reading",
    shelf: { status: "ready", value: { planned: BOOK, queue: [], free: null, guided: [] } },
    queue: { status: "ready", value: [] },
    sources: { status: "ready", value: [] },
    onAdd: vi.fn(() => Promise.resolve(null)),
    onClip: vi.fn(),
    onReview: vi.fn(),
    onShelfCards: vi.fn(),
    ...overrides,
  };
}

describe("Bare reading panel · 书房", () => {
  it("shows the reading book's title and its 「做成卡」 button", () => {
    render(<ReadingPanel {...baseProps()} />);
    // Bare renders 「title · meta」 in one paragraph, so match the whole line.
    expect(screen.getByText(`${BOOK.title} · ${strings.reading.shelfMeta(1, 81, BOOK.end)}`)).toBeTruthy();
    expect(screen.getByText(BOOK.next ?? "")).toBeTruthy();
    expect(screen.getByRole("button", { name: strings.reading.shelfCards(1) })).toBeTruthy();
  });

  it("no longer shows the reading queue's scope hint", () => {
    render(<ReadingPanel {...baseProps()} />);
    expect(screen.queryByText("文章、论文、网页放这里；整本书在上面的书房，每天一段。")).toBeNull();
  });

  it("shows the whole-book progress table and switches books", () => {
    const onSelect = vi.fn();
    render(
      <ReadingPanel
        {...baseProps({
          shelfOverview: {
            tabs: [
              { slug: "epp", label: "Epp" },
              { slug: "ctm", label: "CTM（排队）" },
            ],
            selected: "epp",
            onSelect,
            view: { status: "ready", value: TABLE },
          },
        })}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "CTM（排队）" }));
    expect(onSelect).toHaveBeenCalledWith("ctm");
    expect(screen.getByText(TABLE.meta)).toBeTruthy();
    const row = TABLE.rows[0]!;
    expect(screen.getByText(`${row.title} · ${row.pages} · ${row.self.text}`)).toBeTruthy();
  });
});
