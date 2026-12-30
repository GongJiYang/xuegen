import { isCanvasId } from "./canvas-doc.js";
import {
  isLessonCourseSlug,
  isLessonId,
  isLessonKey,
  type CanvasFreeSection,
  type CanvasLessonEntry,
  type CanvasLessonSection,
  type CanvasLearningRef,
} from "./canvas-doc-types.js";
import { isCanvasFreeSection, isCanvasLessonEntry } from "./canvas-doc-lesson.js";

export interface CanvasFromCourseRequest {
  kind: "canvas.fromCourse";
  subject: string;
  today: string;
}

export interface CanvasFromCoursePreviewRequest {
  kind: "canvas.fromCoursePreview";
  subject: string;
  today: string;
}

export interface CanvasOpenSubjectRequest {
  kind: "canvas.openSubject";
  subject: string;
  today: string;
}

export interface CanvasStartLessonRequest {
  kind: "canvas.startLesson";
  id: string;
  course: string;
  lesson: string;
  today: string;
}

export interface CanvasSectionLessonsRequest {
  kind: "canvas.sectionLessons";
  id: string;
  material: string;
  section: string;
  today: string;
}

export interface CanvasAssignSectionRequest {
  kind: "canvas.assignSection";
  id: string;
  course: string;
  lesson: string;
  today: string;
}

export interface CanvasUnassignSectionRequest {
  kind: "canvas.unassignSection";
  id: string;
  course: string;
  lesson: string;
  from: CanvasFreeSection;
  learning: string | null;
  previous: CanvasLessonEntry | null;
  cards: string[];
}

export type CanvasCourseRequest =
  | CanvasFromCourseRequest
  | CanvasFromCoursePreviewRequest
  | CanvasOpenSubjectRequest
  | CanvasStartLessonRequest
  | CanvasSectionLessonsRequest
  | CanvasAssignSectionRequest
  | CanvasUnassignSectionRequest;

export interface CanvasFromCourseResult {
  canvasId: string;
  title: string;
  created: boolean;
  added: number;
  total: number;
}

export interface CanvasFromCoursePreviewResult {
  course: string | null;
  canvasId: string | null;
  total: number;
  missing: number;
}

export interface CanvasOpenSubjectResult {
  canvasId: string;
  title: string;
  created: boolean;
}

export interface CanvasStartLessonResult {
  course: string;
  lesson: string;
  topic: string;
  sections: CanvasLessonSection[];
  missing: string[];
}

export interface CanvasSectionLessonOption {
  course: string;
  courseTitle: string;
  lesson: string;
  topic: string;
  date: string;
}

export interface CanvasSectionLessonsResult {
  learned: boolean;
  exact: { course: string; lesson: string } | null;
  options: CanvasSectionLessonOption[];
}

export interface CanvasAssignSectionResult {
  key: string;
  from: CanvasFreeSection;
}

export interface CanvasUnassignSectionResult {
  key: string;
}

export interface CanvasCourseResults {
  "canvas.fromCourse": CanvasFromCourseResult;
  "canvas.fromCoursePreview": CanvasFromCoursePreviewResult;
  "canvas.openSubject": CanvasOpenSubjectResult;
  "canvas.startLesson": CanvasStartLessonResult;
  "canvas.sectionLessons": CanvasSectionLessonsResult;
  "canvas.assignSection": CanvasAssignSectionResult;
  "canvas.unassignSection": CanvasUnassignSectionResult;
}

export type CanvasLearning = CanvasLearningRef;

export const SUBJECT_ID_RE = /^[a-z0-9][a-z0-9-]*$/;

function isIsoDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const time = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function isSectionName(value: unknown): boolean {
  return typeof value === "string" && value.length > 0 && value.length <= 200 && !/[\r\n\0]/.test(value);
}

export function isCanvasCourseRequest(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (record.kind === "canvas.startLesson" || record.kind === "canvas.assignSection") {
    return (
      hasOnlyKeys(record, ["kind", "id", "course", "lesson", "today"]) &&
      typeof record.id === "string" &&
      isCanvasId(record.id) &&
      isLessonCourseSlug(record.course) &&
      isLessonId(record.lesson) &&
      typeof record.today === "string" &&
      isIsoDay(record.today)
    );
  }
  if (record.kind === "canvas.sectionLessons") {
    return (
      hasOnlyKeys(record, ["kind", "id", "material", "section", "today"]) &&
      typeof record.id === "string" &&
      isCanvasId(record.id) &&
      isSectionName(record.material) &&
      isSectionName(record.section) &&
      typeof record.today === "string" &&
      isIsoDay(record.today)
    );
  }
  if (record.kind === "canvas.unassignSection") {
    return (
      hasOnlyKeys(record, ["kind", "id", "course", "lesson", "from", "learning", "previous", "cards"]) &&
      typeof record.id === "string" &&
      isCanvasId(record.id) &&
      isLessonCourseSlug(record.course) &&
      isLessonId(record.lesson) &&
      isCanvasFreeSection(record.from) &&
      (record.learning === null || isLessonKey(record.learning)) &&
      (record.previous === null ||
        (isCanvasLessonEntry(record.previous) &&
          record.previous.course === record.course &&
          record.previous.lesson === record.lesson)) &&
      Array.isArray(record.cards) &&
      record.cards.length <= 2000 &&
      record.cards.every((item) => typeof item === "string" && item.length > 0)
    );
  }
  if (
    record.kind !== "canvas.fromCourse" &&
    record.kind !== "canvas.fromCoursePreview" &&
    record.kind !== "canvas.openSubject"
  ) {
    return false;
  }
  if (!hasOnlyKeys(record, ["kind", "subject", "today"])) {
    return false;
  }
  return (
    typeof record.subject === "string" &&
    SUBJECT_ID_RE.test(record.subject) &&
    typeof record.today === "string" &&
    isIsoDay(record.today)
  );
}
