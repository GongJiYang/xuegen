/**
 * Bear 加书草稿卡（shelf-pacing-1130 ③ ④）：放得下出分段表，放不下出「选一种」。
 *
 * 卡上的字全部来自 `core/shelf-draft/`（`draftCardView` + strings），这里只验
 * 组件接线：选哪种排法交给 `panel.onAccept`、「改一改…」只把光标放到对话框、
 * 忙 / 出错 / 有问题时的样子。草稿数据照 `view.test.ts` 的 CHOOSE / FITS。
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ShelfDraft } from "@shared/shelf-draft.js";
import { draftCardView } from "../../core/shelf-draft/view.js";
import { shelfDraftStrings } from "../../core/shelf-draft/strings.js";
import type { DraftsPanel } from "../../core/shelf-draft/panel.js";
import { DraftCard } from "./draft-card.js";

afterEach(cleanup);

const row = (index: number, title: string, from: number, to: number, date: string) => ({ index, title, from, to, date });
const ROWS = (d1: string, d2: string, d3: string) => [
  row(1, "Ch1", 1, 16, d1),
  row(2, "Ch2 上", 17, 30, d2),
  row(3, "Ch2 下", 31, 42, d3),
];

const CHOOSE: ShelfDraft = {
  slug: "mom",
  title: "The Mom Test",
  short: "Mom",
  slot: "free",
  reason: "例子多、读得快，一段 15 页左右正好一口气读完",
  pages: 42,
  segments: 3,
  segmentPages: { min: 12, max: 16 },
  problems: [],
  fits: false,
  recommended: "light-days",
  options: [
    {
      kind: "light-days",
      days: "mon,tue,thu,fri,sun",
      start: "2026-12-01",
      end: "2026-12-04",
      maxDaily: 25,
      overDays: [],
      shifted: [],
      rows: ROWS("2026-12-01", "2026-12-03", "2026-12-04"),
    },
    {
      kind: "queue",
      days: "mon,tue,wed,thu,fri",
      start: "2026-12-07",
      end: "2026-12-09",
      maxDaily: 16,
      overDays: [],
      shifted: [{ slug: "ctm2", short: "CTM2", from: "2026-12-13", to: "2026-12-16" }],
      rows: ROWS("2026-12-07", "2026-12-08", "2026-12-09"),
    },
    {
      kind: "ignore-cap",
      days: "mon,tue,wed,thu,fri",
      start: "2026-12-01",
      end: "2026-12-03",
      maxDaily: 40,
      overDays: ["2026-12-02"],
      shifted: [],
      rows: ROWS("2026-12-01", "2026-12-02", "2026-12-03"),
    },
  ],
};

const FITS: ShelfDraft = {
  ...CHOOSE,
  fits: true,
  recommended: "as-is",
  options: [
    {
      kind: "as-is",
      days: "mon,tue,wed,thu,fri",
      start: "2026-12-01",
      end: "2026-12-03",
      maxDaily: 25,
      overDays: [],
      shifted: [],
      rows: ROWS("2026-12-01", "2026-12-02", "2026-12-03"),
    },
  ],
};

function panelOf(draft: ShelfDraft, overrides: Partial<DraftsPanel> = {}): DraftsPanel {
  return {
    cards: [draftCardView(draft)],
    busy: null,
    error: null,
    onAccept: vi.fn(),
    onDrop: vi.fn(),
    ...overrides,
  };
}

function show(draft: ShelfDraft, overrides: Partial<DraftsPanel> = {}): DraftsPanel {
  const panel = panelOf(draft, overrides);
  const card = panel.cards[0];
  if (card === undefined) throw new Error("no card");
  render(<DraftCard card={card} panel={panel} />);
  return panel;
}

const s = shelfDraftStrings;

describe("Bear 草稿卡：标题与正文样式", () => {
  it("renders the card title as a level-3 heading, not an h3 inside the body", () => {
    show(FITS);
    const heading = screen.getByRole("heading", { level: 3 });
    expect(heading.textContent).toBe(s.headingFits(FITS.title));
    expect(heading.tagName).toBe("P");
    expect(document.querySelector(".bear-draft h3")).toBeNull();
  });
});

describe("Bear 草稿卡：放不下时选一种", () => {
  it("asks 选一种 with the recommended choice checked, and sends the chosen kind", async () => {
    const panel = show(CHOOSE);
    const group = screen.getByRole("radiogroup", { name: "《The Mom Test》放不下，选一种" });
    const radios = within(group).getAllByRole("radio");
    expect(radios).toHaveLength(3);
    expect(radios[0]?.getAttribute("aria-checked")).toBe("true");
    expect(radios[0]?.classList.contains("bear-card--pick")).toBe(true);
    expect(radios[0]?.getAttribute("data-state")).toBe("checked");
    expect(radios[1]?.classList.contains("bear-card--pick")).toBe(true);
    expect(radios[1]?.getAttribute("data-state")).toBe("unchecked");
    expect(screen.queryByRole("table")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: s.acceptChosen }));
    expect(panel.onAccept).toHaveBeenCalledWith("mom", "light-days");

    await userEvent.click(radios[1] as HTMLElement);
    await userEvent.click(screen.getByRole("button", { name: s.acceptChosen }));
    expect(panel.onAccept).toHaveBeenLastCalledWith("mom", "queue");
  });
});

describe("Bear 草稿卡：放得下时给一张表", () => {
  it("lists 段 / 章节 / 页 / 哪天, three rows, the daily total, and accepts as-is", async () => {
    const panel = show(FITS);
    expect(screen.queryByRole("radiogroup")).toBeNull();
    const table = screen.getByRole("table");
    const heads = within(table).getAllByRole("columnheader").map((head) => head.textContent);
    expect(heads).toEqual([s.table.index, s.table.title, s.table.pages, s.table.day]);
    expect(heads).toEqual(["段", "章节", "页", "哪天"]);
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    expect(screen.getByText("加上以后每天合计最多 25 页（上限 30 页）")).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: s.accept }));
    expect(panel.onAccept).toHaveBeenCalledWith("mom", "as-is");
  });
});

describe("Bear 草稿卡：分段表不折行", () => {
  it("分段表的页、哪天两列带不折行的类名", () => {
    show(FITS);
    const table = screen.getByRole("table");
    const rows = within(table)
      .getAllByRole("row")
      .filter((tr) => tr.querySelectorAll("td").length === 4);
    expect(rows).toHaveLength(FITS.options[0]?.rows.length ?? 0);
    for (const tr of rows) {
      const cells = tr.querySelectorAll("td");
      expect(cells[0]?.classList.contains("bear-draft-idx")).toBe(true);
      expect(cells[2]?.classList.contains("bear-draft-pg")).toBe(true);
      expect(cells[3]?.classList.contains("bear-draft-day")).toBe(true);
    }
  });
});

describe("Bear 草稿卡：不加了、忙、出错、有问题、改一改", () => {
  it("drops the draft", async () => {
    const panel = show(CHOOSE);
    await userEvent.click(screen.getByRole("button", { name: s.drop }));
    expect(panel.onDrop).toHaveBeenCalledWith("mom");
  });

  it("disables both buttons while this card is busy", () => {
    show(CHOOSE, { busy: "mom" });
    expect(screen.getByRole("button", { name: s.acceptChosen }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: s.drop }).hasAttribute("disabled")).toBe(true);
  });

  it("shows the failure on the card it belongs to, and nowhere else", () => {
    show(CHOOSE, { error: { slug: "mom", message: "没排成：书房里已经有 mom" } });
    expect(screen.getByRole("alert").textContent).toBe("没排成：书房里已经有 mom");
    cleanup();
    show(CHOOSE, { error: { slug: "nvc", message: "没排成：书房里已经有 nvc" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("blocks 照这样排 while a segment is over the cap", () => {
    const draft: ShelfDraft = { ...FITS, problems: [{ slug: "mom", index: 3, title: "Ch2 下", pages: 22 }] };
    show(draft);
    expect(screen.getByText("第 3 段 Ch2 下 22 页，超过 20 页")).toBeTruthy();
    expect(screen.getByRole("button", { name: s.accept }).hasAttribute("disabled")).toBe(true);
  });

  it("改一改… puts the cursor in the composer and says how, without typing", async () => {
    show(CHOOSE);
    const box = document.createElement("textarea");
    box.className = "bear-cinput";
    document.body.append(box);
    await userEvent.click(screen.getByRole("button", { name: s.edit }));
    expect(document.activeElement).toBe(box);
    expect(screen.getByText(s.editHint)).toBeTruthy();
    expect(box.value).toBe("");
    box.remove();
  });
});
