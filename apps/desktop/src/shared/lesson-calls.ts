import { clip } from "./clip.js";

export interface LessonCallRequest {
  type: "lesson-call";
  requestId: string;
  sessionId?: string | undefined;
  kind: "review";
  toolCallId: string;
}

export interface LessonReviewIssue {
  claim: string;
  book: string;
  fix: string;
}

export interface LessonReview {
  verdict: "ok" | "doubt" | "unchecked";
  issues: LessonReviewIssue[];
  reason?: string;
  model: string;
  same: boolean;
}

export type LessonCallReply =
  | {
      type: "lesson-call-reply";
      requestId: string;
      toolCallId: string;
      ok: true;
      kind: "review";
      review: LessonReview;
    }
  | { type: "lesson-call-reply"; requestId: string; toolCallId: string; ok: false; error: string };

const ISSUES_MAX = 6;
const ISSUE_FIELD_MAX = 200;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

export function isLessonCallRequest(value: unknown): value is LessonCallRequest {
  if (!isRecord(value)) return false;
  if (!isNonEmptyString(value.requestId)) return false;
  if (!isNonEmptyString(value.toolCallId)) return false;
  if (value.kind !== "review") return false;
  if (value.sessionId !== undefined && typeof value.sessionId !== "string") return false;
  return true;
}

export function lessonReviewIssues(value: unknown): LessonReviewIssue[] | null {
  if (!Array.isArray(value)) return null;
  const issues: LessonReviewIssue[] = [];
  for (const raw of value) {
    if (issues.length >= ISSUES_MAX) break;
    if (!isRecord(raw)) return null;
    if (typeof raw.claim !== "string" || typeof raw.book !== "string" || typeof raw.fix !== "string")
      return null;
    issues.push({
      claim: clip(raw.claim, ISSUE_FIELD_MAX),
      book: clip(raw.book, ISSUE_FIELD_MAX),
      fix: clip(raw.fix, ISSUE_FIELD_MAX),
    });
  }
  return issues;
}

export function lessonReviewFrom(value: unknown): LessonReview | null {
  if (!isRecord(value)) return null;
  const verdict = value.verdict;
  if (verdict !== "ok" && verdict !== "doubt" && verdict !== "unchecked") return null;
  const issues = lessonReviewIssues(value.issues);
  if (issues === null) return null;
  if (typeof value.model !== "string" || typeof value.same !== "boolean") return null;
  if (value.reason !== undefined && typeof value.reason !== "string") return null;
  const normalized = verdict === "doubt" && issues.length === 0 ? "ok" : verdict;
  return {
    verdict: normalized,
    issues,
    ...(typeof value.reason === "string" ? { reason: value.reason } : {}),
    model: value.model,
    same: value.same,
  };
}
