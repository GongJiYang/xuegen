import type { Folder } from "./folders.js";
import type { SidebarEntry } from "./canvas-list.js";
import { canvasStrings, canvasTypeName } from "../canvas/strings.js";

export function entryDisplayName(entry: SidebarEntry): string {
  return entry.name === "" ? canvasStrings.untitled : entry.name;
}

export function entryLessonLabel(folder: Folder | undefined): string {
  const today = folder?.todayRows?.[0] ?? folder?.today ?? null;
  return today === null ? "" : today.label;
}

export function entryTitle(entry: SidebarEntry, folder: Folder | undefined): string {
  const parts = [entryDisplayName(entry), canvasTypeName(entry.type)];
  if (entry.isChat) {
    const date = entry.chats[0]?.date ?? "";
    if (date !== "") parts.push(date);
    return parts.join(" · ");
  }
  const lesson = entryLessonLabel(folder);
  if (lesson !== "") parts.push(lesson);
  return parts.join(" · ");
}
