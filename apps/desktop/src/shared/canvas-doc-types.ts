import type { CanvasColor } from "./lesson-canvas.js";
import { isTeachSectionState } from "./canvas-teach-state.js";
import type { TeachSectionState } from "./canvas-teach-state.js";

export type CanvasNodeKind = "material" | "card" | "answer" | "note" | "concept";
export type CanvasNodeType = "text" | "file" | "link";
export type CanvasEdgeBy = "flow" | "ai" | "user";

export interface CanvasNodeXuegen {
  kind: CanvasNodeKind;
  [key: string]: unknown;
}

export interface CanvasEdgeXuegen {
  by: CanvasEdgeBy;
  why?: string;
  [key: string]: unknown;
}

export interface CanvasDocNode {
  id: string;
  type: CanvasNodeType;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: CanvasColor;
  text?: string;
  file?: string;
  url?: string;
  xuegen: CanvasNodeXuegen;
}

export interface CanvasDocEdge {
  id: string;
  fromNode: string;
  toNode: string;
  label?: string;
  color?: CanvasColor;
  xuegen: CanvasEdgeXuegen;
}

export interface CanvasLessonSection {
  material: string;
  section: string;
  label: string;
}

export interface CanvasLessonFinish {
  record: string;
  at: string;
  undoable: boolean;
  error?: string;
}

export interface CanvasLessonEntry {
  course: string;
  lesson: string;
  courseTitle?: string;
  topic: string;
  sections: CanvasLessonSection[];
  missing: string[];
  at: string;
  teach?: TeachSectionState;
  finish?: CanvasLessonFinish;
}

export interface CanvasLearningRef {
  course: string;
  lesson: string;
  topic: string;
}

export interface CanvasDocXuegen {
  version: 1;
  title: string;
  subject: string | null;
  created: string;
  updated: string;
  placed?: string[];
  plugins?: Record<string, boolean>;
  home?: true;
  lessons?: Record<string, CanvasLessonEntry>;
  learning?: string;
}

export type CanvasOrderEntry = { kind: "node"; id: string } | { kind: "raw"; raw: Record<string, unknown> };

export interface CanvasDocRest {
  top: Record<string, unknown>;
  xuegen: Record<string, unknown>;
  nodeFields: Record<string, Record<string, unknown>>;
  edgeFields: Record<string, Record<string, unknown>>;
  rawEdges: Record<string, unknown>[];
  order: CanvasOrderEntry[];
}

export interface CanvasDoc {
  nodes: CanvasDocNode[];
  edges: CanvasDocEdge[];
  xuegen: CanvasDocXuegen;
  rest: CanvasDocRest;
}

export interface CanvasNodePatch {
  id: string;
  [key: string]: unknown;
}

export interface CanvasEdgePatch {
  id: string;
  [key: string]: unknown;
}

export interface CanvasPatch {
  addNodes?: CanvasDocNode[];
  setNodes?: CanvasNodePatch[];
  removeNodes?: string[];
  raiseNodes?: string[];
  addEdges?: CanvasDocEdge[];
  setEdges?: CanvasEdgePatch[];
  removeEdges?: string[];
  title?: string;
  subject?: string | null;
  placed?: string[];
  plugins?: Record<string, boolean | null>;
  home?: true;
  lessons?: Record<string, CanvasLessonEntry | null>;
  learning?: string | null;
}

export interface CanvasListItem {
  id: string;
  title: string;
  subject: string | null;
  created: string;
  updated: string;
  nodes: number;
  home?: true;
  learning?: CanvasLearningRef;
  broken?: true;
}

export type CanvasTrashEntry = CanvasListItem;

export type CanvasRequest =
  | { kind: "canvas.list" }
  | { kind: "canvas.read"; id: string }
  | { kind: "canvas.create"; title: string; subject: string | null }
  | { kind: "canvas.patch"; id: string; patch: CanvasPatch }
  | { kind: "canvas.trash"; id: string }
  | { kind: "canvas.trashList" }
  | { kind: "canvas.restore"; id: string };

export interface CanvasResults {
  "canvas.list": CanvasListItem[];
  "canvas.read": CanvasDoc;
  "canvas.create": { id: string; doc: CanvasDoc };
  "canvas.patch": { doc: CanvasDoc; changed: boolean };
  "canvas.trash": { id: string; file: string };
  "canvas.trashList": CanvasTrashEntry[];
  "canvas.restore": { id: string; file: string };
}

export const CANVAS_NODE_LIMIT = 2000;
export const CANVAS_EDGE_LIMIT = 4000;
export const CANVAS_TEXT_LIMIT = 20000;
export const CANVAS_TITLE_LIMIT = 80;
export const CANVAS_LESSON_LIMIT = 500;

export const CANVAS_COLORS_LIST: readonly string[] = ["1", "2", "3", "4", "5", "6"];
export const CANVAS_NODE_KINDS: readonly string[] = ["material", "card", "answer", "note", "concept"];
export const CANVAS_EDGE_BYS: readonly string[] = ["flow", "ai", "user"];
export const CANVAS_NODE_TYPES: readonly string[] = ["text", "file", "link"];
export const CANVAS_TOP_KEYS = ["nodes", "edges", "xuegen"];
export const CANVAS_XUEGEN_KEYS = ["version", "title", "subject", "created", "updated", "placed", "plugins", "home", "lessons", "learning"];
export const CANVAS_NODE_KEYS = ["id", "type", "x", "y", "width", "height", "color", "text", "file", "url", "xuegen"];
export const CANVAS_EDGE_KEYS = ["id", "fromNode", "toNode", "label", "color", "xuegen"];
export const CANVAS_PATCH_KEYS = ["addNodes", "setNodes", "removeNodes", "raiseNodes", "addEdges", "setEdges", "removeEdges", "title", "subject", "placed", "plugins", "home", "lessons", "learning"];
export const CANVAS_LESSON_KEYS = ["course", "lesson", "courseTitle", "topic", "sections", "missing", "at", "teach", "finish"];
export const CANVAS_LESSON_FINISH_KEYS = ["record", "at", "undoable", "error"];
export const CANVAS_LESSON_SECTION_KEYS = ["material", "section", "label"];

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isCanvasColor(value: unknown): value is CanvasColor {
  return typeof value === "string" && CANVAS_COLORS_LIST.includes(value);
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

export function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

export function isLessonCourseSlug(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9][a-z0-9-]*$/.test(value);
}

export function isLessonId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim() !== "" &&
    value.length <= 200 &&
    !value.includes("/") &&
    !/[\r\n\0]/.test(value)
  );
}

export function isLessonKey(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const at = value.indexOf("/");
  if (at <= 0) return false;
  return isLessonCourseSlug(value.slice(0, at)) && isLessonId(value.slice(at + 1));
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

export function isCanvasLessonFinish(value: unknown): value is CanvasLessonFinish {
  if (!isRecord(value) || !hasOnlyKeys(value, CANVAS_LESSON_FINISH_KEYS)) return false;
  if (typeof value.record !== "string" || !isLessonRecordId(value.record)) return false;
  if (typeof value.at !== "string" || value.at.length === 0 || Number.isNaN(Date.parse(value.at))) return false;
  if (typeof value.undoable !== "boolean") return false;
  if (value.error !== undefined) {
    if (typeof value.error !== "string" || value.error.length === 0 || value.error.length > 1000) return false;
  }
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
    if (raw.finish === undefined || isCanvasLessonFinish(raw.finish)) {
      parsed[key] = base;
      continue;
    }
    const rest = { ...raw };
    delete rest.finish;
    parsed[key] = rest as unknown as CanvasLessonEntry;
  }
  return parsed;
}

export function emptyRest(): CanvasDocRest {
  return { top: {}, xuegen: {}, nodeFields: {}, edgeFields: {}, rawEdges: [], order: [] };
}

export function cloneValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function orderedXuegen(source: Record<string, unknown>, first: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of first) {
    if (source[key] !== undefined) out[key] = source[key];
  }
  for (const [key, value] of Object.entries(source)) {
    if (!first.includes(key)) out[key] = value;
  }
  return out;
}
