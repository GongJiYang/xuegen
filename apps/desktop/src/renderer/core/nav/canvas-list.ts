import type { CanvasListItem } from "@shared/canvas-doc.js";
import { applyLayout, type SidebarLayout } from "@shared/sidebar-layout.js";
import type { CanvasType } from "@shared/canvas-types.js";
import { pickSubjectHomeCanvas } from "@shared/canvas-home.js";
import { compareText } from "../../../shared/text-order.js";
import type { Folder, FolderRow } from "./folders.js";
import type { NavPage } from "./use-nav-page.js";
import { navStrings } from "./strings.js";

export interface SidebarEntry {
  key: string;
  type: CanvasType;
  name: string;
  canvasId: string | null;
  subjectId: string | null;
  broken: boolean;
  usedAt: number | null;
  today: boolean;
  waiting: string | null;
  busy: boolean;
  chats: FolderRow[];
  open: "canvas" | "subject" | "lesson" | "chat" | "none";
}

export function sidebarCanvasItems(
  items: readonly CanvasListItem[],
  subjectIds: readonly string[] | null,
): CanvasListItem[] {
  const selected = new Set<string>();
  for (const item of items) {
    if (item.broken === true || item.home !== true || item.subject === null) continue;
    const best = pickSubjectHomeCanvas(items, item.subject);
    if (best !== null) selected.add(best.id);
  }
  return items.filter((item) => {
    if (!selected.has(item.id)) return true;
    if (subjectIds === null) return false;
    return item.subject === null || !subjectIds.includes(item.subject);
  });
}

function parseCanvasTime(value: string): number | null {
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function parseChatTime(row: FolderRow): number | null {
  const dayMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(row.day);
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(row.time);
  if (dayMatch === null || timeMatch === null) return null;
  const year = Number(dayMatch[1]);
  const month = Number(dayMatch[2]);
  const day = Number(dayMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  const date = new Date(year, month - 1, day, hour, minute);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute
  ) {
    return null;
  }
  return date.getTime();
}

function latestChatTime(rows: readonly FolderRow[]): number | null {
  let latest: number | null = null;
  for (const row of rows) {
    const time = parseChatTime(row);
    if (time !== null && (latest === null || time > latest)) latest = time;
  }
  return latest;
}

function laterTime(left: number | null, right: number | null): number | null {
  if (left === null) return right;
  if (right === null) return left;
  return Math.max(left, right);
}

function waitingFile(rows: readonly FolderRow[]): string | null {
  let best: FolderRow | null = null;
  let bestTime: number | null = null;
  for (const row of rows) {
    if (row.waiting !== true) continue;
    const time = parseChatTime(row);
    if (best === null) {
      best = row;
      bestTime = time;
      continue;
    }
    if (time !== null && (bestTime === null || time > bestTime)) {
      best = row;
      bestTime = time;
    }
  }
  return best?.file ?? null;
}

function folderBusy(folder: Folder): boolean {
  if (folder.rows.some((row) => row.busy)) return true;
  const todays = [...(folder.todayRows ?? []), ...(folder.today === null ? [] : [folder.today])];
  return todays.some((row) => row.busy);
}

function subjectEntry(folder: Folder, canvases: readonly CanvasListItem[]): SidebarEntry {
  const subjectId = folder.key.slice("subject:".length);
  const canvas = pickSubjectHomeCanvas(canvases, subjectId);
  const usedAt = laterTime(
    canvas === null ? null : parseCanvasTime(canvas.worked),
    latestChatTime(folder.rows),
  );
  return {
    key: folder.key,
    type: canvas === null ? "book" : canvas.type,
    name: folder.name,
    canvasId: canvas === null ? null : canvas.id,
    subjectId,
    broken: canvas?.broken === true,
    usedAt,
    today: folder.dot === "today",
    waiting: waitingFile(folder.rows),
    busy: folderBusy(folder),
    chats: [...folder.rows],
    open: "subject",
  };
}

function courseEntry(folder: Folder): SidebarEntry {
  const hasLesson = folder.today !== null || (folder.todayRows?.length ?? 0) > 0;
  return {
    key: folder.key,
    type: "book",
    name: folder.name,
    canvasId: null,
    subjectId: null,
    broken: false,
    usedAt: latestChatTime(folder.rows),
    today: folder.dot === "today",
    waiting: waitingFile(folder.rows),
    busy: folderBusy(folder),
    chats: [...folder.rows],
    open: hasLesson ? "lesson" : folder.rows.length > 0 ? "chat" : "none",
  };
}

function canvasEntry(canvas: CanvasListItem): SidebarEntry {
  return {
    key: `canvas:${canvas.id}`,
    type: canvas.type,
    name: canvas.title,
    canvasId: canvas.id,
    subjectId: canvas.subject,
    broken: canvas.broken === true,
    usedAt: parseCanvasTime(canvas.worked),
    today: false,
    waiting: null,
    busy: false,
    chats: [],
    open: "canvas",
  };
}

function compareFallback(
  createdByKey: ReadonlyMap<string, number | null>,
): (left: SidebarEntry, right: SidebarEntry) => number {
  return (left, right) => {
    const leftCreated = createdByKey.get(left.key) ?? null;
    const rightCreated = createdByKey.get(right.key) ?? null;
    if (leftCreated !== rightCreated) {
      if (leftCreated === null) return 1;
      if (rightCreated === null) return -1;
      return rightCreated - leftCreated;
    }
    const byName = compareText(left.name, right.name);
    if (byName !== 0) return byName;
    return compareText(left.key, right.key);
  };
}

export function buildCanvasList(input: {
  canvases: readonly CanvasListItem[];
  folders: Folder[];
  subjectsReady: boolean;
  layout?: SidebarLayout | null;
}): SidebarEntry[] {
  const { canvases, folders, subjectsReady, layout } = input;
  const subjectIds = folders
    .filter((folder) => folder.key.startsWith("subject:"))
    .map((folder) => folder.key.slice("subject:".length));
  const entries: SidebarEntry[] = [];
  const createdByKey = new Map<string, number | null>();
  for (const folder of folders) {
    if (folder.key.startsWith("subject:")) {
      const entry = subjectEntry(folder, canvases);
      entries.push(entry);
      const subjectId = folder.key.slice("subject:".length);
      const home = pickSubjectHomeCanvas(canvases, subjectId);
      createdByKey.set(entry.key, home === null ? null : parseCanvasTime(home.created));
    } else if (folder.key.startsWith("course:") && subjectsReady) {
      const entry = courseEntry(folder);
      entries.push(entry);
      createdByKey.set(entry.key, null);
    }
  }
  const rest = sidebarCanvasItems(canvases, subjectsReady ? subjectIds : null);
  for (const canvas of rest) {
    const entry = canvasEntry(canvas);
    entries.push(entry);
    createdByKey.set(entry.key, parseCanvasTime(canvas.created));
  }
  const ordered = [...entries].sort(compareFallback(createdByKey));
  return layout === undefined || layout === null ? ordered : applyLayout(ordered, layout);
}

export function selectedEntryKey(input: {
  entries: readonly SidebarEntry[];
  page: NavPage;
  canvasId: string | null;
  subjectId: string | null;
}): string | null {
  const { entries, page, canvasId, subjectId } = input;
  if (page === "canvas") {
    if (canvasId === null) return null;
    return entries.find((entry) => entry.canvasId === canvasId)?.key ?? null;
  }
  if (page === "subject") {
    if (subjectId === null) return null;
    const key = `subject:${subjectId}`;
    return entries.find((entry) => entry.key === key)?.key ?? null;
  }
  if (page === "session") {
    return entries.find((entry) => entry.chats.some((chat) => chat.current))?.key ?? null;
  }
  return null;
}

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

function localDayNumber(ms: number): number {
  const date = new Date(ms);
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
}

export function agoLabel(usedAt: number | null, now: number): string {
  if (usedAt === null) return "";
  if (usedAt >= now) return navStrings.agoJustNow;
  const elapsed = now - usedAt;
  if (elapsed < 60_000) return navStrings.agoJustNow;
  const days = localDayNumber(now) - localDayNumber(usedAt);
  if (days === 0) {
    if (elapsed < 3_600_000) return navStrings.agoMinutes(Math.floor(elapsed / 60_000));
    return navStrings.agoHours(Math.floor(elapsed / 3_600_000));
  }
  if (days === 1) return navStrings.agoYesterday;
  if (days < 30) return navStrings.agoDays(days);
  if (days < 365) return navStrings.agoMonths(Math.floor(days / 30));
  return navStrings.agoYears(Math.floor(days / 365));
}
