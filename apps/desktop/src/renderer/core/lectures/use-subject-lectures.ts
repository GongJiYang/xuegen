/**
 * 科目页「讲义」页签的数据（#414 4/4）：一个科目的原文与讲义列表。
 *
 * 切科目重取；没有科目时不发请求，直接给 null。
 */

import type { SubjectLectures } from "@shared/lectures.js";
import * as client from "../client.js";
import { useBoardResource, type BoardResource } from "../board/use-resource.js";

export type SubjectLecturesResource = BoardResource<SubjectLectures | null>;

export function useSubjectLectures(subject: string | null): SubjectLecturesResource {
  return useBoardResource<SubjectLectures | null>(() => {
    if (subject === null) return Promise.resolve({ ok: true, data: null });
    return client.data({ kind: "lectures.list", subject });
  }, [subject]);
}
