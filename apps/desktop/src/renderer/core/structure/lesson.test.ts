import { describe, expect, it } from "vitest";
import type { SubjectStructure, SubjectStructureConcept } from "@shared/subject-structure.js";
import { alignToday, lessonView } from "./lesson.js";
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

function doneData(): SubjectStructure {
  const data = structureFixture();
  const date = data.today!.date;
  data.today!.done = true;
  for (const chapter of data.chapters) {
    let touched = false;
    for (const section of chapter.sections) {
      if (!section.lessons.some((item) => item.date === date)) continue;
      touched = true;
      section.state = "done";
      section.lessons = section.lessons.map((item) => ({ ...item, done: true }));
    }
    if (touched) chapter.state = "done";
  }
  return data;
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

  it("收课后仍只列今天这几节，卡片为 done", () => {
    const data = doneData();
    data.chapters[3]!.sections[1]!.plan = ["分情况证明"];
    data.chapters[3]!.sections[2]!.plan = ["反证与逆否"];
    const view = lessonView(data);
    expect(view).not.toBeNull();
    expect(view?.sections.map((card) => card.label)).toEqual(["§4.5 分情况证明", "§4.6 反证与逆否"]);
    expect(view?.sections.every((card) => card.state === "done")).toBe(true);

    const planned = lessonView(doneData());
    expect(planned?.sections).toHaveLength(1);
    expect(planned?.sections[0]).toMatchObject({ key: "today-plan", state: "done" });
  });

  it("收课后摘要换成「今天上完」", () => {
    const view = lessonView(doneData());
    expect(view?.summary.startsWith("今天上完：")).toBe(true);
  });

  it("收课后旧知识不含今天学的概念", () => {
    const data = doneData();
    data.concepts[CONCEPTS.cases]!.learned = { lesson: "D7", date: data.today!.date };
    const view = lessonView(data);
    const paths = view?.prereq.map((item) => item.path) ?? [];
    expect(paths).not.toContain(CONCEPTS.cases);
    expect(paths).toContain(CONCEPTS.compound);
  });

  it("同一天排了两节时按课次找小节，不混在一起", () => {
    const make = (todayId: string, otherId: string): SubjectStructure => {
      const data = structureFixture();
      const day = "2026-12-23";
      const chapter = data.chapters[3]!;
      chapter.sections[1]!.lessons = [{ id: otherId, date: day, done: false }];
      chapter.sections[2]!.lessons = [{ id: todayId, date: day, done: false }];
      data.today = { lesson: todayId, date: day, content: "Ch4", plan: [], done: false };
      return data;
    };
    const l3 = lessonView(make("L3", "L2"));
    expect(l3?.summary).toContain("§4.6");
    expect(l3?.summary).not.toContain("§4.5");
    const lecture = lessonView(make("第3讲", "L2"));
    expect(lecture?.summary).toContain("§4.6");
    expect(lecture?.summary).not.toContain("§4.5");
  });

  it("没有今天这节课时给 null", () => {
    const data = structureFixture();
    data.today = null;
    expect(lessonView(data)).toBeNull();
  });
});

describe("alignToday：structure 的「今天这节」与 course.today 不同时以 course.today 为准", () => {
  const todayLesson = (id: string, done = false) => ({
    id,
    date: "2026-12-14",
    plannedDate: "2026-12-14",
    kind: "new" as const,
    content: `Ch5：${id}`,
    material: "书",
    doneWhen: "能复述",
    done,
  });

  it("course.today 说今天这节是 L3 时，structure 的 D7 让位", () => {
    const data = alignToday(structureFixture(), todayLesson("L3"), "2026-12-14");
    expect(data.today).toMatchObject({ lesson: "L3", date: "2026-12-14", content: "Ch5：L3", done: false });
    expect(lessonView(data)?.summary).not.toContain("今天上完");
  });

  it("没有目标课次（null）时不把 structure 的今天那节标成已上完", () => {
    const data = alignToday(structureFixture(), null, "2026-12-14");
    expect(data.today?.done).toBe(false);
    expect(lessonView(data)?.summary.startsWith("今天上完：")).toBe(false);
  });

  it("今天排的那节确实学完时，按它自己的完成状态标成上完", () => {
    const done = { ...todayLesson("D7", true), date: "2026-12-14" };
    const data = alignToday(structureFixture(), done, "2026-12-14");
    expect(data.today?.done).toBe(true);
    expect(lessonView(data)?.summary.startsWith("今天上完：")).toBe(true);
  });

  it("没有 course.today 数据（undefined）时原样返回", () => {
    const fixture = structureFixture();
    expect(alignToday(fixture, undefined, "2026-12-14")).toBe(fixture);
  });

  it("今天这节还没到（structure 给的是未来的节）时不标成上完", () => {
    const data = structureFixture();
    data.today!.date = "2026-12-20";
    const aligned = alignToday(data, null, "2026-12-14");
    expect(aligned.today?.done).toBe(false);
  });
});
