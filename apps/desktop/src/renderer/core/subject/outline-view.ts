/**
 * 科目页「章节 / 知识点」视图模型（纯函数）。
 *
 * 把 `subject.outline` 的课程课次、书的目录 / 分段 / 课后读 / 概念的页码
 * 拼成「章 → 节 → 课次 / 课后读 / 知识点」。不碰 React、client 或时间。
 */

import type {
  SubjectOutline,
  SubjectOutlineConcept,
  SubjectOutlineCourse,
  SubjectOutlineLesson,
} from "@shared/subject-outline.js";
import type {
  ShelfOverview,
  ShelfOverviewAfterRead,
  ShelfOverviewSection,
  ShelfTocChapter,
} from "@shared/shelf-overview.js";
import { compareText } from "@shared/text-order.js";
import { chapterState } from "./chapter-state.js";
import { conceptsFor } from "./concept-chips.js";
import { conceptRows } from "./concept-rows.js";
import { contains, overlaps } from "./page-ranges.js";
import { subjectStrings } from "./strings.js";

import type { ConceptRow } from "./concept-rows.js";

export type { ConceptRow } from "./concept-rows.js";

export type LessonState = "done" | "partial" | "planned";

export interface LessonMark {
  id: string;
  date: string;
  dateLabel: string;
  state: LessonState;
}

export interface AfterReadMark {
  index: number;
  book: string;
  label: string;
  pages: string;
  date: string;
  done: boolean;
}

export interface ConceptChip {
  title: string;
  path: string;
  pages: string;
}

export interface OutlineSection {
  label: string;
  title: string;
  from: number;
  to: number;
  lessons: LessonMark[];
  afterReads: AfterReadMark[];
  concepts: ConceptChip[];
}

export interface OutlineChapter {
  label: string;
  title: string;
  from: number;
  to: number;
  sections: OutlineSection[];
  state: "done" | "partial" | "planned" | "none";
  status: string;
  donePages: number;
}

export interface CourseOutline {
  slug: string;
  title: string;
  book: string | null;
  bookTitle: string | null;
  short: string | null;
  summary: string;
  next: LessonMark | null;
  chapters: OutlineChapter[];
  skips: { title: string; dest: string }[];
}

export interface SubjectOutlineView {
  title: string;
  courses: CourseOutline[];
  concepts: ConceptRow[];
}

export interface BaseSection {
  label: string;
  title: string;
  from: number;
  to: number;
}

export interface BaseChapter {
  label: string;
  title: string;
  from: number;
  to: number;
  sections: BaseSection[];
}

function markOf(lesson: {
  id: string;
  date: string;
  done: boolean;
  partial?: boolean;
}): LessonMark {
  return {
    id: lesson.id,
    date: lesson.date,
    dateLabel: lesson.date.slice(5),
    state: lesson.done ? "done" : lesson.partial === true ? "partial" : "planned",
  };
}

function byDate(a: LessonMark, b: LessonMark): number {
  return compareText(a.date, b.date) || compareText(a.id, b.id);
}

function firstWord(title: string): string {
  return title.trim().split(/\s+/)[0] ?? title;
}

function tocChapters(overview: ShelfOverview): BaseChapter[] {
  return overview.toc.map((chapter: ShelfTocChapter) => ({
    label: chapter.label,
    title: chapter.title,
    from: chapter.from,
    to: chapter.to,
    sections:
      chapter.sections.length === 0
        ? [{ label: chapter.label, title: chapter.title, from: chapter.from, to: chapter.to }]
        : chapter.sections.map((section) => ({
            label: section.label,
            title: section.title,
            from: section.from,
            to: section.to,
          })),
  }));
}

function segmentChapters(overview: ShelfOverview): BaseChapter[] {
  const chapters: BaseChapter[] = [];
  for (const section of overview.sections) {
    const label = firstWord(section.title);
    const chapter = chapters.find((item) => item.label === label);
    const base: BaseSection = {
      label,
      title: section.title,
      from: section.from,
      to: section.to,
    };
    if (chapter === undefined) {
      chapters.push({ label, title: "", from: section.from, to: section.to, sections: [base] });
    } else {
      chapter.sections.push(base);
      chapter.from = Math.min(chapter.from, section.from);
      chapter.to = Math.max(chapter.to, section.to);
    }
  }
  return chapters;
}

function baseChapters(overview: ShelfOverview): BaseChapter[] {
  return overview.toc.length > 0 ? tocChapters(overview) : segmentChapters(overview);
}

function lessonsFor(
  target: BaseSection,
  sources: ShelfOverviewSection[],
  partialIds: ReadonlySet<string>,
): LessonMark[] {
  const seen = new Set<string>();
  const marks: LessonMark[] = [];
  for (const source of sources) {
    if (!overlaps(source, target)) continue;
    for (const lesson of source.lessons) {
      if (seen.has(lesson.id)) continue;
      seen.add(lesson.id);
      marks.push(markOf({ ...lesson, partial: partialIds.has(lesson.id) }));
    }
  }
  return marks.sort(byDate);
}

function afterReadsFor(
  target: BaseSection,
  sources: ShelfOverviewSection[],
  book: string,
): AfterReadMark[] {
  const marks: AfterReadMark[] = [];
  for (const source of sources) {
    for (const afterRead of source.afterReads) {
      const first = afterRead.ranges[0];
      if (first === undefined || !contains(target, first.from)) continue;
      marks.push(afterReadMark(afterRead, book));
    }
  }
  return marks.sort((a, b) => a.index - b.index);
}

function afterReadMark(afterRead: ShelfOverviewAfterRead, book: string): AfterReadMark {
  return {
    index: afterRead.index,
    book,
    label: afterRead.label,
    pages: afterRead.pages,
    date: afterRead.date,
    done: afterRead.done,
  };
}

function buildChapters(
  overview: ShelfOverview,
  course: SubjectOutlineCourse,
  concepts: SubjectOutlineConcept[],
): OutlineChapter[] {
  const book = course.book ?? overview.slug;
  const bases = baseChapters(overview);
  const partialIds = new Set(
    course.lessons
      .filter((lesson) => !lesson.done && lesson.partial === true)
      .map((lesson) => lesson.id),
  );
  return bases.map((chapter) => {
    const sections: OutlineSection[] = chapter.sections.map((section) => ({
      ...section,
      lessons: lessonsFor(section, overview.sections, partialIds),
      afterReads: afterReadsFor(section, overview.sections, overview.short),
      concepts: conceptsFor(section, book, concepts, bases),
    }));
    return { ...chapter, sections, ...chapterState(sections) };
  });
}

function buildLessonChapters(lessons: SubjectOutlineLesson[]): OutlineChapter[] {
  return lessons
    .map((lesson) => ({ lesson, mark: markOf(lesson) }))
    .sort((a, b) => byDate(a.mark, b.mark))
    .map(({ lesson, mark }) => {
      const section: OutlineSection = {
        label: mark.id,
        title: lesson.content,
        from: 0,
        to: 0,
        lessons: [mark],
        afterReads: [],
        concepts: [],
      };
      const status =
        mark.state === "done"
          ? subjectStrings.chapterDone([mark.id])
          : mark.state === "partial"
            ? `◐ ${subjectStrings.lessonPartial(mark.id)}`
            : subjectStrings.chapterPlanned([`${mark.id} ${mark.dateLabel}`]);
      return {
        label: mark.id,
        title: lesson.content,
        from: 0,
        to: 0,
        sections: [section],
        state: mark.state,
        status,
        donePages: 0,
      };
    });
}

function summaryOf(course: SubjectOutlineCourse, overview: ShelfOverview | null): string {
  const pending = course.lessons.filter((lesson) => !lesson.done).sort((a, b) => compareText(a.date, b.date));
  const done = course.lessons.length - pending.length;
  const last = pending.length > 0 ? pending[pending.length - 1]!.date.slice(5) : null;
  const afterLeft =
    overview === null
      ? 0
      : overview.sections.reduce(
          (sum, section) => sum + section.afterReads.filter((afterRead) => !afterRead.done).length,
          0,
        );
  return subjectStrings.summary(done, pending.length, last, afterLeft);
}

function nextOf(course: SubjectOutlineCourse): LessonMark | null {
  const pending = course.lessons
    .filter((lesson) => !lesson.done)
    .sort((a, b) => compareText(a.date, b.date));
  return pending.length === 0 ? null : markOf(pending[0]!);
}

function courseOutline(
  course: SubjectOutlineCourse,
  concepts: SubjectOutlineConcept[],
): CourseOutline {
  const overview = course.book !== null && course.overview !== null ? course.overview : null;
  const hasBook = overview !== null;
  const chapters = hasBook
    ? buildChapters(overview, course, concepts)
    : buildLessonChapters(course.lessons);
  return {
    slug: course.slug,
    title: course.title,
    book: course.book,
    bookTitle: hasBook ? overview.title : null,
    short: hasBook ? overview.short : null,
    summary: summaryOf(course, overview),
    next: nextOf(course),
    chapters,
    skips: hasBook ? overview.skips.map(({ title, dest }) => ({ title, dest })) : [],
  };
}

/** 拼出科目页的章 / 节 / 知识点视图。`today` 预留给界面层的相对日期。 */
export function subjectOutlineView(outline: SubjectOutline, _today: string): SubjectOutlineView {
  const courses = outline.courses.map((course) => courseOutline(course, outline.concepts));
  return {
    title: outline.subject.title,
    courses,
    concepts: conceptRows(outline, courses),
  };
}

/** 科目页「多学这节 →」：下一节排在今天以后（今天的课已经上完或今天没课）才出。 */
export function aheadLesson(course: CourseOutline, today: string): string | null {
  return course.next !== null && course.next.state === "planned" && course.next.date > today
    ? course.next.id
    : null;
}
