/** 空章的说明：课程页写了「不学」就写不学，没写就是「未排课」。 */

import type { SubjectOutlineSkip } from "@shared/subject-outline.js";
import { subjectStrings } from "./strings.js";
import type { CourseOutline, OutlineChapter } from "./outline-view.js";

export interface ChapterSkip {
  kind: "skip" | "unplanned";
  text: string;
}

function firstInteger(label: string): number | null {
  const found = /\d+/.exec(label);
  return found === null ? null : Number(found[0]);
}

function sectionNumber(label: string): string | null {
  const found = /(\d+\.\d+)/.exec(label);
  return found === null ? null : found[1]!;
}

function matches(skip: SubjectOutlineSkip, chapter: OutlineChapter, number: number | null): boolean {
  if (number !== null && skip.chapters.includes(number)) return true;
  if (skip.title === chapter.label) return true;
  const numbers = chapter.sections.map((section) => sectionNumber(section.label));
  return (
    numbers.length > 0 &&
    numbers.every((item) => item !== null && skip.sections.includes(item))
  );
}

/** 一章没课次时：命中的课程页「不学」写原因，否则写「未排课」；有课次返回 null。 */
export function chapterSkip(course: CourseOutline, chapter: OutlineChapter): ChapterSkip | null {
  if (chapter.state !== "none") return null;
  const number = firstInteger(chapter.label);
  const skip = course.skips.find((item) => matches(item, chapter, number));
  return skip === undefined
    ? { kind: "unplanned", text: subjectStrings.unplanned }
    : { kind: "skip", text: subjectStrings.skip(skip.reason) };
}
