/**
 * Bear 阅读 panel: the 书房 sections (计划内 / 排队 / 计划外, 导读) and the
 * progress table. 文章与摘录 was removed with 渐进阅读 (12-03).
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ReadingPanel } from "./reading-panel.js";
import type { ReadingPanelProps } from "../contract.js";
import type { ShelfListItem } from "@shared/data-protocol.js";
import { shelfPanel, type ShelfPanelView } from "../../core/board/shelf-view.js";
import { strings } from "../../core/strings.js";
import { shelfReadingStrings } from "../../core/shelf-reading/strings.js";
import { SAMPLE_PANELS, SAMPLE_SHELF_LIST, SAMPLE_SHELF_PROXY } from "../../gallery/panel-samples.js";

afterEach(cleanup);

function baseProps(overrides: Partial<ReadingPanelProps> = {}): ReadingPanelProps {
  return { tool: "reading", ...SAMPLE_PANELS.reading, ...overrides };
}

function queue(): ReadingPanelProps["queue"] {
  return { status: "ready", value: [] };
}

const EMPTY_SHELF: ShelfPanelView = { planned: null, queue: [], free: null, guided: [] };

/** A 导读书 list: one 导读 book, no planned / queued / free book. */
const GUIDED_LIST: ShelfListItem[] = [
  {
    slug: "ds-book",
    title: "数据结构",
    short: "数据结构",
    slot: "guided",
    mode: "self",
    cards: "off",
    digests: [],
    subject: "data-structures-algorithms",
    order: null,
    status: "reading",
    total: 14,
    position: 1,
    started: "2026-11-10",
    end: "2026-12-29",
    target: null,
    targetLate: null,
    extracts: [],
    coreRead: [],
    afterReads: [],
    upcoming: [],
  },
];

describe("Bear 阅读 panel", () => {
  it("no longer renders 文章与摘录 or its add field", () => {
    render(<ReadingPanel {...baseProps()} />);
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});

describe("Bear 阅读 panel · 书房", () => {
  const ready = (value: ShelfPanelView): ReadingPanelProps["shelf"] => ({ status: "ready", value });
  const shelf = shelfPanel(SAMPLE_SHELF_LIST, "2026-11-11");

  it("shows the three 书房 sections of the sample shelf", () => {
    render(<ReadingPanel {...baseProps({ shelf: ready(shelf) })} />);

    // 计划内: the reading book's progress bar and its two meta lines.
    expect(screen.getByText(strings.reading.shelfPlanned)).toBeTruthy();
    const planned = screen.getByRole("progressbar");
    expect(planned.getAttribute("aria-valuenow")).toBe("1");
    expect(planned.getAttribute("aria-valuemax")).toBe("81");
    expect(screen.getByText(strings.reading.shelfMeta(1, 81, "2027-01-28"))).toBeTruthy();
    expect(screen.getByText(strings.reading.shelfToday("Ch1 §1.1–1.4 · pp.10–18"))).toBeTruthy();
    expect(screen.getByText(strings.reading.shelfLater)).toBeTruthy();
    expect(screen.getByText("11-12 · Ch1 §1.5–1.8 · pp.19–27")).toBeTruthy();
    expect(screen.getByText(strings.reading.shelfCore)).toBeTruthy();
    expect(
      screen.getByText(strings.reading.shelfCoreLine("12–15", "§1.3 变量与量化", "2026-11-09")),
    ).toBeTruthy();
    // Extracts: 3 lines, 2 still 待做卡, one already carded.
    expect(screen.getByText(strings.reading.shelfExtracts(3, 2))).toBeTruthy();
    // The carded tag sits after a " · " inside the extract line's span.
    expect(screen.getByText(`· ${strings.reading.shelfCarded("2026-11-09")}`)).toBeTruthy();
    expect(screen.getAllByText(new RegExp(`· ${strings.reading.shelfPending}$`))).toHaveLength(2);

    // 排队: the queued CTM with its chained start date.
    expect(screen.getByText(strings.reading.shelfQueue)).toBeTruthy();
    expect(screen.getByText(strings.reading.shelfQueued(79, "Epp", "2027-04-17"))).toBeTruthy();

    // 计划外: empty in the sample.
    expect(screen.getByText(strings.reading.shelfFree)).toBeTruthy();
    expect(screen.getByText(strings.reading.shelfFreeEmpty)).toBeTruthy();
  });

  it("turns 「把 2 句做成卡 →」 into onShelfCards(epp)", async () => {
    const onShelfCards = vi.fn();
    render(<ReadingPanel {...baseProps({ shelf: ready(shelf), onShelfCards })} />);
    await userEvent.click(screen.getByRole("button", { name: strings.reading.shelfCards(2) }));
    expect(onShelfCards).toHaveBeenCalledTimes(1);
    expect(onShelfCards).toHaveBeenCalledWith("epp");
  });

  it("hides the cards button once every extract is carded, and says FSRS takes over", () => {
    const carded = shelfPanel(
      [
        {
          ...SAMPLE_SHELF_LIST[0]!,
          extracts: [{ index: 1, page: 14, text: "甲", carded: "2026-11-09" }],
        },
      ],
      "2026-11-11",
    );
    render(<ReadingPanel {...baseProps({ shelf: ready(carded) })} />);
    expect(screen.getByText(strings.reading.shelfCardsDone)).toBeTruthy();
    expect(screen.queryByRole("button", { name: strings.reading.shelfCards(1) })).toBeNull();
    expect(screen.queryByText(strings.reading.shelfCardsHint)).toBeNull();
  });

  it("shows no 书房 heading at all when the shelf is empty", () => {
    render(<ReadingPanel {...baseProps({ shelf: ready(EMPTY_SHELF) })} />);
    expect(screen.queryByText(strings.reading.shelfPlanned)).toBeNull();
    expect(screen.queryByText(strings.reading.shelfQueue)).toBeNull();
    expect(screen.queryByText(strings.reading.shelfFree)).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("skips a section's heading when that section has nothing to show", () => {
    // A shelf with only a free book: no 计划内 heading, no 排队 heading, but the
    // free book itself and its 计划外 heading.
    const freeOnly = shelfPanel(
      [
        {
          ...SAMPLE_SHELF_LIST[0]!,
          slug: "sap",
          title: "Structure and Interpretation",
          short: "SICP",
          slot: "free",
          order: null,
        },
      ],
      "2026-11-11",
    );
    render(<ReadingPanel {...baseProps({ shelf: ready(freeOnly), queue: queue() })} />);
    expect(screen.queryByText(strings.reading.shelfPlanned)).toBeNull();
    expect(screen.queryByText(strings.reading.shelfQueue)).toBeNull();
    expect(screen.getByText(strings.reading.shelfFree)).toBeTruthy();
    expect(screen.getByText("Structure and Interpretation")).toBeTruthy();
  });

  it("shows the 导读 section with its book and its 节 meta", () => {
    const guided = shelfPanel(GUIDED_LIST, "2026-11-11");
    render(<ReadingPanel {...baseProps({ shelf: ready(guided), queue: queue() })} />);
    const heading = screen.getByText(strings.reading.shelfGuided);
    expect(heading).toBeTruthy();
    expect(heading.closest("h3")?.querySelector(".bear-section-count")?.textContent).toBe("1");
    expect(screen.getByText("数据结构")).toBeTruthy();
    expect(
      screen.getByText(strings.reading.shelfGuidedMeta(1, 14, "2026-12-29")),
    ).toBeTruthy();
    // 只有导读书时，书房这一大块也要在（计划内 / 排队 / 计划外都没有）。
    expect(screen.queryByText(strings.reading.shelfPlanned)).toBeNull();
    expect(screen.queryByText(strings.reading.shelfQueue)).toBeNull();
  });

  it("shows no 导读 heading when there is no guide book", () => {
    render(<ReadingPanel {...baseProps({ shelf: ready(shelf), queue: queue() })} />);
    expect(screen.queryByText(strings.reading.shelfGuided)).toBeNull();
  });

  it("lists 代读 books in their own section with 「看要点 →」(shelf-dialog-1204 ④)", async () => {
    const onViewDigest = vi.fn();
    const withProxy = shelfPanel([...SAMPLE_SHELF_LIST, SAMPLE_SHELF_PROXY], "2026-11-11");
    render(<ReadingPanel {...baseProps({ shelf: ready(withProxy), onViewDigest })} />);

    const heading = screen
      .getAllByRole("heading")
      .find((node) => node.textContent?.includes(shelfReadingStrings.dialogProxy));
    expect(heading).toBeTruthy();
    expect(heading?.querySelector(".bear-section-count")?.textContent).toBe("1");
    expect(screen.getByText("要点 2 / 12 段")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: shelfReadingStrings.viewDigestArrow }));
    expect(onViewDigest).toHaveBeenCalledWith("thinking-in-systems", "Systems", 2);
  });

  it("shows no 代读 section when the shelf has no proxy book", () => {
    render(<ReadingPanel {...baseProps({ shelf: ready(shelf) })} />);
    expect(screen.queryByText(shelfReadingStrings.dialogProxy)).toBeNull();
    expect(screen.queryByRole("button", { name: shelfReadingStrings.viewDigestArrow })).toBeNull();
  });

  it("renders one loading line while the shelf loads", () => {
    render(<ReadingPanel {...baseProps({ shelf: { status: "loading" } })} />);
    expect(screen.getByText(strings.today.loading)).toBeTruthy();
    expect(screen.queryByText(strings.reading.shelfPlanned)).toBeNull();
  });

  it("renders the shelf error as one alert", () => {
    render(
      <ReadingPanel
        {...baseProps({ shelf: { status: "error", code: "script-failed", message: "读取书房失败。" } })}
      />,
    );
    const alert = within(screen.getByRole("alert"));
    expect(alert.getByText("读取书房失败。")).toBeTruthy();
    expect(screen.queryByText(strings.reading.shelfPlanned)).toBeNull();
  });

  it("puts the whole-book progress table at the top of the panel", () => {
    const { container } = render(
      <ReadingPanel
        {...baseProps({
          shelfOverview: {
            tabs: [{ slug: "epp", label: "Epp" }],
            selected: "epp",
            onSelect: vi.fn(),
            view: { status: "loading" },
          },
        })}
      />,
    );
    const block = container.querySelector(".bear-shov");
    expect(block).not.toBeNull();
    // Above the 书房 books: the dialog reads progress first, then today's reading.
    expect(container.querySelector(".bear-read")?.firstElementChild).toBe(block);
  });

  it("shows no progress table when nothing feeds it (the gallery)", () => {
    const { container } = render(<ReadingPanel {...baseProps()} />);
    expect(container.querySelector(".bear-shov")).toBeNull();
  });
});
