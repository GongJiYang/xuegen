import { describe, expect, it } from "vitest";
import { strings } from "../strings.js";
import { askStrings } from "../domain/ask-strings.js";
import { bookStrings } from "../shelf-book/strings.js";
import { readingCourse, sessionHeaderOf, sessionKind } from "./session-kind.js";

describe("sessionKind", () => {
  it("uses the book's short name as the title and its placeholder", () => {
    expect(sessionKind({ book: { short: "小王子" }, domain: null, courseTitle: null })).toEqual({
      title: "小王子",
      placeholder: bookStrings.placeholder("小王子"),
      kind: "book",
    });
  });

  it("prefers the book over a domain and a course", () => {
    const kind = sessionKind({
      book: { short: "小王子" },
      domain: { title: "离散" },
      courseTitle: "离散数学",
    });
    expect(kind.kind).toBe("book");
    expect(kind.title).toBe("小王子");
  });

  it("titles a domain session with the tab title and asks its placeholder", () => {
    expect(sessionKind({ book: null, domain: { title: "离散" }, courseTitle: "离散数学" })).toEqual({
      title: strings.domain.tabTitle("离散"),
      placeholder: askStrings.placeholder("离散"),
      kind: "domain",
    });
  });

  it("uses the course title with no placeholder for a course session", () => {
    expect(sessionKind({ book: null, domain: null, courseTitle: "离散数学" })).toEqual({
      title: "离散数学",
      placeholder: undefined,
      kind: "course",
    });
  });

  it("has no title when nothing is open", () => {
    expect(sessionKind({ book: null, domain: null, courseTitle: null })).toEqual({
      title: null,
      placeholder: undefined,
      kind: "other",
    });
  });
});

describe("readingCourse", () => {
  it("有 activeCourse 时返回它", () => {
    expect(readingCourse("today", { kind: "course", slug: "today" })).toBe("today");
  });

  it("旧课会话的 role 是课程时返回它的 slug", () => {
    expect(readingCourse(null, { kind: "course", slug: "old-course" })).toBe("old-course");
  });

  it("书或总控的 role 返回 null", () => {
    expect(readingCourse(null, { kind: "book", slug: "epp" })).toBeNull();
    expect(readingCourse(null, { kind: "control" })).toBeNull();
  });

  it("没有 activeCourse 也没有课程 role 时返回 null", () => {
    expect(readingCourse(null, null)).toBeNull();
    expect(readingCourse(null, undefined)).toBeNull();
    expect(readingCourse(null, { kind: "free" })).toBeNull();
  });
});

describe("sessionHeaderOf 旧上课对话标题", () => {
  const row = { file: "calc1", time: "09:00", kind: "course" as const, slug: "calc", tag: "离散", title: "D5 集合", question: null, count: 1, current: false };
  const groups = [{ date: "2026-12-10", label: "12-10", rows: [row] }];
  const subject = { id: "math", title: "离散数学", pages: 0, terms: 0, hasSummary: false, latest: null, courses: ["calc"] };
  const base = {
    messages: [], preface: null, sessionFile: "calc1", role: { kind: "course" as const, slug: "calc" }, activeCourse: null,
    groups, tabs: null, courseTitles: { calc: "离散数学" }, subjects: [subject], courseToday: null, courseLessonSessions: undefined,
  };
  it("连着科目时和侧栏对话同一个写法，科目改名后跟着变", () => {
    expect(sessionHeaderOf(base).oldCourseTitle).toBe("离散数学 D5 · 集合");
    const renamed = { ...base, subjects: [{ ...subject, title: "高等数学" }] };
    expect(sessionHeaderOf(renamed).oldCourseTitle).toBe("高等数学 D5 · 集合");
  });
  it("没连科目的照旧写课程行标题", () => {
    expect(sessionHeaderOf({ ...base, subjects: [] }).oldCourseTitle).toBe("D5 集合");
  });
});


describe("sessionHeaderOf 课程连科目时标题栏不依赖 activeCourse（#498）", () => {
  const recognized = { file: "calc1", time: "09:00", kind: "course" as const, slug: "calc", tag: "离散", title: "D5 集合", question: null, count: 1, current: false };
  const unknownLesson = { ...recognized, file: "calc2", title: "开今天的课" };
  const groups = [{ date: "2026-12-10", label: "12-10", rows: [recognized, unknownLesson] }];
  const subject = { id: "math", title: "离散数学", pages: 0, terms: 0, hasSummary: false, latest: null, courses: ["calc"] };
  const input = (sessionFile: string, activeCourse: string | null, subjects = [subject]) => ({
    messages: [], preface: null, sessionFile, role: { kind: "course" as const, slug: "calc" }, activeCourse,
    groups, tabs: null, courseTitles: { calc: "离散数学" }, subjects, courseToday: null, courseLessonSessions: undefined,
  });
  it("有 activeCourse 和没有，认得课次都用科目名 + 课次 + 主题", () => {
    expect(sessionHeaderOf(input("calc1", "calc")).oldCourseTitle).toBe("离散数学 D5 · 集合");
    expect(sessionHeaderOf(input("calc1", null)).oldCourseTitle).toBe("离散数学 D5 · 集合");
  });
  it("有 activeCourse 和没有，没认出课次就只写科目名", () => {
    expect(sessionHeaderOf(input("calc2", "calc")).oldCourseTitle).toBe("离散数学");
    expect(sessionHeaderOf(input("calc2", null)).oldCourseTitle).toBe("离散数学");
  });
  it("没连科目的课程照旧", () => {
    expect(sessionHeaderOf(input("calc1", "calc", [])).oldCourseTitle).toBeNull();
    expect(sessionHeaderOf(input("calc1", null, [])).oldCourseTitle).toBe("D5 集合");
  });
});
