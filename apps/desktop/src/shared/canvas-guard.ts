import { CANVAS_COLORS } from "./lesson-canvas.js";
import { isAnswerXuegen } from "./canvas-ask.js";
import { isConceptPath, isConceptXuegen } from "./canvas-concept.js";
import { isCanvasCourseRequest } from "./canvas-course.js";
import {
  CANVAS_EDGE_LIMIT,
  CANVAS_LESSON_LIMIT,
  CANVAS_NODE_LIMIT,
  CANVAS_PATCH_KEYS,
  CANVAS_TEXT_LIMIT,
  CANVAS_TITLE_LIMIT,
  isCanvasId,
} from "./canvas-doc.js";
import { isLessonKey } from "./canvas-doc-types.js";
import { isCanvasFreeSection, isCanvasLessonEntry } from "./canvas-doc-lesson.js";
import { isFoldXuegen } from "./canvas-fold.js";
import { isCanvasType } from "./canvas-types.js";
import { isSidebarRequest } from "./sidebar-layout.js";

const NODE_KINDS = ["material", "card", "answer", "note", "concept", "fold"];
const EDGE_BYS = ["flow", "ai", "user"];
const NODE_TYPES = ["text", "file", "link"];
const NODE_KEYS = ["id", "type", "x", "y", "width", "height", "color", "text", "file", "url", "xuegen"];
const EDGE_KEYS = ["id", "fromNode", "toNode", "label", "color", "xuegen"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function isColor(value: unknown): boolean {
  return typeof value === "string" && (CANVAS_COLORS as readonly string[]).includes(value);
}

function isJsonValue(value: unknown, depth = 0): boolean {
  if (depth > 10) return false;
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) {
    return value.length <= 1000 && value.every((item) => isJsonValue(item, depth + 1));
  }
  if (!isRecord(value)) return false;
  const entries = Object.entries(value);
  return entries.length <= 200 && entries.every(([, item]) => isJsonValue(item, depth + 1));
}

function isNodeXuegen(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (typeof value.kind !== "string" || !NODE_KINDS.includes(value.kind)) return false;
  if (value.kind === "answer" && !isAnswerXuegen(value)) return false;
  if (value.kind === "concept" && !isConceptXuegen(value)) return false;
  if (value.kind === "fold" && !isFoldXuegen(value)) return false;
  return Object.entries(value).every(([key, item]) => key === "kind" || isJsonValue(item));
}

function isEdgeXuegen(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (typeof value.by !== "string" || !EDGE_BYS.includes(value.by)) return false;
  if (value.why !== undefined && typeof value.why !== "string") return false;
  return Object.entries(value).every(([key, item]) => key === "by" || key === "why" || isJsonValue(item));
}

function isNodeXuegenPatch(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (value.kind !== undefined && (typeof value.kind !== "string" || !NODE_KINDS.includes(value.kind))) {
    return false;
  }
  if (value.kind === "answer" && !isAnswerXuegen(value)) return false;
  if (value.kind === "concept" && !isConceptXuegen(value)) return false;
  if (value.kind === "fold" && !isFoldXuegen(value)) return false;
  if (value.open !== undefined && typeof value.open !== "boolean") return false;
  return Object.entries(value).every(([key, item]) => key === "kind" || isJsonValue(item));
}

function isEdgeXuegenPatch(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (value.by !== undefined && (typeof value.by !== "string" || !EDGE_BYS.includes(value.by))) {
    return false;
  }
  if (value.why !== undefined && typeof value.why !== "string") return false;
  return Object.entries(value).every(([key, item]) => key === "by" || key === "why" || isJsonValue(item));
}

function isNodeId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 200;
}

function isConceptNodeXuegen(xuegen: unknown, file: unknown): boolean {
  if (!isRecord(xuegen) || !isConceptXuegen(xuegen)) return false;
  return typeof file === "string" && file === xuegen.path;
}

function isDocNode(value: unknown): boolean {
  if (!isRecord(value) || !hasOnlyKeys(value, NODE_KEYS)) return false;
  if (!isNodeId(value.id) || typeof value.type !== "string" || !NODE_TYPES.includes(value.type)) return false;
  for (const key of ["x", "y", "width", "height"]) {
    if (!isFiniteNumber(value[key])) return false;
  }
  if (value.color !== undefined && !isColor(value.color)) return false;
  if (value.text !== undefined) {
    if (typeof value.text !== "string" || value.text.length > CANVAS_TEXT_LIMIT) return false;
  }
  if (value.file !== undefined && typeof value.file !== "string") return false;
  if (value.url !== undefined && typeof value.url !== "string") return false;
  const xuegen = value.xuegen;
  if (isRecord(xuegen) && xuegen.kind === "concept") {
    if (value.type !== "file" || !isConceptPath(value.file)) return false;
    if (!isConceptNodeXuegen(xuegen, value.file)) return false;
  }
  return isNodeXuegen(xuegen);
}

function isNodeSet(value: unknown): boolean {
  if (!isRecord(value) || !isNodeId(value.id)) return false;
  if (!hasOnlyKeys(value, NODE_KEYS)) return false;
  if (value.type !== undefined && (typeof value.type !== "string" || !NODE_TYPES.includes(value.type))) {
    return false;
  }
  for (const key of ["x", "y", "width", "height"]) {
    if (value[key] !== undefined && !isFiniteNumber(value[key])) return false;
  }
  if (value.color !== undefined && value.color !== null && !isColor(value.color)) return false;
  if (value.text !== undefined) {
    if (typeof value.text !== "string" || value.text.length > CANVAS_TEXT_LIMIT) return false;
  }
  if (value.file !== undefined && typeof value.file !== "string") return false;
  if (value.url !== undefined && typeof value.url !== "string") return false;
  if (value.xuegen !== undefined && !isNodeXuegenPatch(value.xuegen)) return false;
  return true;
}

function isDocEdge(value: unknown): boolean {
  if (!isRecord(value) || !hasOnlyKeys(value, EDGE_KEYS)) return false;
  if (!isNodeId(value.id) || !isNodeId(value.fromNode) || !isNodeId(value.toNode)) return false;
  if (value.label !== undefined && typeof value.label !== "string") return false;
  if (value.color !== undefined && !isColor(value.color)) return false;
  return isEdgeXuegen(value.xuegen);
}

function isEdgeSet(value: unknown): boolean {
  if (!isRecord(value) || !isNodeId(value.id)) return false;
  if (!hasOnlyKeys(value, EDGE_KEYS)) return false;
  if (value.fromNode !== undefined && !isNodeId(value.fromNode)) return false;
  if (value.toNode !== undefined && !isNodeId(value.toNode)) return false;
  if (value.label !== undefined && typeof value.label !== "string") return false;
  if (value.color !== undefined && value.color !== null && !isColor(value.color)) return false;
  if (value.xuegen !== undefined && !isEdgeXuegenPatch(value.xuegen)) return false;
  return true;
}

function isStringArray(value: unknown, limit: number): boolean {
  return Array.isArray(value) && value.length <= limit && value.every((item) => typeof item === "string" && item.length > 0);
}

const PLUGIN_KEY_RE = /^[a-z][a-z0-9-]{0,39}$/;
const PLUGIN_LIMIT = 50;

function isPluginsPatch(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const entries = Object.entries(value);
  if (entries.length > PLUGIN_LIMIT) return false;
  return entries.every(
    ([key, item]) => PLUGIN_KEY_RE.test(key) && (typeof item === "boolean" || item === null),
  );
}

function isLessonsPatch(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const entries = Object.entries(value);
  if (entries.length > CANVAS_LESSON_LIMIT) return false;
  return entries.every(([key, item]) => {
    if (!isLessonKey(key)) return false;
    if (item === null) return true;
    if (!isCanvasLessonEntry(item)) return false;
    const at = key.indexOf("/");
    return item.course === key.slice(0, at) && item.lesson === key.slice(at + 1);
  });
}

function isLearningPatch(value: unknown): boolean {
  return value === null || isLessonKey(value);
}

function isCanvasPatch(value: unknown): boolean {
  if (!isRecord(value) || !hasOnlyKeys(value, CANVAS_PATCH_KEYS)) return false;
  if (value.addNodes !== undefined) {
    if (!Array.isArray(value.addNodes) || value.addNodes.length > CANVAS_NODE_LIMIT) return false;
    if (!value.addNodes.every(isDocNode)) return false;
  }
  if (value.setNodes !== undefined) {
    if (!Array.isArray(value.setNodes) || value.setNodes.length > CANVAS_NODE_LIMIT) return false;
    if (!value.setNodes.every(isNodeSet)) return false;
  }
  if (value.removeNodes !== undefined && !isStringArray(value.removeNodes, CANVAS_NODE_LIMIT)) return false;
  if (value.raiseNodes !== undefined && !isStringArray(value.raiseNodes, CANVAS_NODE_LIMIT)) return false;
  if (value.addEdges !== undefined) {
    if (!Array.isArray(value.addEdges) || value.addEdges.length > CANVAS_EDGE_LIMIT) return false;
    if (!value.addEdges.every(isDocEdge)) return false;
  }
  if (value.setEdges !== undefined) {
    if (!Array.isArray(value.setEdges) || value.setEdges.length > CANVAS_EDGE_LIMIT) return false;
    if (!value.setEdges.every(isEdgeSet)) return false;
  }
  if (value.removeEdges !== undefined && !isStringArray(value.removeEdges, CANVAS_EDGE_LIMIT)) return false;
  if (value.title !== undefined) {
    if (typeof value.title !== "string" || value.title.length > CANVAS_TITLE_LIMIT) return false;
  }
  if (value.subject !== undefined && value.subject !== null && typeof value.subject !== "string") return false;
  if (value.placed !== undefined) {
    if (!Array.isArray(value.placed) || value.placed.length > CANVAS_NODE_LIMIT) return false;
    if (!value.placed.every((item) => isConceptPath(item))) return false;
  }
  if (value.plugins !== undefined && !isPluginsPatch(value.plugins)) return false;
  if (value.type !== undefined && value.type !== null && !isCanvasType(value.type)) return false;
  if (value.home !== undefined && value.home !== true) return false;
  if (value.lessons !== undefined && !isLessonsPatch(value.lessons)) return false;
  if (value.learning !== undefined && !isLearningPatch(value.learning)) return false;
  if (value.free !== undefined && value.free !== null && !isCanvasFreeSection(value.free)) return false;
  if (value.quiet !== undefined && value.quiet !== true) return false;
  return true;
}

export function isCanvasRequest(value: Record<string, unknown>): boolean {
  switch (value.kind) {
    case "sidebar.read":
    case "sidebar.update":
      return isSidebarRequest(value);
    case "canvas.list":
    case "canvas.trashList":
      return hasOnlyKeys(value, ["kind"]);
    case "canvas.read":
    case "canvas.trash":
    case "canvas.restore":
      return hasOnlyKeys(value, ["kind", "id"]) && typeof value.id === "string" && isCanvasId(value.id);
    case "canvas.create":
      return (
        hasOnlyKeys(value, ["kind", "title", "subject", "type"]) &&
        typeof value.title === "string" &&
        value.title.length <= CANVAS_TITLE_LIMIT &&
        (value.subject === null || typeof value.subject === "string") &&
        (value.type === undefined || isCanvasType(value.type))
      );
    case "canvas.patch":
      return (
        hasOnlyKeys(value, ["kind", "id", "patch"]) &&
        typeof value.id === "string" &&
        isCanvasId(value.id) &&
        isCanvasPatch(value.patch)
      );
    case "canvas.fromCourse":
    case "canvas.fromCoursePreview":
    case "canvas.openSubject":
    case "canvas.startLesson":
    case "canvas.sectionLessons":
    case "canvas.assignSection":
    case "canvas.unassignSection":
      return isCanvasCourseRequest(value);
    default:
      return false;
  }
}
