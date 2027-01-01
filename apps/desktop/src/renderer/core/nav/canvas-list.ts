import type { CanvasListItem } from "@shared/canvas-doc.js";
import { applyLayout, type SidebarLayout } from "@shared/sidebar-layout.js";
import type { CanvasType } from "@shared/canvas-types.js";
import { pickSubjectHomeCanvas } from "@shared/canvas-home.js";
import { compareText } from "../../../shared/text-order.js";
import type { Folder, FolderRow } from "./folders.js";
import type { NavPage } from "./use-nav-page.js";
import { navStrings } from "./strings.js";
import { chatKeyOf, chatKeysOfLayout, isChatKey } from "./chat-key.js";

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
  isChat: boolean;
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

function folderBusy(folder: Folder, rows: readonly FolderRow[]): boolean {
  if (rows.some((row) => row.busy)) return true;
  const todays = [...(folder.todayRows ?? []), ...(folder.today === null ? [] : [folder.today])];
  return todays.some((row) => row.busy);
}

function visibleRows(folder: Folder, claimedChats: ReadonlySet<string>): FolderRow[] {
  if (claimedChats.size === 0) return folder.rows;
  return folder.rows.filter((row) => !claimedChats.has(chatKeyOf(row.file)));
}

function subjectEntry(
  folder: Folder,
  canvases: readonly CanvasListItem[],
  claimedChats: ReadonlySet<string>,
): SidebarEntry {
  const subjectId = folder.key.slice("subject:".length);
  const canvas = pickSubjectHomeCanvas(canvases, subjectId);
  const rows = visibleRows(folder, claimedChats);
  const usedAt = laterTime(
    canvas === null ? null : parseCanvasTime(canvas.worked),
    latestChatTime(rows),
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
    waiting: waitingFile(rows),
    busy: folderBusy(folder, rows),
    chats: [...rows],
    open: "subject",
    isChat: false,
  };
}

function courseEntry(folder: Folder, claimedChats: ReadonlySet<string>): SidebarEntry {
  const hasLesson = folder.today !== null || (folder.todayRows?.length ?? 0) > 0;
  const rows = visibleRows(folder, claimedChats);
  return {
    key: folder.key,
    type: "book",
    name: folder.name,
    canvasId: null,
    subjectId: null,
    broken: false,
    usedAt: latestChatTime(rows),
    today: folder.dot === "today",
    waiting: waitingFile(rows),
    busy: folderBusy(folder, rows),
    chats: [...rows],
    open: hasLesson ? "lesson" : rows.length > 0 ? "chat" : "none",
    isChat: false,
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
    isChat: false,
  };
}

function chatEntry(key: string, row: FolderRow): SidebarEntry {
  return {
    key,
    type: row.book === true ? "book" : "note",
    name: row.chatName ?? row.title,
    canvasId: null,
    subjectId: null,
    broken: false,
    usedAt: parseChatTime(row),
    today: false,
    waiting: row.waiting === true ? row.file : null,
    busy: row.busy,
    chats: [row],
    open: "chat",
    isChat: true,
  };
}

function compareNullableNewest(left: number | null, right: number | null): number {
  if (left === right) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return right - left;
}

function compareEntries(left: SidebarEntry, right: SidebarEntry): number {
  if (left.today !== right.today) return left.today ? -1 : 1;
  const used = compareNullableNewest(left.usedAt, right.usedAt);
  if (used !== 0) return used;
  const byName = compareText(left.name, right.name);
  if (byName !== 0) return byName;
  return compareText(left.key, right.key);
}

export function buildCanvasList(input: {
  canvases: readonly CanvasListItem[];
  folders: Folder[];
  subjectsReady: boolean;
  layout?: SidebarLayout | null;
}): SidebarEntry[] {
  const { canvases, folders, subjectsReady, layout } = input;
  const trashedKeys = new Set((layout?.trashed ?? []).map((entry) => entry.key));
  const subjectIds = folders
    .filter((folder) => folder.key.startsWith("subject:"))
    .map((folder) => folder.key.slice("subject:".length));
  for (const key of trashedKeys) {
    if (!key.startsWith("subject:")) continue;
    const id = key.slice("subject:".length);
    if (!subjectIds.includes(id)) subjectIds.push(id);
  }
  const claimedChats = new Set(chatKeysOfLayout(layout));
  for (const folder of folders) {
    if (isChatKey(folder.key)) claimedChats.add(folder.key);
  }
  const rowByChat = new Map<string, FolderRow>();
  for (const folder of folders) {
    for (const row of folder.rows) {
      const key = chatKeyOf(row.file);
      if (!rowByChat.has(key)) rowByChat.set(key, row);
    }
  }
  const entries: SidebarEntry[] = [];
  for (const folder of folders) {
    if (trashedKeys.has(folder.key)) continue;
    if (folder.key.startsWith("subject:")) entries.push(subjectEntry(folder, canvases, claimedChats));
    else if (folder.key.startsWith("course:") && subjectsReady) entries.push(courseEntry(folder, claimedChats));
  }
  for (const key of claimedChats) {
    const row = rowByChat.get(key);
    if (row !== undefined) entries.push(chatEntry(key, row));
  }
  const rest = sidebarCanvasItems(canvases, subjectsReady ? subjectIds : null);
  for (const canvas of rest) entries.push(canvasEntry(canvas));
  const ordered = [...entries].sort(compareEntries);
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

export { filterCanvasList } from "./canvas-list-filter.js";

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
