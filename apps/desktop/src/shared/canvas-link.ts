import { isCanvasId } from "./canvas-doc.js";

export interface CanvasLinkRequest {
  type: "canvas-link";
  requestId: string;
  canvasId: string;
  nodeId: string;
}

export type CanvasLinkReply =
  | { type: "canvas-link-reply"; requestId: string; ok: true; edgeId: string | null }
  | { type: "canvas-link-reply"; requestId: string; ok: false; error: string };

export const LINK_LABEL_MAX = 12;
export const LINK_WHY_MAX = 160;
export const LINK_PER_SECTION_MAX = 2;
export const LINK_CONTEXT_MAX = 24000;
export const AI_LINK_COLOR = "6";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isShortId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim() !== "" &&
    value.length <= 200 &&
    !/[\r\n\0]/.test(value)
  );
}

export function isCanvasLinkRequest(value: unknown): boolean {
  if (!isRecord(value) || value.type !== "canvas-link") return false;
  const keys = ["type", "requestId", "canvasId", "nodeId"];
  if (!Object.keys(value).every((key) => keys.includes(key))) return false;
  if (typeof value.requestId !== "string" || value.requestId.trim() === "") return false;
  if (typeof value.canvasId !== "string" || !isCanvasId(value.canvasId)) return false;
  return isShortId(value.nodeId);
}
