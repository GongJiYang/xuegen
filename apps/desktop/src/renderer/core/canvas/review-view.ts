import type { CanvasDoc, CanvasDocNode } from "@shared/canvas-doc.js";
import { isLessonKey } from "@shared/canvas-doc-types.js";
import type { LessonReview } from "@shared/lesson-calls.js";
import { materialOf } from "./material-view.js";
import type { ReviewCardState } from "./review-store.js";
import { lessonCardOf } from "./teach-view.js";

export type LessonReviewView =
  | { kind: "checking" }
  | { kind: "failed"; error: string }
  | { kind: "ok" }
  | { kind: "unchecked"; reason: string }
  | { kind: "doubt"; review: LessonReview };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function reviewableLessonCard(doc: CanvasDoc, node: CanvasDocNode): boolean {
  if (node.xuegen.kind !== "card") return false;
  if (lessonCardOf(node) === null) return false;
  const source = node.xuegen.source;
  if (!isRecord(source)) return false;
  if (typeof source.material !== "string" || typeof source.section !== "string") return false;
  const keyed = typeof node.xuegen.lesson === "string" && isLessonKey(node.xuegen.lesson);
  const free = doc.xuegen.free;
  const inFree =
    free !== undefined && free.material === source.material && free.section === source.section;
  if (!keyed && !inFree) return false;
  const materialNode = doc.nodes.find((item) => item.id === source.material);
  if (materialNode === undefined) return false;
  const material = materialOf(materialNode);
  if (material === null) return false;
  return material.sections.some((section) => section.id === source.section);
}

export function reviewViewOf(
  review: LessonReview | undefined,
  state: ReviewCardState,
): LessonReviewView | null {
  if (state.pending === "check") return { kind: "checking" };
  if (state.failed !== null && review === undefined) return { kind: "failed", error: state.failed };
  if (review === undefined) return null;
  if (review.verdict === "unchecked") {
    return { kind: "unchecked", reason: review.reason ?? "" };
  }
  if (review.kept === true || review.verdict === "ok") return { kind: "ok" };
  if (review.verdict === "doubt") return { kind: "doubt", review };
  return null;
}
