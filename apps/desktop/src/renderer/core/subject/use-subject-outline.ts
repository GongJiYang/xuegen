/**
 * 科目页数据：按科目 id 取 `subject.outline`，切成章 / 知识点视图。
 *
 * 切科目重取；没有科目（还没打开科目页）时不发请求，直接给 null。
 * 视图与 `course.today` 合一次（「下一节」只认它，见 outline-view）。
 */

import type { SubjectOutline } from "@shared/subject-outline.js";
import * as client from "../client.js";
import { useBoardResource, type BoardResource } from "../board/use-resource.js";
import { courseTodayBySlug } from "../board/course-today.js";
import { useCourseToday } from "../board/use-course-today.js";
import { todayKey } from "../today.js";
import { subjectOutlineView, type SubjectOutlineView } from "./outline-view.js";

export type SubjectOutlineResource = BoardResource<SubjectOutlineView | null>;

export function useSubjectOutline(subject: string | null): SubjectOutlineResource {
  const today = todayKey();
  const courseToday = useCourseToday(today, subject !== null);
  const map = courseTodayBySlug(courseToday.state.status === "ready" ? courseToday.state.value : null);
  const resource = useBoardResource<SubjectOutline | null>(() => {
    if (subject === null) return Promise.resolve({ ok: true, data: null });
    return client.data({ kind: "subject.outline", subject, today });
  }, [subject, today]);
  const state = resource.state;
  if (state.status !== "ready") return { ...resource, state };
  const value = state.value === null ? null : subjectOutlineView(state.value, today, map);
  return { ...resource, state: { status: "ready", value } };
}
