import { useEffect, useRef } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import { getGradeEntries, subscribeGrade } from "../../core/canvas/grade-store.js";

export function useCanvasPageGradeReload(reload: () => Promise<CanvasDoc | null>): void {
  const reloadRef = useRef(reload);
  useEffect(() => {
    reloadRef.current = reload;
  }, [reload]);
  useEffect(() => {
    const seen = new Map<string, number>();
    for (const entry of getGradeEntries()) seen.set(entry.key, entry.replySeq);
    return subscribeGrade(() => {
      for (const entry of getGradeEntries()) {
        const previous = seen.get(entry.key) ?? 0;
        if (entry.replySeq === previous) continue;
        seen.set(entry.key, entry.replySeq);
        if (entry.lastReply?.ok === true) reloadRef.current();
      }
    });
  }, []);
}
