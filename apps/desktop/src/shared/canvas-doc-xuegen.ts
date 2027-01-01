import {
  CANVAS_XUEGEN_KEYS,
  isLessonKey,
  isRecord,
  type CanvasDocRest,
  type CanvasDocXuegen,
} from "./canvas-doc-types.js";
import { isCanvasFreeSection, parseCanvasLessons } from "./canvas-doc-lesson.js";
import { isCanvasType } from "./canvas-types.js";

export function parseXuegen(rawXuegen: Record<string, unknown>, rest: CanvasDocRest): CanvasDocXuegen {
  const xuegen: CanvasDocXuegen = {
    version: 1,
    title: typeof rawXuegen.title === "string" ? rawXuegen.title : "",
    subject: typeof rawXuegen.subject === "string" ? rawXuegen.subject : null,
    created: typeof rawXuegen.created === "string" ? rawXuegen.created : "",
    updated: typeof rawXuegen.updated === "string" ? rawXuegen.updated : "",
  };
  if (typeof rawXuegen.worked === "string") xuegen.worked = rawXuegen.worked;
  if (
    Array.isArray(rawXuegen.placed) &&
    rawXuegen.placed.every((item) => typeof item === "string" && item.length > 0)
  ) {
    xuegen.placed = rawXuegen.placed as string[];
  }
  if (
    isRecord(rawXuegen.plugins) &&
    Object.values(rawXuegen.plugins).every((item) => typeof item === "boolean")
  ) {
    xuegen.plugins = rawXuegen.plugins as Record<string, boolean>;
  }
  if (isCanvasType(rawXuegen.type)) xuegen.type = rawXuegen.type;
  if (rawXuegen.home === true) xuegen.home = true;
  const lessons = parseCanvasLessons(rawXuegen.lessons);
  if (lessons !== null) xuegen.lessons = lessons;
  if (isCanvasFreeSection(rawXuegen.free)) xuegen.free = rawXuegen.free;
  if (
    typeof rawXuegen.learning === "string" &&
    isLessonKey(rawXuegen.learning) &&
    xuegen.lessons !== undefined &&
    Object.hasOwn(xuegen.lessons, rawXuegen.learning)
  ) {
    xuegen.learning = rawXuegen.learning;
  }
  for (const [key, value] of Object.entries(rawXuegen)) {
    if (!CANVAS_XUEGEN_KEYS.includes(key)) rest.xuegen[key] = value;
    else if (key === "placed" && xuegen.placed === undefined) rest.xuegen[key] = value;
    else if (key === "plugins" && xuegen.plugins === undefined) rest.xuegen[key] = value;
    else if (key === "worked" && xuegen.worked === undefined) rest.xuegen[key] = value;
    else if (key === "type" && xuegen.type === undefined) rest.xuegen[key] = value;
    else if (key === "home" && xuegen.home === undefined) rest.xuegen[key] = value;
    else if (key === "lessons" && xuegen.lessons === undefined) rest.xuegen[key] = value;
    else if (key === "learning" && xuegen.learning === undefined) rest.xuegen[key] = value;
    else if (key === "free") continue;
  }
  return xuegen;
}

export function xuegenRecord(xuegen: CanvasDocXuegen, restXuegen: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {
    version: 1,
    title: xuegen.title,
    subject: xuegen.subject,
    created: xuegen.created,
    updated: xuegen.updated,
  };
  if (xuegen.worked !== undefined) out.worked = xuegen.worked;
  if (xuegen.placed !== undefined) out.placed = xuegen.placed;
  if (xuegen.plugins !== undefined) out.plugins = xuegen.plugins;
  if (xuegen.type !== undefined) out.type = xuegen.type;
  if (xuegen.home === true) out.home = true;
  if (xuegen.lessons !== undefined && Object.keys(xuegen.lessons).length > 0) {
    out.lessons = xuegen.lessons;
  }
  if (xuegen.learning !== undefined) out.learning = xuegen.learning;
  if (xuegen.free !== undefined) out.free = xuegen.free;
  for (const [key, value] of Object.entries(restXuegen)) {
    if (!(key in out)) out[key] = value;
  }
  return out;
}
