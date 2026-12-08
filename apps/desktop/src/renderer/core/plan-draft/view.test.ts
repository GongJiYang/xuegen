// 课程草稿卡（plan-map-1208 ②）：三种去处、主按钮文字、课次、排期、读坏的草稿。
// 夹具照设计稿的 Sipser 逐条写死：改文案时这份测试先红，再决定要不要改。

import { describe, expect, it } from "vitest";
import type { PlanDraft, PlanDraftLesson } from "@shared/plan-draft.js";
import { planDraftCardView } from "./view.js";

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

describe("planDraftCardView：按路线", () => {
  const view = planDraftCardView(SIPser);

  it("三种去处，默认按路线，主按钮文字各对", () => {
    expect(view.choices).toEqual([
      { place: "route", title: "按路线：C3 主项", line: "开那个周期时再建课，现在只记成主线资料", accept: "接受，记进路线" },
      { place: "now", title: "现在就学（不进路线）", line: "周二、周四上课", accept: "接受，建课" },
      { place: "shelf", title: "只放进书房", line: "不排课，想读再读", accept: "接受，放进书房" },
    ]);
    expect(view.defaultPlace).toBe("route");
    expect(view.draftPlace).toBe("route");
  });

  it("课次一句加上明确缺口", () => {
    expect(view.lessons).toBe("12 次课；Ch8–Ch10 列进「明确缺口」");
    expect(view.lessonCount).toBe(12);
    expect(view.lessonRows[0]).toEqual({ id: "L1", title: "第 0 章", pages: "pp.1–10" });
  });

  it("科目是新科目时那句提示", () => {
    expect(view.subject).toBe("计算理论");
    expect(view.subjectNote).toBe("新科目，接受后在侧栏建「计算理论」文件夹");
  });

  it("排期按去处变", () => {
    expect(view.schedule("route")).toBe("开 C3 时按周模板排");
    expect(view.schedule("now")).toBe("周二、周四 · 约 6 周");
  });
});

describe("planDraftCardView：没有路线", () => {
  it("只有现在就学和只放进书房，默认退到草稿的去处", () => {
    const view = planDraftCardView({ ...SIPser, routeCycle: null, place: "now" });
    expect(view.choices.map((choice) => choice.place)).toEqual(["now", "shelf"]);
    expect(view.defaultPlace).toBe("now");
  });
});

describe("planDraftCardView：截止日期", () => {
  it("排期末尾接截止日", () => {
    const view = planDraftCardView({ ...SIPser, deadline: "2026-12-30" });
    expect(view.schedule("now")).toBe("周二、周四 · 约 6 周 · 截止 12-30");
  });
});

describe("planDraftCardView：读坏的草稿", () => {
  it("只出标题、错误，其余为空", () => {
    const view = planDraftCardView({ slug: "broken", error: "JSON 解析失败" });
    expect(view.heading).toBe("课程草稿 · broken");
    expect(view.broken).toContain("JSON 解析失败");
    expect(view.choices).toEqual([]);
    expect(view.lessonRows).toEqual([]);
    expect(view.lessonCount).toBe(0);
    expect(view.defaultPlace).toBe("now");
    expect(view.draftPlace).toBeNull();
    expect(view.schedule("now")).toBe("");
  });
});

describe("planDraftCardView：单页课次", () => {
  it("起止相同时只写一个页码", () => {
    const single: PlanDraftLesson = { id: "L1", title: "附录", from: 5, to: 5 };
    const view = planDraftCardView({ ...SIPser, report: { lessons: [single], weeks: null, problems: [] } });
    expect(view.lessonRows[0]?.pages).toBe("p.5");
    expect(view.schedule("now")).toBe("周二、周四");
  });
});
