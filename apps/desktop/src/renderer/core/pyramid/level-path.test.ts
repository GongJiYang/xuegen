import { describe, expect, it } from "vitest";
import type {
  ConceptChip,
  CourseOutline,
  OutlineChapter,
  OutlineSection,
  SubjectOutlineView,
} from "../subject/outline-view.js";
import { conceptLevel } from "./level-path.js";

function chip(title: string, path: string): ConceptChip {
  return { title, path, pages: "" };
}

function sec(label: string, title: string, concepts: ConceptChip[]): OutlineSection {
  return { label, title, from: 0, to: 0, lessons: [], afterReads: [], concepts };
}

function chap(label: string, title: string, sections: OutlineSection[]): OutlineChapter {
  return { label, title, from: 0, to: 0, sections, state: "done", status: "", donePages: 0 };
}

function course(overrides: Partial<CourseOutline> = {}): CourseOutline {
  return {
    slug: "discrete-math-epp",
    title: "离散数学",
    book: "epp",
    bookTitle: "离散数学（Epp, 5th ed）",
    short: "Epp",
    summary: "",
    next: null,
    chapters: [
      chap("Ch1", "命题", [sec("§1.2", "集合", [chip("子集", "concepts/010-subset.md")])]),
      chap("Ch4", "基本证明", [
        sec("§4.6", "强归纳", [chip("强归纳法", "concepts/040-strong.md")]),
      ]),
    ],
    skips: [],
    ...overrides,
  };
}

function view(one: CourseOutline): SubjectOutlineView {
  return { title: "离散数学", courses: [one], concepts: [] };
}

describe("conceptLevel", () => {
  it("找到知识点时写科目 › 章 › 节", () => {
    expect(conceptLevel(view(course()), "离散数学", "concepts/040-strong.md")).toBe(
      "离散数学 › Ch4 基本证明 › §4.6 强归纳",
    );
  });

  it("章标题不截断", () => {
    const long = course({
      chapters: [
        chap("Ch1", "命题集合函数关系图与树的基础结构", [
          sec("§1.2", "集合", [chip("子集", "concepts/010-subset.md")]),
        ]),
      ],
    });
    expect(conceptLevel(view(long), "离散数学", "concepts/010-subset.md")).toBe(
      "离散数学 › Ch1 命题集合函数关系图与树的基础结构 › §1.2 集合",
    );
  });

  it("找不到返回 null", () => {
    expect(conceptLevel(view(course()), "离散数学", "concepts/999-none.md")).toBeNull();
  });

  it("没有有书的课返回 null", () => {
    const noBook = course({ book: null, bookTitle: null, short: null, chapters: [] });
    expect(conceptLevel(view(noBook), "离散数学", "concepts/040-strong.md")).toBeNull();
  });
});
