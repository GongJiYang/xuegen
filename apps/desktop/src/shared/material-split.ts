import { isCanvasId } from "./canvas-doc.js";

export interface MaterialSplitRequest {
  type: "material-split";
  requestId: string;
  canvasId: string;
  nodeId: string;
}

export type MaterialSplitReply =
  | { type: "material-split-reply"; requestId: string; ok: true }
  | { type: "material-split-reply"; requestId: string; ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isMaterialSplitRequest(value: Record<string, unknown>): boolean {
  if (!isRecord(value) || value.type !== "material-split") return false;
  if (!Object.keys(value).every((key) => ["type", "requestId", "canvasId", "nodeId"].includes(key))) return false;
  if (typeof value.requestId !== "string" || value.requestId.trim() === "") return false;
  if (typeof value.canvasId !== "string" || !isCanvasId(value.canvasId)) return false;
  if (typeof value.nodeId !== "string" || value.nodeId.length === 0 || value.nodeId.length > 200) return false;
  return !/[\r\n\0]/.test(value.nodeId);
}

export function isMaterialSplitRequestRecord(value: unknown): value is MaterialSplitRequest {
  return isRecord(value) && isMaterialSplitRequest(value);
}
