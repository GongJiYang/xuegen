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

function mapOf(value: CourseToday): Record<string, CourseToday> {
  return { [value.slug]: value };
}

describe("currentLessonOf", () => {
  it("learning 是这门课且没学完，优先于今天开过和排期", () => {
    const current = currentLessonOf({
      slug: "math",
      learning: { course: "math", lesson: "D9", topic: "D9 主题" },
      opened: "D10",
      courseToday: mapOf(course({ defaultLesson: lesson("D8", "2026-12-20") })),
    });
    expect(current).toEqual({ id: "D9", kind: "learning" });
  });

  it("learning 是别的课不算；opened 没学完排第二；都没有回排期默认那节", () => {
    expect(
      currentLessonOf({
        slug: "math",
        learning: { course: "other", lesson: "D9", topic: "D9 主题" },
        opened: "D10",
        courseToday: mapOf(course({ defaultLesson: lesson("D8", "2026-12-20") })),
      }),
    ).toEqual({ id: "D10", kind: "opened" });
    expect(
      currentLessonOf({
        slug: "math",
        learning: null,
        opened: null,
        courseToday: mapOf(course({ defaultLesson: lesson("D8", "2026-12-20") })),
      }),
    ).toEqual({ id: "D8", kind: "planned" });
  });

  it("学完的 learning 和 opened 都跳过，只剩排期；doneLessons 学完的课次不在其他列表里也算", () => {
    expect(
      currentLessonOf({
        slug: "math",
        learning: { course: "math", lesson: "D9", topic: "D9 主题" },
        opened: "D10",
        courseToday: mapOf(
          course({
            defaultLesson: lesson("D8", "2026-12-20"),
            doneLessons: ["D9", "D10"],
          }),
        ),
      }),
    ).toEqual({ id: "D8", kind: "planned" });
  });

  it("旧数据没有 doneLessons 时照旧看 course.today 里的课次完成标记", () => {
    expect(
      currentLessonOf({
        slug: "math",
        learning: { course: "math", lesson: "D9", topic: "D9 主题" },
        opened: null,
        courseToday: mapOf(
          course({
            defaultLesson: lesson("D8", "2026-12-20"),
            plannedToday: [lesson("D9", "2026-12-23", { done: true })],
          }),
        ),
      }),
    ).toEqual({ id: "D8", kind: "planned" });
  });

  it("停用的课、没有排期的课都返回 null；没有排期数据时的 opened 仍算", () => {
    expect(
      currentLessonOf({
        slug: "math",
        learning: { course: "math", lesson: "D9", topic: "D9 主题" },
        opened: "D9",
        courseToday: mapOf(course({ archived: true, defaultLesson: lesson("D8", "2026-12-20") })),
      }),
    ).toBeNull();
    expect(
      currentLessonOf({
        slug: "math",
        learning: { course: "math", lesson: "D9", topic: "D9 主题" },
        opened: "D9",
        courseToday: mapOf(course({ hasSchedule: false, defaultLesson: lesson("D8", "2026-12-20") })),
      }),
    ).toBeNull();
    expect(
      currentLessonOf({
        slug: "math",
        learning: null,
        opened: "D10",
        courseToday: undefined,
      }),
    ).toEqual({ id: "D10", kind: "opened" });
  });

  it("没有可用的那节时返回 null", () => {
    expect(
      currentLessonOf({
        slug: "math",
        learning: null,
        opened: null,
        courseToday: mapOf(course()),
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
    ).toEqual({ course: "orbits", lesson: "D9", topic: "主题" });
    expect(learningRefOf("orbits/L03", null)).toEqual({ course: "orbits", lesson: "L03", topic: "" });
    expect(learningRefOf(undefined, null)).toBeNull();
    expect(learningRefOf("bad", null)).toBeNull();
  });
});
