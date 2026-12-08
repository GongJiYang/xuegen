/**
 * 学习地图抽屉里的结构树视图（纯函数）：书 → 章 → 节。
 *
 * 输入是科目页已有的 `SubjectOutlineView`，不重新解析书或课程。
 * 章只出前 8 章，讲了一半的章才展开节；其余收成「… 还有 N 章」。
 */

import type {
  LessonMark,
  OutlineChapter,
  OutlineSection,
  SubjectOutlineView,
} from "../subject/outline-view.js";
import { mapStrings } from "./strings.js";

export type TreeMark = "done" | "partial" | "todo";

export interface TreeSectionView {
  label: string;
  title: string;
  mark: TreeMark;
}

export interface TreeChapterView {
  label: string;
  title: string;
  mark: TreeMark;
  /** 「3 个知识点」或 「D6–D7」或 ""。 */
  side: string;
  /** 只有讲了一半的章展开节；其余为 []。 */
  sections: TreeSectionView[];
}

export interface TreeBookView {
  title: string;
  chapters: TreeChapterView[];
  more: string | null;
}

export interface TreeView {
  lessons: { done: number; total: number };
  concepts: number;
  books: TreeBookView[];
}

const MAX_CHAPTERS = 8;

function chapterMark(chapter: OutlineChapter): TreeMark {
  if (chapter.state === "done") return "done";
  if (chapter.state === "partial") return "partial";
  return "todo";
}

function sectionMark(section: OutlineSection): TreeMark {
  const lessons = section.lessons;
  if (lessons.length > 0 && lessons.every((lesson) => lesson.state === "done")) return "done";
  if (lessons.some((lesson) => lesson.state === "partial")) return "partial";
  return "todo";
}

function lessonIds(section: OutlineSection): string[] {
  return section.lessons.map((lesson) => lesson.id);
}

function chapterSide(chapter: OutlineChapter): string {
  const concepts = chapter.sections.reduce((sum, section) => sum + section.concepts.length, 0);
  if (concepts > 0) return `${concepts} 个知识点`;
  const ids = [...new Set(chapter.sections.flatMap(lessonIds))];
  const first = ids[0];
  const last = ids[ids.length - 1];
  if (first === undefined || last === undefined) return "";
  return first === last ? first : `${first}–${last}`;
}

function sectionView(section: OutlineSection): TreeSectionView {
  return { label: section.label, title: section.title, mark: sectionMark(section) };
}

function chapterView(chapter: OutlineChapter): TreeChapterView {
  const mark = chapterMark(chapter);
  return {
    label: chapter.label,
    title: chapter.title,
    mark,
    side: chapterSide(chapter),
    sections: mark === "partial" ? chapter.sections.map(sectionView) : [],
  };
}

function bookView(course: SubjectOutlineView["courses"][number]): TreeBookView {
  const shown = course.chapters.slice(0, MAX_CHAPTERS);
  const hidden = course.chapters.length - shown.length;
  return {
    title: course.bookTitle ?? course.title,
    chapters: shown.map(chapterView),
    more: hidden > 0 ? mapStrings.more(hidden) : null,
  };
}

function lessonStats(outline: SubjectOutlineView): { done: number; total: number } {
  const marks = new Map<string, LessonMark>();
  for (const course of outline.courses) {
    for (const chapter of course.chapters) {
      for (const section of chapter.sections) {
        for (const lesson of section.lessons) marks.set(lesson.id, lesson);
      }
    }
  }
  const lessons = [...marks.values()];
  return {
    done: lessons.filter((lesson) => lesson.state === "done").length,
    total: lessons.length,
  };
}

/** 拼出抽屉的结构树：每门课一本书，书里前 8 章与进度统计。 */
export function treeView(outline: SubjectOutlineView): TreeView {
  return {
    lessons: lessonStats(outline),
    concepts: outline.concepts.length,
    books: outline.courses.map(bookView),
  };
}
