import { isTeachSectionState } from "./canvas-teach-state.js";
import {
  CANVAS_LESSON_LIMIT,
  CANVAS_NODE_LIMIT,
  hasOnlyKeys,
  isLessonCourseSlug,
  isLessonId,
  isLessonKey,
  isNonEmptyString,
  isRecord,
  type CanvasFreeSection,
  type CanvasLessonAssign,
  type CanvasLessonEntry,
  type CanvasLessonFinish,
  type CanvasLessonSection,
} from "./canvas-doc-types.js";

export const CANVAS_LESSON_KEYS = ["course", "lesson", "courseTitle", "topic", "sections", "missing", "at", "teach", "finish"];
export const CANVAS_LESSON_FINISH_KEYS = ["record", "at", "undoable", "error", "from", "partial", "assign"];
export const CANVAS_LESSON_ASSIGN_KEYS = ["learning", "previous", "cards"];
export const CANVAS_LESSON_SECTION_KEYS = ["material", "section", "label"];
export const CANVAS_FREE_KEYS = ["material", "section", "label", "at"];

export function isCanvasFreeSection(value: unknown): value is CanvasFreeSection {
  if (!isRecord(value) || !hasOnlyKeys(value, CANVAS_FREE_KEYS)) return false;
  if (!isNonEmptyString(value.material) || value.material.length > 200) return false;
  if (!isNonEmptyString(value.section) || value.section.length > 200) return false;
  if (!isNonEmptyString(value.label) || value.label.length > 500) return false;
  return typeof value.at === "string" && value.at.length > 0 && !Number.isNaN(Date.parse(value.at));
}

export function isCanvasLessonSection(value: unknown): value is CanvasLessonSection {
  if (!isRecord(value) || !hasOnlyKeys(value, CANVAS_LESSON_SECTION_KEYS)) return false;
  return (
    isNonEmptyString(value.material) &&
    value.material.length <= 200 &&
    isNonEmptyString(value.section) &&
    value.section.length <= 200 &&
    isNonEmptyString(value.label) &&
    value.label.length <= 500
  );
}

function isLessonRecordId(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const [year = 0, month = 0, day = 0] = value.slice(0, 10).split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function isCanvasLessonAssign(
  value: unknown,
  course?: string,
  lesson?: string,
): value is CanvasLessonAssign {
  if (!isRecord(value) || !hasOnlyKeys(value, CANVAS_LESSON_ASSIGN_KEYS)) return false;
  if (value.learning !== null && !isLessonKey(value.learning)) return false;
  if (value.previous !== null) {
    if (!isCanvasLessonEntry(value.previous)) return false;
    if (
      course !== undefined &&
      lesson !== undefined &&
      (value.previous.course !== course || value.previous.lesson !== lesson)
    ) {
      return false;
    }
  }
  if (!Array.isArray(value.cards) || value.cards.length > CANVAS_NODE_LIMIT) return false;
  return value.cards.every((item) => isNonEmptyString(item) && item.length <= 200);
}

export function isCanvasLessonFinishBase(value: unknown): value is CanvasLessonFinish {
  if (!isRecord(value) || !hasOnlyKeys(value, CANVAS_LESSON_FINISH_KEYS)) return false;
  if (typeof value.record !== "string" || !isLessonRecordId(value.record)) return false;
  if (typeof value.at !== "string" || value.at.length === 0 || Number.isNaN(Date.parse(value.at))) return false;
  if (typeof value.undoable !== "boolean") return false;
  if (value.error !== undefined) {
    if (typeof value.error !== "string" || value.error.length === 0 || value.error.length > 1000) return false;
  }
  if (value.from !== undefined && !isCanvasFreeSection(value.from)) return false;
  if (value.partial !== undefined && value.partial !== true) return false;
  return true;
}

export function isCanvasLessonFinish(value: unknown): value is CanvasLessonFinish {
  if (!isCanvasLessonFinishBase(value)) return false;
  if (value.assign !== undefined && !isCanvasLessonAssign(value.assign)) return false;
  return true;
}

function isCanvasLessonEntryBase(value: Record<string, unknown>): boolean {
  if (!isLessonCourseSlug(value.course) || !isLessonId(value.lesson)) return false;
  if (value.courseTitle !== undefined) {
    if (typeof value.courseTitle !== "string" || value.courseTitle.trim() === "" || value.courseTitle.length > 500) {
      return false;
    }
  }
  if (typeof value.topic !== "string" || value.topic.length > 4000) return false;
  if (!Array.isArray(value.sections) || value.sections.length > CANVAS_NODE_LIMIT) return false;
  if (!value.sections.every((item) => isCanvasLessonSection(item))) return false;
  if (!Array.isArray(value.missing) || value.missing.length > CANVAS_NODE_LIMIT) return false;
  if (!value.missing.every((item) => isNonEmptyString(item) && item.length <= 500)) return false;
  if (value.teach !== undefined && !isTeachSectionState(value.teach)) return false;
  return (
    typeof value.at === "string" &&
    value.at.length > 0 &&
    !Number.isNaN(Date.parse(value.at))
  );
}

export function isCanvasLessonEntry(value: unknown): value is CanvasLessonEntry {
  if (!isRecord(value) || !hasOnlyKeys(value, CANVAS_LESSON_KEYS)) return false;
  if (!isCanvasLessonEntryBase(value)) return false;
  return value.finish === undefined || isCanvasLessonFinish(value.finish);
}

function matchesLessonKey(key: string, entry: CanvasLessonEntry): boolean {
  const at = key.indexOf("/");
  return key.slice(0, at) === entry.course && key.slice(at + 1) === entry.lesson;
}

export function isCanvasLessons(value: unknown): value is Record<string, CanvasLessonEntry> {
  if (!isRecord(value)) return false;
  const entries = Object.entries(value);
  if (entries.length > CANVAS_LESSON_LIMIT) return false;
  return entries.every(
    ([key, entry]) =>
      isLessonKey(key) && isCanvasLessonEntry(entry) && matchesLessonKey(key, entry),
  );
}

export function parseCanvasLessons(value: unknown): Record<string, CanvasLessonEntry> | null {
  if (!isRecord(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > CANVAS_LESSON_LIMIT) return null;
  const parsed: Record<string, CanvasLessonEntry> = {};
  for (const [key, raw] of entries) {
    if (!isLessonKey(key) || !isRecord(raw)) return null;
    if (!hasOnlyKeys(raw, CANVAS_LESSON_KEYS) || !isCanvasLessonEntryBase(raw)) return null;
    const base = raw as unknown as CanvasLessonEntry;
    if (!matchesLessonKey(key, base)) return null;
    if (raw.finish === undefined) {
      parsed[key] = base;
      continue;
    }
    if (!isCanvasLessonFinishBase(raw.finish)) {
      const rest = { ...raw };
      delete rest.finish;
      parsed[key] = rest as unknown as CanvasLessonEntry;
      continue;
    }
    if (
      raw.finish.assign === undefined ||
      isCanvasLessonAssign(raw.finish.assign, base.course, base.lesson)
    ) {
      parsed[key] = base;
      continue;
    }
    const finish = { ...raw.finish };
    delete finish.assign;
    parsed[key] = { ...base, finish } as CanvasLessonEntry;
  }
  return parsed;
}
