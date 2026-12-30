// Bear 课程草稿卡（plan-map-1208 ②）：四行表、三个去处、主按钮、课次、读坏的卡。
// 夹具照 `core/plan-draft/view.test.ts` 的 Sipser 卡写死。

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PlanDraft, PlanDraftLesson } from "@shared/plan-draft.js";
import { planDraftCardView } from "../../core/plan-draft/view.js";
import { planDraftStrings } from "../../core/plan-draft/strings.js";
import type { PlanDraftsPanel } from "../../core/plan-draft/panel.js";
import { PlanDraftCard } from "./plan-draft-card.js";

afterEach(cleanup);

const LESSONS: PlanDraftLesson[] = Array.from({ length: 12 }, (_, index) => ({
  id: `L${index + 1}`,
  title: `第 ${index} 章`,
  from: index * 10 + 1,
  to: (index + 1) * 10,
}));

const SIPser: PlanDraft = {
  slug: "sisper",
  title: "计算理论导引（Sipser）",
  source: { type: "book", ref: "Sipser 第 3 版", shelf: null },
  subject: { id: "theory", name: "计算理论", new: true, layer: null, why: "书名、目录" },
  place: "route",
  routeCycle: "C3",
  days: ["tue", "thu"],
  deadline: null,
  gaps: ["Ch8–Ch10"],
  practice: "book",
  report: { lessons: LESSONS, weeks: 6, problems: [] },
};

function panelOf(draft: PlanDraft, overrides: Partial<PlanDraftsPanel> = {}): PlanDraftsPanel {
  return {
    cards: [planDraftCardView(draft)],
    busy: null,
    error: null,
    onAccept: vi.fn(),
    onDrop: vi.fn(),
    ...overrides,
  };
}

function show(draft: PlanDraft, overrides: Partial<PlanDraftsPanel> = {}): PlanDraftsPanel {
  const panel = panelOf(draft, overrides);
  const card = panel.cards[0];
  if (card === undefined) throw new Error("no card");
  render(<PlanDraftCard card={card} panel={panel} />);
  return panel;
}

const s = planDraftStrings;

describe("Bear 课程草稿卡：标题与四行", () => {
  it("标题、「还没写进库」、四行 dt 文字都在", () => {
    show(SIPser);
    const heading = screen.getByRole("heading", { level: 3 });
    expect(heading.textContent).toContain(s.heading(SIPser.title));
    expect(heading.textContent).toContain(s.unsaved);
    const labels = Array.from(document.querySelectorAll(".bear-pd-rows dt")).map((dt) => dt.textContent);
    expect(labels).toEqual([s.rowSubject, s.rowPlace, s.rowLessons, s.rowSchedule]);
    expect(labels).toEqual(["科目", "放在哪", "课次", "排期"]);
  });
});

describe("Bear 课程草稿卡：默认按路线", () => {
  it("默认选「按路线：C3 主项」，主按钮「接受，记进路线」", async () => {
    const panel = show(SIPser);
    const group = screen.getByRole("radiogroup", { name: s.rowPlace });
    const radios = within(group).getAllByRole("radio");
    expect(radios[0]?.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("button", { name: s.acceptRoute })).toBeTruthy();
    expect(panel.onAccept).not.toHaveBeenCalled();
  });
});

describe("Bear 课程草稿卡：换去处", () => {
  it("点「现在就学」→ 主按钮变「接受，建课」、排期变「周二、周四 · 约 6 周」", async () => {
    show(SIPser);
    const group = screen.getByRole("radiogroup", { name: s.rowPlace });
    const nowRadio = within(group)
      .getAllByRole("radio")
      .find((radio) => radio.textContent?.includes(s.placeNow));
    if (nowRadio === undefined) throw new Error("no now radio");
    await userEvent.click(nowRadio);
    expect(screen.getByRole("button", { name: s.acceptNow })).toBeTruthy();
    expect(screen.getByText("周二、周四 · 约 6 周")).toBeTruthy();
  });

  it("选「现在就学」后点主按钮 → onAccept(slug, \"now\")", async () => {
    const panel = show(SIPser);
    const group = screen.getByRole("radiogroup", { name: s.rowPlace });
    const nowRadio = within(group)
      .getAllByRole("radio")
      .find((radio) => radio.textContent?.includes(s.placeNow));
    if (nowRadio === undefined) throw new Error("no now radio");
    await userEvent.click(nowRadio);
    await userEvent.click(screen.getByRole("button", { name: s.acceptNow }));
    expect(panel.onAccept).toHaveBeenCalledWith("sisper", "now");
  });
});

describe("Bear 课程草稿卡：看课次", () => {
  it("点「看课次」→ 出 12 行、按钮变「收起课次」", async () => {
    show(SIPser);
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: s.showLessons }));
    const rows = document.querySelectorAll(".bear-pd-lessons li");
    expect(rows).toHaveLength(12);
    expect(screen.getByRole("button", { name: s.hideLessons })).toBeTruthy();
  });
});

describe("Bear 课程草稿卡：有问题", () => {
  it("有 problems → 主按钮 disabled、问题列出", () => {
    show({ ...SIPser, report: { ...SIPser.report, problems: ["第 4 章没有页码"] } });
    expect(screen.getByText("第 4 章没有页码")).toBeTruthy();
    expect(screen.getByRole("button", { name: s.acceptRoute }).hasAttribute("disabled")).toBe(true);
  });
});

describe("Bear 课程草稿卡：上课日撞主攻日", () => {
  const DAY = "周二是主攻日（离散），会和主项抢时间";
  const pick = async (title: string): Promise<void> => {
    const radio = screen.getAllByRole("radio").find((item) => item.textContent?.includes(title));
    if (radio === undefined) throw new Error(`no radio ${title}`);
    await userEvent.click(radio);
  };

  it("只拦「现在就学」：换成按路线或书房就能点，换回来又拦", async () => {
    const panel = show({ ...SIPser, place: "now", report: { ...SIPser.report, problems: [DAY], dayProblems: [DAY] } });
    expect(screen.getByText(DAY)).toBeTruthy();
    expect(screen.getByRole("button", { name: s.acceptNow }).hasAttribute("disabled")).toBe(true);
    await pick(s.placeShelf);
    expect(screen.queryByText(DAY)).toBeNull();
    expect(screen.getByRole("button", { name: s.acceptShelf }).hasAttribute("disabled")).toBe(false);
    await pick(s.placeNow);
    expect(screen.getByRole("button", { name: s.acceptNow }).hasAttribute("disabled")).toBe(true);
    await pick(s.placeRoute("C3"));
    await userEvent.click(screen.getByRole("button", { name: s.acceptRoute }));
    expect(panel.onAccept).toHaveBeenCalledWith("sisper", "route");
  });

  it("还有别的问题时，换去处照样拦，只留那一条", async () => {
    show({ ...SIPser, place: "now", report: { ...SIPser.report, problems: ["第 4 章没有页码", DAY], dayProblems: [DAY] } });
    await pick(s.placeShelf);
    expect(screen.getByText("第 4 章没有页码")).toBeTruthy();
    expect(screen.queryByText(DAY)).toBeNull();
    expect(screen.getByRole("button", { name: s.acceptShelf }).hasAttribute("disabled")).toBe(true);
  });
});

describe("Bear 课程草稿卡：读坏的卡", () => {
  it("只有错误和「不要了」", () => {
    show({ slug: "broken", error: "JSON 解析失败" });
    expect(screen.getByRole("alert").textContent).toContain("JSON 解析失败");
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.queryByRole("button", { name: s.acceptRoute })).toBeNull();
    expect(screen.queryByRole("button", { name: s.edit })).toBeNull();
    expect(screen.getByRole("button", { name: s.drop })).toBeTruthy();
  });
});

describe("Bear 课程草稿卡：不要了", () => {
  it("点「不要了」→ onDrop(slug)", async () => {
    const panel = show(SIPser);
    await userEvent.click(screen.getByRole("button", { name: s.drop }));
    expect(panel.onDrop).toHaveBeenCalledWith("sisper");
  });
});
