/**
 * 今天这节 / 下一节只认 `course.today`（#492）：侧栏那一行、＋ 列表、今日卡、
 * 总进度、科目页「多学这节」、开课提示词都取同一条 nextLesson。
 *
 * 全部用虚构课程与小节编号（L3、第2讲 各一处），不读真实库。
 */

import { describe, expect, it } from "vitest";
import type { CourseSummary, CycleDay, CycleOverview } from "@shared/data-protocol.js";
import type { CourseToday, CourseTodayLesson } from "@shared/course-today.js";
import {
  courseTodayBySlug,
  doneTodayOf,
  lessonDoneOf,
  lessonLineOf,
  nextSessionForLesson,
  openLessonOf,
  shortTopic,
  todayLessonOf,
} from "./course-today.js";
import { openCourses } from "./open-courses.js";
import { controlCard } from "./control-card.js";
import { courseCards } from "./plan-view.js";
import { subjectOutlineView } from "../subject/outline-view.js";
import { studyPrompt } from "../today.js";
import type { SubjectOutline } from "@shared/subject-outline.js";

const TODAY = "2026-12-15";
const TOMORROW = "2026-12-16";

const lesson = (id: string, date: string, overrides: Partial<CourseTodayLesson> = {}): CourseTodayLesson => ({
  id,
  date,
  plannedDate: date,
  kind: "new",
  content: `Ch4 §4.1：${id} 的内容`,
  material: "教材",
  doneWhen: "能复述",
  done: false,
  ...overrides,
});

const course = (overrides: Partial<CourseToday> & { slug: string; title: string }): CourseToday => ({
  hasSchedule: true,
  archived: false,
  todayLesson: null,
  nextLesson: null,
  defaultLesson: overrides.todayLesson ?? overrides.nextLesson ?? null,
  upcoming: null,
  plannedToday: [],
  overdue: [],
  ...overrides,
});

const summary = (slug: string, title: string, overrides: Partial<CourseSummary> = {}): CourseSummary => ({
  slug,
  title,
  weekLabel: null,
  week: { done: 0, total: 0, tasks: [] },
  overall: { done: 1, total: 10 },
  lastRecord: null,
  nextSession: null,
  styleHint: null,
  archived: false,
  archivedOn: null,
  ...overrides,
});

function day(overrides: Partial<CycleDay> = {}): CycleDay {
  return {
    date: TODAY,
    weekday: "周二",
    cycle: "C1",
    week: 6,
    type: "深度",
    subject: "ctm",
    course: "ctm",
    aux: null,
    auxCourse: null,
    auxBook: null,
    names: { ctm: "CTM" },
    subjects: {},
    roles: { ctm: "main" },
    lessons: [],
    overdue: [],
    ...overrides,
  };
}

describe("course-today 读取", () => {
  it("按 slug 取今天这节；停用课一律不给课次", () => {
    const map = courseTodayBySlug([
      course({ slug: "ctm", title: "编程范式", todayLesson: lesson("L3", TODAY), nextLesson: lesson("L3", TODAY) }),
      course({ slug: "old", title: "停用课", archived: true, nextLesson: lesson("D1", TODAY) }),
    ]);
    expect(todayLessonOf(map, "ctm")?.id).toBe("L3");
    expect(openLessonOf(map, "ctm")?.id).toBe("L3");
    expect(todayLessonOf(map, "old")).toBeNull();
    expect(openLessonOf(map, "old")).toBeNull();
    expect(openLessonOf(map, "missing")).toBeNull();
  });

  it("默认开哪节取 defaultLesson：讲了一半的那节优先于今天排的那节", () => {
    const partial = lesson("D5", "2026-12-10");
    const map = courseTodayBySlug([
      course({
        slug: "ctm",
        title: "编程范式",
        todayLesson: lesson("D8", TODAY),
        nextLesson: partial,
        defaultLesson: partial,
      }),
      course({ slug: "old", title: "停用课", archived: true, defaultLesson: lesson("D1", TODAY) }),
    ]);
    expect(openLessonOf(map, "ctm")?.id).toBe("D5");
    expect(todayLessonOf(map, "ctm")?.id).toBe("D8");
    expect(openLessonOf(map, "old")).toBeNull();
    expect(openLessonOf(null, "ctm")).toBeNull();
  });

  it("今天排的已学完：doneTodayOf 给那一节", () => {
    const map = courseTodayBySlug([
      course({
        slug: "ctm",
        title: "编程范式",
        nextLesson: lesson("L3", "2026-12-17"),
        plannedToday: [lesson("L2", TODAY, { done: true })],
      }),
    ]);
    expect(doneTodayOf(map, "ctm")?.id).toBe("L2");
  });

  it("侧栏那一行：今天这节给「今天 + 课次 + 同一节的主题」", () => {
    const map = courseTodayBySlug([
      course({ slug: "ctm", title: "编程范式", todayLesson: lesson("L3", TODAY), nextLesson: lesson("L3", TODAY) }),
    ]);
    const line = lessonLineOf(map, "ctm", TOMORROW);
    expect(line).toMatchObject({ when: "today", label: "L3", topic: "L3 的内容" });
  });

  it("侧栏那一行：今天排的已学完给「今天上完 L2 · 下一节 L3 日期」", () => {
    const map = courseTodayBySlug([
      course({
        slug: "ctm",
        title: "编程范式",
        nextLesson: lesson("L3", "2026-12-17"),
        plannedToday: [lesson("L2", TODAY, { done: true })],
      }),
    ]);
    const line = lessonLineOf(map, "ctm", TOMORROW);
    expect(line?.label).toBe("今天上完 L2");
    expect(line?.topic).toBe("下一节 L3 12-17");
    expect(line?.when).toBe("none");
  });

  it("侧栏那一行：下一节是明天标明天，再往后给日期", () => {
    const tomorrowMap = courseTodayBySlug([
      course({ slug: "ctm", title: "编程范式", nextLesson: lesson("L3", TOMORROW) }),
    ]);
    expect(lessonLineOf(tomorrowMap, "ctm", TOMORROW)).toMatchObject({ when: "tomorrow", label: "L3", date: TOMORROW });
    const laterMap = courseTodayBySlug([
      course({ slug: "ctm", title: "编程范式", nextLesson: lesson("L3", "2026-12-20") }),
    ]);
    expect(lessonLineOf(laterMap, "ctm", TOMORROW)).toMatchObject({ when: "date", date: "2026-12-20" });
  });

  it("没有排期的课给「没有排期」，全部学完给「全部学完」", () => {
    const map = courseTodayBySlug([
      course({ slug: "nos", title: "没有排期", hasSchedule: false }),
      course({ slug: "done", title: "都学完了", nextLesson: null }),
    ]);
    expect(lessonLineOf(map, "nos", TOMORROW)).toMatchObject({ when: "none", label: "没有排期" });
    expect(lessonLineOf(map, "done", TOMORROW)).toMatchObject({ when: "none", label: "全部学完" });
  });

  it("停用的课没有这一行；没有数据（还没加载）也是 null", () => {
    const map = courseTodayBySlug([course({ slug: "old", title: "停用课", archived: true })]);
    expect(lessonLineOf(map, "old", TOMORROW)).toBeNull();
    expect(lessonLineOf(null, "ctm", TOMORROW)).toBeNull();
  });

  it("学没学完：先看 doneLessons，不在其他列表里也算；旧数据没有 doneLessons 照旧看 course.today", () => {
    const map = courseTodayBySlug([
      course({
        slug: "ctm",
        title: "编程范式",
        nextLesson: lesson("D8", "2026-12-20"),
        doneLessons: ["D9"],
      }),
    ]);
    expect(lessonDoneOf(map, "ctm", "D9")).toBe(true);
    expect(lessonDoneOf(map, "ctm", "D8")).toBe(false);
    expect(lessonDoneOf(map, "ctm", "D99")).toBeNull();
    expect(lessonDoneOf(null, "ctm", "D9")).toBeNull();
    const old = courseTodayBySlug([
      course({
        slug: "old",
        title: "旧数据",
        nextLesson: lesson("D8", "2026-12-20"),
        plannedToday: [lesson("D9", "2026-12-23", { done: true })],
      }),
    ]);
    expect(lessonDoneOf(old, "old", "D9")).toBe(true);
    expect(lessonDoneOf(old, "old", "D8")).toBe(false);
    expect(lessonDoneOf(old, "old", "D99")).toBeNull();
  });

  it("主题取冒号后的短语；没有冒号时去掉 ChN §x 前缀", () => {
    expect(shortTopic("Ch4 §4.1–4.3：dataflow 变量、线程、流")).toBe("dataflow 变量、线程、流");
    expect(shortTopic("Ch5 §5.1 多重量词")).toBe("多重量词");
  });
});

describe("#562 开场要补的事只给下一节", () => {
  const lesson = (id: string, date: string): CourseTodayLesson => ({
    id,
    date,
    plannedDate: date,
    kind: "new",
    content: `第 ${id} 课`,
    material: "书",
    doneWhen: "能复述",
    done: false,
  });
  const withNext = (id: string, extra: Partial<CourseToday> = {}) =>
    courseTodayBySlug([
      course({
        slug: "ctm",
        title: "编程范式",
        hasSchedule: true,
        todayLesson: lesson("D8", TODAY),
        nextLesson: lesson(id, "2026-12-10"),
        defaultLesson: lesson(id, "2026-12-10"),
        ...extra,
      }),
    ]);

  it("只在开的这一节就是 nextLesson 时附上 Next Session 文字", () => {
    const map = withNext("D6");
    expect(nextSessionForLesson(map, "ctm", "D8", "先补 D6 的练习")).toBeNull();
    expect(nextSessionForLesson(map, "ctm", "D6", "先补 D6 的练习")).toBe("先补 D6 的练习");
    expect(nextSessionForLesson(map, "ctm", null, "先补 D6 的练习")).toBeNull();
  });

  it("讲了一半的节是 nextLesson，开它才附", () => {
    const map = courseTodayBySlug([
      course({
        slug: "ctm",
        title: "编程范式",
        todayLesson: lesson("D8", TODAY),
        nextLesson: lesson("D7", "2026-12-12"),
        defaultLesson: lesson("D7", "2026-12-12"),
      }),
    ]);
    expect(nextSessionForLesson(map, "ctm", "D7", "接着讲 D7")).toBe("接着讲 D7");
  });

  it("没有排期数据或没有排期表的课照旧附", () => {
    expect(nextSessionForLesson(null, "ctm", "D8", "照旧")).toBe("照旧");
    expect(nextSessionForLesson({}, "ctm", "D8", "照旧")).toBe("照旧");
    const noSchedule = courseTodayBySlug([course({ slug: "ctm", title: "编程范式", hasSchedule: false })]);
    expect(nextSessionForLesson(noSchedule, "ctm", "D8", "照旧")).toBe("照旧");
  });

  it("编号 L2、第3讲 也按同一条规则", () => {
    const map = withNext("L2");
    expect(nextSessionForLesson(map, "ctm", "L2", "补 L2")).toBe("补 L2");
    expect(nextSessionForLesson(map, "ctm", "第3讲", "补 L2")).toBeNull();
    const map2 = withNext("第3讲");
    expect(nextSessionForLesson(map2, "ctm", "第3讲", "补第3讲")).toBe("补第3讲");
    expect(nextSessionForLesson(map2, "ctm", "L2", "补第3讲")).toBeNull();
  });
});

describe("#492 复现：今天排的 D5 已完成、下一节 D6", () => {
  const map = courseTodayBySlug([
    course({
      slug: "ctm",
      title: "编程范式",
      nextLesson: lesson("D6", "2026-12-17", { content: "Ch5 §5.1：变量绑定" }),
      plannedToday: [lesson("D5", TODAY, { done: true, content: "Ch4 §4.3：流" })],
    }),
  ]);
  const courses = [summary("ctm", "编程范式")];

  it("侧栏不再出现「今天 D6 + D5 的主题」", () => {
    const rows = openCourses(day(), courses, null, map);
    expect(rows[0]?.line).toMatchObject({ when: "none", label: "今天上完 D5" });
    expect(rows[0]?.line?.label).not.toBe("D6");
    expect(rows[0]?.topic).toBe("下一节 D6 12-17");
    expect(rows[0]?.topic).not.toContain("流");
  });

  it("今日卡：今天那节已学完只出 done 行，不出「上课 D6」", () => {
    const card = controlCard({
      today: TODAY,
      day: day({ lessons: [{ course: "ctm", id: "D5", content: "Ch4 §4.3：流", done: true }] }),
      calendar: null,
      courseToday: map,
    });
    const lessons = card?.rows.filter((row) => row.group === "lesson") ?? [];
    expect(lessons.map((row) => [row.text, row.mark])).toEqual([["CTM D5 · Ch4 §4.3：流", "done"]]);
  });

  it("同口径：今天这节开着时，侧栏、今日卡、总进度、科目页、开课提示词都是同一条 L3", () => {
    const open = courseTodayBySlug([
      course({
        slug: "ctm",
        title: "编程范式",
        todayLesson: lesson("L3", TODAY, { content: "Ch4 §4.1：关系式编程" }),
        nextLesson: lesson("L3", TODAY, { content: "Ch4 §4.1：关系式编程" }),
      }),
    ]);
    const rows = openCourses(day(), courses, null, open);
    const sidebarId = rows[0]?.line?.label ?? null;

    const card = controlCard({
      today: TODAY,
      day: day({ lessons: [{ course: "ctm", id: "L3", content: "Ch4 §4.1：关系式编程" }] }),
      calendar: null,
      courseToday: open,
    });
    const cardId = card?.rows.find((row) => row.group === "lesson")?.text.match(/L3/)?.[0] ?? null;

    const overview = {
      courses: [
        {
          slug: "ctm",
          subject: "ctm",
          role: "main",
          name: "CTM",
          total: 10,
          done: 5,
          end: "2027-01-10",
          next: { id: "D5", date: TODAY, content: "旧口径" },
          lessons: [],
        },
      ],
    } as unknown as CycleOverview;
    const progressId = courseCards(overview, TODAY, open)[0]?.next?.text.split(" ")[0] ?? null;

    const outline: SubjectOutline = {
      subject: { id: "ctm", title: "编程范式" },
      courses: [
        {
          slug: "ctm",
          title: "编程范式",
          skips: [],
          book: null,
          overview: null,
          lessons: [
            { id: "D5", date: TODAY, plannedDate: TODAY, content: "Ch4", done: true, partial: false },
            { id: "D6", date: "2026-12-17", plannedDate: "2026-12-17", content: "Ch5", done: false, partial: false },
          ],
        },
      ],
      concepts: [],
    };
    const view = subjectOutlineView(outline, TODAY, open);
    const subjectNext = view.courses[0]?.next?.id ?? null;

    const prompt = studyPrompt(courses[0]!, openLessonOf(open, "ctm"));
    expect(prompt).toContain("L3");

    expect(sidebarId).toBe("L3");
    expect(cardId).toBe("L3");
    expect(progressId).toBe("L3");
    expect(subjectNext).toBe("L3");
  });

  it("同口径：今天上完以后，侧栏、总进度、开课提示词都指向下一节 D6", () => {
    const rows = openCourses(day(), courses, null, map);
    const overview = {
      courses: [
        {
          slug: "ctm",
          subject: "ctm",
          role: "main",
          name: "CTM",
          total: 10,
          done: 5,
          end: "2027-01-10",
          next: null,
          lessons: [],
        },
      ],
    } as unknown as CycleOverview;
    expect(rows[0]?.line?.topic).toBe("下一节 D6 12-17");
    expect(courseCards(overview, TODAY, map)[0]?.next?.text.startsWith("D6")).toBe(true);
    expect(studyPrompt(courses[0]!, openLessonOf(map, "ctm"))).toContain("D6");
  });

});

describe("同科目两门课", () => {
  it("各自一行，不合并成一行", () => {
    const map = courseTodayBySlug([
      course({ slug: "ctm", title: "编程范式", todayLesson: lesson("L3", TODAY), nextLesson: lesson("L3", TODAY) }),
      course({ slug: "c", title: "C 语言", todayLesson: lesson("第2讲", TODAY), nextLesson: lesson("第2讲", TODAY) }),
    ]);
    const rows = openCourses(
      day({ names: { ctm: "CTM", c: "C 语言" }, roles: { ctm: "main", c: "main" } }),
      [summary("ctm", "编程范式"), summary("c", "C 语言")],
      null,
      map,
    );
    expect(rows.map((row) => row.line?.label)).toEqual(["L3", "第2讲"]);
  });

  it("停用的课不进 ＋ 列表", () => {
    const rows = openCourses(day(), [summary("old", "停用课", { archived: true })], null, courseTodayBySlug([]));
    expect(rows.some((row) => row.slug === "old")).toBe(false);
  });
});
