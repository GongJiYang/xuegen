import { describe, expect, it } from "vitest";
import type { CourseToday, CourseTodayLesson } from "@shared/course-today.js";
import { studyRouteOf } from "./study-route.js";

const TODAY = "2026-12-29";

function lesson(id: string, over: Partial<CourseTodayLesson> = {}): CourseTodayLesson {
  return {
    id,
    date: TODAY,
    plannedDate: TODAY,
    kind: "new",
    content: `主题 ${id}`,
    material: "书",
    doneWhen: "能讲",
    done: false,
    ...over,
  };
}

function course(slug: string, over: Partial<CourseToday> = {}): CourseToday {
  return {
    slug,
    title: slug,
    hasSchedule: true,
    archived: false,
    todayLesson: null,
    nextLesson: null,
    defaultLesson: lesson("D9"),
    upcoming: null,
    plannedToday: [],
    overdue: [],
    ...over,
  };
}

function domainsFor(courses: string[]) {
  return { domains: [{ id: "discrete-math", title: "离散数学", courses }] };
}

function input(over: Partial<Parameters<typeof studyRouteOf>[0]> = {}) {
  return {
    slug: "math",
    courseName: "离散数学",
    domains: domainsFor(["math"]),
    courseToday: { math: course("math") },
    today: TODAY,
    ...over,
  };
}

describe("studyRouteOf", () => {
  it("有科目、没停用、有排期的课去画布，带上点名的课次", () => {
    expect(studyRouteOf(input({ lesson: "D8" }))).toEqual({
      kind: "canvas",
      subjectId: "discrete-math",
      lessonId: "D8",
      studying: false,
    });
  });

  it("没给课次时用 currentLessonOf 算，算不出走旧上课", () => {
    expect(studyRouteOf(input())).toEqual({
      kind: "canvas",
      subjectId: "discrete-math",
      lessonId: "D9",
      studying: false,
    });
    expect(
      studyRouteOf(input({ courseToday: { math: course("math", { defaultLesson: null }) } })),
    ).toEqual({ kind: "old", lessonId: null });
  });

  it("没有对应的科目就走旧上课", () => {
    expect(studyRouteOf(input({ lesson: "D9", domains: null }))).toEqual({
      kind: "old",
      lessonId: "D9",
    });
    expect(
      studyRouteOf(input({ lesson: "D9", domains: { domains: [{ id: "other", title: "别的科" }] } })),
    ).toEqual({ kind: "old", lessonId: "D9" });
  });

  it("停用、没有排期、学完的课次都走旧上课", () => {
    expect(
      studyRouteOf(input({ lesson: "D9", courseToday: { math: course("math", { archived: true }) } })),
    ).toEqual({ kind: "old", lessonId: "D9" });
    expect(
      studyRouteOf(
        input({ lesson: "D9", courseToday: { math: course("math", { hasSchedule: false }) } }),
      ),
    ).toEqual({ kind: "old", lessonId: "D9" });
    expect(
      studyRouteOf(
        input({
          lesson: "D9",
          courseToday: { math: course("math", { doneLessons: ["D9"] }) },
        }),
      ),
    ).toEqual({ kind: "old", lessonId: "D9" });
  });

  it("今天已经在旧的上课里开过、还没学完的课次走旧上课；画布也在学同一节时去画布", () => {
    const opened = {
      math: { day: TODAY, lessons: { D8: "/sessions/d8.jsonl" } },
    };
    expect(studyRouteOf(input({ lesson: "D8", courseLessonSessions: opened }))).toEqual({
      kind: "old",
      lessonId: "D8",
    });
    expect(
      studyRouteOf(
        input({
          lesson: "D8",
          courseLessonSessions: opened,
          canvasLearning: { course: "math", lesson: "D8", topic: "主题 D8" },
        }),
      ),
    ).toEqual({
      kind: "canvas",
      subjectId: "discrete-math",
      lessonId: "D8",
      studying: true,
    });
    expect(
      studyRouteOf(input({ lesson: "D9", courseLessonSessions: opened })).kind,
    ).toBe("canvas");
  });

  it("画布在学同一节时标 studying，学的那节学完了就回排期", () => {
    expect(
      studyRouteOf(
        input({
          lesson: "D9",
          canvasLearning: { course: "math", lesson: "D9", topic: "主题 D9" },
        }),
      ),
    ).toEqual({
      kind: "canvas",
      subjectId: "discrete-math",
      lessonId: "D9",
      studying: true,
    });
    expect(
      studyRouteOf(
        input({
          lesson: "D9",
          courseToday: { math: course("math", { doneLessons: ["D9"] }) },
          canvasLearning: { course: "math", lesson: "D9", topic: "主题 D9" },
        }),
      ),
    ).toEqual({ kind: "old", lessonId: "D9" });
  });

  it("一科两门课、L03 / 第 3 讲这类课次编号都认", () => {
    const domains = domainsFor(["math", "ctm"]);
    const courses = {
      math: course("math"),
      ctm: course("ctm", { defaultLesson: lesson("第 3 讲") }),
    };
    expect(studyRouteOf(input({ slug: "ctm", lesson: "L03", domains, courseToday: courses }))).toEqual({
      kind: "canvas",
      subjectId: "discrete-math",
      lessonId: "L03",
      studying: false,
    });
    expect(studyRouteOf(input({ slug: "ctm", domains, courseToday: courses }))).toEqual({
      kind: "canvas",
      subjectId: "discrete-math",
      lessonId: "第 3 讲",
      studying: false,
    });
  });

  it("没有列 courses 的科目按标题匹配，标题前缀也认", () => {
    const domains = { domains: [{ id: "discrete-math", title: "离散数学" }] };
    expect(studyRouteOf(input({ lesson: "D9", domains, courseName: "离散数学（Epp）" }))).toEqual({
      kind: "canvas",
      subjectId: "discrete-math",
      lessonId: "D9",
      studying: false,
    });
  });
});
