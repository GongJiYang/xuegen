import type { SidebarImportFolder } from "@shared/sidebar-layout.js";

export const LEGACY_FOLDERS_KEY = "xuegen.sidebar.folders";
export const IMPORTED_FOLDERS_KEY = "xuegen.sidebar.folders.imported";

export function readLegacyFolders(): SidebarImportFolder[] {
  try {
    const raw = window.localStorage.getItem(LEGACY_FOLDERS_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const folders: SidebarImportFolder[] = [];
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

export function markLegacyFoldersImported(): void {
  try {
    const raw = window.localStorage.getItem(LEGACY_FOLDERS_KEY);
    if (raw === null) return;
    window.localStorage.setItem(IMPORTED_FOLDERS_KEY, raw);
    window.localStorage.removeItem(LEGACY_FOLDERS_KEY);
  } catch {
    return;
  }
}
