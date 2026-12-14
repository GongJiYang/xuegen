import type { DataResponse } from "../../shared/data-protocol.js";
import type { CourseEndResult } from "../../shared/course-end.js";
import { resolveWorkspace } from "../../agent/environment.js";
import { runScript, withToday } from "./scripts.js";

export function courseEndArgs(vault: string, slug: string, today: string, workspace: string): string[] {
  return withToday(["end", vault, slug, "--workspace", workspace, "--json"], today);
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

export async function courseEndRun(vault: string, slug: string, today: string): Promise<DataResponse> {
  const result = await runScript(
    "course/course-close.mjs",
    courseEndArgs(vault, slug, today, resolveWorkspace()),
  );
  return result.ok ? { ok: true, data: courseEndOf(result.data, slug) } : result;
}
