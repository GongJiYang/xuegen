import type { SidebarEntry } from "./canvas-list.js";
import type { FolderRow } from "./folders.js";

export function filterCanvasList(
  entries: readonly SidebarEntry[],
  query: string,
  untitled: string,
): { entry: SidebarEntry; chats: FolderRow[] }[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return entries.map((entry) => ({ entry, chats: [] }));
  const result: { entry: SidebarEntry; chats: FolderRow[] }[] = [];
  for (const entry of entries) {
    const name = entry.name === "" ? untitled : entry.name;
    const nameMatches = name.toLowerCase().includes(needle);
    const chats = entry.chats.filter((chat) => chat.title.toLowerCase().includes(needle));
    if (nameMatches || chats.length > 0) result.push({ entry, chats });
  }
  return result;
}
