import { describe, expect, it } from "vitest";
import { emptyCanvasDoc, type CanvasDoc } from "../../shared/canvas-doc.js";
import type { ShelfOverview } from "../../shared/shelf-overview.js";
import type { SubjectOutline, SubjectOutlineCourse, SubjectOutlineLesson } from "../../shared/subject-outline.js";
import type { LessonDeps } from "./lesson.js";
import { sectionLessons } from "./section-lessons.js";

const NOW = "2026-12-22T10:00:00.000Z";

function lesson(id: string, date: string, done = false): SubjectOutlineLesson {
  return { id, date, plannedDate: date, done, content: `${id} 主题` };
}

function overviewOf(sections: Array<{ label: string; title: string; from: number; to: number; lessons: string[] }>): ShelfOverview {
  return {
    slug: "stars",
    title: "Stars",
    short: "Stars",
    slot: "planned",
    status: "reading",
    today: "2026-12-22",
    axis: { from: 1, to: 100 },
    chapters: [],
    nowPage: null,
    target: null,
    targetPage: null,
    coreRead: [],
    sections: sections.map((section, index) => ({
      index: index + 1,
      title: `${section.label} ${section.title}`,
      from: section.from,
      to: section.to,
      lessons: section.lessons.map((id) => ({
        course: "orbits",
        id,
        date: "2026-12-20",
        plannedDate: "2026-12-20",
        done: false,
        skim: false,
      })),
      afterReads: [],
      blocks: { total: 0, read: 0, first: null, last: null, today: null },
    })),
    toc: [
      {
        label: "Ch5",
        title: "Space",
        from: 1,
        to: 100,
        sections: sections.map((section) => ({
          label: section.label,
          title: section.title,
          from: section.from,
          to: section.to,
        })),
      },
    ],
  };
}

function courseOf(
  slug: string,
  lessons: SubjectOutlineLesson[],
  sections: Array<{ label: string; title: string; from: number; to: number; lessons: string[] }>,
  book: string | null = "stars",
): SubjectOutlineCourse {
  return {
    slug,
    title: `${slug} 课`,
    book,
    lessons,
    overview: book === null ? null : overviewOf(sections),
    skips: [],
  };
}

function outlineOf(courses: SubjectOutlineCourse[], subject = "astronomy"): SubjectOutline {
  return { subject: { id: subject, title: "天文学" }, courses, concepts: [] };
}

function docOf(materialSections: Array<{ id: string; title: string }>, over: Partial<CanvasDoc["xuegen"]> = {}): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: "astronomy", now: NOW });
  doc.xuegen = {
    ...doc.xuegen,
    ...over,
  };
  doc.nodes = [
    {
      id: "m1",
      type: "text",
      x: 0,
      y: 0,
      width: 320,
      height: 200,
      text: "# Stars",
      xuegen: {
        kind: "material",
        format: "pdf",
        title: "Stars",
        file: "raw/books/stars.md",
        shelf: "stars",
        pages: 100,
        status: "ready",
        sections: materialSections.map((section) => ({
          id: section.id,
          level: 2,
          title: section.title,
          from: 1,
          to: 100,
        })),
      },
    },
  ];
  return doc;
}

function depsOf(doc: CanvasDoc, outline: SubjectOutline): LessonDeps {
  return {
    now: () => NOW,
    listCanvasIds: () => ["c1"],
    readCanvas: () => doc,
    createCanvas: () => {
      throw new Error("not used");
    },
    patchCanvas: () => undefined,
    addMaterial: async () => {
      throw new Error("not used");
    },
    backupCanvas: () => undefined,
    removeCanvas: () => undefined,
    readConceptPage: () => "",
    findShelfFile: () => null,
    readShelfPageOffset: () => undefined,
    newId: (prefix) => `${prefix}1`,
    loadOutline: async () => outline,
  };
}

const SECTIONS = [
  { label: "§5.4", title: "归纳", from: 40, to: 49, lessons: ["D9"] },
  { label: "§5.5", title: "算法正确性", from: 50, to: 59, lessons: ["D10"] },
  { label: "§5.6", title: "终止性", from: 60, to: 69, lessons: ["D11"] },
];
const MATERIAL = [
  { id: "s4", title: "5.4 归纳" },
  { id: "s5", title: "5.5 算法正确性" },
  { id: "s6", title: "5.6 终止性" },
];

describe("sectionLessons", () => {
  it("正好对上时给出 exact；一节课含多个小节不算正好", async () => {
    const doc = docOf(MATERIAL);
    const exact = await sectionLessons(
      { id: "c1", material: "m1", section: "s5", today: "2026-12-22" },
      depsOf(doc, outlineOf([courseOf("orbits", [lesson("D10", "2026-12-22")], SECTIONS)])),
    );
    expect(exact.exact).toEqual({ course: "orbits", lesson: "D10" });
    expect(exact.options).toEqual([
      {
        course: "orbits",
        courseTitle: "orbits 课",
        lesson: "D10",
        topic: "D10 主题",
        date: "2026-12-22",
      },
    ]);

    const wideSections = [
      { label: "§5.4", title: "归纳", from: 40, to: 49, lessons: ["D9"] },
      { label: "§5.5", title: "算法正确性", from: 50, to: 59, lessons: ["D9"] },
      { label: "§5.6", title: "终止性", from: 60, to: 69, lessons: ["D9"] },
    ];
    const wide = await sectionLessons(
      { id: "c1", material: "m1", section: "s5", today: "2026-12-22" },
      depsOf(doc, outlineOf([courseOf("orbits", [lesson("D9", "2026-12-22")], wideSections)])),
    );
    expect(wide.exact).toBeNull();
    expect(wide.options.map((item) => item.lesson)).toEqual(["D9"]);
  });

  it("两节课都含它时 exact 为空，options 按日期排两个", async () => {
    const doc = docOf(MATERIAL);
    const sections = [
      { label: "§5.5", title: "算法正确性", from: 50, to: 59, lessons: ["D10", "D11"] },
    ];
    const outline = outlineOf([
      courseOf(
        "orbits",
        [lesson("D10", "2026-12-25"), lesson("D11", "2026-12-20")],
        sections,
      ),
    ]);
    const result = await sectionLessons(
      { id: "c1", material: "m1", section: "s5", today: "2026-12-22" },
      depsOf(doc, outline),
    );
    expect(result.exact).toBeNull();
    expect(result.options.map((item) => item.lesson)).toEqual(["D11", "D10"]);
  });

  it("已学完的不出现；没有课次包含它时给同一本书全部没学完的课次", async () => {
    const doc = docOf(MATERIAL);
    const outline = outlineOf([
      courseOf(
        "orbits",
        [
          lesson("D9", "2026-12-19", true),
          lesson("D11", "2026-12-25"),
          lesson("D10", "2026-12-22"),
        ],
        [
          { label: "§5.4", title: "归纳", from: 40, to: 49, lessons: ["D9"] },
          { label: "§5.5", title: "算法正确性", from: 50, to: 59, lessons: [] },
          { label: "§5.6", title: "终止性", from: 60, to: 69, lessons: ["D10", "D11"] },
        ],
      ),
    ]);
    const result = await sectionLessons(
      { id: "c1", material: "m1", section: "s5", today: "2026-12-22" },
      depsOf(doc, outline),
    );
    expect(result.exact).toBeNull();
    expect(result.options.map((item) => item.lesson)).toEqual(["D10", "D11"]);
  });

  it("换一本书、没有科目、没有课程、资料没有对上课程的书都给空", async () => {
    const doc = docOf(MATERIAL);
    const otherBook = outlineOf([
      courseOf("other", [lesson("D10", "2026-12-22")], SECTIONS, "other-book"),
    ]);
    expect(
      await sectionLessons(
        { id: "c1", material: "m1", section: "s5", today: "2026-12-22" },
        depsOf(doc, otherBook),
      ),
    ).toEqual({ learned: false, exact: null, options: [] });

    const noSubject = docOf(MATERIAL, { subject: null });
    expect(
      await sectionLessons(
        { id: "c1", material: "m1", section: "s5", today: "2026-12-22" },
        depsOf(noSubject, otherBook),
      ),
    ).toEqual({ learned: false, exact: null, options: [] });

    const noCourses = outlineOf([]);
    expect(
      await sectionLessons(
        { id: "c1", material: "m1", section: "s5", today: "2026-12-22" },
        depsOf(doc, noCourses),
      ),
    ).toEqual({ learned: false, exact: null, options: [] });

    const noBook = outlineOf([courseOf("nobook", [lesson("D10", "2026-12-22")], SECTIONS, null)]);
    expect(
      await sectionLessons(
        { id: "c1", material: "m1", section: "s5", today: "2026-12-22" },
        depsOf(doc, noBook),
      ),
    ).toEqual({ learned: false, exact: null, options: [] });
  });

  it("一科两门课都共用这本书时，按日期给出课次并标清课程", async () => {
    const doc = docOf(MATERIAL);
    const sections = [
      { label: "§5.5", title: "算法正确性", from: 50, to: 59, lessons: ["A1", "B1"] },
    ];
    const outline = outlineOf([
      courseOf("first", [lesson("A1", "2026-12-30")], sections),
      courseOf("second", [lesson("B1", "2026-12-21")], sections),
    ]);
    const result = await sectionLessons(
      { id: "c1", material: "m1", section: "s5", today: "2026-12-22" },
      depsOf(doc, outline),
    );
    expect(result.exact).toBeNull();
    expect(result.options).toEqual([
      {
        course: "second",
        courseTitle: "second 课",
        lesson: "B1",
        topic: "B1 主题",
        date: "2026-12-21",
      },
      {
        course: "first",
        courseTitle: "first 课",
        lesson: "A1",
        topic: "A1 主题",
        date: "2026-12-30",
      },
    ]);
  });
  it("包含这一小节的课次都学完了：learned 为 true，不给 exact 和 options", async () => {
    const doc = docOf(MATERIAL);
    const outline = outlineOf([
      courseOf(
        "orbits",
        [
          lesson("D9", "2026-12-19", true),
          lesson("D10", "2026-12-22", true),
          lesson("D11", "2026-12-25"),
        ],
        [
          { label: "§5.5", title: "算法正确性", from: 50, to: 59, lessons: ["D9", "D10"] },
          { label: "§5.6", title: "终止性", from: 60, to: 69, lessons: ["D11"] },
        ],
      ),
    ]);
    const learned = await sectionLessons(
      { id: "c1", material: "m1", section: "s5", today: "2026-12-22" },
      depsOf(doc, outline),
    );
    expect(learned).toEqual({ learned: true, exact: null, options: [] });

    const active = await sectionLessons(
      { id: "c1", material: "m1", section: "s6", today: "2026-12-22" },
      depsOf(doc, outline),
    );
    expect(active.learned).toBe(false);
  });

  it("换一种课次编号也认得", async () => {
    const doc = docOf(MATERIAL);
    const outline = outlineOf([
      courseOf("alg", [lesson("第 3 讲", "2026-12-22")], [
        { label: "§5.5", title: "算法正确性", from: 50, to: 59, lessons: ["第 3 讲"] },
      ]),
    ]);
    const result = await sectionLessons(
      { id: "c1", material: "m1", section: "s5", today: "2026-12-22" },
      depsOf(doc, outline),
    );
    expect(result.exact).toEqual({ course: "alg", lesson: "第 3 讲" });
  });
});
