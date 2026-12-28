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

export type CanvasCourseRequest = CanvasFromCourseRequest | CanvasFromCoursePreviewRequest | CanvasOpenSubjectRequest;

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

export interface CanvasCourseResults {
  "canvas.fromCourse": CanvasFromCourseResult;
  "canvas.fromCoursePreview": CanvasFromCoursePreviewResult;
  "canvas.openSubject": CanvasOpenSubjectResult;
}

export const SUBJECT_ID_RE = /^[a-z0-9][a-z0-9-]*$/;

function isIsoDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const time = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
}

export function isCanvasCourseRequest(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (
    record.kind !== "canvas.fromCourse" &&
    record.kind !== "canvas.fromCoursePreview" &&
    record.kind !== "canvas.openSubject"
  ) {
    return false;
  }
  if (!Object.keys(record).every((key) => key === "kind" || key === "subject" || key === "today")) {
    return false;
  }
  return (
    typeof record.subject === "string" &&
    SUBJECT_ID_RE.test(record.subject) &&
    typeof record.today === "string" &&
    isIsoDay(record.today)
  );
}
