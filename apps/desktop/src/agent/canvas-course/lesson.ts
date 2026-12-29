import type {
  CanvasDoc,
  CanvasLessonEntry,
  CanvasLessonSection,
  CanvasPatch,
} from "../../shared/canvas-doc.js";
import { sameValue } from "../../shared/canvas-doc-types.js";
import type { CanvasStartLessonResult } from "../../shared/canvas-course.js";
import { sectionsForLesson } from "../../shared/lesson-sections.js";
import { MATERIAL_WIDTH } from "../../shared/material.js";
import { isBodySection } from "../../shared/section-body.js";
import type { SubjectOutline, SubjectOutlineCourse } from "../../shared/subject-outline.js";
import { materialOf } from "../canvas/nodes.js";
import { COURSE_GROUP_GAP } from "./layout.js";
import { materialNodeOf, type CourseCanvasDeps } from "./run.js";
import { extractSectionNumber, labelNumber } from "./section-number.js";

export interface StartLessonInput {
  id: string;
  course: string;
  lesson: string;
  today: string;
}

export interface LessonDeps extends CourseCanvasDeps {
  loadOutline(subject: string, today: string): Promise<SubjectOutline>;
}

function sectionExists(doc: CanvasDoc, materialId: string, sectionId: string): boolean {
  const node = doc.nodes.find((item) => item.id === materialId);
  if (node === undefined || node.xuegen.kind !== "material") return false;
  const info = materialOf(node);
  return info !== null && info.sections.some((section) => section.id === sectionId);
}

function materialPosition(doc: CanvasDoc): { x: number; y: number } {
  if (doc.nodes.length === 0) return { x: 0, y: 0 };
  const minX = Math.min(...doc.nodes.map((node) => node.x));
  const minY = Math.min(...doc.nodes.map((node) => node.y));
  return { x: Math.round(minX - MATERIAL_WIDTH - COURSE_GROUP_GAP), y: Math.round(minY) };
}

export function matchSections(input: {
  doc: CanvasDoc;
  bookSections: ReturnType<typeof sectionsForLesson>;
  material: ReturnType<typeof materialNodeOf>;
  previous: CanvasLessonEntry | undefined;
}): { sections: CanvasLessonSection[]; missing: string[] } {
  const materialSections = input.material?.sections?.sections ?? [];
  const sections: CanvasLessonSection[] = [];
  const missing: string[] = [];
  for (const section of input.bookSections) {
    if (!isBodySection(`${section.label} ${section.title}`)) continue;
    const old = input.previous?.sections.find((item) => item.label === section.label);
    if (old !== undefined && sectionExists(input.doc, old.material, old.section)) {
      sections.push(old);
      continue;
    }
    const number = labelNumber(section.label);
    const matched = materialSections.find(
      (item) => isBodySection(item.title) && extractSectionNumber(item.title) === number,
    );
    if (matched === undefined || input.material === null) {
      missing.push(section.label);
      continue;
    }
    sections.push({ material: input.material.id, section: matched.id, label: section.label });
  }
  return { sections, missing };
}

async function ensureMaterial(
  input: StartLessonInput,
  book: string | null,
  doc: CanvasDoc,
  deps: LessonDeps,
): Promise<{ doc: CanvasDoc; material: ReturnType<typeof materialNodeOf> }> {
  const existing = materialNodeOf(doc, book, deps);
  if (book === null || existing !== null) return { doc, material: existing };
  const position = materialPosition(doc);
  try {
    await deps.addMaterial({
      id: input.id,
      source: { shelf: book },
      x: position.x,
      y: position.y,
    });
  } catch {
    return { doc: deps.readCanvas(input.id), material: null };
  }
  const fresh = deps.readCanvas(input.id);
  return { doc: fresh, material: materialNodeOf(fresh, book, deps) };
}

function entryPatch(
  doc: CanvasDoc,
  key: string,
  entry: CanvasLessonEntry,
): { patch: CanvasPatch; changed: boolean } {
  const patch: CanvasPatch = {};
  const previous = doc.xuegen.lessons?.[key];
  if (previous === undefined || !sameValue(previous, entry)) {
    patch.lessons = { [key]: entry };
  }
  if (doc.xuegen.learning !== key) patch.learning = key;
  if (doc.xuegen.free !== undefined) patch.free = null;
  return {
    patch,
    changed: patch.lessons !== undefined || patch.learning !== undefined || patch.free !== undefined,
  };
}

export function findCourse(
  outline: SubjectOutline,
  courseSlug: string,
): SubjectOutlineCourse {
  const course = outline.courses.find((item) => item.slug === courseSlug);
  if (course === undefined) throw new Error("这门课不在这一科里");
  return course;
}

export async function startLesson(
  input: StartLessonInput,
  deps: LessonDeps,
): Promise<CanvasStartLessonResult> {
  const initial = deps.readCanvas(input.id);
  const subject = initial.xuegen.subject;
  if (subject === null || subject === "") throw new Error("这张画布没有科目");
  const outline = await deps.loadOutline(subject, input.today);
  const course = findCourse(outline, input.course);
  const lesson = course.lessons.find((item) => item.id === input.lesson);
  if (lesson === undefined) throw new Error("课程里没有这一节");
  const ensured = await ensureMaterial(input, course.book, deps.readCanvas(input.id), deps);
  const key = `${course.slug}/${lesson.id}`;
  const previous = ensured.doc.xuegen.lessons?.[key];
  const bookSections = sectionsForLesson(course, lesson.id);
  const matched = matchSections({
    doc: ensured.doc,
    bookSections,
    material: ensured.material,
    previous,
  });
  const entry: CanvasLessonEntry = {
    ...(previous ?? {}),
    course: course.slug,
    lesson: lesson.id,
    courseTitle: course.title,
    topic: lesson.content,
    sections: matched.sections,
    missing: matched.missing,
    at: previous?.at ?? deps.now(),
  };
  if (previous?.finish?.partial === true) delete entry.finish;
  const { patch, changed } = entryPatch(ensured.doc, key, entry);
  if (changed) deps.patchCanvas(input.id, patch, deps.now());
  return {
    course: course.slug,
    lesson: lesson.id,
    topic: lesson.content,
    sections: matched.sections,
    missing: matched.missing,
  };
}
