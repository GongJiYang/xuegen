/**
 * Bear 书房进度表 (design batch6-shelf ④ 6–8; summary + switcher redrawn 11-30, shelf-overview-1130 方案 B): the boxed book switcher, the 三行对照, the per-section table with its fold, and 这本不读.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ShelfOverview, ShelfOverviewSection } from "@shared/shelf-overview.js";
import { shelfOverviewView } from "../../core/shelf-overview/view.js";
import type { ShelfOverviewPanel } from "../../core/shelf-overview/panel.js";
import { shelfOverviewStrings } from "../../core/shelf-overview/strings.js";
import { shelfReadingStrings } from "../../core/shelf-reading/strings.js";
import { strings } from "../../core/strings.js";
import { ShelfOverviewBlock } from "./shelf-overview.js";

afterEach(cleanup);

/** Section `i` of 1..9: ten pages each, one lesson, one 自己读 block. */
function section(i: number): ShelfOverviewSection {
  const date = `2026-12-0${i}`;
  return {
    index: i,
    title: `${i <= 5 ? "Ch1" : "Ch2"} §${i}`,
    from: 10 * (i - 1) + 1,
    to: 10 * i,
    lessons: [{ course: "c", id: `D${i}`, date, plannedDate: date, done: i === 1, skim: false }],
    afterReads: [],
    blocks: {
      total: 1,
      read: i === 1 ? 1 : 0,
      first: date,
      last: date,
      today: i === 2 ? { index: 2, from: 11, to: 20 } : null,
    },
  };
}

const OVERVIEW: ShelfOverview = {
  slug: "epp",
  title: "Discrete Mathematics with Applications",
  short: "Epp",
  slot: "planned",
  status: "reading",
  today: "2026-12-02",
  axis: { from: 1, to: 90 },
  chapters: [
    { label: "Ch1", page: 1 },
    { label: "Ch2", page: 51 },
  ],
  nowPage: 11,
  target: null,
  targetPage: null,
  coreRead: [],
  sections: Array.from({ length: 9 }, (_, index) => section(index + 1)),
  skips: [{ title: "Ch3", from: 91, to: null, dest: "C6 概率论" }],
};

const VIEW = shelfOverviewView(OVERVIEW);

function panel(overrides: Partial<ShelfOverviewPanel> = {}): ShelfOverviewPanel {
  return {
    tabs: [
      { slug: "epp", label: "Epp" },
      { slug: "ctm", label: "CTM（排队）" },
    ],
    selected: "epp",
    onSelect: vi.fn(),
    view: { status: "ready", value: VIEW },
    ...overrides,
  };
}

/** Body rows of the per-section table (the 这本不读 table is a second one). */
function bodyRows(container: HTMLElement): NodeListOf<HTMLTableRowElement> {
  return container.querySelectorAll<HTMLTableRowElement>(
    ".bear-shov-table:not(.bear-shov-skips) tbody tr",
  );
}

describe("Bear 书房进度表", () => {
  it("switches books through a radio group named 选一本书", async () => {
    const onSelect = vi.fn();
    render(<ShelfOverviewBlock panel={panel({ onSelect })} />);

    expect(screen.getByRole("radiogroup", { name: shelfOverviewStrings.pick })).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect((screen.getByRole("radio", { name: "Epp" }) as HTMLInputElement).getAttribute("aria-checked")).toBe(
      "true",
    );

    await userEvent.click(screen.getByRole("radio", { name: "CTM（排队）" }));
    expect(onSelect).toHaveBeenCalledWith("ctm");

    const group = screen.getByRole("radiogroup", { name: shelfOverviewStrings.pick });
    expect(group.classList.contains("bear-shov-tabs")).toBe(true);
    expect(group.classList.contains("bear-seg")).toBe(false);
    expect(screen.getAllByRole("radio").every((radio) => radio.classList.contains("bear-shov-tab"))).toBe(true);
    expect(screen.getByRole("radio", { name: "Epp" }).getAttribute("data-state")).toBe("checked");
  });

  it("shows the book's title and its meta line", () => {
    render(<ShelfOverviewBlock panel={panel()} />);
    expect(screen.getByText(VIEW.title)).toBeTruthy();
    expect(screen.getByText(VIEW.meta)).toBeTruthy();
  });

  it("heads the table with the view's columns", () => {
    const { container } = render(<ShelfOverviewBlock panel={panel()} />);
    const heads = [...container.querySelectorAll(".bear-shov-table thead th")].map((th) => th.textContent);
    expect(heads).toEqual(VIEW.columns);
  });

  it("opens on today's row plus the next 6 sections, and offers the fold", () => {
    const { container } = render(<ShelfOverviewBlock panel={panel()} />);

    const rows = bodyRows(container);
    expect(rows).toHaveLength(7);
    expect(rows[0]!.className).toContain("is-current");
    expect(VIEW.foldLabel).toBe("另外 2 节");
    expect(screen.getByText(VIEW.foldLabel ?? "")).toBeTruthy();

    const toggle = screen.getByRole("button", { name: shelfOverviewStrings.expand });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });

  it("expands to every section and folds back", async () => {
    const { container } = render(<ShelfOverviewBlock panel={panel()} />);

    await userEvent.click(screen.getByRole("button", { name: shelfOverviewStrings.expand }));
    expect(bodyRows(container)).toHaveLength(9);
    const collapse = screen.getByRole("button", { name: shelfOverviewStrings.collapse });
    expect(collapse.getAttribute("aria-expanded")).toBe("true");

    await userEvent.click(collapse);
    expect(bodyRows(container)).toHaveLength(7);
    expect(
      screen.getByRole("button", { name: shelfOverviewStrings.expand }).getAttribute("aria-expanded"),
    ).toBe("false");
  });

  it("draws one summary row per view row: label, bar, sentence", () => {
    const { container } = render(<ShelfOverviewBlock panel={panel()} />);
    const labels = [...container.querySelectorAll(".bear-shov-sum-label")].map((node) => node.textContent);
    expect(labels).toEqual(VIEW.summary.map((row) => row.label));
    const texts = [...container.querySelectorAll(".bear-shov-sum-text")];
    expect(texts).toHaveLength(VIEW.summary.length);
    expect(texts[0]!.textContent).toBe(`${VIEW.summary[0]!.text} · ${VIEW.summary[0]!.note}`);
    expect(texts[0]!.querySelector(".bear-shov-sum-note")?.textContent).toBe(` · ${VIEW.summary[0]!.note}`);

    const bars = container.querySelectorAll(".bear-shov-bar");
    expect(bars).toHaveLength(2);
    const bar = VIEW.summary[0]!.bar!;
    const done = bars[0]!.querySelector(".is-done") as HTMLElement;
    const today = bars[0]!.querySelector(".is-today") as HTMLElement;
    expect(done.style.width).toBe(`${bar.done}%`);
    expect(today.style.left).toBe(`${bar.done}%`);
    expect(today.style.width).toBe(`${bar.today}%`);
    expect(bars[0]!.getAttribute("aria-hidden")).toBe("true");
  });

  it("draws one chip per 课后读 row", () => {
    const withAfter = shelfOverviewView({
      ...OVERVIEW,
      sections: OVERVIEW.sections.map((one) => one.index !== 1 ? one : { ...one, afterReads: [
        { index: 1, label: "§1", pages: "2–4", ranges: [{ from: 2, to: 4 }], course: "c", date: "2026-12-01", done: false, readOn: null },
      ] }),
    });
    const { container } = render(<ShelfOverviewBlock panel={panel({ view: { status: "ready", value: withAfter } })} />);
    expect(container.querySelectorAll(".bear-shov-chips i")).toHaveLength(1);
    expect(container.querySelectorAll(".bear-shov-chips i.is-owe")).toHaveLength(1);
    expect(container.querySelectorAll(".bear-shov-sum-label")).toHaveLength(3);
  });

  it("draws no today stretch for a queued book", () => {
    const queued = shelfOverviewView({
      ...OVERVIEW,
      status: "queued",
      sections: OVERVIEW.sections.map((one) => ({ ...one, blocks: { ...one.blocks, today: null } })),
    });
    const { container } = render(<ShelfOverviewBlock panel={panel({ view: { status: "ready", value: queued } })} />);
    const self = container.querySelectorAll(".bear-shov-bar")[1]!;
    expect(self.querySelector(".is-today")).toBeNull();
    expect(self.querySelector(".is-done")).toBeNull();
    expect(container.querySelector(".bear-shov-sum")?.textContent).not.toContain("今天第");
  });

  it("shows 「看要点」 on a fully digested 代读 section and calls onViewDigest（shelf-dialog-1204）", async () => {
    // §2 is today's section: one block, read and digested → its cell carries digest 2.
    const proxy = shelfOverviewView(OVERVIEW, { mode: "proxy", digests: [2], position: 2 });
    const onViewDigest = vi.fn();
    render(
      <ShelfOverviewBlock
        panel={panel({ view: { status: "ready", value: proxy } })}
        onViewDigest={onViewDigest}
      />,
    );
    const cell = screen.getByRole("button", { name: shelfReadingStrings.digestView });
    await userEvent.click(cell);
    expect(onViewDigest).toHaveBeenCalledWith("epp", "Epp", 2);
  });

  it("shows no 「看要点」 without onViewDigest, or before anything is digested", () => {
    const proxy = shelfOverviewView(OVERVIEW, { mode: "proxy", digests: [2], position: 2 });
    const { unmount } = render(
      <ShelfOverviewBlock panel={panel({ view: { status: "ready", value: proxy } })} />,
    );
    expect(screen.queryByRole("button", { name: shelfReadingStrings.digestView })).toBeNull();
    unmount();

    const unread = shelfOverviewView(OVERVIEW, { mode: "proxy", digests: [], position: 0 });
    render(
      <ShelfOverviewBlock
        panel={panel({ view: { status: "ready", value: unread } })}
        onViewDigest={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: shelfReadingStrings.digestView })).toBeNull();
  });

  it("draws no 自己读 column and no empty cells for a 跟课读 book", () => {
    const course = shelfOverviewView(OVERVIEW, { mode: "course", digests: [], position: 0 });
    const { container } = render(<ShelfOverviewBlock panel={panel({ view: { status: "ready", value: course } })} />);
    const heads = [...container.querySelectorAll(".bear-shov-table thead th")].map((th) => th.textContent);
    expect(heads).toEqual(course.columns);
    expect(heads).not.toContain("自己读");
    expect([...bodyRows(container)].every((row) => row.querySelectorAll("td").length === course.columns.length)).toBe(true);
  });

  it("lists 这本不读 with its page range and where it went", () => {
    render(<ShelfOverviewBlock panel={panel()} />);
    expect(screen.getByText("这本不读 · 留到 C6 概率论")).toBeTruthy();
    expect(screen.getByText("pp.91 起")).toBeTruthy();
  });

  it("tells loading, error and empty books apart", () => {
    const { container, unmount } = render(
      <ShelfOverviewBlock panel={panel({ view: { status: "loading" } })} />,
    );
    expect(screen.getByText(strings.today.loading)).toBeTruthy();
    expect(container.querySelector("table")).toBeNull();
    unmount();

    const failed = render(
      <ShelfOverviewBlock
        panel={panel({ view: { status: "error", code: "script-failed", message: "读不到书页" } })}
      />,
    );
    expect(within(failed.container).getByRole("alert").textContent).toBe("读不到书页");
    failed.unmount();

    const empty = render(<ShelfOverviewBlock panel={panel({ view: { status: "ready", value: null } })} />);
    expect(empty.container.querySelector("table")).toBeNull();
    expect(empty.container.querySelector(".bear-shov-sum")).toBeNull();
  });

  it("draws no book switcher when the board has no book", () => {
    render(<ShelfOverviewBlock panel={panel({ tabs: [], selected: null })} />);
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });
});
