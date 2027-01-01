import { useRef, useState } from "react";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";

export interface EntryRenameActions {
  onRename(id: string, title: string): void;
  onRenameSubject?(id: string, title: string): Promise<unknown> | void;
  canRenameSubject?(id: string): boolean;
}

export function canRenameEntry(entry: SidebarEntry): boolean {
  if (entry.isChat) return false;
  if (entry.key.startsWith("course:")) return false;
  if (entry.key.startsWith("subject:")) return entry.subjectId !== null;
  return entry.canvasId !== null;
}

export function useSidebarEntryRename(actions: EntryRenameActions): {
  renamingKey: string | null;
  draft: string;
  setDraft(value: string): void;
  startRename(entry: SidebarEntry): void;
  commitRename(entry: SidebarEntry): void;
  cancelRename(): void;
} {
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const doneRef = useRef(false);
  const startRename = (entry: SidebarEntry): void => {
    if (!canRenameEntry(entry)) return;
    if (entry.key.startsWith("subject:") && entry.subjectId !== null && actions.canRenameSubject?.(entry.subjectId) === false) return;
    doneRef.current = false;
    setDraft(entry.name);
    setRenamingKey(entry.key);
  };
  const commitRename = (entry: SidebarEntry): void => {
    if (doneRef.current) return;
    doneRef.current = true;
    setRenamingKey(null);
    const title = draft.trim();
    if (title === entry.name) return;
    if (entry.key.startsWith("subject:")) {
      if (title === "" || entry.subjectId === null) return;
      if (actions.canRenameSubject?.(entry.subjectId) === false) return;
      void actions.onRenameSubject?.(entry.subjectId, title);
      return;
    }
    if (title === "" && entry.name === "") return;
    if (entry.canvasId !== null) actions.onRename(entry.canvasId, title);
  };
  const cancelRename = (): void => {
    doneRef.current = true;
    setRenamingKey(null);
  };
  return { renamingKey, draft, setDraft, startRename, commitRename, cancelRename };
}
