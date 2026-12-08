import { describe, expect, it } from "vitest";
import type {
  CourseOutline,
  LessonMark,
  OutlineChapter,
  OutlineSection,
  SubjectOutlineView,
} from "../subject/outline-view.js";
import { treeView } from "./tree-view.js";

function lesson(id: string, state: LessonMark["state"]): LessonMark {
  return { id, date: "2026-11-01", dateLabel: "11-01", state };
}

function section(
  label: string,
  title: string,
  lessons: LessonMark[],
  concepts = 0,
): OutlineSection {
  return {
    label,
    title,
    from: 0,
    to: 0,
    lessons,
    afterReads: [],
    concepts: Array.from({ length: concepts }, (_, index) => ({
      title: `${label} 概念${index + 1}`,
      path: `concepts/${label}-${index + 1}.md`,
      pages: "1–2",
    })),
  };
}

function chapter(
  label: string,
  title: string,
  state: OutlineChapter["state"],
  sections: OutlineSection[],
): OutlineChapter {
  return {
    label,
    title,
    from: 0,
    to: 0,
    sections,
    state,
    status: "",
    donePages: 0,
  };
}

const COURSE: CourseOutline = {
  slug: "discrete-math-epp",
  title: "离散数学",
  book: "epp",
  bookTitle: "Epp · Discrete Mathematics",
  short: "Epp",
  summary: "",
  next: null,
  skips: [],
  chapters: [
    chapter("Ch1", "Speaking Mathematically", "done", [
      section("§1.1", "数学语言", [lesson("D1", "done")], 3),
    ]),
    chapter("Ch2", "Logic of Compound Statements", "done", [
      section("§2.1", "复合命题", [lesson("D2", "done")]),
    ]),
    chapter("Ch3", "Logic of Quantified Statements", "partial", [
      section("§3.1–3.2", "谓词与量词", [lesson("D4", "done")]),
      section("§3.3–3.4", "多重量词", [lesson("D5", "partial")]),
    ]),
    chapter("Ch4", "数论与证明方法", "planned", [
      section("§4.1", "数论", [lesson("D6", "planned"), lesson("D7", "planned")]),
    ]),
    chapter("Ch5", "数列、归纳与递归", "planned", [section("§5.1", "数列", [lesson("D8", "planned")])]),
    chapter("Ch6", "集合", "planned", [section("§6.1", "集合", [lesson("D9", "planned")])]),
    chapter("Ch7", "函数", "planned", [section("§7.1", "函数", [lesson("D10", "planned")])]),
    chapter("Ch8", "关系", "planned", [section("§8.1", "关系", [lesson("D11", "planned")])]),
    chapter("Ch9", "图", "planned", [section("§9.1", "图", [lesson("D12", "planned")])]),
    chapter("Ch10", "树", "planned", [section("§10.1", "树", [lesson("D13", "planned")])]),
  ],
};

const OUTLINE: SubjectOutlineView = {
  title: "离散数学",
  courses: [COURSE],
  concepts: [
    { title: "概念一", path: "a.md", cites: "1", lesson: "D1", noPages: false },
    { title: "概念二", path: "b.md", cites: "2", lesson: "D2", noPages: false },
  ],
};

describe("treeView", () => {
  it("讲了一半的章展开节，节状态依次 done / partial", () => {
    const book = treeView(OUTLINE).books[0]!;
    const ch3 = book.chapters.find((item) => item.label === "Ch3")!;
    expect(ch3.mark).toBe("partial");
    expect(ch3.sections).toHaveLength(2);
    expect(ch3.sections.map((item) => item.mark)).toEqual(["done", "partial"]);
  });

  it("章的知识点总数做副标", () => {
    const book = treeView(OUTLINE).books[0]!;
    expect(book.chapters[0]!.side).toBe("3 个知识点");
  });

  it("没有知识点的章用课次区间", () => {
    const book = treeView(OUTLINE).books[0]!;
    const ch4 = book.chapters.find((item) => item.label === "Ch4")!;
    expect(ch4.side).toBe("D6–D7");
  });

  it("只出前 8 章，多出的收成一行", () => {
    const book = treeView(OUTLINE).books[0]!;
    expect(book.chapters).toHaveLength(8);
    expect(book.more).toBe("… 还有 2 章");
  });

  it("没有课的科目没有书", () => {
    const empty: SubjectOutlineView = { title: "空", courses: [], concepts: [] };
    expect(treeView(empty).books).toEqual([]);
  });

  it("统计课次与知识点", () => {
    const view = treeView(OUTLINE);
    expect(view.concepts).toBe(2);
    expect(view.lessons.total).toBe(12);
    expect(view.lessons.done).toBe(3);
  });
});
