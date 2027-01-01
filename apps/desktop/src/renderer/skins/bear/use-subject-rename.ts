import { useCallback, useRef } from "react";
import type { SubjectRenameName } from "@shared/subject-structure.js";
import * as client from "../../core/client.js";
import { navStrings } from "../../core/nav/strings.js";
import { plainReason } from "../../core/nav/use-create-subject.js";

function reasonOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function useSubjectRename(input: {
  titleOf(id: string): string | null;
  setTitle(id: string, title: string): void;
  onToast(message: string, undo?: () => void): void;
  onClearToast(): void;
  onLibraryReload(): void;
}): { onRenameSubject(id: string, title: string): Promise<boolean> } {
  const { titleOf, setTitle, onToast, onClearToast, onLibraryReload } = input;
  const pendingRef = useRef(new Set<string>());
  const restore = useCallback(
    async (id: string, before: SubjectRenameName): Promise<void> => {
      try {
        const result = await client.data({ kind: "subject.rename", id, title: before.title, restore: before });
        if (!result.ok) {
          onToast(navStrings.renameFailed(plainReason(result.error)));
          return;
        }
        setTitle(id, result.data.after.title);
        onClearToast();
        onLibraryReload();
      } catch (reason: unknown) {
        onToast(navStrings.renameFailed(plainReason(reasonOf(reason))));
      }
    },
    [onClearToast, onLibraryReload, onToast, setTitle],
  );
  const onRenameSubject = useCallback(
    async (id: string, rawTitle: string): Promise<boolean> => {
      const title = rawTitle.trim();
      if (title === "" || pendingRef.current.has(id)) return false;
      pendingRef.current.add(id);
      const currentTitle = titleOf(id);
      setTitle(id, title);
      try {
        const result = await client.data({ kind: "subject.rename", id, title });
        if (!result.ok) {
          if (currentTitle !== null) setTitle(id, currentTitle);
          onToast(navStrings.renameFailed(plainReason(result.error)));
          return false;
        }
        const data = result.data;
        const nextTitle = data.after.title;
        setTitle(id, nextTitle);
        const short = data.after.short;
        const message =
          short !== null && short !== "" && short !== nextTitle
            ? navStrings.renamedWithShort(nextTitle, short)
            : navStrings.renamed(nextTitle);
        onToast(message, () => {
          void restore(id, data.before);
        });
        onLibraryReload();
        return true;
      } catch (reason: unknown) {
        if (currentTitle !== null) setTitle(id, currentTitle);
        onToast(navStrings.renameFailed(plainReason(reasonOf(reason))));
        return false;
      } finally {
        pendingRef.current.delete(id);
      }
    },
    [onLibraryReload, onToast, restore, setTitle, titleOf],
  );
  return { onRenameSubject };
}
