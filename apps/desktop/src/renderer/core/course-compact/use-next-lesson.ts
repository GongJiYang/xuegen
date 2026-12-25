import { useEffect, useState } from "react";
import * as client from "../client.js";
import { todayKey } from "../today.js";
import { courseTodayBySlug, openLessonOf } from "../board/course-today.js";
import type { NextLesson } from "./next-lesson-context.js";

interface NextLessonState {
  slug: string;
  closed: number;
  next: NextLesson | null;
}

/** 收课后「接着学 Dn →」要的下一节：只在这门课收过课以后去问 `course.today`（#492，与侧栏同一份）。 */
export function useNextLesson(slug: string | null, closed: number): NextLesson | null | undefined {
  const [state, setState] = useState<NextLessonState | null>(null);

  useEffect(() => {
    if (slug === null || closed === 0) return;
    let live = true;
    void client
      .data({ kind: "course.today", today: todayKey() })
      .then((result) => {
        if (!live) return;
        const map = courseTodayBySlug(result.ok ? result.data : null);
        const lesson = openLessonOf(map, slug);
        setState({
          slug,
          closed,
          next: lesson === null ? null : { id: lesson.id, date: lesson.date },
        });
      });
    return () => {
      live = false;
    };
  }, [slug, closed]);

  if (slug === null || closed === 0) return undefined;
  return state !== null && state.slug === slug && state.closed === closed ? state.next : undefined;
}
