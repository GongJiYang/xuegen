import { describe, expect, it } from "vitest";
import type { SubjectStructureConcept } from "@shared/subject-structure.js";
import { lessonView } from "./lesson.js";
import { CONCEPTS, structureFixture } from "./structure-fixture.js";

function learnedConcept(title: string, term: string, date: string): SubjectStructureConcept {
  return {
    title,
    definition: null,
    pages: null,
    learned: { lesson: "D3", date },
    terms: [{ term, en: null }],
    cards: 0,
    pending: [],
    deps: [],
  };
}

describe("lessonView", () => {
  it("今天几节全没 plan 时给一张「今天要讲」，chips 用今天的计划", () => {
    const view = lessonView(structureFixture());
    expect(view?.summary).toBe("这节课：Ch4 §4.5–4.6 · 2 节 · 要用到 2 个旧知识点");
    expect(view?.sections).toHaveLength(1);
    expect(view?.sections[0]).toMatchObject({
      key: "today-plan",
      label: "今天要讲",
      state: "now",
      chips: ["分情况证明", "反证与逆否"],
    });
  });

  it("节自己有 plan 时按节列，chips 就是 plan", () => {
    const data = structureFixture();
    data.chapters[3]!.sections[1]!.plan = ["分情况证明"];
    data.chapters[3]!.sections[2]!.plan = ["反证与逆否"];
    const view = lessonView(data);
    expect(view?.sections.map((card) => card.label)).toEqual(["§4.5 分情况证明", "§4.6 反证与逆否"]);
    expect(view?.sections[0]!.chips).toEqual(["分情况证明"]);
    expect(view?.sections[1]!.chips).toEqual(["反证与逆否"]);
  });

  it("要用到的旧知识按术语包含找，按学的日期排", () => {
    const view = lessonView(structureFixture());
    expect(view?.prereq).toEqual([
      { path: CONCEPTS.compound, title: "复合命题逻辑 · 逆否", learned: "D2 · 11-22" },
      { path: CONCEPTS.direct, title: "证明方法", learned: "D6 · 12-09" },
    ]);
  });

  it("同一个知识点既被术语命中又在今天这章里，只出现一次", () => {
    const data = structureFixture();
    data.concepts[CONCEPTS.direct]!.terms = [{ term: "逆否", en: null }];
    const view = lessonView(data);
    const direct = view?.prereq.filter((item) => item.path === CONCEPTS.direct) ?? [];
    expect(direct).toEqual([{ path: CONCEPTS.direct, title: "证明方法 · 逆否", learned: "D6 · 12-09" }]);
  });

  it("最多 6 个旧知识点", () => {
    const data = structureFixture();
    for (let index = 0; index < 8; index += 1) {
      data.concepts[`c-extra-${index}`] = learnedConcept(`旧知识${index}`, "逆否", `2026-11-${20 + index}`);
    }
    const view = lessonView(data);
    expect(view?.prereq).toHaveLength(6);
  });

  it("没有今天这节课时给 null", () => {
    const data = structureFixture();
    data.today = null;
    expect(lessonView(data)).toBeNull();
  });
});
