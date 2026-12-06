import { useEffect, useState } from "react";
import * as client from "../client.js";
import { todayKey } from "../today.js";

interface NextLessonState {
  slug: string;
  closed: number;
  next: string | null;
}

/** 收课后「接着学 Dn →」要的下一节：只在这门课收过课以后去问脚本。 */
export function useNextLesson(slug: string | null, closed: number): string | null {
  const [state, setState] = useState<NextLessonState | null>(null);

  useEffect(() => {
    if (slug === null || closed === 0) return;
    let live = true;
    void client
      .data({ kind: "course.compactPreview", slug, today: todayKey() })
      .then((result) => {
        if (!live) return;
        setState({ slug, closed, next: result.ok ? (result.data.next?.id ?? null) : null });
      });
    return () => {
      live = false;
    };
  }, [slug, closed]);

  if (slug === null || closed === 0) return null;
  return state !== null && state.slug === slug && state.closed === closed ? state.next : null;
}
