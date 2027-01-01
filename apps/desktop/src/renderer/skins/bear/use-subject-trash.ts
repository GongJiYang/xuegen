import { useCallback, useRef, useState } from "react";
import { trashedSubjects, type SidebarLayout, type SidebarLayoutOp } from "@shared/sidebar-layout.js";
import type { SidebarUpdateOutcome } from "../../core/nav/use-sidebar-layout.js";
import type { SubjectTrashView } from "../../core/nav/subject-trash.js";
import { navStrings } from "../../core/nav/strings.js";

export function useSubjectTrash(input: {
  layout: SidebarLayout | null;
  loaded: boolean;
  subjects: readonly { id: string; title: string }[];
  update(op: SidebarLayoutOp): Promise<SidebarUpdateOutcome>;
  onToast(message: string, undo?: () => void): void;
  onRestored?: (() => void) | undefined;
}): SubjectTrashView {
  const [restoring, setRestoring] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const restoringRef = useRef<string | null>(null);
  const entries = trashedSubjects(input.layout, input.subjects);
  const { update, onToast, onRestored } = input;
  const restore = useCallback(
    async (id: string): Promise<boolean> => {
      if (restoringRef.current !== null) return false;
      const entry = entries.find((item) => item.id === id);
      restoringRef.current = id;
      setRestoring(id);
      setErrors((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      try {
        const outcome = await update({ op: "restoreItem", key: `subject:${id}` });
        if (!outcome.ok) {
          setErrors((current) => ({ ...current, [id]: outcome.error }));
          return false;
        }
        onToast(navStrings.subjectRestored(entry?.title ?? id));
        onRestored?.();
        return true;
      } finally {
        restoringRef.current = null;
        setRestoring(null);
      }
    },
    [entries, onRestored, onToast, update],
  );
  return {
    status: input.loaded ? "ready" : "loading",
    entries,
    restoring,
    errors,
    restore,
  };
}
