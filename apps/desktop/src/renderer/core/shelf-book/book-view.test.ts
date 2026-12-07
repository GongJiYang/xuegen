import { describe, expect, it } from "vitest";
import type { BookOutline } from "@shared/shelf-reading.js";
import { bookPanelView } from "./book-view.js";

function outline(overrides: Partial<BookOutline> = {}): BookOutline {
  return {
    slug: "models",
    title: "Models",
    short: "Models",
    mode: "self",
    cards: "off",
    unit: "段",
    position: 1,
    total: 26,
    today: 3,
    rows: [
      { index: 1, title: "开头", from: 1, to: 1, read: true, digest: true },
      { index: 2, title: "第二段", from: 6, to: 17, read: false, digest: false },
      { index: 3, title: "今天这段", from: 18, to: 20, read: false, digest: false },
    ],
    toc: [],
    digests: [{ index: 1, heading: "第 1 段" }],
    ...overrides,
  };
}

describe("bookPanelView — head", () => {
  it("writes short · mode · position / total unit", () => {
    expect(bookPanelView(outline()).head).toBe("Models · 自己读 · 1 / 26 段");
  });

  it("drops the progress part when total is 0", () => {
    expect(bookPanelView(outline({ total: 0 })).head).toBe("Models · 自己读");
  });

  it("counts sections instead of the stale segments when it shows 目录", () => {
    // 跟课读 + 有 toc implies the 79-segment rows are stale (the real CTM case).
    const view = bookPanelView(
      outline({
        slug: "ctm",
        short: "CTM",
        mode: "course",
        unit: "段",
        position: 0,
        total: 79,
        today: null,
        rows: [
          { index: 1, title: "旧分段", from: 1, to: 9, read: false, digest: false },
          { index: 2, title: "旧分段", from: 10, to: 19, read: false, digest: false },
        ],
        toc: [
          {
            label: "Ch1",
            title: "不需要感（上）",
            from: 21,
            to: 45,
            sections: [
              { label: "1.1", title: "为什么", from: 21, to: 30 },
              { label: "1.2", title: "怎么算", from: 31, to: 45 },
            ],
          },
          {
            label: "Ch2",
            title: "不需要感（下）",
            from: 46,
            to: 70,
            sections: [{ label: "2.1", title: "继续", from: 46, to: 70 }],
          },
          { label: "Ch3", title: "没有小节的一章", from: 71, to: 90, sections: [] },
        ],
        digests: [],
      }),
    );
    // 2 + 1 section + the 1 section-less chapter = 4 rows on the 目录 tab.
    expect(view.head).toBe("CTM · 跟课读 · 4 节");
    expect(view.head).not.toContain("段");
    const shown = view.groups.reduce((sum, group) => sum + group.rows.length, 0);
    expect(shown).toBe(4);
  });
});

describe("bookPanelView — 分段", () => {
  it("makes one group with the segment state, pages and ask text", () => {
    const view = bookPanelView(outline());
    expect(view.groups).toHaveLength(1);
    expect(view.groups[0]?.title).toBeNull();
    const rows = view.groups[0]?.rows ?? [];
    expect(rows.map((row) => row.state)).toEqual(["read", "none", "today"]);
    expect(rows[1]?.pages).toBe("pp.6–17");
    expect(rows[0]?.pages).toBe("p.1");
    expect(rows[1]?.ask).toBe("讲讲第 2 段「第二段」（pp.6–17）");
    expect(rows[0]?.digest).toBe(true);
  });

  it("ignores stale segments on a course book that has a toc", () => {
    const view = bookPanelView(
      outline({
        mode: "course",
        rows: outline().rows,
        toc: [
          {
            label: "§3",
            title: "概率",
            from: 40,
            to: 60,
            sections: [{ label: "§3.5", title: "条件概率", from: 50, to: 55 }],
          },
        ],
      }),
    );
    expect(view.groups).toHaveLength(1);
    expect(view.groups[0]?.title).toBe("§3 概率");
    expect(view.groups[0]?.rows[0]?.label).toBe("§3.5");
  });
});

describe("bookPanelView — 目录", () => {
  it("groups each chapter and lists its sections", () => {
    const view = bookPanelView(
      outline({
        mode: "course",
        unit: "节",
        rows: [],
        toc: [
          {
            label: "1",
            title: "导论",
            from: 1,
            to: 20,
            sections: [
              { label: "1.1", title: "为什么学", from: 1, to: 8 },
              { label: "1.2", title: "怎么学", from: 9, to: 20 },
            ],
          },
          { label: "2", title: "模型", from: 21, to: 40, sections: [] },
        ],
      }),
    );
    expect(view.groups.map((group) => group.title)).toEqual(["1 导论", "2 模型"]);
    expect(view.groups[0]?.rows.map((row) => row.label)).toEqual(["1.1", "1.2"]);
    expect(view.groups[1]?.rows[0]?.label).toBe("2");
    expect(view.groups[1]?.rows[0]?.state).toBe("none");
    expect(view.groups[0]?.rows[0]?.ask).toBe("讲讲 1.1「为什么学」（pp.1–8）");
  });
});
