import { describe, expect, it } from "vitest";
import type { SubjectOutlineSkip } from "@shared/subject-outline.js";
import type { CourseOutline, OutlineChapter, OutlineSection } from "./outline-view.js";
import { chapterSkip } from "./chapter-skip.js";

function section(label: string): OutlineSection {
  return { label, title: "", from: 0, to: 0, lessons: [], afterReads: [], concepts: [] };
}

function chapter(
  label: string,
  state: OutlineChapter["state"],
  sections: string[] = [],
): OutlineChapter {
  return {
    label,
    title: "",
    from: 0,
    to: 0,
    sections: sections.map(section),
    state,
    status: "",
    donePages: 0,
  };
}

function course(skips: SubjectOutlineSkip[]): CourseOutline {
  return {
    slug: "discrete-math-epp",
    title: "离散数学",
    book: "epp",
    bookTitle: "离散数学",
    short: "Epp",
    summary: "",
    next: null,
    chapters: [],
    skips,
  };
}

function skip(overrides: Partial<SubjectOutlineSkip> = {}): SubjectOutlineSkip {
  return { title: "", chapters: [], sections: [], reason: "", ...overrides };
}

describe("chapterSkip：空章显示「不学」还是「未排课」", () => {
  it("有课次的章不看 skips", () => {
    const mark = chapterSkip(
      course([skip({ chapters: [12], reason: "先不学" })]),
      chapter("Ch12", "planned"),
    );
    expect(mark).toBeNull();
  });

  it("章号命中 skips 且有原因：不学：原因", () => {
    const mark = chapterSkip(
      course([skip({ title: "Ch12", chapters: [12], reason: "先不学" })]),
      chapter("Ch12", "none"),
    );
    expect(mark).toEqual({ kind: "skip", text: "不学：先不学" });
  });

  it("章号命中 skips 但没写原因：就写「不学」", () => {
    const mark = chapterSkip(
      course([skip({ title: "Ch12", chapters: [12], reason: "" })]),
      chapter("Ch12", "none"),
    );
    expect(mark).toEqual({ kind: "skip", text: "不学" });
  });

  it("章里每一节都在 skips.sections 里才不学", () => {
    const mark = chapterSkip(
      course([skip({ sections: ["9.8", "9.9"], reason: "先不学" })]),
      chapter("第 9 章", "none", ["§9.8", "§9.9"]),
    );
    expect(mark).toEqual({ kind: "skip", text: "不学：先不学" });
  });

  it("章里有节不在 skips.sections 里：算未排课", () => {
    const mark = chapterSkip(
      course([skip({ sections: ["9.8", "9.9"], reason: "先不学" })]),
      chapter("Ch9", "none", ["§9.7", "§9.8", "§9.9"]),
    );
    expect(mark).toEqual({ kind: "unplanned", text: "未排课" });
  });

  it("skips 为空：未排课", () => {
    expect(chapterSkip(course([]), chapter("Ch12", "none", ["§12.1"]))).toEqual({
      kind: "unplanned",
      text: "未排课",
    });
  });
});
