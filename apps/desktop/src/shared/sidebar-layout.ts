import {
  SIDEBAR_KNOWN_AREA,
  SIDEBAR_KNOWN_TOP,
  isRecord,
  isStringArray,
  layoutAnchorOf,
  layoutItemKeys,
  layoutWith,
  normalizeSidebarLayout,
} from "./sidebar-layout-core.js";

export interface SidebarArea {
  id: string;
  name: string;
  items: string[];
}

export interface SidebarTrashedEntry {
  key: string;
  at: string;
}

export interface SidebarLayout {
  version: 1;
  pins: string[];
  areas: SidebarArea[];
  loose: string[];
  hint?: "done";
  trashed?: SidebarTrashedEntry[];
  rest?: Record<string, unknown>;
}

export interface SidebarLayoutEntry {
  key: string;
  subjectId?: string | null;
}

export interface SidebarImportFolder {
  id: string;
  name: string;
  files: string[];
}

export type SidebarLayoutOp =
  | { op: "createArea"; id: string; name: string }
  | { op: "renameArea"; id: string; name: string }
  | { op: "deleteArea"; id: string }
  | { op: "moveArea"; id: string; before: string | null }
  | { op: "moveItem"; key: string; area: string | null; before: string | null }
  | { op: "pinItem"; key: string; before: string | null }
  | { op: "unpinItem"; key: string }
  | { op: "applySuggestion"; areas: SidebarArea[] }
  | { op: "trashItem"; key: string; at?: string }
  | { op: "restoreItem"; key: string }
  | { op: "dismissHint" }
  | { op: "importFolders"; folders: SidebarImportFolder[] }
  | { op: "replace"; expect: SidebarLayout; next: SidebarLayout };

export type SidebarUpdateOp =
  | { op: "seed"; layout: SidebarLayout }
  | { op: "insert"; layout: SidebarLayout; remove?: string[] }
  | SidebarLayoutOp;

export type SidebarRequest =
  | { kind: "sidebar.read" }
  | ({ kind: "sidebar.update" } & SidebarUpdateOp);

export interface SidebarReadResult {
  layout: SidebarLayout | null;
  bad: boolean;
}

export interface SidebarUpdateResult {
  layout: SidebarLayout;
  previous: SidebarLayout | null;
  bad: boolean;
}

export interface SidebarResults {
  "sidebar.read": SidebarReadResult;
  "sidebar.update": SidebarUpdateResult;
}

export {
  emptySidebarLayout,
  isSubjectTrashed,
  layoutItemKeys,
  normalizeSidebarLayout,
  sameSidebarLayout,
  trashedSubjects,
} from "./sidebar-layout-core.js";
export type { TrashedSubject, TrashedSubjectSource } from "./sidebar-layout-core.js";
export {
  applySidebarLayoutOp,
  applySuggestion,
  createArea,
  deleteArea,
  dismissHint,
  importFolders,
  moveArea,
  moveItem,
  pinItem,
  renameArea,
  restoreItem,
  trashItem,
  unpinItem,
} from "./sidebar-layout-ops.js";
export { groupSidebar, suggestAreas } from "./sidebar-layout-groups.js";
export type {
  SidebarGroupEntry,
  SidebarGroupedArea,
  SidebarGroupedPin,
  SidebarGroups,
} from "./sidebar-layout-groups.js";
export { isSidebarRequest } from "./sidebar-layout-guard.js";

export function parseSidebarLayout(
  text: string,
): { ok: true; layout: SidebarLayout } | { ok: false; reason: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: "侧栏顺序文件不是合法 JSON。" };
  }
  if (!isRecord(raw)) return { ok: false, reason: "侧栏顺序文件格式不对。" };
  if (raw.version !== 1) return { ok: false, reason: "侧栏顺序文件版本不认识。" };
  if (raw.hint !== undefined && raw.hint !== "done") {
    return { ok: false, reason: "侧栏顺序文件格式不对。" };
  }
  if (!isStringArray(raw.pins) || !isStringArray(raw.loose) || !Array.isArray(raw.areas)) {
    return { ok: false, reason: "侧栏顺序文件格式不对。" };
  }
  const areas: SidebarArea[] = [];
  for (const item of raw.areas) {
    if (!isRecord(item) || typeof item.id !== "string" || typeof item.name !== "string" || !isStringArray(item.items)) {
      return { ok: false, reason: "侧栏顺序文件格式不对。" };
    }
    areas.push({ ...item, id: item.id, name: item.name, items: item.items } as unknown as SidebarArea);
  }
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!SIDEBAR_KNOWN_TOP.includes(key)) rest[key] = value;
  }
  const layout: SidebarLayout = {
    version: 1,
    pins: raw.pins,
    areas,
    loose: raw.loose,
  };
  if (raw.hint === "done") layout.hint = "done";
  if (Array.isArray(raw.trashed)) {
    const trashed: SidebarTrashedEntry[] = [];
    for (const item of raw.trashed) {
      if (!isRecord(item) || typeof item.key !== "string" || typeof item.at !== "string") continue;
      if (!item.key.startsWith("subject:")) continue;
      trashed.push({ key: item.key, at: item.at });
    }
    if (trashed.length > 0) layout.trashed = trashed;
  }
  if (Object.keys(rest).length > 0) layout.rest = rest;
  return { ok: true, layout: normalizeSidebarLayout(layout) };
}

export function serializeSidebarLayout(layout: SidebarLayout): string {
  const areas = layout.areas.map((area) => {
    const out: Record<string, unknown> = { id: area.id, name: area.name, items: [...area.items] };
    for (const [key, value] of Object.entries(area)) {
      if (!SIDEBAR_KNOWN_AREA.includes(key)) out[key] = value;
    }
    return out;
  });
  const out: Record<string, unknown> = {
    version: 1,
    pins: [...layout.pins],
    areas,
    loose: [...layout.loose],
  };
  if (layout.hint === "done") out.hint = "done";
  if (layout.trashed !== undefined && layout.trashed.length > 0) {
    out.trashed = layout.trashed.map((entry) => ({ ...entry }));
  }
  for (const [key, value] of Object.entries(layout.rest ?? {})) {
    if (!SIDEBAR_KNOWN_TOP.includes(key)) out[key] = value;
  }
  return `${JSON.stringify(out, null, 2)}\n`;
}

export function applyLayout<T extends SidebarLayoutEntry>(entries: readonly T[], layout: SidebarLayout): T[] {
  const rank = new Map<string, number>();
  let nextRank = 0;
  for (const key of layoutItemKeys(layout)) {
    rank.set(key, nextRank);
    nextRank += 1;
  }
  const entryKeys = new Set(entries.map((entry) => entry.key));
  const fresh: T[] = [];
  const ordered: { entry: T; index: number; rank: number }[] = [];
  entries.forEach((entry, index) => {
    const anchor = layoutAnchorOf(entry, entryKeys, (key) => rank.has(key));
    const at = rank.get(anchor);
    if (at === undefined) {
      fresh.push(entry);
      return;
    }
    ordered.push({ entry, index, rank: at });
  });
  ordered.sort((left, right) => (left.rank !== right.rank ? left.rank - right.rank : left.index - right.index));
  return [...fresh, ...ordered.map((item) => item.entry)];
}

function assignedSet(assignedCourses?: Iterable<string>): Set<string> | null {
  return assignedCourses === undefined ? null : new Set(assignedCourses);
}

function isAssignedCourseKey(key: string, assigned: Set<string> | null): boolean {
  if (assigned === null || !key.startsWith("course:")) return false;
  return assigned.has(key.slice("course:".length));
}

function stripAssignedCourses(layout: SidebarLayout, assigned: Set<string>): SidebarLayout {
  const keep = (keys: readonly string[]): string[] => keys.filter((key) => !isAssignedCourseKey(key, assigned));
  return layoutWith(layout, {
    pins: keep(layout.pins),
    areas: layout.areas.map((area) => ({ ...area, items: keep(area.items) })),
    loose: keep(layout.loose),
  });
}

export function seedLayout(
  entries: readonly SidebarLayoutEntry[],
  assignedCourses?: Iterable<string>,
): SidebarLayout {
  const assigned = assignedSet(assignedCourses);
  const loose: string[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    if (seen.has(entry.key) || isAssignedCourseKey(entry.key, assigned)) continue;
    seen.add(entry.key);
    loose.push(entry.key);
  }
  return { version: 1, pins: [], areas: [], loose };
}

export function insertNew(
  layout: SidebarLayout,
  entries: readonly SidebarLayoutEntry[],
  assignedCourses?: Iterable<string>,
): SidebarLayout {
  const assigned = assignedSet(assignedCourses);
  const normalized = normalizeSidebarLayout(layout);
  const base = assigned === null ? normalized : stripAssignedCourses(normalized, assigned);
  const removed = layoutItemKeys(normalized).length !== layoutItemKeys(base).length;
  const keys = new Set(layoutItemKeys(base));
  const entryKeys = new Set(entries.map((entry) => entry.key));
  const added: string[] = [];
  for (const entry of entries) {
    if (isAssignedCourseKey(entry.key, assigned)) continue;
    if (keys.has(entry.key)) continue;
    if (entry.key.startsWith("canvas:") && entry.subjectId != null) {
      const subjectKey = `subject:${entry.subjectId}`;
      if (!entryKeys.has(subjectKey) && keys.has(subjectKey)) continue;
    }
    keys.add(entry.key);
    added.push(entry.key);
  }
  if (added.length === 0 && !removed) return layout;
  return layoutWith(base, { loose: [...added, ...base.loose] });
}
