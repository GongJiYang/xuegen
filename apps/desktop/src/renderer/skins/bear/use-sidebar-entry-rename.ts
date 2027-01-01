import { useRef, useState } from "react";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";

export function useSidebarEntryRename(onRename: (id: string, title: string) => void): {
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
    doneRef.current = false;
    setDraft(entry.name);
    setRenamingKey(entry.key);
  };
  const commitRename = (entry: SidebarEntry): void => {
    if (doneRef.current) return;
    doneRef.current = true;
    setRenamingKey(null);
    if (entry.canvasId !== null) onRename(entry.canvasId, draft.trim());
  };
  const cancelRename = (): void => {
    doneRef.current = true;
    setRenamingKey(null);
  };
  return { renamingKey, draft, setDraft, startRename, commitRename, cancelRename };
}
