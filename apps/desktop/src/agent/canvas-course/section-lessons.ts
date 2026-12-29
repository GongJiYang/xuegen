import type { CanvasDoc } from "../../shared/canvas-doc.js";
import type {
  CanvasSectionLessonOption,
  CanvasSectionLessonsResult,
} from "../../shared/canvas-course.js";
import { sectionsForLesson } from "../../shared/lesson-sections.js";
import { isBodySection } from "../../shared/section-body.js";
import type { SubjectOutlineCourse, SubjectOutlineLesson } from "../../shared/subject-outline.js";
import { compareText } from "../../shared/text-order.js";
import type { MaterialSection } from "../../shared/material.js";
import { materialOf } from "../canvas/nodes.js";
import type { LessonDeps } from "./lesson.js";
import { materialNodeOf } from "./run.js";
import { extractSectionNumber, labelNumber } from "./section-number.js";

export interface SectionLessonsInput {
  id: string;
  material: string;
  section: string;
  today: string;
}

function emptyResult(): CanvasSectionLessonsResult {
  return { learned: false, exact: null, options: [] };
}

function sectionIdsOf(
  course: SubjectOutlineCourse,
  lessonId: string,
  materialSections: readonly MaterialSection[],
): string[] {
  const out: string[] = [];
  for (const section of sectionsForLesson(course, lessonId)) {
    if (!isBodySection(`${section.label} ${section.title}`)) continue;
    const number = labelNumber(section.label);
    const matched = materialSections.find(
      (item) => isBodySection(item.title) && extractSectionNumber(item.title) === number,
    );
    if (matched !== undefined) out.push(matched.id);
  }
  return out;
}

function optionOf(
  course: SubjectOutlineCourse,
  lesson: SubjectOutlineLesson,
): CanvasSectionLessonOption {
  return {
    course: course.slug,
    courseTitle: course.title,
    lesson: lesson.id,
    topic: lesson.content,
    date: lesson.date,
  };
}

function byDate(left: CanvasSectionLessonOption, right: CanvasSectionLessonOption): number {
  return (
    compareText(left.date, right.date) ||
    compareText(left.course, right.course) ||
    compareText(left.lesson, right.lesson)
  );
}

export async function sectionLessons(
  input: SectionLessonsInput,
  deps: LessonDeps,
): Promise<CanvasSectionLessonsResult> {
  const doc: CanvasDoc = deps.readCanvas(input.id);
  const subject = doc.xuegen.subject;
  if (subject === null || subject === "") return emptyResult();
  const materialNode = doc.nodes.find(
    (node) => node.id === input.material && materialOf(node) !== null,
  );
  if (materialNode === undefined) return emptyResult();
  const material = materialOf(materialNode);
  if (material === null) return emptyResult();
  const outline = await deps.loadOutline(subject, input.today);
  const courses = outline.courses.filter(
    (course) =>
      course.archived !== true && materialNodeOf(doc, course.book, deps)?.id === input.material,
  );
  if (courses.length === 0) return emptyResult();
  const includes: CanvasSectionLessonOption[] = [];
  const exactCandidates: Array<{ course: string; lesson: string }> = [];
  const all: CanvasSectionLessonOption[] = [];
  const containing: SubjectOutlineLesson[] = [];
  for (const course of courses) {
    for (const lesson of course.lessons) {
      const ids = sectionIdsOf(course, lesson.id, material.sections);
      if (ids.includes(input.section)) containing.push(lesson);
      if (lesson.done) continue;
      all.push(optionOf(course, lesson));
      if (!ids.includes(input.section)) continue;
      includes.push(optionOf(course, lesson));
      if (ids.length === 1 && ids[0] === input.section) {
        exactCandidates.push({ course: course.slug, lesson: lesson.id });
      }
    }
  }
  if (containing.length > 0 && containing.every((lesson) => lesson.done)) {
    return { learned: true, exact: null, options: [] };
  }
  const options = (includes.length > 0 ? includes : all).sort(byDate);
  return {
    learned: false,
    exact: exactCandidates.length === 1 ? exactCandidates[0]! : null,
    options,
  };
}
