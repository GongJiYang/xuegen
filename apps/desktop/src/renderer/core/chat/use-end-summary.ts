import { useEffect, useRef, useState } from "react";
import type { CourseRecordSummary } from "@shared/course-end.js";
import * as client from "../client.js";

interface SummaryState {
  key: string;
  value: CourseRecordSummary | null | undefined;
}

export function useEndSummary(
  slug: string | null,
  recordId: string | null,
  ready: boolean,
  refresh: unknown,
): CourseRecordSummary | null | undefined {
  const key =
    ready && slug !== null && slug !== "" && recordId !== null && recordId !== ""
      ? `${slug}\n${recordId}`
      : null;
  const [state, setState] = useState<SummaryState | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    if (key === null || slug === null || recordId === null) return;
    const id = requestId.current + 1;
    requestId.current = id;
    let live = true;
    void client.data({ kind: "course.record", slug, id: recordId }).then(
      (result) => {
        if (!live || id !== requestId.current) return;
        setState({ key, value: result.ok ? result.data : null });
      },
      () => {
        if (!live || id !== requestId.current) return;
        setState({ key, value: null });
      },
    );
    return () => {
      live = false;
    };
  }, [key, refresh, slug, recordId]);

  if (key === null) return null;
  if (state === null || state.key !== key) return undefined;
  return state.value;
}
