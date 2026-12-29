import type {
  CanvasDoc,
  CanvasFreeSection,
  CanvasLessonEntry,
  CanvasLessonSection,
  CanvasPatch,
} from "../../shared/canvas-doc.js";
import type { CanvasAssignSectionResult } from "../../shared/canvas-course.js";
import { isFoldNode } from "../../shared/canvas-fold.js";
import { lessonCardOf } from "../../shared/canvas-lesson-content.js";
import { sectionsForLesson } from "../../shared/lesson-sections.js";
import type { SubjectOutlineCourse, SubjectOutlineLesson } from "../../shared/subject-outline.js";
import { materialOf } from "../canvas/nodes.js";
import { findCourse, matchSections, type LessonDeps } from "./lesson.js";
import { materialNodeOf } from "./run.js";

export interface AssignSectionInput {
  id: string;
  course: string;
  lesson: string;
  today: string;
}

export interface UnassignSectionInput {
  id: string;
  course: string;
  lesson: string;
  from: CanvasFreeSection;
  learning: string | null;
  previous: CanvasLessonEntry | null;
  cards: readonly string[];
}

function materialRefOf(doc: CanvasDoc, materialId: string): ReturnType<typeof materialNodeOf> {
  const node = doc.nodes.find((item) => item.id === materialId && materialOf(item) !== null);
  if (node === undefined) return null;
  const sections = materialOf(node);
  if (sections === null) return null;
  return {
    id: node.id,
    x: node.x,
    y: node.y,
    width: node.width,
    height: node.height,
    sections,
  };
}

function sectionList(
  matched: readonly CanvasLessonSection[],
  free: CanvasFreeSection,
): CanvasLessonSection[] {
  const sections = [...matched];
  if (!sections.some((item) => item.material === free.material && item.section === free.section)) {
    sections.push({ material: free.material, section: free.section, label: free.label });
  }
  return sections;
}

function cardsPatch(doc: CanvasDoc, free: CanvasFreeSection, key: string): CanvasPatch["setNodes"] {
  const setNodes: NonNullable<CanvasPatch["setNodes"]> = [];
  for (const node of doc.nodes) {
    const data = lessonCardOf(node);
    if (data === null) continue;
    if (data.source.material !== free.material || data.source.section !== free.section) continue;
    if (typeof node.xuegen.lesson === "string" && node.xuegen.lesson !== "") continue;
    setNodes.push({ id: node.id, xuegen: { lesson: key } });
  }
  return setNodes.length > 0 ? setNodes : undefined;
}

function lessonOf(
  outlineCourse: SubjectOutlineCourse,
  lessonId: string,
): SubjectOutlineLesson {
  const lesson = outlineCourse.lessons.find((item) => item.id === lessonId);
  if (lesson === undefined) throw new Error("课程里没有这一节");
  return lesson;
}

export async function assignSection(
  input: AssignSectionInput,
  deps: LessonDeps,
): Promise<CanvasAssignSectionResult> {
  const doc = deps.readCanvas(input.id);
  const free = doc.xuegen.free;
  if (free === undefined) throw new Error("这一小节已经不在了");
  const subject = doc.xuegen.subject;
  if (subject === null || subject === "") throw new Error("这张画布没有科目");
  const outline = await deps.loadOutline(subject, input.today);
  const course = findCourse(outline, input.course);
  const lesson = lessonOf(course, input.lesson);
  const key = `${course.slug}/${lesson.id}`;
  const previous = doc.xuegen.lessons?.[key];
  const material = materialRefOf(doc, free.material) ?? materialNodeOf(doc, course.book, deps);
  const matched = matchSections({
    doc,
    bookSections: sectionsForLesson(course, lesson.id),
    material,
    previous,
  });
  const entry: CanvasLessonEntry = {
    ...(previous ?? {}),
    course: course.slug,
    lesson: lesson.id,
    courseTitle: course.title,
    topic: lesson.content,
    sections: sectionList(matched.sections, free),
    missing: matched.missing,
    at: previous?.at ?? deps.now(),
  };
  const setNodes = cardsPatch(doc, free, key);
  const patch: CanvasPatch = {
    lessons: { [key]: entry },
    learning: key,
    free: null,
    ...(setNodes === undefined ? {} : { setNodes }),
  };
  deps.patchCanvas(input.id, patch, deps.now());
  return { key, from: free };
}

export async function unassignSection(
  input: UnassignSectionInput,
  deps: LessonDeps,
): Promise<{ key: string }> {
  const doc = deps.readCanvas(input.id);
  const key = `${input.course}/${input.lesson}`;
  const cards = new Set(input.cards);
  const setNodes: NonNullable<CanvasPatch["setNodes"]> = [];
  for (const node of doc.nodes) {
    if (!cards.has(node.id) || node.xuegen.lesson !== key) continue;
    setNodes.push({ id: node.id, xuegen: { lesson: null } });
  }
  const removeNodes = doc.nodes
    .filter((node) => isFoldNode(node) && node.xuegen.lesson === key)
    .map((node) => node.id);
  const patch: CanvasPatch = {
    free: input.from,
    learning: input.learning,
    lessons: { [key]: input.previous },
    ...(setNodes.length === 0 ? {} : { setNodes }),
    ...(removeNodes.length === 0 ? {} : { removeNodes }),
  };
  deps.patchCanvas(input.id, patch, deps.now());
  return { key };
}
