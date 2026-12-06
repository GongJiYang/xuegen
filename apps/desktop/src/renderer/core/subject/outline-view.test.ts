import { describe, expect, it } from "vitest";
import type {
  SubjectOutline,
  SubjectOutlineConcept,
  SubjectOutlineCourse,
} from "@shared/subject-outline.js";
import type { ShelfOverview, ShelfOverviewSection } from "@shared/shelf-overview.js";
import { aheadLesson, subjectOutlineView, type CourseOutline, type LessonMark } from "./outline-view.js";

const TODAY = "2026-11-17";

function section(
  index: number,
  title: string,
  from: number,
  to: number,
  lessons: { id: string; date: string; done: boolean }[],
  afterReads: ShelfOverviewSection["afterReads"] = [],
): ShelfOverviewSection {
  return {
    index,
    title,
    from,
    to,
    lessons: lessons.map((lesson) => ({
      course: "discrete-math-epp",
      id: lesson.id,
      date: lesson.date,
      plannedDate: lesson.date,
      done: lesson.done,
      skim: false,
    })),
    afterReads,
    blocks: { total: 0, read: 0, first: null, last: null, today: null },
  };
}

function eppOverview(overrides: Partial<ShelfOverview> = {}): ShelfOverview {
  return {
    slug: "epp",
    title: "离散数学（Epp, 5th ed）",
    short: "Epp",
    slot: "planned",
    status: "reading",
    today: TODAY,
    axis: { from: 108, to: 159 },
    chapters: [{ label: "Ch3", page: 108 }],
    nowPage: 131,
    target: null,
    targetPage: null,
    coreRead: [],
    sections: [
      section(1, "Ch3 §3.1–3.2", 108, 130, [{ id: "D4", date: "2026-11-14", done: true }], [
        {
          index: 1,
          label: "课后读：量词的例子",
          pages: "109–126",
          ranges: [{ from: 109, to: 126 }],
          course: "discrete-math-epp",
          date: "2026-11-14",
          done: false,
          readOn: null,
        },
      ]),
      section(2, "Ch3 §3.3–3.4", 131, 159, [{ id: "D5", date: "2026-11-18", done: false }]),
    ],
    skips: [{ title: "Ch11 §11.1–11.2", from: 760, to: 790, dest: "C6 概率论" }],
    toc: [
      {
        label: "Ch3",
        title: "量化命题逻辑",
        from: 108,
        to: 159,
        sections: [
          { label: "§3.1", title: "谓词与量词", from: 108, to: 121 },
          { label: "§3.2", title: "量化命题的否定", from: 122, to: 130 },
          { label: "§3.3", title: "多重量词", from: 131, to: 145 },
          { label: "§3.4", title: "量词推理", from: 146, to: 159 },
        ],
      },
    ],
    ...overrides,
  };
}

function concept(
  path: string,
  title: string,
  refs: SubjectOutlineConcept["refs"],
): SubjectOutlineConcept {
  return { path, title, refs, sources: [], noPages: refs.length === 0 };
}

function eppCourse(overrides: Partial<SubjectOutlineCourse> = {}): SubjectOutlineCourse {
  return {
    slug: "discrete-math-epp",
    title: "离散数学（Epp, 5th ed）",
    book: "epp",
    lessons: [
      { id: "D4", date: "2026-11-14", plannedDate: "2026-11-14", done: true, content: "谓词" },
      {
        id: "D5",
        date: "2026-11-18",
        plannedDate: "2026-11-18",
        done: false,
        partial: true,
        content: "多重量词",
      },
      { id: "D6", date: "2026-11-20", plannedDate: "2026-11-20", done: false, content: "量词推理" },
    ],
    overview: eppOverview(),
    ...overrides,
  };
}

function outline(course: SubjectOutlineCourse, concepts: SubjectOutlineConcept[] = []): SubjectOutline {
  return {
    subject: { id: "discrete-math", title: "离散数学" },
    courses: [course],
    concepts,
  };
}

describe("subjectOutlineView：有目录", () => {
  const view = subjectOutlineView(
    outline(eppCourse(), [
      concept("concepts/010-negation.md", "多重量词的否定", [
        { book: "epp", from: 131, to: 139 },
        { book: "epp", from: 137, to: 138 },
      ]),
      concept("concepts/020-order.md", "量词顺序", [{ book: "epp", from: 137, to: 138 }]),
      concept("concepts/030-empty.md", "空来源", []),
      concept("concepts/040-quant.md", "量词引入", [{ book: "epp", from: 110, to: 115 }]),
    ]),
    TODAY,
  );

  it("按目录把章拆成四节，章标题与页码范围取目录", () => {
    expect(view.title).toBe("离散数学");
    const course = view.courses[0]!;
    expect(course.chapters).toHaveLength(1);
    const chapter = course.chapters[0]!;
    expect(chapter).toMatchObject({ label: "Ch3", title: "量化命题逻辑", from: 108, to: 159 });
    expect(chapter.sections.map((item) => item.label)).toEqual(["§3.1", "§3.2", "§3.3", "§3.4"]);
  });

  it("课次按分段页码落在所有重叠的节上，§3.1 §3.2 都挂 D4", () => {
    const sections = view.courses[0]!.chapters[0]!.sections;
    expect(sections[0]!.lessons).toEqual([
      { id: "D4", date: "2026-11-14", dateLabel: "11-14", state: "done" },
    ]);
    expect(sections[1]!.lessons).toEqual([
      { id: "D4", date: "2026-11-14", dateLabel: "11-14", state: "done" },
    ]);
    expect(sections[2]!.lessons).toEqual([
      { id: "D5", date: "2026-11-18", dateLabel: "11-18", state: "partial" },
    ]);
    expect(sections[3]!.lessons).toEqual([
      { id: "D5", date: "2026-11-18", dateLabel: "11-18", state: "partial" },
    ]);
  });

  it("§3.3 挂两个知识点，重叠的页码合并、只写一个前缀", () => {
    const concepts = view.courses[0]!.chapters[0]!.sections[2]!.concepts;
    expect(concepts).toHaveLength(2);
    expect(concepts).toEqual(
      expect.arrayContaining([
        { title: "多重量词的否定", path: "concepts/010-negation.md", pages: "pp.131–139" },
        { title: "量词顺序", path: "concepts/020-order.md", pages: "pp.137–138" },
      ]),
    );
  });

  it("§3.1 的知识点按各自 refs 写页码", () => {
    const concepts = view.courses[0]!.chapters[0]!.sections[0]!.concepts;
    expect(concepts).toEqual([
      { title: "量词引入", path: "concepts/040-quant.md", pages: "pp.110–115" },
    ]);
  });

  it("课后读按第一段页码挂在 §3.1", () => {
    const afterReads = view.courses[0]!.chapters[0]!.sections[0]!.afterReads;
    expect(afterReads).toEqual([
      {
        index: 1,
        book: "Epp",
        label: "课后读：量词的例子",
        pages: "109–126",
        date: "2026-11-14",
        done: false,
      },
    ]);
  });

  it("Ch3 讲过一半：state partial、status ◐ 讲到 §3.3、donePages 只算讲完的节", () => {
    const chapter = view.courses[0]!.chapters[0]!;
    expect(chapter.state).toBe("partial");
    expect(chapter.status).toBe("◐ 讲到 §3.3");
    expect(chapter.donePages).toBe(23);
  });

  it("summary / next 与整本书的课后读计数", () => {
    const course = view.courses[0]!;
    expect(course.summary).toBe("讲过 1 次 · 还剩 2 次（排到 11-20） · 课后读没读 1 条");
    expect(course.next).toEqual({
      id: "D5",
      date: "2026-11-18",
      dateLabel: "11-18",
      state: "partial",
    });
    expect(course.skips).toEqual([{ title: "Ch11 §11.1–11.2", dest: "C6 概率论" }]);
    expect(course.book).toBe("epp");
    expect(course.short).toBe("Epp");
  });

  it("知识点页签：讲完的课次写日期，只有讲了一半的课次写「讲了一半」；没课次算课外", () => {
    const rows = view.concepts;
    expect(rows).toHaveLength(4);
    const done = rows.find((row) => row.path === "concepts/040-quant.md")!;
    expect(done).toMatchObject({
      title: "量词引入",
      cites: "Epp pp.110–115",
      lesson: "D4 · 11-14",
      noPages: false,
    });
    const half = rows.find((row) => row.path === "concepts/010-negation.md")!;
    expect(half).toMatchObject({
      title: "多重量词的否定",
      cites: "Epp pp.131–139",
      lesson: "D5 · 讲了一半",
      noPages: false,
    });
    const empty = rows.find((row) => row.path === "concepts/030-empty.md")!;
    expect(empty).toMatchObject({ lesson: "课外", noPages: true });
    expect(rows[0]!.path).toBe("concepts/010-negation.md");
    expect(rows[rows.length - 1]!.path).toBe("concepts/030-empty.md");
  });
});

describe("subjectOutlineView：只有讲了一半的课次", () => {
  it("章按 partial 算，不退回 planned", () => {
    const overview = eppOverview({
      sections: [
        section(1, "Ch3 §3.3–3.4", 131, 159, [{ id: "D5", date: "2026-11-18", done: false }]),
      ],
    });
    const course = eppCourse({
      overview,
      lessons: [
        {
          id: "D5",
          date: "2026-11-18",
          plannedDate: "2026-11-18",
          done: false,
          partial: true,
          content: "多重量词",
        },
      ],
    });
    const chapter = subjectOutlineView(outline(course), TODAY).courses[0]!.chapters[0]!;
    expect(chapter.state).toBe("partial");
    expect(chapter.status).toBe("◐ 讲到 §3.3");
    expect(chapter.donePages).toBe(0);
  });
});

describe("subjectOutlineView：没有目录", () => {
  it("用 ## 分段 当节，按 Ch 前缀分章", () => {
    const overview = eppOverview({
      toc: [],
      sections: [
        section(1, "Ch3 §3.1–3.2", 108, 130, [{ id: "D4", date: "2026-11-14", done: true }]),
        section(2, "Ch3 §3.3–3.4", 131, 159, [{ id: "D5", date: "2026-11-18", done: false }]),
        section(3, "Ch4 §4.1", 160, 170, [{ id: "D6", date: "2026-11-20", done: false }]),
      ],
    });
    const view = subjectOutlineView(outline(eppCourse({ overview })), TODAY);
    const chapters = view.courses[0]!.chapters;
    expect(chapters.map((chapter) => chapter.label)).toEqual(["Ch3", "Ch4"]);
    expect(chapters[0]!.title).toBe("");
    expect(chapters[0]!.from).toBe(108);
    expect(chapters[0]!.to).toBe(159);
    expect(chapters[0]!.sections.map((item) => item.title)).toEqual([
      "Ch3 §3.1–3.2",
      "Ch3 §3.3–3.4",
    ]);
    expect(chapters[1]!.sections).toHaveLength(1);
  });

  it("跨章的知识点不挂到节上，但仍出现在知识点页签", () => {
    const overview = eppOverview({
      toc: [],
      sections: [
        section(1, "Ch3 §3.1–3.2", 108, 130, [{ id: "D4", date: "2026-11-14", done: true }]),
        section(2, "Ch3 §3.3–3.4", 131, 159, [{ id: "D5", date: "2026-11-18", done: false }]),
        section(3, "Ch4 §4.1", 160, 170, [{ id: "D6", date: "2026-11-20", done: false }]),
      ],
    });
    const crossing = concept("concepts/cross.md", "前三章合集", [
      { book: "epp", from: 108, to: 170 },
    ]);
    const view = subjectOutlineView(outline(eppCourse({ overview }), [crossing]), TODAY);
    const attached = view.courses[0]!.chapters.flatMap((chapter) =>
      chapter.sections.flatMap((item) => item.concepts),
    );
    expect(attached).toEqual([]);
    expect(view.concepts.some((row) => row.path === "concepts/cross.md")).toBe(true);
  });
});

describe("subjectOutlineView：没有书", () => {
  it("每个课次成一章，short 为 null", () => {
    const course = eppCourse({
      book: null,
      overview: null,
      lessons: [
        { id: "D1", date: "2026-11-16", plannedDate: "2026-11-16", done: true, content: "谓词" },
        { id: "D2", date: "2026-11-18", plannedDate: "2026-11-18", done: false, content: "量词" },
      ],
    });
    const view = subjectOutlineView(outline(course), TODAY);
    const result = view.courses[0]!;
    expect(result.short).toBeNull();
    expect(result.skips).toEqual([]);
    expect(result.chapters.map((chapter) => [chapter.label, chapter.title])).toEqual([
      ["D1", "谓词"],
      ["D2", "量词"],
    ]);
    expect(result.chapters[1]!.sections[0]!.lessons).toEqual([
      { id: "D2", date: "2026-11-18", dateLabel: "11-18", state: "planned" },
    ]);
    expect(result.summary).toBe("讲过 1 次 · 还剩 1 次（排到 11-18）");
    expect(result.next?.id).toBe("D2");
  });
});

describe("aheadLesson：科目页「多学这节 →」", () => {
  function withNext(next: LessonMark | null): CourseOutline {
    return { ...subjectOutlineView(outline(eppCourse()), TODAY).courses[0]!, next };
  }

  it("下一节排在明天 → 返回课次 id", () => {
    expect(aheadLesson(withNext({ id: "D6", date: "2026-11-18", dateLabel: "11-18", state: "planned" }), TODAY)).toBe("D6");
  });

  it("下一节就是今天 → null", () => {
    expect(aheadLesson(withNext({ id: "D6", date: TODAY, dateLabel: "11-17", state: "planned" }), TODAY)).toBeNull();
  });

  it("下一节是 partial → null", () => {
    expect(aheadLesson(withNext({ id: "D5", date: "2026-11-18", dateLabel: "11-18", state: "partial" }), TODAY)).toBeNull();
  });

  it("没有下一节 → null", () => {
    expect(aheadLesson(withNext(null), TODAY)).toBeNull();
  });
});
