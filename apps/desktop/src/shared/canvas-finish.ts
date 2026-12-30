import { isCanvasId } from "./canvas-doc.js";
import { isLessonKey } from "./canvas-doc-types.js";

export type CanvasFinishAction = "write" | "stop" | "status";
export type CanvasFinishState = "written" | "writing" | "idle";

export interface CanvasFinishRequest {
  type: "canvas-finish";
  requestId: string;
  canvasId: string;
  lesson: string;
  record: string;
  action: CanvasFinishAction;
}

export type CanvasFinishReply =
  | { type: "canvas-finish-reply"; requestId: string; ok: true; state: CanvasFinishState }
  | { type: "canvas-finish-reply"; requestId: string; ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRealDate(value: string): boolean {
  const [year = 0, month = 0, day = 0] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function isRecordId(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  return isRealDate(value.slice(0, 10));
}

export function isCanvasFinishRequest(value: unknown): value is CanvasFinishRequest {
  if (!isRecord(value) || value.type !== "canvas-finish") return false;
  const keys = ["type", "requestId", "canvasId", "lesson", "record", "action"];
  if (!Object.keys(value).every((key) => keys.includes(key))) return false;
  if (typeof value.requestId !== "string" || value.requestId.trim() === "") return false;
  if (typeof value.canvasId !== "string" || !isCanvasId(value.canvasId)) return false;
  if (typeof value.lesson !== "string" || !isLessonKey(value.lesson)) return false;
  if (!isRecordId(value.record)) return false;
  return value.action === "write" || value.action === "stop" || value.action === "status";
}
