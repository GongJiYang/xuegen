/**
 * The `course.afterDone` flow, split out of `handler.ts` (line cap): tick one
 * 课后读 row on the course page through `course-after.mjs`'s plan staging
 * transaction (the course page is locked read-only + jj), then return the row.
 *
 * The commit rebuilds both generated boards itself (`commitInternal`), so this
 * module does not run the board steps again; the script's `jj` field stays out
 * of the protocol — the renderer only needs the row.
 */
import { resolveWorkspace } from "../../agent/environment.js";
import type { DataRequest, DataResponse } from "../../shared/data-protocol.js";
import { runScript, withToday } from "./scripts.js";

/** 「读完了」：勾课程页 `## 课后读` 第 N 条（jj 提交就是记录，不再写书页）。 */
export async function courseAfterDone(
  vault: string,
  request: Extract<DataRequest, { kind: "course.afterDone" }>,
): Promise<DataResponse> {
  const result = await runScript(
    "course/course-after.mjs",
    withToday(
      [
        "done",
        vault,
        request.course,
        "--index",
        String(request.index),
        "--workspace",
        resolveWorkspace(),
        "--json",
      ],
      request.today,
    ),
  );
  if (!result.ok) return result;
  const payload = result.data as { label?: unknown; pages?: unknown; readOn?: unknown } | null;
  return {
    ok: true,
    data: {
      course: request.course,
      index: request.index,
      label: typeof payload?.label === "string" ? payload.label : "",
      pages: typeof payload?.pages === "string" ? payload.pages : "",
      readOn: typeof payload?.readOn === "string" ? payload.readOn : request.today,
    },
  };
}
