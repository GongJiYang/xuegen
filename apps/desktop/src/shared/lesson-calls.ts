import { clip } from "./clip.js";
import {
  canvasStateFrom,
  emptyCanvasState,
  LESSON_CANVAS_CUSTOM_TYPE,
  type CanvasState,
} from "./lesson-canvas.js";

export const LESSON_QUESTION_MAX = 300;
export const LESSON_ANSWER_MAX = 1200;
export const CANVAS_CALL_ID = "canvas";

interface LessonCallBase {
  type: "lesson-call";
  requestId: string;
  sessionId?: string | undefined;
  toolCallId: string;
}

export type LessonCallRequest =
  | (LessonCallBase & { kind: "review" })
  | (LessonCallBase & { kind: "ask"; paragraph: number; question: string })
  | (LessonCallBase & { kind: "canvas-load" })
  | (LessonCallBase & { kind: "canvas-save"; state: CanvasState });

export type LessonAskRequest = Extract<LessonCallRequest, { kind: "ask" }>;

export interface LessonReviewIssue {
  claim: string;
  book: string;
  fix: string;
}

export interface LessonReview {
  verdict: "ok" | "doubt" | "unchecked";
  issues: LessonReviewIssue[];
  reason?: string;
  kept?: boolean;
  model: string;
  same: boolean;
}

export interface LessonNote {
  paragraph: number;
  question: string;
  answer: string;
  at: string;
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
  | {
      type: "lesson-call-reply";
      requestId: string;
      toolCallId: string;
      ok: true;
      kind: "ask";
      note: LessonNote;
    }
  | {
      type: "lesson-call-reply";
      requestId: string;
      toolCallId: string;
      ok: true;
      kind: "canvas";
      state: CanvasState;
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
  if (value.sessionId !== undefined && typeof value.sessionId !== "string") return false;
  if (value.kind === "review") return true;
  if (value.kind === "canvas-load") return true;
  if (value.kind === "canvas-save") {
    if (!isRecord(value.state)) return false;
    try {
      const text = JSON.stringify(value.state);
      return typeof text === "string" && text.length <= 1_000_000;
    } catch {
      return false;
    }
  }
  if (value.kind !== "ask") return false;
  if (typeof value.paragraph !== "number") return false;
  if (!Number.isInteger(value.paragraph) || value.paragraph < 0) return false;
  if (!isNonEmptyString(value.question)) return false;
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
  if (value.kept !== undefined && typeof value.kept !== "boolean") return null;
  const normalized = verdict === "doubt" && issues.length === 0 ? "ok" : verdict;
  return {
    verdict: normalized,
    issues,
    ...(typeof value.reason === "string" ? { reason: value.reason } : {}),
    ...(typeof value.kept === "boolean" ? { kept: value.kept } : {}),
    model: value.model,
    same: value.same,
  };
}

export function lessonNoteFrom(value: unknown): LessonNote | null {
  if (!isRecord(value)) return null;
  const paragraph = value.paragraph;
  if (typeof paragraph !== "number" || !Number.isInteger(paragraph) || paragraph < 0) return null;
  if (!isNonEmptyString(value.question) || !isNonEmptyString(value.answer)) return null;
  if (typeof value.at !== "string" || Number.isNaN(Date.parse(value.at))) return null;
  return {
    paragraph,
    question: clip(value.question.trim(), LESSON_QUESTION_MAX),
    answer: clip(value.answer.trim(), LESSON_ANSWER_MAX),
    at: value.at,
  };
}

export interface LessonAskEntry {
  toolCallId: string;
  note: LessonNote;
}

export function lessonAskFrom(value: unknown): LessonAskEntry | null {
  if (!isRecord(value)) return null;
  if (value.type !== "custom" || value.customType !== "xuegen.lesson-ask") return null;
  const data = value.data;
  if (!isRecord(data) || !isNonEmptyString(data.toolCallId)) return null;
  const note = lessonNoteFrom(data.note);
  if (note === null) return null;
  return { toolCallId: data.toolCallId, note };
}

export function lessonNotesFromEntries(entries: readonly unknown[], toolCallId: string): LessonNote[] {
  const notes: LessonNote[] = [];
  for (const entry of entries) {
    const parsed = lessonAskFrom(entry);
    if (parsed === null || parsed.toolCallId !== toolCallId) continue;
    notes.push(parsed.note);
  }
  return notes;
}

export function isLessonCallReply(value: unknown): value is LessonCallReply {
  if (!isRecord(value)) return false;
  if (value.type !== "lesson-call-reply") return false;
  if (!isNonEmptyString(value.requestId) || !isNonEmptyString(value.toolCallId)) return false;
  if (value.ok === false) return typeof value.error === "string";
  if (value.ok !== true) return false;
  if (value.kind === "canvas") return isRecord(value.state);
  if (value.kind === "review") return lessonReviewFrom(value.review) !== null;
  if (value.kind === "ask") return lessonNoteFrom(value.note) !== null;
  return false;
}

export function canvasStateFromEntries(entries: readonly unknown[]): CanvasState {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index];
    if (!isRecord(entry)) continue;
    if (entry.type !== "custom" || entry.customType !== LESSON_CANVAS_CUSTOM_TYPE) continue;
    const data = isRecord(entry.data) ? entry.data : null;
    return canvasStateFrom(data?.state);
  }
  return emptyCanvasState();
}
