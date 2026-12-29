import { isCanvasId } from "./canvas-doc.js";
import {
  isLessonCourseSlug,
  isLessonId,
  type CanvasLessonSection,
  type CanvasLearningRef,
} from "./canvas-doc-types.js";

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

export type CanvasCourseRequest =
  | CanvasFromCourseRequest
  | CanvasFromCoursePreviewRequest
  | CanvasOpenSubjectRequest
  | CanvasStartLessonRequest;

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

export interface CanvasCourseResults {
  "canvas.fromCourse": CanvasFromCourseResult;
  "canvas.fromCoursePreview": CanvasFromCoursePreviewResult;
  "canvas.openSubject": CanvasOpenSubjectResult;
  "canvas.startLesson": CanvasStartLessonResult;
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

export function isCanvasCourseRequest(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (record.kind === "canvas.startLesson") {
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
