export interface SidebarArea {
  id: string;
  name: string;
  items: string[];
}

export interface SidebarLayout {
  version: 1;
  pins: string[];
  areas: SidebarArea[];
  loose: string[];
  rest?: Record<string, unknown>;
}

export interface SidebarLayoutEntry {
  key: string;
  subjectId?: string | null;
}

export interface SidebarUpdateOp {
  op: "seed" | "insert";
  layout: SidebarLayout;
  remove?: string[];
}

export type SidebarRequest =
  | { kind: "sidebar.read" }
  | ({ kind: "sidebar.update" } & SidebarUpdateOp);

export interface SidebarReadResult {
  layout: SidebarLayout | null;
  bad: boolean;
}

export interface SidebarUpdateResult {
  layout: SidebarLayout;
  bad: boolean;
}

export interface SidebarResults {
  "sidebar.read": SidebarReadResult;
  "sidebar.update": SidebarUpdateResult;
}

const KNOWN_TOP = ["version", "pins", "areas", "loose"];
const KNOWN_AREA = ["id", "name", "items"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

export function normalizeSidebarLayout(layout: SidebarLayout): SidebarLayout {
  const seen = new Set<string>();
  const keep = (keys: readonly string[]): string[] => {
    const out: string[] = [];
    for (const key of keys) {
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(key);
    }
    return out;
  };
  const pins = keep(layout.pins);
  const areas = layout.areas.map((area) => ({ ...area, items: keep(area.items) }));
  const normalized: SidebarLayout = {
    version: 1,
    pins,
    areas,
    loose: keep(layout.loose),
  };
  if (layout.rest !== undefined) normalized.rest = { ...layout.rest };
  return normalized;
}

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
    if (!KNOWN_TOP.includes(key)) rest[key] = value;
  }
  const layout: SidebarLayout = {
    version: 1,
    pins: raw.pins,
    areas,
    loose: raw.loose,
  };
  if (Object.keys(rest).length > 0) layout.rest = rest;
  return { ok: true, layout: normalizeSidebarLayout(layout) };
}

export function serializeSidebarLayout(layout: SidebarLayout): string {
  const areas = layout.areas.map((area) => {
    const out: Record<string, unknown> = { id: area.id, name: area.name, items: [...area.items] };
    for (const [key, value] of Object.entries(area)) {
      if (!KNOWN_AREA.includes(key)) out[key] = value;
    }
    return out;
  });
  const out: Record<string, unknown> = {
    version: 1,
    pins: [...layout.pins],
    areas,
    loose: [...layout.loose],
  };
  for (const [key, value] of Object.entries(layout.rest ?? {})) {
    if (!KNOWN_TOP.includes(key)) out[key] = value;
  }
  return `${JSON.stringify(out, null, 2)}\n`;
}

export function layoutItemKeys(layout: SidebarLayout): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  const add = (key: string): void => {
    if (seen.has(key)) return;
    seen.add(key);
    keys.push(key);
  };
  for (const key of layout.pins) add(key);
  for (const area of layout.areas) {
    for (const key of area.items) add(key);
  }
  for (const key of layout.loose) add(key);
  return keys;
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
    let anchor = entry.key;
    if (!rank.has(anchor) && entry.key.startsWith("canvas:") && entry.subjectId != null) {
      const subjectKey = `subject:${entry.subjectId}`;
      if (!entryKeys.has(subjectKey) && rank.has(subjectKey)) anchor = subjectKey;
    }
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
  const next: SidebarLayout = {
    version: 1,
    pins: keep(layout.pins),
    areas: layout.areas.map((area) => ({ ...area, items: keep(area.items) })),
    loose: keep(layout.loose),
  };
  if (layout.rest !== undefined) next.rest = { ...layout.rest };
  return next;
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
  const next: SidebarLayout = {
    version: 1,
    pins: base.pins,
    areas: base.areas,
    loose: [...added, ...base.loose],
  };
  if (base.rest !== undefined) next.rest = base.rest;
  return next;
}

function isLayoutValue(value: unknown): value is SidebarLayout {
  if (!isRecord(value) || value.version !== 1) return false;
  if (!isStringArray(value.pins) || !isStringArray(value.loose) || !Array.isArray(value.areas)) return false;
  if (!value.areas.every((area) => isRecord(area) && typeof area.id === "string" && typeof area.name === "string" && isStringArray(area.items))) {
    return false;
  }
  if (value.rest !== undefined && !isRecord(value.rest)) return false;
  return Object.keys(value).every((key) => KNOWN_TOP.includes(key) || key === "rest");
}

export function isSidebarRequest(value: unknown): value is SidebarRequest {
  if (!isRecord(value)) return false;
  if (value.kind === "sidebar.read") return Object.keys(value).every((key) => key === "kind");
  if (value.kind !== "sidebar.update") return false;
  if (!Object.keys(value).every((key) => key === "kind" || key === "op" || key === "layout" || key === "remove")) {
    return false;
  }
  if (value.remove !== undefined && !isStringArray(value.remove)) return false;
  return (value.op === "seed" || value.op === "insert") && isLayoutValue(value.layout);
}
