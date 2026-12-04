import { describe, expect, it, vi } from "vitest";
import type { ShelfListItem } from "@shared/data-protocol.js";
import type { ShelfOverview } from "@shared/shelf-overview.js";
import type { AsyncState } from "../board/state.js";
import { overviewPanel, type ShelfOverviewPanel } from "./panel.js";
import { shelfOverviewView } from "./view.js";
import type { ShelfOverviewResource } from "./use-shelf-overview.js";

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

function resource(state: AsyncState<ShelfOverview | null>): ShelfOverviewResource {
  return {
    tabs: [{ slug: "epp", label: "Epp" }, { slug: "ctm", label: "CTM（排队）" }],
    selected: "epp",
    select: vi.fn(),
    state,
    item: null,
    reload: vi.fn(),
  };
}

describe("overviewPanel", () => {
  it("passes loading and error through untouched", () => {
    const loading: AsyncState<ShelfOverview | null> = { status: "loading" };
    expect(overviewPanel(resource(loading)).view).toEqual(loading);

    const failed: AsyncState<ShelfOverview | null> = { status: "error", code: "script-failed", message: "读取知识库失败。" };
    expect(overviewPanel(resource(failed)).view).toEqual(failed);
  });

  it("keeps an absent pick absent", () => {
    const panel: ShelfOverviewPanel = overviewPanel(resource({ status: "ready", value: null }));
    expect(panel.view).toEqual({ status: "ready", value: null });
  });

  it("draws the table of a loaded book", () => {
    const panel = overviewPanel(resource({ status: "ready", value: OVERVIEW }));
    if (panel.view.status !== "ready" || panel.view.value === null) throw new Error("expected a ready table");
    expect(panel.view.value).toEqual(shelfOverviewView(OVERVIEW));
  });

  it("draws the picked book's 读法", () => {
    const source = { ...resource({ status: "ready", value: OVERVIEW }), item: { mode: "course", digests: [], position: 0 } as unknown as ShelfListItem };
    const panel = overviewPanel(source);
    if (panel.view.status !== "ready" || panel.view.value === null) throw new Error("expected a ready table");
    expect(panel.view.value.meta).toBe("跟课读");
    expect(panel.view.value.rows.every((row) => row.self === null)).toBe(true);
  });

  it("hands the pick and the tabs to the skin unchanged", () => {
    const source = resource({ status: "loading" });
    const panel = overviewPanel(source);
    expect(panel.tabs).toEqual([
      { slug: "epp", label: "Epp" },
      { slug: "ctm", label: "CTM（排队）" },
    ]);
    expect(panel.selected).toBe("epp");
    panel.onSelect("x");
    expect(source.select).toHaveBeenCalledWith("x");
  });
});
