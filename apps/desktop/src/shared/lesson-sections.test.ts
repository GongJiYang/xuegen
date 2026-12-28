import { describe, expect, it } from "vitest";
import type { SubjectOutlineCourse } from "./subject-outline.js";
import type { ShelfOverview, ShelfOverviewSection } from "./shelf-overview.js";
import { lessonSections, overlappingSources, sectionsForLesson } from "./lesson-sections.js";

function overview(sources: ShelfOverviewSection[], toc: ShelfOverview["toc"]): ShelfOverview {
  return {
    slug: "book",
    title: "Book",
    short: "Book",
    slot: "planned",
    status: "reading",
    today: "2026-12-22",
    axis: { from: 1, to: 99 },
    chapters: [],
    nowPage: null,
    target: null,
    targetPage: null,
    coreRead: [],
    sections: sources,
    toc,
  };
}

function source(
  index: number,
  from: number,
  to: number,
  lessonIds: string[],
): ShelfOverviewSection {
  return {
    index,
    title: `Source ${index}`,
    from,
    to,
    lessons: lessonIds.map((id) => ({
      course: "orbits",
      id,
      date: "2026-12-20",
      plannedDate: "2026-12-20",
      done: false,
      skim: false,
    })),
    afterReads: [],
    blocks: { total: 0, read: 0, first: null, last: null, today: null },
  };
}

function course(overrides: Partial<SubjectOutlineCourse> = {}): SubjectOutlineCourse {
  return {
    slug: "orbits",
    title: "Orbits",
    book: "book",
    lessons: [
      { id: "D1", date: "2026-12-20", plannedDate: "2026-12-20", done: false, content: "一" },
      { id: "D2", date: "2026-12-21", plannedDate: "2026-12-21", done: false, content: "二" },
      { id: "L03", date: "2026-12-22", plannedDate: "2026-12-22", done: false, content: "三" },
      { id: "第 3 讲", date: "2026-12-23", plannedDate: "2026-12-23", done: false, content: "四" },
    ],
    overview: overview(
      [
        source(1, 10, 14, ["D1"]),
        source(2, 15, 20, ["D2"]),
        source(3, 21, 25, ["L03", "第 3 讲"]),
      ],
      [
        {
          label: "Ch1",
          title: "One",
          from: 1,
          to: 40,
          sections: [
            { label: "§1.1", title: "First", from: 10, to: 14 },
            { label: "§1.2", title: "Second", from: 15, to: 20 },
            { label: "§1.3", title: "Third", from: 21, to: 25 },
            { label: "§1.4", title: "Fourth", from: 26, to: 40 },
          ],
        },
      ],
    ),
    skips: [],
    ...overrides,
  };
}

describe("sectionsForLesson", () => {
  it("returns every overlapping toc section in book order", () => {
    const wide = course({
      overview: overview(
        [source(1, 9, 16, ["D1"])],
        [
          {
            label: "Ch1",
            title: "One",
            from: 1,
            to: 40,
            sections: [
              { label: "§1.1", title: "First", from: 10, to: 14 },
              { label: "§1.2", title: "Second", from: 15, to: 20 },
              { label: "§1.3", title: "Third", from: 21, to: 25 },
            ],
          },
        ],
      ),
    });
    expect(sectionsForLesson(wide, "D1")).toEqual([
      { label: "§1.1", title: "First" },
      { label: "§1.2", title: "Second" },
    ]);
  });

  it("returns a section for a lesson covering half of it and for two lessons sharing it", () => {
    const shared = course({
      overview: overview(
        [source(1, 10, 12, ["D1"]), source(2, 13, 14, ["D2"])],
        [
          {
            label: "Ch1",
            title: "One",
            from: 1,
            to: 40,
            sections: [{ label: "§1.1", title: "First", from: 10, to: 14 }],
          },
        ],
      ),
    });
    expect(sectionsForLesson(shared, "D1")).toEqual([{ label: "§1.1", title: "First" }]);
    expect(sectionsForLesson(shared, "D2")).toEqual([{ label: "§1.1", title: "First" }]);
  });

  it("accepts L03 and 第 3 讲 as lesson ids", () => {
    expect(lessonSections(course(), "L03")).toEqual([{ label: "§1.3", title: "Third" }]);
    expect(sectionsForLesson(course(), "第 3 讲")).toEqual([{ label: "§1.3", title: "Third" }]);
  });

  it("returns an empty array without a book, without a toc, or when the lesson is missing", () => {
    const noBook = course({ book: null });
    const noToc = course({ overview: overview([source(1, 10, 14, ["D1"])], []) });
    const noOverview = course({ overview: null });
    const unknown = course();
    expect(sectionsForLesson(noBook, "D1")).toEqual([]);
    expect(sectionsForLesson(noOverview, "D1")).toEqual([]);
    expect(sectionsForLesson(noToc, "D1")).toEqual([]);
    expect(sectionsForLesson(unknown, "D9")).toEqual([]);
  });

  it("shares page overlap filtering", () => {
    expect(overlappingSources([{ from: 1, to: 5 }, { from: 6, to: 10 }], { from: 5, to: 6 })).toEqual([
      { from: 1, to: 5 },
      { from: 6, to: 10 },
    ]);
  });
});
