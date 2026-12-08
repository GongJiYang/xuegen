// 书房「这周每天读多少页」（shelf-pacing-1130 ①）：用真实库 11-30 那周的数据钉住颜色、
// 叠段顺序、明细、上限线和一句话总结。

import { describe, expect, it } from "vitest";
import type { ShelfWeek } from "@shared/shelf-draft.js";
import { shelfColorOrder, shelfWeekView, type ShelfWeekView } from "./view.js";

const book = (slug: string, short: string, slot: "planned" | "free" | "guided", pages: number) =>
  ({ slug, short, slot, pages });

const WEEK: ShelfWeek = {
  from: "2026-11-30",
  to: "2026-12-06",
  cap: 30,
  days: [
    { date: "2026-11-30", weekday: "一", total: 20, over: false, books: [book("effective-c", "C 语言", "guided", 11), book("epp", "Epp", "planned", 9)] },
    { date: "2026-12-01", weekday: "二", total: 43, over: true, books: [book("epp", "Epp", "planned", 9), book("sedgewick-algorithms", "数据结构", "guided", 34)] },
    { date: "2026-12-02", weekday: "三", total: 26, over: false, books: [book("effective-c", "C 语言", "guided", 17), book("epp", "Epp", "planned", 9)] },
    { date: "2026-12-03", weekday: "四", total: 37, over: true, books: [book("epp", "Epp", "planned", 9), book("sedgewick-algorithms", "数据结构", "guided", 28)] },
    { date: "2026-12-04", weekday: "五", total: 10, over: false, books: [book("epp", "Epp", "planned", 10)] },
    { date: "2026-12-05", weekday: "六", total: 10, over: false, books: [book("epp", "Epp", "planned", 10)] },
    { date: "2026-12-06", weekday: "日", total: 9, over: false, books: [book("epp", "Epp", "planned", 9)] },
  ],
};

const view = shelfWeekView(WEEK, "2026-12-01");

describe("shelfWeekView", () => {
  it("上限与柱高按这周最大的一天缩放", () => {
    expect(view.cap).toBe(30);
    expect(view.capText).toBe("每天 30 页");
    expect(view.capAt).toBe(69.77);
    expect(view.bars[1]?.height).toBe(100);
    expect(view.bars[0]?.height).toBe(46.51);
  });

  it("颜色跟书走：slug 升序前四本", () => {
    const colors = view.bars[0]?.segments.map((seg) => [seg.slug, seg.color]);
    expect(colors).toEqual([
      ["effective-c", 1],
      ["epp", 2],
    ]);
    expect(view.bars[1]?.segments.map((seg) => seg.color)).toEqual([2, 3]);
    expect(view.legend.map((item) => item.text)).toEqual([
      "C 语言 28 页",
      "Epp 65 页",
      "数据结构 62 页",
    ]);
  });

  it("叠段顺序与那天的明细", () => {
    expect(view.bars[1]?.segments).toEqual([
      { slug: "epp", short: "Epp", pages: 9, color: 2 },
      { slug: "sedgewick-algorithms", short: "数据结构", pages: 34, color: 3 },
    ]);
    expect(view.bars[1]?.detail).toBe("12-01 周二 · Epp 9 页 · 数据结构 34 页");
    expect(view.bars[1]?.detail).not.toContain("超过");
  });

  it("超出上限那截占柱高的比例", () => {
    expect(view.bars[1]?.overAt).toBe(0.3);
    expect(view.bars[3]?.overAt).toBe(0.19);
    expect(view.bars[0]?.overAt).toBe(0);
  });

  it("没超上限的日子不带「超过」，今天只有一根", () => {
    expect(view.bars[4]?.detail).toBe("12-04 周五 · Epp 10 页");
    expect(view.bars.map((bar) => bar.today)).toEqual([false, true, false, false, false, false, false]);
  });

  it("一句话总结：这周读了什么", () => {
    expect(view.summary).toBe("这周共读 155 页：Epp 65 · 数据结构 62 · C 语言 28");
  });

  it("逐日汇总：7 行，今天、没读的天、按页数降序", () => {
    expect(view.days).toHaveLength(7);
    expect(view.days[1]?.today).toBe(true);
    expect(view.days[1]?.label).toBe("周二");
    expect(view.days[1]?.total).toBe("43 页");
    expect(view.days[1]?.books).toEqual([
      { short: "数据结构", pages: 34, color: 3 },
      { short: "Epp", pages: 9, color: 2 },
    ]);
    expect(view.days[0]?.books.map((book) => book.short)).toEqual(["C 语言", "Epp"]);
  });

  it("没读书的日子写「不读」，0 页不进 min", () => {
    const quiet: ShelfWeek = {
      ...WEEK,
      days: WEEK.days.map((day) =>
        day.date === "2026-12-06" ? { ...day, total: 0, over: false, books: [] } : day,
      ),
    };
    const quietView = shelfWeekView(quiet, "2026-12-01");
    expect(quietView.bars[6]?.detail).toBe("12-06 周日 · 不读");
    expect(quietView.bars[6]?.height).toBe(0);
    expect(quietView.days[6]?.total).toBe("不读");
    expect(quietView.days[6]?.books).toEqual([]);
    expect(quietView.summary).toBe("这周共读 146 页：数据结构 62 · Epp 56 · C 语言 28");
  });

  it("第 5 本起合成「其他」", () => {
    const many: ShelfWeek = {
      ...WEEK,
      days: WEEK.days.map((day) =>
        day.date === "2026-12-04"
          ? {
              ...day,
              total: 13,
              books: [...day.books, book("z1", "Z1", "free", 1), book("z2", "Z2", "free", 2)],
            }
          : day,
      ),
    };
    const manyView = shelfWeekView(many, "2026-12-01");
    expect(manyView.bars[4]?.segments).toEqual([
      { slug: "epp", short: "Epp", pages: 10, color: 2 },
      { slug: "z1", short: "Z1", pages: 1, color: 4 },
      { slug: "", short: "其他", pages: 2, color: 0 },
    ]);
    expect(manyView.legend.at(-1)).toEqual({ color: 0, text: "其他 2 页" });
  });

  it("整周没排书", () => {    const blank: ShelfWeek = {
      ...WEEK,
      days: WEEK.days.map((day) => ({ ...day, total: 0, over: false, books: [] })),
    };
    const blankView = shelfWeekView(blank, "2026-12-01");
    expect(blankView.summary).toBe("这周没有排书");
    expect(blankView.capAt).toBe(100);
  });

  it("加书不改原来几本的颜色：按开读先后分", () => {
    const before = shelfWeekView(WEEK, "2026-12-01", ["epp", "sedgewick-algorithms"]);
    const withNew: ShelfWeek = {
      ...WEEK,
      days: WEEK.days.map((day) =>
        day.date === "2026-11-30"
          ? { ...day, total: day.total + 5, books: [...day.books, book("coolbriskwalk", "Brisk", "free", 5)] }
          : day,
      ),
    };
    const after = shelfWeekView(withNew, "2026-12-01", ["epp", "sedgewick-algorithms", "coolbriskwalk"]);
    const colorIn = (bar: ShelfWeekView["bars"][number] | undefined, slug: string) =>
      bar?.segments.find((seg) => seg.slug === slug)?.color;
    const epp = colorIn(before.bars[0], "epp");
    const sedgewick = colorIn(before.bars[1], "sedgewick-algorithms");
    expect(epp).toBeGreaterThan(0);
    expect(sedgewick).toBeGreaterThan(0);
    expect(colorIn(after.bars[0], "epp")).toBe(epp);
    expect(colorIn(after.bars[1], "sedgewick-algorithms")).toBe(sedgewick);
    const brisk = colorIn(after.bars[0], "coolbriskwalk");
    expect(brisk).toBeGreaterThan(0);
    expect(brisk).not.toBe(epp);
    expect(brisk).not.toBe(sedgewick);
  });

  it("shelfColorOrder：开读早的在前，没开读的排最后", () => {
    expect(
      shelfColorOrder([
        { slug: "epp", started: "2026-11-10" },
        { slug: "ctm", started: "" },
        { slug: "brisk", started: "2026-12-04" },
        { slug: "effective-c", started: "2026-11-10" },
      ]),
    ).toEqual(["effective-c", "epp", "brisk", "ctm"]);
  });
});
