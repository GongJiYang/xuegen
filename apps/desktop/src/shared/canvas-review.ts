import { isCanvasId } from "./canvas-doc.js";
import { lessonReviewFrom, type LessonReview } from "./lesson-calls.js";
import type { TeachCard } from "./canvas-teach.js";

export type CanvasReviewAction = "check" | "fix" | "keep";

export interface CanvasReviewRequest {
  type: "canvas-review";
  requestId: string;
  canvasId: string;
  nodeId: string;
  action: CanvasReviewAction;
}

export interface CanvasReviewBefore {
  card: TeachCard;
  text?: string | undefined;
  summary?: string | undefined;
  review?: LessonReview | undefined;
}

export type CanvasReviewReply =
  | {
      type: "canvas-review-reply";
      requestId: string;
      ok: true;
      review?: LessonReview | null | undefined;
      before?: CanvasReviewBefore | undefined;
    }
  | { type: "canvas-review-reply"; requestId: string; ok: false; error: string };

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

const REVIEW_KEYS = ["verdict", "issues", "reason", "kept", "model", "same"];
const ISSUE_KEYS = ["claim", "book", "fix"];

export function canvasNodeReviewFrom(value: unknown): LessonReview | null {
  if (!isRecord(value)) return null;
  if (!Object.keys(value).every((key) => REVIEW_KEYS.includes(key))) return null;
  if (!Array.isArray(value.issues)) return null;
  if (
    !value.issues.every(
      (item) => isRecord(item) && Object.keys(item).every((key) => ISSUE_KEYS.includes(key)),
    )
  ) {
    return null;
  }
  return lessonReviewFrom(value);
}

export function isCanvasReviewRequest(value: unknown): boolean {
  if (!isRecord(value) || value.type !== "canvas-review") return false;
  const keys = ["type", "requestId", "canvasId", "nodeId", "action"];
  if (!Object.keys(value).every((key) => keys.includes(key))) return false;
  if (typeof value.requestId !== "string" || value.requestId.trim() === "") return false;
  if (typeof value.canvasId !== "string" || !isCanvasId(value.canvasId)) return false;
  if (!isShortId(value.nodeId)) return false;
  return value.action === "check" || value.action === "fix" || value.action === "keep";
}
