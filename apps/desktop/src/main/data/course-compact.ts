/**
 * The `course.compactPreview` / `course.compactApply` routes: run
 * `course-schedule.mjs compact` on one course page. Preview is read-only;
 * apply adds `--write` and the script unlocks / locks the page itself.
 */

import { join } from "node:path";
import type { CourseCompactRequest } from "../../shared/course-compact.js";
import type { DataResponse } from "../../shared/data-protocol.js";
import { runScript } from "./scripts.js";

export function courseCompactRun(
  vault: string,
  request: CourseCompactRequest,
): Promise<DataResponse> {
  const file = join(vault, "wiki", "courses", `${request.slug}.md`);
  const args = ["compact", file, "--today", request.today, "--json"];
  if (request.keepDates === true) args.push("--keep-dates");
  if (request.kind === "course.compactApply") args.push("--write");
  return runScript("course/course-schedule.mjs", args);
}
