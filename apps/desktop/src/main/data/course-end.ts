import type { DataResponse } from "../../shared/data-protocol.js";
import type {
  CourseEndResult,
  CourseFeedbackResult,
  CourseFinishResult,
  CourseRecordStatus,
  CourseUnfinishResult,
} from "../../shared/course-end.js";
import { resolveWorkspace } from "../../agent/environment.js";
import { runScript, withToday } from "./scripts.js";

export function courseEndArgs(vault: string, slug: string, today: string, workspace: string, lesson?: string): string[] {
  const args = ["end", vault, slug, "--workspace", workspace, ...(lesson === undefined ? [] : ["--lesson", lesson]), "--json"];
  return withToday(args, today);
}

export function courseEndOf(data: unknown, slug: string): CourseEndResult {
  const payload = data as { lesson?: unknown; heading?: unknown; next?: unknown } | null;
  const lesson = payload?.lesson as { id?: unknown; content?: unknown } | null | undefined;
  const next = payload?.next as { id?: unknown; date?: unknown } | null | undefined;
  return {
    slug,
    lesson: {
      id: typeof lesson?.id === "string" ? lesson.id : "",
      content: typeof lesson?.content === "string" ? lesson.content : "",
    },
    heading: typeof payload?.heading === "string" ? payload.heading : "",
    next:
      next !== null && next !== undefined && typeof next.id === "string" && typeof next.date === "string"
        ? { id: next.id, date: next.date }
        : null,
  };
}

export async function courseEndRun(vault: string, slug: string, today: string, lesson?: string): Promise<DataResponse> {
  const result = await runScript(
    "course/course-close.mjs",
    courseEndArgs(vault, slug, today, resolveWorkspace(), lesson),
  );
  return result.ok ? { ok: true, data: courseEndOf(result.data, slug) } : result;
}

export function courseFinishArgs(
  vault: string,
  slug: string,
  lesson: string,
  today: string,
  workspace: string,
  unanswered: boolean,
  left?: string,
): string[] {
  const args = [
    "finish",
    vault,
    slug,
    "--workspace",
    workspace,
    "--lesson",
    lesson,
    ...(unanswered ? ["--unanswered"] : []),
    ...(left === undefined ? [] : ["--left", left]),
    "--json",
  ];
  return withToday(args, today);
}

export function courseUnfinishArgs(vault: string, slug: string, record: string, workspace: string): string[] {
  return ["unfinish", vault, slug, "--workspace", workspace, "--record", record, "--json"];
}

export function courseRecordStatusArgs(vault: string, slug: string, record: string): string[] {
  return ["--vault", vault, "--slug", slug, "--id", record, "--status", "--json"];
}

export function courseFeedbackArgs(
  vault: string,
  slug: string,
  record: string,
  amount: string,
  level: string,
  workspace: string,
): string[] {
  return [
    "feedback",
    vault,
    slug,
    "--workspace",
    workspace,
    "--record",
    record,
    "--amount",
    amount,
    "--level",
    level,
    "--json",
  ];
}

function nextOf(value: unknown): { id: string; date: string } | null {
  const next = value as { id?: unknown; date?: unknown } | null | undefined;
  return next !== null && next !== undefined && typeof next.id === "string" && typeof next.date === "string"
    ? { id: next.id, date: next.date }
    : null;
}

export function courseFinishOf(data: unknown, slug: string): CourseFinishResult {
  const payload = data as Record<string, unknown> | null;
  const lesson = payload?.lesson as { id?: unknown; content?: unknown } | null | undefined;
  return {
    slug,
    record: typeof payload?.record === "string" ? payload.record : "",
    heading: typeof payload?.heading === "string" ? payload.heading : "",
    lesson: {
      id: typeof lesson?.id === "string" ? lesson.id : "",
      content: typeof lesson?.content === "string" ? lesson.content : "",
    },
    done: payload?.done === true,
    next: nextOf(payload?.next),
    existing: payload?.existing === true,
    undoable: payload?.undoable === true,
  };
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export function courseUnfinishOf(data: unknown): CourseUnfinishResult {
  const payload = data as Record<string, unknown> | null;
  return {
    restored: stringList(payload?.restored),
    removed: stringList(payload?.removed),
    keptCards: stringList(payload?.keptCards),
  };
}

export function courseFeedbackOf(data: unknown, slug: string): CourseFeedbackResult {
  const payload = data as Record<string, unknown> | null;
  return {
    slug,
    record: typeof payload?.record === "string" ? payload.record : "",
    amount: typeof payload?.amount === "string" ? payload.amount : "",
    level: typeof payload?.level === "string" ? payload.level : "",
    changed: payload?.changed === true,
    undoable: payload?.undoable === true,
  };
}

export function courseRecordStatusOf(data: unknown): CourseRecordStatus {
  const payload = data as Record<string, unknown> | null;
  const summary = payload?.summary as CourseRecordStatus["summary"];
  const feedback = payload?.feedback as { amount?: unknown; level?: unknown } | null | undefined;
  return {
    exists: payload?.exists === true,
    pending: payload?.pending === true,
    done: payload?.done === true,
    verified: payload?.verified === true,
    left: typeof payload?.left === "string" ? payload.left : null,
    summary: summary === undefined || summary === null ? null : summary,
    text: typeof payload?.text === "string" ? payload.text : null,
    feedback:
      feedback !== null &&
      feedback !== undefined &&
      typeof feedback.amount === "string" &&
      typeof feedback.level === "string"
        ? { amount: feedback.amount, level: feedback.level }
        : null,
  };
}

export function courseCloseReason(error: string): string {
  const marker = "course-close:";
  const at = error.indexOf(marker);
  return at === -1 ? error : error.slice(at + marker.length).trim();
}

export async function courseFinishRun(vault: string, request: {
  slug: string;
  lesson: string;
  today: string;
  unanswered: boolean;
  left?: string;
}): Promise<DataResponse> {
  const result = await runScript(
    "course/course-close.mjs",
    courseFinishArgs(
      vault,
      request.slug,
      request.lesson,
      request.today,
      resolveWorkspace(),
      request.unanswered,
      request.left,
    ),
  );
  if (!result.ok) return { ...result, error: courseCloseReason(result.error) };
  return { ok: true, data: courseFinishOf(result.data, request.slug) };
}

export async function courseUnfinishRun(vault: string, slug: string, record: string): Promise<DataResponse> {
  const result = await runScript(
    "course/course-close.mjs",
    courseUnfinishArgs(vault, slug, record, resolveWorkspace()),
  );
  if (!result.ok) return { ...result, error: courseCloseReason(result.error) };
  return { ok: true, data: courseUnfinishOf(result.data) };
}

export async function courseRecordStatusRun(vault: string, slug: string, record: string): Promise<DataResponse> {
  const result = await runScript("course/record-summary.mjs", courseRecordStatusArgs(vault, slug, record));
  return result.ok ? { ok: true, data: courseRecordStatusOf(result.data) } : result;
}

export async function courseFeedbackRun(vault: string, request: {
  slug: string;
  record: string;
  amount: string;
  level: string;
}): Promise<DataResponse> {
  const result = await runScript(
    "course/course-close.mjs",
    courseFeedbackArgs(
      vault,
      request.slug,
      request.record,
      request.amount,
      request.level,
      resolveWorkspace(),
    ),
  );
  if (!result.ok) return { ...result, error: courseCloseReason(result.error) };
  return { ok: true, data: courseFeedbackOf(result.data, request.slug) };
}
