/**
 * 科目页数据：按科目 id 取 `subject.outline`，切成章 / 知识点视图。
 *
 * 切科目重取；没有科目（还没打开科目页）时不发请求，直接给 null。
 */

import * as client from "../client.js";
import { useBoardResource, type BoardResource } from "../board/use-resource.js";
import { todayKey } from "../today.js";
import { subjectOutlineView, type SubjectOutlineView } from "./outline-view.js";

export type SubjectOutlineResource = BoardResource<SubjectOutlineView | null>;

export function useSubjectOutline(subject: string | null): SubjectOutlineResource {
  return useBoardResource<SubjectOutlineView | null>(() => {
    if (subject === null) return Promise.resolve({ ok: true, data: null });
    const today = todayKey();
    return client.data({ kind: "subject.outline", subject, today }).then((result) =>
      result.ok ? { ok: true, data: subjectOutlineView(result.data, today) } : result,
    );
  }, [subject]);
}
