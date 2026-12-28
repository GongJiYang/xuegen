import { describe, expect, it } from "vitest";
import type { CourseToday, CourseTodayLesson } from "@shared/course-today.js";
import { currentLessonOf, learningRefOf } from "./current-lesson.js";

function lesson(id: string, date: string, over: Partial<CourseTodayLesson> = {}): CourseTodayLesson {
  return {
    id,
    date,
    plannedDate: date,
    kind: "new",
    content: `主题 ${id}`,
    material: "书",
    doneWhen: "能讲",
    done: false,
    ...over,
  };
}

function course(over: Partial<CourseToday> = {}): CourseToday {
  return {
    slug: "math",
    title: "离散数学",
    hasSchedule: true,
    archived: false,
    todayLesson: null,
    nextLesson: null,
    defaultLesson: null,
    upcoming: null,
    plannedToday: [],
    overdue: [],
    ...over,
  };
}

describe("currentLessonOf", () => {
  it("learning 是这门课且没学完，优先于今天开过和排期", () => {
    const current = currentLessonOf({
      slug: "math",
      learning: { course: "math", lesson: "D9" },
      opened: "D10",
      course: course({ defaultLesson: lesson("D8", "2026-12-20") }),
      doneOf: () => false,
    });
    expect(current).toEqual({ id: "D9", kind: "learning" });
  });

  it("learning 是别的课不算；opened 没学完排第二；都没有回排期默认那节", () => {
    expect(
      currentLessonOf({
        slug: "math",
        learning: { course: "other", lesson: "D9" },
        opened: "D10",
        course: course({ defaultLesson: lesson("D8", "2026-12-20") }),
        doneOf: () => false,
      }),
    ).toEqual({ id: "D10", kind: "opened" });
    expect(
      currentLessonOf({
        slug: "math",
        learning: null,
        opened: null,
        course: course({ defaultLesson: lesson("D8", "2026-12-20") }),
        doneOf: () => false,
      }),
    ).toEqual({ id: "D8", kind: "planned" });
  });

  it("学完的 learning 和 opened 都跳过，只剩排期", () => {
    const done = new Set(["D9", "D10"]);
    expect(
      currentLessonOf({
        slug: "math",
        learning: { course: "math", lesson: "D9" },
        opened: "D10",
        course: course({ defaultLesson: lesson("D8", "2026-12-20") }),
        doneOf: (id) => done.has(id),
      }),
    ).toEqual({ id: "D8", kind: "planned" });
  });

  it("停用的课、没有排期的课都返回 null；没有排期数据时的 opened 仍算", () => {
    expect(
      currentLessonOf({
        slug: "math",
        learning: { course: "math", lesson: "D9" },
        opened: "D9",
        course: course({ archived: true, defaultLesson: lesson("D8", "2026-12-20") }),
        doneOf: () => false,
      }),
    ).toBeNull();
    expect(
      currentLessonOf({
        slug: "math",
        learning: { course: "math", lesson: "D9" },
        opened: "D9",
        course: course({ hasSchedule: false, defaultLesson: lesson("D8", "2026-12-20") }),
        doneOf: () => false,
      }),
    ).toBeNull();
    expect(
      currentLessonOf({
        slug: "math",
        learning: null,
        opened: "D10",
        course: undefined,
        doneOf: () => null,
      }),
    ).toEqual({ id: "D10", kind: "opened" });
  });

  it("没有可用的那节时返回 null", () => {
    expect(
      currentLessonOf({
        slug: "math",
        learning: null,
        opened: null,
        course: course(),
        doneOf: () => false,
      }),
    ).toBeNull();
  });
});

describe("learningRefOf", () => {
  it("优先用 lessons 里的那条，没有就按键拆开", () => {
    expect(
      learningRefOf("orbits/D9", {
        "orbits/D9": {
          course: "orbits",
          lesson: "D9",
          topic: "主题",
          sections: [],
          missing: [],
          at: "2026-12-22T09:00:00.000Z",
        },
      }),
    ).toEqual({ course: "orbits", lesson: "D9" });
    expect(learningRefOf("orbits/L03", null)).toEqual({ course: "orbits", lesson: "L03" });
    expect(learningRefOf(undefined, null)).toBeNull();
    expect(learningRefOf("bad", null)).toBeNull();
  });
});
