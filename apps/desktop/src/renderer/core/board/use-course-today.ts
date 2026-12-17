/**
 * 今天这节 / 下一节的数据源（#492）：一次 `course.today`，全桌面共用。
 *
 * 与 `use-cycle` 同一套资源写法：`today` 变了重取；进刷新表后随总控/收课重拉。
 */

import { useMemo } from "react";
import type { CourseToday } from "@shared/course-today.js";
import * as client from "../client.js";
import { useBoardResource, type BoardResource } from "./use-resource.js";
import { courseTodayBySlug, type CourseTodayMap } from "./course-today.js";

/**
 * @param today   `YYYY-MM-DD` of today（调用方读表）。
 * @param enabled 没有课程语境（没打开科目页等）时传 false：不发请求，直接给空列表。
 */
export interface CourseTodayResource extends BoardResource<CourseToday[]> {
  /** slug → 这门课的今天这节 / 下一节。 */
  bySlug: CourseTodayMap;
}

export function useCourseToday(today: string, enabled = true): CourseTodayResource {
  const resource = useBoardResource(
    () => (enabled ? client.data({ kind: "course.today", today }) : Promise.resolve({ ok: true as const, data: [] })),
    [today, enabled],
  );
  const bySlug = useMemo(
    () => courseTodayBySlug(resource.state.status === "ready" ? resource.state.value : null),
    [resource.state],
  );
  return { ...resource, bySlug };
}
