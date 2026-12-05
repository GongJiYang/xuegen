/** The user's own sidebar folders, kept in localStorage (a view preference, not study state). */

import { useCallback, useState } from "react";
import type { CustomFolder } from "./folders.js";

export const FOLDERS_KEY = "xuegen.sidebar.folders";

function readFolders(): CustomFolder[] {
  try {
    const raw = window.localStorage.getItem(FOLDERS_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const folders: CustomFolder[] = [];
    for (const item of parsed) {
      if (typeof item !== "object" || item === null) continue;
      const value = item as Record<string, unknown>;
      if (typeof value.id !== "string" || typeof value.name !== "string") continue;
      const files = Array.isArray(value.files)
        ? value.files.filter((file): file is string => typeof file === "string")
        : [];
      folders.push({ id: value.id, name: value.name, files });
    }
    return folders;
  } catch {
    return [];
  }
}

function writeFolders(folders: CustomFolder[]): void {
  try {
    window.localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
  } catch {
    // Storage can be unavailable (private mode); the folders still work in memory.
  }
}

export interface CustomFoldersApi {
  folders: CustomFolder[];
  create(name: string): void;
  rename(id: string, name: string): void;
  remove(id: string): void;
  move(file: string, id: string | null): void;
}

export function useCustomFolders(): CustomFoldersApi {
  const [folders, setFolders] = useState<CustomFolder[]>(readFolders);

  const persist = useCallback((next: CustomFolder[]): void => {
    setFolders(next);
    writeFolders(next);
  }, []);

  const create = useCallback(
    (name: string): void => {
      const trimmed = name.trim();
      if (trimmed === "") return;
      persist([...folders, { id: Date.now().toString(36), name: trimmed, files: [] }]);
    },
    [folders, persist],
  );

  const rename = useCallback(
    (id: string, name: string): void => {
      const trimmed = name.trim();
      if (trimmed === "") return;
      persist(folders.map((folder) => (folder.id === id ? { ...folder, name: trimmed } : folder)));
    },
    [folders, persist],
  );

  const remove = useCallback(
    (id: string): void => {
      persist(folders.filter((folder) => folder.id !== id));
    },
    [folders, persist],
  );

  const move = useCallback(
    (file: string, id: string | null): void => {
      // A session lives in at most one user folder.
      const cleared = folders.map((folder) => ({
        ...folder,
        files: folder.files.filter((item) => item !== file),
      }));
      if (id === null) {
        persist(cleared);
        return;
      }
      persist(
        cleared.map((folder) => (folder.id === id ? { ...folder, files: [...folder.files, file] } : folder)),
      );
    },
    [folders, persist],
  );

  return { folders, create, rename, remove, move };
}
