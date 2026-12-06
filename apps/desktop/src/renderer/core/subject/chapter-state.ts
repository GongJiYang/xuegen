/** 章的完成状态：讲完 / 讲一半 / 还没讲 / 没有课次。 */

import { compareText } from "@shared/text-order.js";
import { subjectStrings } from "./strings.js";
import type { LessonMark, OutlineChapter, OutlineSection } from "./outline-view.js";

export function chapterState(
  sections: OutlineSection[],
): Pick<OutlineChapter, "state" | "status" | "donePages"> {
  const taught = sections.filter((section) => section.lessons.length > 0);
  const done = (section: OutlineSection): boolean =>
    section.lessons.every((lesson) => lesson.state === "done");
  const half = (section: OutlineSection): boolean =>
    section.lessons.some((lesson) => lesson.state === "partial");
  const doneSections = taught.filter(done);
  const donePages = doneSections.reduce(
    (sum, section) => sum + (section.to - section.from + 1),
    0,
  );
  if (taught.length === 0) return { state: "none", status: "", donePages: 0 };
  if (doneSections.length === taught.length) {
    const ids = [...new Set(taught.flatMap((section) => section.lessons.map((lesson) => lesson.id)))];
    return { state: "done", status: subjectStrings.chapterDone(ids), donePages };
  }
  const partial = taught.find(half);
  if (partial !== undefined) {
    return {
      state: "partial",
      status: subjectStrings.chapterPartial(partial.label),
      donePages,
    };
  }
  if (doneSections.length > 0) {
    const pending = taught.find((section) => !done(section));
    return {
      state: "partial",
      status: subjectStrings.chapterPartial(pending?.label ?? ""),
      donePages,
    };
  }
  const marks = new Map<string, LessonMark>();
  for (const section of taught) {
    for (const lesson of section.lessons) marks.set(lesson.id, lesson);
  }
  const lessons = [...marks.values()].sort(
    (a, b) => compareText(a.date, b.date) || compareText(a.id, b.id),
  );
  const items = lessons.slice(0, 2).map((lesson) => `${lesson.id} ${lesson.dateLabel}`);
  return { state: "planned", status: subjectStrings.chapterPlanned(items), donePages: 0 };
}
