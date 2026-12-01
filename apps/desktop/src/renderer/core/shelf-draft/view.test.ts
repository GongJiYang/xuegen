// 加书草稿卡（shelf-pacing-1130 ③ ④）：一句话总结、分段表、为什么、加上以后每天合计、
// 几种排法。2026-12-01 是周二，日期与星期都钉在这里。
//
// 期望值照用户 11-30 批准的稿子逐条写死：改文案时这份测试先红，再决定要不要改。

import { describe, expect, it } from "vitest";
import type { ShelfDraft } from "@shared/shelf-draft.js";
import { draftCardView } from "./view.js";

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

describe("draftCardView：放不下时列几种排法", () => {
  const view = draftCardView(CHOOSE);

  it("标题、一句话总结、为什么", () => {
    expect(view.heading).toBe("《The Mom Test》放不下，选一种");
    expect(view.summary).toBe("每段 12–16 页，共 3 段。照每天读的话每天最多 40 页，超过 30 页。");
    expect(view.why).toBe("为什么：例子多、读得快，一段 15 页左右正好一口气读完");
  });

  it("没有分段表、没有「另外」和每天合计", () => {
    expect(view.rows).toEqual([]);
    expect(view.more).toBeNull();
    expect(view.load).toBeNull();
    expect(view.acceptLabel).toBe("照选的排");
  });

  it("三种排法各一行，推荐的那一项标出来", () => {
    expect(view.choices).toEqual([
      {
        kind: "light-days",
        title: "只排在读得少的日子",
        line: "周一、周二、周四、周五、周日各读一段 · 12-01 开始，预计 12-04 读完 · 每天合计最多 25 页",
        recommended: true,
      },
      {
        kind: "queue",
        title: "排队，等前一本读完再开始",
        line: "12-07 开始，预计 12-09 读完 · 每天合计最多 16 页 · CTM2 往后挪到 12-16",
        recommended: false,
      },
      {
        kind: "ignore-cap",
        title: "照每天读，先不管上限",
        line: "12-01 开始，预计 12-03 读完 · 每天合计最多 40 页 · 1 天超过 30 页",
        recommended: false,
      },
    ]);
  });
});

describe("draftCardView：放得下时照这样排", () => {
  const view = draftCardView(FITS);

  it("标题、总结、分段表、每天合计", () => {
    expect(view.heading).toBe("《The Mom Test》这样读");
    expect(view.summary).toBe(
      "全书 42 页，切成 3 段，每段 12–16 页。周一、周二、周三、周四、周五各读一段，12-01 开始，预计 12-03 读完。",
    );
    expect(view.rows).toEqual([
      { index: 1, title: "Ch1", pages: "1–16", day: "12-01 二" },
      { index: 2, title: "Ch2 上", pages: "17–30", day: "12-02 三" },
      { index: 3, title: "Ch2 下", pages: "31–42", day: "12-03 四" },
    ]);
    expect(view.more).toBeNull();
    expect(view.load).toBe("加上以后每天合计最多 25 页（上限 30 页）");
    expect(view.choices).toEqual([]);
    expect(view.acceptLabel).toBe("照这样排");
  });

  it("段数多时只画 3 行，最后一行说另外几段到哪天", () => {
    const long: ShelfDraft = {
      ...FITS,
      segments: 5,
      options: [
        {
          ...FITS.options[0]!,
          end: "2026-12-07",
          rows: [...ROWS("2026-12-01", "2026-12-02", "2026-12-03"), row(4, "Ch3", 43, 58, "2026-12-04"), row(5, "Ch4", 59, 72, "2026-12-07")],
        },
      ],
    };
    const view = draftCardView(long);
    expect(view.rows).toHaveLength(3);
    expect(view.more).toBe("… 另外 2 段，到 12-07 周一");
  });
});

describe("draftCardView：其他地方", () => {
  it("不排哪几天就说「每天读一段」", () => {
    const everyDay: ShelfDraft = { ...FITS, options: [{ ...FITS.options[0]!, days: null }] };
    expect(draftCardView(everyDay).summary).toContain("每天读一段，12-01 开始");
  });

  it("没有理由就不写「为什么」", () => {
    expect(draftCardView({ ...CHOOSE, reason: "" }).why).toBeNull();
  });

  it("段超过 20 页时先说问题", () => {
    const broken: ShelfDraft = { ...CHOOSE, problems: [{ slug: "mom", index: 3, title: "Ch2 下", pages: 22 }] };
    expect(draftCardView(broken).problems).toEqual(["第 3 段 Ch2 下 22 页，超过 20 页"]);
  });
});
