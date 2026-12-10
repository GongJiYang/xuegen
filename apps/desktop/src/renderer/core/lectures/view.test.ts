import { describe, expect, it } from "vitest";
import type { CourseLectures, SubjectLectures } from "@shared/lectures.js";
import { lectureCourseSlug, lectureRows, lectureState, lessonLabel } from "./view.js";
import { lectureStrings } from "./strings.js";

function course(overrides: Partial<CourseLectures> = {}): CourseLectures {
  return {
    slug: "discrete-math-epp",
    title: "离散数学",
    raw: [],
    notes: [],
    ...overrides,
  };
}

function data(courses: CourseLectures[]): SubjectLectures {
  return { subject: "discrete-math", courses };
}

describe("lectureRows", () => {
  it("groups the same date and lessons into one row", () => {
    const rows = lectureRows(
      data([
        course({
          raw: [
            {
              path: "wiki/courses/discrete-math-epp/lectures/raw/2026-12-07-a.md",
              date: "2026-12-07",
              session: "a",
              lessons: ["D6"],
              topic: "直接证明",
            },
            {
              path: "wiki/courses/discrete-math-epp/lectures/raw/2026-12-07-b.md",
              date: "2026-12-07",
              session: "b",
              lessons: ["D6"],
              topic: null,
            },
          ],
        }),
      ]),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.lessons).toBe("D6");
    expect(rows[0]?.topic).toBe("直接证明");
    expect(rows[0]?.raws.map((raw) => raw.path)).toEqual([
      "wiki/courses/discrete-math-epp/lectures/raw/2026-12-07-a.md",
      "wiki/courses/discrete-math-epp/lectures/raw/2026-12-07-b.md",
    ]);
    expect(rows[0]?.raws[0]?.label).toBe("2026-12-07 上课原文");
  });

  it("labels a multi-lesson raw as a range and says so when no lesson is recorded", () => {
    expect(lessonLabel({ path: "x", date: "2026-12-07", session: null, lessons: ["D5", "D6"], topic: null })).toBe(
      "D5–D6",
    );
    expect(lessonLabel({ path: "x", date: "2026-12-07", session: null, lessons: [], topic: null })).toBe(
      lectureStrings.noLesson,
    );
  });

  it("attaches a note by the raw file name in its sources", () => {
    const rows = lectureRows(
      data([
        course({
          raw: [
            {
              path: "wiki/courses/discrete-math-epp/lectures/raw/2026-12-07-a.md",
              date: "2026-12-07",
              session: "a",
              lessons: ["D6"],
              topic: "直接证明",
            },
          ],
          notes: [
            {
              path: "wiki/courses/discrete-math-epp/lectures/2026-12-07-d6.md",
              title: "D6 · 直接证明",
              date: "2026-12-07",
              sources: ["2026-12-07-a.md"],
            },
          ],
        }),
      ]),
    );
    expect(rows[0]?.notes.map((note) => note.title)).toEqual(["D6 · 直接证明"]);
    expect(lectureState(rows[0]!)).toBe("done");
  });

  it("puts a note with no matching raw into the 其他讲义 row", () => {
    const rows = lectureRows(
      data([
        course({
          raw: [],
          notes: [
            {
              path: "wiki/courses/discrete-math-epp/lectures/2026-12-07-x.md",
              title: "合集",
              date: "2026-12-07",
              sources: ["gone.md"],
            },
          ],
        }),
      ]),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.lessons).toBe("其他讲义");
    expect(rows[0]?.raws).toEqual([]);
    expect(rows[0]?.notes.map((note) => note.title)).toEqual(["合集"]);
  });

  it("sorts lessons newest first across courses", () => {
    const rows = lectureRows(
      data([
        course({
          slug: "a",
          raw: [
            { path: "wiki/courses/a/lectures/raw/2026-12-01-a.md", date: "2026-12-01", session: "a", lessons: ["D1"], topic: null },
          ],
        }),
        course({
          slug: "b",
          raw: [
            { path: "wiki/courses/b/lectures/raw/2026-12-08-b.md", date: "2026-12-08", session: "b", lessons: ["D2"], topic: null },
          ],
        }),
      ]),
    );
    expect(rows.map((row) => row.date)).toEqual(["2026-12-08", "2026-12-01"]);
  });

  it("is empty when the course has neither raw nor notes", () => {
    expect(lectureRows(data([course()]))).toEqual([]);
  });

  it("reads the course slug out of a lecture path", () => {
    expect(lectureCourseSlug("wiki/courses/discrete-math-epp/lectures/raw/2026-12-07-a.md")).toBe(
      "discrete-math-epp",
    );
    expect(lectureCourseSlug("notes.md")).toBeNull();
  });
});
