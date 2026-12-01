// 加书草稿卡：草稿列表 → 卡；接受失败时把那句失败挂在同一张卡上；没有草稿就不出卡。

import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ShelfDraft } from "@shared/shelf-draft.js";
import type { AsyncState } from "../board/state.js";
import type { ShelfResource } from "../board/use-shelf.js";
import { useDraftsPanel } from "./use-drafts-panel.js";

const DRAFT: ShelfDraft = {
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
      rows: [
        { index: 1, title: "Ch1", from: 1, to: 16, date: "2026-12-01" },
        { index: 2, title: "Ch2 上", from: 17, to: 30, date: "2026-12-03" },
        { index: 3, title: "Ch2 下", from: 31, to: 42, date: "2026-12-04" },
      ],
    },
  ],
};

function shelfWith(drafts: AsyncState<ShelfDraft[]>, acceptDraft = vi.fn()): ShelfResource {
  return {
    drafts: { state: drafts, reload: vi.fn(), mutate: vi.fn() },
    acceptDraft,
    dropDraft: vi.fn(),
  } as unknown as ShelfResource;
}

const ready = (value: ShelfDraft[]): AsyncState<ShelfDraft[]> => ({ status: "ready", value });

describe("useDraftsPanel", () => {
  it("有草稿就出一张卡", () => {
    const { result } = renderHook(() => useDraftsPanel(shelfWith(ready([DRAFT]))));
    expect(result.current?.cards).toHaveLength(1);
    expect(result.current?.cards[0]?.heading).toBe("《The Mom Test》放不下，选一种");
    expect(result.current?.busy).toBeNull();
    expect(result.current?.error).toBeNull();
  });

  it("接受失败时把失败挂在同一张卡上", async () => {
    const acceptDraft = vi.fn().mockResolvedValue("书房里已经有 mom");
    const { result } = renderHook(() => useDraftsPanel(shelfWith(ready([DRAFT]), acceptDraft)));

    await act(async () => {
      result.current?.onAccept("mom", "queue");
      await Promise.resolve();
    });

    expect(acceptDraft).toHaveBeenCalledWith("mom", "queue");
    expect(result.current?.error).toEqual({ slug: "mom", message: "没排成：书房里已经有 mom" });
    expect(result.current?.busy).toBeNull();
  });

  it("没有草稿就不出卡", () => {
    const { result } = renderHook(() => useDraftsPanel(shelfWith(ready([]))));
    expect(result.current).toBeUndefined();
  });

  it("草稿还没读到时也不出卡", () => {
    const { result } = renderHook(() => useDraftsPanel(shelfWith({ status: "loading" })));
    expect(result.current).toBeUndefined();
  });
});
