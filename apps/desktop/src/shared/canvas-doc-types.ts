import type { CanvasColor } from "./lesson-canvas.js";
import type { TeachSectionState } from "./canvas-teach-state.js";
import type { CanvasType } from "./canvas-types.js";

export type CanvasNodeKind = "material" | "card" | "answer" | "note" | "concept" | "fold";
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

export interface CanvasFreeSection {
  material: string;
  section: string;
  label: string;
  at: string;
}

export interface CanvasLessonAssign {
  learning: string | null;
  previous: CanvasLessonEntry | null;
  cards: string[];
}

export interface CanvasLessonFinish {
  record: string;
  at: string;
  undoable: boolean;
  error?: string;
  from?: CanvasFreeSection;
  partial?: true;
  assign?: CanvasLessonAssign;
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
  worked?: string;
  placed?: string[];
  plugins?: Record<string, boolean>;
  type?: CanvasType;
  home?: true;
  lessons?: Record<string, CanvasLessonEntry>;
  learning?: string;
  free?: CanvasFreeSection;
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
  type?: CanvasType | null;
  home?: true;
  lessons?: Record<string, CanvasLessonEntry | null>;
  learning?: string | null;
  free?: CanvasFreeSection | null;
  quiet?: true;
}

export interface CanvasListItem {
  id: string;
  title: string;
  subject: string | null;
  type: CanvasType;
  created: string;
  updated: string;
  worked: string;
  nodes: number;
  home?: true;
  learning?: CanvasLearningRef;
  finished?: string[];
  broken?: true;
}

export type CanvasTrashEntry = CanvasListItem;

export type CanvasRequest =
  | { kind: "canvas.list" }
  | { kind: "canvas.read"; id: string }
  | { kind: "canvas.create"; title: string; subject: string | null; type?: CanvasType }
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
export const CANVAS_NODE_KINDS: readonly string[] = ["material", "card", "answer", "note", "concept", "fold"];
export const CANVAS_EDGE_BYS: readonly string[] = ["flow", "ai", "user"];
export const CANVAS_NODE_TYPES: readonly string[] = ["text", "file", "link"];
export const CANVAS_TOP_KEYS = ["nodes", "edges", "xuegen"];
export const CANVAS_XUEGEN_KEYS = ["version", "title", "subject", "created", "updated", "worked", "placed", "plugins", "type", "home", "lessons", "learning", "free"];
export const CANVAS_NODE_KEYS = ["id", "type", "x", "y", "width", "height", "color", "text", "file", "url", "xuegen"];
export const CANVAS_EDGE_KEYS = ["id", "fromNode", "toNode", "label", "color", "xuegen"];
export const CANVAS_PATCH_KEYS = ["addNodes", "setNodes", "removeNodes", "raiseNodes", "addEdges", "setEdges", "removeEdges", "title", "subject", "placed", "plugins", "type", "home", "lessons", "learning", "free", "quiet"];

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
