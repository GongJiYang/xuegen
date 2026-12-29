import { describe, expect, it } from "vitest";
import type { CourseToday, CourseTodayLesson } from "@shared/course-today.js";
import type {
  SubjectOutline,
  SubjectOutlineCourse,
  SubjectOutlineLesson,
} from "@shared/subject-outline.js";
import { compareText } from "@shared/text-order.js";
import { courseLineOf, courseLineStrings, finishedPartOf } from "./course-line.js";

const TODAY = "2026-12-28";

function outlineLesson(
  id: string,
  date: string,
  over: Partial<SubjectOutlineLesson> = {},
): SubjectOutlineLesson {
  return {
    id,
    date,
    plannedDate: date,
    done: false,
    content: `Ch5 §5.4：${id} 正文`,
    ...over,
  };
}

function outlineCourse(
  slug: string,
  title: string,
  lessons: SubjectOutlineLesson[],
  over: Partial<SubjectOutlineCourse> = {},
): SubjectOutlineCourse {
  return {
    slug,
    title,
    book: null,
    lessons,
    overview: null,
    skips: [],
    ...over,
  };
}

function outlineOf(courses: SubjectOutlineCourse[]): SubjectOutline {
  return { subject: { id: "subject-a", title: "科目甲" }, courses, concepts: [] };
}

function todayLesson(id: string, date: string, over: Partial<CourseTodayLesson> = {}): CourseTodayLesson {
  return {
    id,
    date,
    plannedDate: date,
    kind: "new",
    content: `Ch5 §5.4：${id} 正文`,
    material: "书",
    doneWhen: "能讲",
    done: false,
    ...over,
  };
}

function todayCourse(slug: string, title: string, over: Partial<CourseToday> = {}): CourseToday {
  return {
    slug,
    title,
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

describe("courseLineOf：下一节和日期说法", () => {
  it("今天有课：状态 next，写今天，主题取课次内容", () => {
    const lesson = outlineLesson("D10", TODAY, { content: "Ch5 §5.4：强归纳与良序原理" });
    const outline = outlineOf([outlineCourse("math", "离散数学", [lesson])]);
    const today = todayLesson("D10", TODAY, { content: lesson.content });
    const line = courseLineOf(
      outline,
      [todayCourse("math", "离散数学", { todayLesson: today, nextLesson: today, defaultLesson: today })],
      TODAY,
    );
    expect(line).not.toBeNull();
    expect(line).toMatchObject({
      status: "next",
      course: { slug: "math", title: "离散数学" },
      dateText: "今天",
      canStudy: true,
    });
    expect(line?.lesson).toMatchObject({
      id: "D10",
      topic: "强归纳与良序原理",
      mark: "todo",
      symbol: "○",
      date: TODAY,
      dateLabel: "今天",
    });
  });

  it("学了一半：写学了一半，不管排期是哪天", () => {
    const lesson = outlineLesson("D9", "2026-12-20", { partial: true });
    const outline = outlineOf([outlineCourse("math", "离散数学", [lesson])]);
    const today = todayLesson("D9", "2026-12-20");
    const line = courseLineOf(
      outline,
      [todayCourse("math", "离散数学", { todayLesson: today, nextLesson: today, defaultLesson: today })],
      TODAY,
    );
    expect(line?.status).toBe("next");
    expect(line?.dateText).toBe("学了一半");
    expect(line?.lesson?.mark).toBe("partial");
    expect(line?.lesson?.partial).toBe(true);
  });

  it("排期已经过去：写排在 MM-DD，不写晚了几天", () => {
    const lesson = outlineLesson("D8", "2026-12-20", { content: "Ch5 §5.1：数列" });
    const outline = outlineOf([outlineCourse("math", "离散数学", [lesson])]);
    const today = todayLesson("D8", "2026-12-20");
    const line = courseLineOf(
      outline,
      [todayCourse("math", "离散数学", { nextLesson: today, defaultLesson: today })],
      TODAY,
    );
    expect(line?.status).toBe("next");
    expect(line?.dateText).toBe("排在 12-20");
    expect(JSON.stringify(line)).not.toMatch(/晚|逾期|补/);
  });

  it("没有日期：日期说法为空", () => {
    const lesson = outlineLesson("D8", "");
    const outline = outlineOf([outlineCourse("math", "离散数学", [lesson])]);
    const today = todayLesson("D8", "");
    const line = courseLineOf(
      outline,
      [todayCourse("math", "离散数学", { nextLesson: today, defaultLesson: today })],
      TODAY,
    );
    expect(line?.status).toBe("next");
    expect(line?.dateText).toBe("");
    expect(line?.lesson?.dateLabel).toBe("");
  });

  it("全学完：状态 all-done，不能学", () => {
    const lesson = outlineLesson("D7", "2026-12-21", { done: true });
    const outline = outlineOf([outlineCourse("math", "离散数学", [lesson])]);
    const line = courseLineOf(
      outline,
      [todayCourse("math", "离散数学", { plannedToday: [todayLesson("D7", "2026-12-21", { done: true })] })],
      TODAY,
    );
    expect(line).toMatchObject({ status: "all-done", lesson: null, dateText: "", canStudy: false });
    expect(line?.menu[0]?.learned.map((row) => row.id)).toEqual(["D7"]);
  });
});

describe("courseLineOf：默认哪门课和选过的课节", () => {
  const outline = outlineOf([
    outlineCourse("course-a", "第一门", [
      outlineLesson("D1", "2026-12-21", { content: "第一门：开头" }),
      outlineLesson("D2", "2026-12-22", { content: "第一门：继续" }),
    ]),
    outlineCourse("course-b", "第二门", [
      outlineLesson("L1", "2026-12-21", { content: "第二门：开头" }),
      outlineLesson("L2", TODAY, { content: "第二门：今天" }),
    ]),
  ]);
  const firstToday = todayCourse("course-a", "第一门", {
    nextLesson: todayLesson("D1", "2026-12-21", { content: "第一门：开头" }),
    defaultLesson: todayLesson("D1", "2026-12-21", { content: "第一门：开头" }),
  });
  const secondToday = todayCourse("course-b", "第二门", {
    todayLesson: todayLesson("L2", TODAY, { content: "第二门：今天" }),
    nextLesson: todayLesson("L2", TODAY, { content: "第二门：今天" }),
    defaultLesson: todayLesson("L2", TODAY, { content: "第二门：今天" }),
  });

  it("今天有课的第二门优先，都没有按 outline 顺序", () => {
    const line = courseLineOf(outline, [firstToday, secondToday], TODAY);
    expect(line?.course).toEqual({ slug: "course-b", title: "第二门" });
    expect(line?.lesson?.id).toBe("L2");
    expect(line?.dateText).toBe("今天");
    const noToday = courseLineOf(
      outline,
      [
        firstToday,
        { ...secondToday, todayLesson: null, nextLesson: todayLesson("L1", "2026-12-21"), defaultLesson: todayLesson("L1", "2026-12-21") },
      ],
      TODAY,
    );
    expect(noToday?.course.slug).toBe("course-a");
  });

  it("选了第一门就显示第一门，默认那节取 course.today 的 defaultLesson", () => {
    const line = courseLineOf(outline, [firstToday, secondToday], TODAY, { courseSlug: "course-a" });
    expect(line?.course.slug).toBe("course-a");
    expect(line?.lesson?.id).toBe("D1");
    expect(line?.dateText).toBe("排在 12-21");
  });

  it("选过没学的一节优先；选过学过的写学过了、不能学；不存在的节回到默认", () => {
    const picked = courseLineOf(outline, [firstToday, secondToday], TODAY, {
      courseSlug: "course-a",
      lessonId: "D2",
    });
    expect(picked?.status).toBe("next");
    expect(picked?.lesson?.id).toBe("D2");
    expect(picked?.canStudy).toBe(true);
    const learnedOutline = outlineOf([
      outlineCourse("course-a", "第一门", [
        outlineLesson("D1", "2026-12-21", { done: true }),
        outlineLesson("D2", "2026-12-22"),
      ]),
    ]);
    const learned = courseLineOf(
      learnedOutline,
      [firstToday, secondToday],
      TODAY,
      { courseSlug: "course-a", lessonId: "D1" },
    );
    expect(learned?.status).toBe("done");
    expect(learned?.dateText).toBe("学过了");
    expect(learned?.canStudy).toBe(false);
    expect(learned?.lesson?.id).toBe("D1");
    const missing = courseLineOf(outline, [firstToday, secondToday], TODAY, {
      courseSlug: "course-a",
      lessonId: "D999",
    });
    expect(missing?.status).toBe("next");
    expect(missing?.lesson?.id).toBe("D1");
  });
});

describe("courseLineOf：过滤、菜单和其他编号", () => {
  it("去掉停用、没有排期的课；全都没有就返回 null", () => {
    const outline = outlineOf([
      outlineCourse("archived", "停用", [outlineLesson("D1", TODAY)], { archived: true }),
      outlineCourse("off", "也停用", [outlineLesson("D1", TODAY)]),
      outlineCourse("noschedule", "没有排期", [outlineLesson("D1", TODAY)]),
      outlineCourse("active", "能学", [outlineLesson("D2", TODAY)]),
    ]);
    const today = todayLesson("D1", TODAY);
    const second = todayLesson("D2", TODAY);
    const line = courseLineOf(
      outline,
      [
        todayCourse("archived", "停用", { defaultLesson: today }),
        todayCourse("off", "也停用", { archived: true, defaultLesson: today }),
        todayCourse("noschedule", "没有排期", { hasSchedule: false, defaultLesson: today }),
        todayCourse("active", "能学", { todayLesson: second, nextLesson: second, defaultLesson: second }),
      ],
      TODAY,
    );
    expect(line?.menu.map((course) => course.slug)).toEqual(["active"]);
    expect(line?.course.slug).toBe("active");
    const none = courseLineOf(
      outlineOf([
        outlineCourse("archived", "停用", [outlineLesson("D1", TODAY)], { archived: true }),
        outlineCourse("noschedule", "没有排期", [outlineLesson("D1", TODAY)]),
      ]),
      [
        todayCourse("archived", "停用", { defaultLesson: today }),
        todayCourse("noschedule", "没有排期", { hasSchedule: false, defaultLesson: today }),
      ],
      TODAY,
    );
    expect(none).toBeNull();
  });

  it("换编号 L03、第 3 讲和换一门没书的课，规则和排序一样", () => {
    const stale = "2026-12-22";
    const partial = outlineLesson("第 3 讲", stale, { partial: true, content: "主题丙" });
    const l03 = outlineLesson("L03", stale, { content: "主题乙" });
    const l02 = outlineLesson("L02", "2026-12-21", { content: "主题甲" });
    const done = outlineLesson("L01", "2026-12-20", { done: true, content: "主题旧" });
    const outline = outlineOf([
      outlineCourse("data-structures", "数据结构", [l03, partial, l02, done], { book: null }),
    ]);
    const lesson = todayLesson("第 3 讲", stale, { content: "主题丙" });
    const line = courseLineOf(
      outline,
      [todayCourse("data-structures", "数据结构", { nextLesson: lesson, defaultLesson: lesson })],
      TODAY,
    );
    expect(line?.status).toBe("next");
    expect(line?.lesson).toMatchObject({ id: "第 3 讲", topic: "主题丙", mark: "partial" });
    expect(line?.dateText).toBe("学了一半");
    expect(line?.menu).toHaveLength(1);
    expect(line?.menu[0]?.slug).toBe("data-structures");
    const menu = line!.menu[0]!;
    const expectedUnlearnedIds = ["L02", ...["L03", "第 3 讲"].sort(compareText)];
    expect(menu.unlearned.map((row) => row.id)).toEqual(expectedUnlearnedIds);
    expect(menu.unlearned.map((row) => row.mark)).toEqual(
      expectedUnlearnedIds.map((id) => (id === "第 3 讲" ? "partial" : "todo")),
    );
    expect(menu.learned.map((row) => row)).toEqual([
      expect.objectContaining({
        id: "L01",
        topic: "主题旧",
        mark: "done",
        symbol: "✓",
        done: true,
        dateLabel: "12-20",
      }),
    ]);
    expect(menu.unlearned.find((row) => row.id === "第 3 讲")?.symbol).toBe("◐");
    expect(menu.unlearned.find((row) => row.id === "L03")?.symbol).toBe("○");
    const sameDate = [outlineLesson("b", stale), outlineLesson("a", stale)].map((item) => item.id);
    expect(sameDate.sort(compareText)).toEqual(["a", "b"]);
    expect(courseLineStrings.markDone).toBe("✓");
    expect(courseLineStrings.markPartial).toBe("◐");
    expect(courseLineStrings.markTodo).toBe("○");
  });
});

describe("courseLineOf：第一门学完了", () => {
  const first = outlineCourse("first", "第一门", [outlineLesson("D1", "2026-12-01", { done: true })]);
  const second = outlineCourse("second", "第二门", [outlineLesson("L03", "2027-01-05")]);
  const open = todayLesson("L03", "2027-01-05");
  const finished = todayCourse("first", "第一门");

  it("今天都没课时，默认显示还没学完的那门", () => {
    const line = courseLineOf(
      outlineOf([first, second]),
      [finished, todayCourse("second", "第二门", { nextLesson: open, defaultLesson: open })],
      TODAY,
    );
    expect(line?.course.slug).toBe("second");
    expect(line?.status).toBe("next");
    expect(line?.lesson?.id).toBe("L03");
  });

  it("两门都学完才写学完了", () => {
    const line = courseLineOf(outlineOf([first, second]), [finished, todayCourse("second", "第二门")], TODAY);
    expect(line?.course.slug).toBe("first");
    expect(line?.status).toBe("all-done");
  });
});

describe("courseLineOf：在学和今天开过的旧上课", () => {
  function lessonEntry(courseSlug: string, id: string) {
    return {
      course: courseSlug,
      lesson: id,
      topic: `${id} 主题`,
      sections: [],
      missing: [],
      at: "2026-12-28T09:00:00.000Z",
    };
  }

  it("learning 的那节写「在学」，日期空、不能学；菜单里是 ◐", () => {
    const outline = outlineOf([
      outlineCourse("math", "离散数学", [
        outlineLesson("D8", "2026-12-20"),
        outlineLesson("D9", "2026-12-23"),
      ]),
    ]);
    const d8 = todayLesson("D8", "2026-12-20");
    const line = courseLineOf(
      outline,
      [todayCourse("math", "离散数学", { defaultLesson: d8 })],
      TODAY,
      null,
      {
        learning: { course: "math", lesson: "D9", topic: "D9 主题" },
        lessons: { "math/D9": lessonEntry("math", "D9") },
        opened: {},
      },
    );
    expect(line).toMatchObject({
      status: "learning",
      dateText: "",
      canStudy: false,
      lesson: { id: "D9", mark: "partial", symbol: "◐", partial: true },
    });
    expect(line?.menu[0]?.unlearned.find((row) => row.id === "D9")).toMatchObject({
      mark: "partial",
      symbol: "◐",
      dateLabel: "12-23",
    });
  });

  it("今天开过 D9 没学完、排期最早是 D8：顶上写下一节 D9 和它自己的日期", () => {
    const outline = outlineOf([
      outlineCourse("math", "离散数学", [
        outlineLesson("D8", "2026-12-20"),
        outlineLesson("D9", "2026-12-23"),
      ]),
    ]);
    const line = courseLineOf(
      outline,
      [todayCourse("math", "离散数学", { defaultLesson: todayLesson("D8", "2026-12-20") })],
      TODAY,
      null,
      { learning: null, opened: { math: "D9" } },
    );
    expect(line).toMatchObject({
      status: "next",
      dateText: "排在 12-23",
      canStudy: true,
      lesson: { id: "D9" },
    });
  });

  it("D9 学完后回到排期 D8；learning 那节学完也不再写「在学」", () => {
    const completed = outlineOf([
      outlineCourse("math", "离散数学", [
        outlineLesson("D8", "2026-12-20"),
        outlineLesson("D9", "2026-12-23", { done: true }),
      ]),
    ]);
    const d8 = todayLesson("D8", "2026-12-20");
    const doneToday = todayCourse("math", "离散数学", { defaultLesson: d8, doneLessons: ["D9"] });
    const openedDone = courseLineOf(
      completed,
      [doneToday],
      TODAY,
      null,
      { opened: { math: "D9" } },
    );
    expect(openedDone).toMatchObject({ status: "next", lesson: { id: "D8" }, dateText: "排在 12-20" });
    const learningDone = courseLineOf(
      completed,
      [doneToday],
      TODAY,
      null,
      { learning: { course: "math", lesson: "D9", topic: "D9 主题" } },
    );
    expect(learningDone?.status).not.toBe("learning");
    expect(learningDone?.lesson?.id).toBe("D8");
    expect(learningDone?.dateText).not.toContain("在学");
  });

  it("默认课先看在学的课，再看今天开过旧上课的课，最后才按原顺序", () => {
    const outline = outlineOf([
      outlineCourse("first", "第一门", [outlineLesson("A1", "2026-12-20")]),
      outlineCourse("second", "第二门", [outlineLesson("B1", "2026-12-21")]),
    ]);
    const first = todayCourse("first", "第一门", {
      todayLesson: todayLesson("A1", "2026-12-20"),
      defaultLesson: todayLesson("A1", "2026-12-20"),
    });
    const second = todayCourse("second", "第二门", {
      defaultLesson: todayLesson("B1", "2026-12-21"),
    });
    expect(
      courseLineOf(outline, [first, second], TODAY, null, {
        learning: { course: "second", lesson: "B1", topic: "B1 主题" },
      })?.course.slug,
    ).toBe("second");
    expect(
      courseLineOf(outline, [first, second], TODAY, null, {
        opened: { second: "B1" },
      })?.course.slug,
    ).toBe("second");
    expect(courseLineOf(outline, [first, second], TODAY, null, {})?.course.slug).toBe("first");
  });

  it("换一节选了别的不再写「在学」，选回在学那节写回「在学」", () => {
    const outline = outlineOf([
      outlineCourse("math", "离散数学", [
        outlineLesson("D9", "2026-12-23"),
        outlineLesson("D10", "2026-12-25"),
      ]),
    ]);
    const today = todayCourse("math", "离散数学", { defaultLesson: todayLesson("D9", "2026-12-23") });
    const context = { learning: { course: "math", lesson: "D9", topic: "D9 主题" } };
    const other = courseLineOf(outline, [today], TODAY, { courseSlug: "math", lessonId: "D10" }, context);
    expect(other).toMatchObject({ status: "next", lesson: { id: "D10" }, canStudy: true });
    expect(other?.dateText).toBe("排在 12-25");
    const back = courseLineOf(outline, [today], TODAY, { courseSlug: "math", lessonId: "D9" }, context);
    expect(back).toMatchObject({ status: "learning", lesson: { id: "D9" } });
  });

  it("lessons 里学过一部分、现在没在学的课次也是 ◐；L03 和「第 3 讲」也一样", () => {
    const outline = outlineOf([
      outlineCourse("math", "离散数学", [
        outlineLesson("L03", "2026-12-23"),
        outlineLesson("第 3 讲", "2026-12-25"),
      ]),
    ]);
    const today = todayCourse("math", "离散数学", { defaultLesson: todayLesson("L03", "2026-12-23") });
    const line = courseLineOf(outline, [today], TODAY, null, {
      learning: { course: "math", lesson: "L03", topic: "L03 主题" },
      lessons: {
        "math/L03": lessonEntry("math", "L03"),
        "math/第 3 讲": lessonEntry("math", "第 3 讲"),
      },
    });
    expect(line).toMatchObject({ status: "learning", lesson: { id: "L03", symbol: "◐" } });
    expect(line?.menu[0]?.unlearned.find((row) => row.id === "L03")?.symbol).toBe("◐");
    expect(line?.menu[0]?.unlearned.find((row) => row.id === "第 3 讲")).toMatchObject({
      symbol: "◐",
      dateLabel: "12-25",
    });
  });
});

describe("courseLineOf：学完的 learning / opened 不再决定默认课", () => {
  it("在学第二门的 L03、L03 学完、今天第一门有课 → 默认第一门", () => {
    const outline = outlineOf([
      outlineCourse("first", "第一门", [outlineLesson("A1", TODAY)]),
      outlineCourse("second", "第二门", [outlineLesson("L03", "2027-01-05", { done: true })]),
    ]);
    const first = todayCourse("first", "第一门", {
      todayLesson: todayLesson("A1", TODAY),
      nextLesson: todayLesson("A1", TODAY),
      defaultLesson: todayLesson("A1", TODAY),
    });
    const second = todayCourse("second", "第二门", {
      defaultLesson: todayLesson("L03", "2027-01-05"),
      doneLessons: ["L03"],
    });
    const line = courseLineOf(outline, [first, second], TODAY, null, {
      learning: { course: "second", lesson: "L03", topic: "L03 主题" },
    });
    expect(line?.course.slug).toBe("first");
    expect(line?.lesson?.id).toBe("A1");
  });
});

describe("finishedPartOf：学完了那一段", () => {
  const finish = { record: "2026-12-28-01", at: "2026-12-28T09:00:00.000Z", undoable: true };
  const entry = (over: Record<string, unknown> = {}) => ({
    course: "math",
    lesson: "D10",
    topic: "强归纳",
    sections: [],
    missing: [],
    at: "2026-12-28T09:00:00.000Z",
    ...over,
  });

  it("没有在学、也没有 finish，状态不是那四个时返回 null", () => {
    expect(finishedPartOf(null, null, null)).toBeNull();
    expect(finishedPartOf("math/D10", { "math/D10": entry() }, { phase: "none", error: null })).toBeNull();
    expect(finishedPartOf("math/D10", { "math/D10": entry() }, { phase: "starting", error: null })).toBeNull();
  });

  it("有 finish 时各阶段都给 id、phase、error、undoable；none 只给勾不给按钮", () => {
    const lessons = { "math/D10": entry({ finish: { ...finish, undoable: false } }) };
    expect(finishedPartOf("math/D10", lessons, { phase: "none", error: null })).toEqual({
      id: "D10",
      phase: "none",
      error: null,
      undoable: false,
      retryable: false,
      partial: false,
    });
    expect(finishedPartOf("math/D10", lessons, { phase: "writing", error: null })).toEqual({
      id: "D10",
      phase: "writing",
      error: null,
      undoable: false,
      retryable: false,
      partial: false,
    });
    expect(finishedPartOf("math/D10", lessons, { phase: "written", error: null })).toEqual({
      id: "D10",
      phase: "written",
      error: null,
      undoable: false,
      retryable: false,
      partial: false,
    });
    expect(finishedPartOf("math/D10", lessons, { phase: "failed", error: "连不上模型" })).toEqual({
      id: "D10",
      phase: "failed",
      error: "连不上模型",
      undoable: false,
      retryable: true,
      partial: false,
    });
    expect(finishedPartOf("math/D10", lessons, { phase: "undoing", error: null })).toEqual({
      id: "D10",
      phase: "undoing",
      error: null,
      undoable: false,
      retryable: false,
      partial: false,
    });
    expect(
      finishedPartOf("math/D10", lessons, { phase: "undoing", error: null, retryable: true }),
    ).toEqual({
      id: "D10",
      phase: "undoing",
      error: null,
      undoable: false,
      retryable: true,
      partial: false,
    });
  });

  it("画布还没重读时，只要状态里带着一半，也写学了一半", () => {
    expect(
      finishedPartOf(
        "math/D11",
        { "math/D11": entry({ lesson: "D11" }) },
        { phase: "writing", error: null, partial: true },
      ),
    ).toMatchObject({ id: "D11", phase: "writing", partial: true });
    expect(
      finishedPartOf(
        "math/D11",
        { "math/D11": entry({ lesson: "D11" }) },
        { phase: "written", error: null, partial: true },
      ),
    ).toMatchObject({ id: "D11", phase: "written", partial: true });
  });

  it("没写 finish 但状态是 writing / written / failed / undoing 也认；换个课次编号照旧", () => {
    expect(finishedPartOf("math/A1", { "math/A1": entry({ lesson: "A1" }) }, { phase: "writing", error: null })).toEqual({
      id: "A1",
      phase: "writing",
      error: null,
      undoable: true,
      retryable: false,
      partial: false,
    });
    expect(finishedPartOf("other/第2讲", { "other/第2讲": entry({ lesson: "第2讲" }) }, { phase: "failed", error: null })).toEqual({
      id: "第2讲",
      phase: "failed",
      error: null,
      undoable: true,
      retryable: true,
      partial: false,
    });
    expect(finishedPartOf("math/D10", undefined, { phase: "written", error: null })).toEqual({
      id: "D10",
      phase: "written",
      error: null,
      undoable: true,
      retryable: false,
      partial: false,
    });
    expect(
      finishedPartOf(
        "math/D12",
        { "math/D12": entry({ lesson: "D12", finish: { ...finish, partial: true } }) },
        { phase: "writing", error: null },
      ),
    ).toMatchObject({ id: "D12", phase: "writing", partial: true, undoable: true });
  });
});
