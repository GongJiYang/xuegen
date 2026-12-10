import { resolveWorkspace } from "../../agent/environment.js";
import type { DataRequest, DataResponse } from "../../shared/data-protocol.js";
import { runScript, withToday } from "./scripts.js";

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
