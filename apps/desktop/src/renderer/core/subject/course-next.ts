/**
 * 科目页每门课的「下一节」与小结（#492）：下一节取 `course.today` 的
 * `nextLesson`，与侧栏同一份；没有这份数据时照 `subject.outline` 的投影日算。
 */

import { compareText } from "@shared/text-order.js";
import type { CourseTodayMap } from "../board/course-today.js";
import type { LessonMark } from "./outline-view.js";
import { subjectStrings } from "./strings.js";

export function summaryOf(
  course: { lessons: readonly { date: string; done: boolean }[] },
  afterReadLeft: number | null,
): string {
  const pending = course.lessons.filter((lesson) => !lesson.done).sort((a, b) => compareText(a.date, b.date));
  const done = course.lessons.length - pending.length;
  const last = pending.length > 0 ? pending[pending.length - 1]!.date.slice(5) : null;
  return subjectStrings.summary(done, pending.length, last, afterReadLeft ?? 0);
}

/** 下一节：`course.today` 的 nextLesson（今天该学的在内），没数据时按投影日取第一节没学的。 */
export function nextOf(
  course: { slug: string; lessons: readonly { id: string; date: string; done: boolean }[] },
  courseToday: CourseTodayMap | null,
  mark: (lesson: { id: string; date: string; done: boolean }) => LessonMark,
): LessonMark | null {
  const passed = courseToday?.[course.slug];
  if (passed !== undefined) {
    const next = passed.nextLesson;
    return next === null ? null : mark({ id: next.id, date: next.date, done: next.done });
  }
  const pending = course.lessons.filter((lesson) => !lesson.done).sort((a, b) => compareText(a.date, b.date));
  return pending.length === 0 ? null : mark(pending[0]!);
}
