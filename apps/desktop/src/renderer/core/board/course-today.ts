/**
 * 今天这节 / 下一节的读法（#492）：全桌面只用 `course.today` 这一份。
 *
 * 纯函数：输入的 `CourseToday[]` 由 `course.today` 请求给出（脚本
 * `course-today.mjs --vault` 逐门算，排期 + 完成 id 一次算定），这里只按 slug
 * 取用、拼成侧栏 / ＋ 列表那一行。没有数据时一律返回 null，调用方回退旧口径。
 */

import type { CourseToday, CourseTodayLesson } from "@shared/course-today.js";

/** slug → 这门课的今天这节 / 下一节。 */
export type CourseTodayMap = Readonly<Record<string, CourseToday>>;

/** 侧栏 / ＋ 列表那一行的「今天 / 明天 / 日期」前缀。 */
export type LessonWhen = "today" | "tomorrow" | "date" | "none";

export interface CourseLessonLine {
  when: LessonWhen;
  /** `when === "date"` 时要显示的 `YYYY-MM-DD`，其余为 null。 */
  date: string | null;
  /** 行首的课次，或「今天上完 D2」「没有排期」。 */
  label: string;
  /** 主题，或「下一节 D3 12-20」「全部学完」。 */
  topic: string;
}

export const courseTodayStrings = {
  doneToday: (id: string): string => `今天上完 ${id}`,
  next: (id: string, date: string): string => `下一节 ${id} ${date.slice(5)}`,
  allDone: "全部学完",
  noSchedule: "没有排期",
} as const;

export function courseTodayBySlug(list: readonly CourseToday[] | null | undefined): CourseTodayMap {
  const map: Record<string, CourseToday> = {};
  for (const course of list ?? []) map[course.slug] = course;
  return map;
}

/** 课程页有没有排期；没有数据（还没加载）时返回 null，调用方按旧口径走。 */
export function hasScheduleOf(map: CourseTodayMap | null | undefined, slug: string): boolean | null {
  const course = map?.[slug];
  return course === undefined ? null : course.hasSchedule;
}

export function todayLessonOf(
  map: CourseTodayMap | null | undefined,
  slug: string,
): CourseTodayLesson | null {
  const course = map?.[slug];
  return course === undefined || course.archived ? null : course.todayLesson;
}

/** 默认开哪节：讲了一半的 → 今天这节 → 下一节 → null；停用课为 null。 */
export function openLessonOf(
  map: CourseTodayMap | null | undefined,
  slug: string,
): CourseTodayLesson | null {
  const course = map?.[slug];
  return course === undefined || course.archived ? null : course.defaultLesson;
}

export function lessonByIdOf(
  map: CourseTodayMap | null | undefined,
  slug: string,
  id: string,
): CourseTodayLesson | null {
  const course = map?.[slug];
  if (course === undefined || course.archived) return null;
  const rows = [
    course.defaultLesson,
    course.todayLesson,
    course.nextLesson,
    course.upcoming,
    ...course.plannedToday,
    ...course.overdue,
  ];
  return rows.find((lesson) => lesson !== null && lesson.id === id) ?? null;
}

function courseLessonsOf(course: CourseToday | undefined): CourseTodayLesson[] {
  if (course === undefined) return [];
  const rows = [
    course.defaultLesson,
    course.todayLesson,
    course.nextLesson,
    course.upcoming,
    ...course.plannedToday,
    ...course.overdue,
  ].filter((lesson): lesson is CourseTodayLesson => lesson !== null);
  const week = course.week?.lessons ?? [];
  const weekRows = week.map((lesson) => ({
    id: lesson.id,
    date: "",
    plannedDate: "",
    kind: "new" as const,
    content: lesson.content,
    material: "",
    doneWhen: "",
    done: lesson.done,
  }));
  return [...rows, ...weekRows];
}

export function lessonDoneOf(
  map: CourseTodayMap | null | undefined,
  slug: string,
  id: string,
): boolean | null {
  const course = map?.[slug];
  if (course === undefined) return null;
  if (course.doneLessons?.includes(id) === true) return true;
  const lesson = courseLessonsOf(course).find((row) => row.id === id);
  return lesson === undefined ? null : lesson.done;
}

export function lessonContentOf(
  map: CourseTodayMap | null | undefined,
  slug: string,
  id: string,
): string | null {
  const lesson = courseLessonsOf(map?.[slug]).find((row) => row.id === id);
  return lesson === undefined ? null : lesson.content;
}

export function nextSessionForLesson(
  map: CourseTodayMap | null | undefined,
  slug: string,
  lessonId: string | null,
  nextSession: string | null,
): string | null {
  if (nextSession === null) return null;
  const course = map?.[slug];
  if (course === undefined || !course.hasSchedule) return nextSession;
  if (lessonId === null) return null;
  return course.nextLesson?.id === lessonId ? nextSession : null;
}

/** 今天排过、已经写进「完成：」的最后一节（「今天上完 Dn」用）。 */
export function doneTodayOf(
  map: CourseTodayMap | null | undefined,
  slug: string,
): CourseTodayLesson | null {
  const course = map?.[slug];
  if (course === undefined) return null;
  const done = course.plannedToday.filter((row) => row.done);
  return done.length === 0 ? null : done[done.length - 1]!;
}

/** 侧栏 / ＋ 列表的课程行：课次与主题来自同一条默认开的那节。 */
export function lessonLineOf(
  map: CourseTodayMap | null | undefined,
  slug: string,
  tomorrow: string,
): CourseLessonLine | null {
  const course = map?.[slug];
  if (course === undefined || course.archived) return null;
  if (!course.hasSchedule) {
    return { when: "none", date: null, label: courseTodayStrings.noSchedule, topic: "" };
  }
  const done = doneTodayOf(map, slug);
  const next = course.nextLesson;
  const open = openLessonOf(map, slug);
  if (done !== null && (open === null || (open.id === next?.id && open.date > done.date))) {
    return {
      when: "none",
      date: null,
      label: courseTodayStrings.doneToday(done.id),
      topic: next === null ? courseTodayStrings.allDone : courseTodayStrings.next(next.id, next.date),
    };
  }
  if (open === null) return { when: "none", date: null, label: courseTodayStrings.allDone, topic: "" };
  const today = course.todayLesson !== null && course.todayLesson.id === open.id;
  return {
    when: today ? "today" : open.date === tomorrow ? "tomorrow" : "date",
    date: open.date,
    label: open.id,
    topic: shortTopic(open.content),
  };
}

/** The short lesson topic: after a full-width colon, else without a leading "ChN §x". */
export function shortTopic(content: string): string {
  const cut = content.lastIndexOf("：");
  if (cut >= 0) return content.slice(cut + 1).trim();
  return content.replace(/^(?:Ch\d+\s*)?(?:§[\d.–\-、，,]+\s*)?/, "").trim();
}
