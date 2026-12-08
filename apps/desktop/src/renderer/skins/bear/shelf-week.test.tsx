/**
 * Bear 书房「这周每天读多少页」（shelf-pacing-1130 ①）：7 根小柱、上限线、图例、点开那天。
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ShelfWeek } from "@shared/shelf-draft.js";
import { shelfWeekView } from "../../core/shelf-week/view.js";
import { ShelfWeekStrip } from "./shelf-week.js";

afterEach(cleanup);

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

function strip() {
  render(<ShelfWeekStrip view={view} />);
  return screen.getByRole("group");
}

function columns(): HTMLElement[] {
  return screen.getAllByRole("button");
}

describe("Bear 书房这周每天读多少页", () => {
  it("一组 7 个按钮，名字是每天那根柱子的明细", () => {
    const group = strip();
    expect(group.getAttribute("aria-label")).toBe(view.summary);
    const buttons = columns();
    expect(buttons).toHaveLength(7);
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual(
      view.bars.map((bar) => bar.detail),
    );
  });

  it("页数写在柱子上，超上限不再靠颜色提示", () => {
    strip();
    const second = within(columns()[1] as HTMLElement).getByText("43");
    expect(second.className).toBe("bear-swk-n");
    const first = within(columns()[0] as HTMLElement).getByText("20");
    expect(first.className).toBe("bear-swk-n");
    expect(document.querySelector(".is-over")).toBeNull();
  });

  it("超上限那天的柱子加一段斜纹", () => {
    strip();
    const second = columns()[1] as HTMLElement;
    const over = second.querySelector(".bear-swk-stack .bear-swk-over") as HTMLElement | null;
    expect(over).not.toBeNull();
    expect(over?.getAttribute("aria-hidden")).toBe("true");
    expect(over?.style.height).toBe("30%");
    const first = columns()[0] as HTMLElement;
    expect(first.querySelector(".bear-swk-over")).toBeNull();
  });

  it("柱子里按书叠段，颜色跟书走", () => {
    strip();
    const segments = [...(columns()[1]?.querySelectorAll(".bear-swk-stack i") ?? [])] as HTMLElement[];
    expect(segments.map((seg) => seg.className)).toEqual(["is-c2", "is-c3"]);
    expect(segments.map((seg) => seg.style.flexGrow)).toEqual(["9", "34"]);
  });

  it("上限线上写着每天上限", () => {
    strip();
    expect(screen.getByText("每天 30 页")).toBeTruthy();
  });

  it("图例按颜色列这周的书和页数", () => {
    strip();
    const items = [...document.querySelectorAll(".bear-swk-legend li")].map((item) => item.textContent);
    expect(items).toEqual(["C 语言 28 页", "Epp 65 页", "数据结构 62 页"]);
  });

  it("摘要写这周共读了多少页", () => {
    strip();
    expect(screen.getByRole("group").getAttribute("aria-label")).toContain("这周共读");
  });

  it("摘要写在图上方，页面上看得见", () => {
    strip();
    const sum = document.querySelector(".bear-swk-sum") as HTMLElement | null;
    expect(sum).not.toBeNull();
    expect(sum?.textContent).toContain("这周共读");
    expect(sum?.textContent).toContain("数据结构 62");
  });

  it("今天那格加粗", () => {
    strip();
    const days = [...document.querySelectorAll(".bear-swk-days span")];
    expect(days[1]?.className).toBe("is-today");
    expect(days[0]?.className).toBe("");
  });

  it("图下常驻逐日汇总，7 行，今天加粗", () => {
    strip();
    const rows = [...document.querySelectorAll(".bear-swk-list li")];
    expect(rows).toHaveLength(7);
    expect(rows[1]?.hasAttribute("data-today")).toBe(true);
    expect(rows[0]?.hasAttribute("data-today")).toBe(false);
    expect(rows[1]?.textContent).toContain("周二");
    expect(rows[1]?.textContent).toContain("43 页");
    expect(rows[3]?.textContent).toContain("数据结构 28");
  });

  it("点一根柱子高亮对应那行，再点收起", async () => {
    strip();
    expect(document.querySelector(".bear-swk-detail")).toBeNull();
    const user = userEvent.setup();
    const second = columns()[1] as HTMLElement;
    await user.click(second);
    expect(second.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelectorAll(".bear-swk-list li")[1]?.hasAttribute("data-picked")).toBe(true);
    expect(document.querySelectorAll(".bear-swk-list li")[0]?.hasAttribute("data-picked")).toBe(false);
    await user.click(second);
    expect(document.querySelectorAll(".bear-swk-list li")[1]?.hasAttribute("data-picked")).toBe(false);
  });
});
