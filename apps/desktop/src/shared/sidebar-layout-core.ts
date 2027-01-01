import type { SidebarArea, SidebarLayout, SidebarLayoutEntry, SidebarTrashedEntry } from "./sidebar-layout.js";

export const SIDEBAR_KNOWN_TOP = ["version", "pins", "areas", "loose", "hint", "trashed"];
export const SIDEBAR_KNOWN_AREA = ["id", "name", "items"];

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

export function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

export function emptySidebarLayout(): SidebarLayout {
  return { version: 1, pins: [], areas: [], loose: [] };
}

export function isSubjectTrashed(layout: SidebarLayout | null | undefined, id: string): boolean {
  if (!layout?.trashed) return false;
  const key = id.startsWith("subject:") ? id : `subject:${id}`;
  return layout.trashed.some((entry) => entry.key === key);
}

export interface TrashedSubjectSource {
  id?: string;
  slug?: string;
  title?: string;
  name?: string;
}

export interface TrashedSubject {
  id: string;
  title: string;
  at: string;
}

export function trashedSubjects(
  layout: SidebarLayout | null | undefined,
  subjects: readonly TrashedSubjectSource[],
): TrashedSubject[] {
  if (!layout?.trashed) return [];
  const byId = new Map<string, TrashedSubjectSource>();
  for (const subject of subjects) {
    const id = subject.id ?? subject.slug;
    if (typeof id === "string" && id !== "") byId.set(id, subject);
  }
  const out: TrashedSubject[] = [];
  const seen = new Set<string>();
  for (const entry of layout.trashed) {
    if (!entry.key.startsWith("subject:")) continue;
    const id = entry.key.slice("subject:".length);
    if (seen.has(id)) continue;
    const subject = byId.get(id);
    if (subject === undefined) continue;
    seen.add(id);
    out.push({ id, title: subject.title ?? subject.name ?? id, at: entry.at });
  }
  return out;
}

export function layoutWith(
  layout: SidebarLayout,
  parts: { pins?: string[]; areas?: SidebarArea[]; loose?: string[]; hint?: "done"; trashed?: SidebarTrashedEntry[] },
): SidebarLayout {
  const next: SidebarLayout = {
    version: 1,
    pins: parts.pins ?? layout.pins,
    areas: parts.areas ?? layout.areas,
    loose: parts.loose ?? layout.loose,
  };
  const hint = parts.hint ?? layout.hint;
  if (hint === "done") next.hint = "done";
  const trashed = parts.trashed ?? layout.trashed;
  if (trashed !== undefined && trashed.length > 0) next.trashed = trashed.map((entry) => ({ ...entry }));
  if (layout.rest !== undefined) next.rest = { ...layout.rest };
  return next;
}

export function normalizeSidebarLayout(layout: SidebarLayout): SidebarLayout {
  const trashed: SidebarTrashedEntry[] = [];
  const trashedSeen = new Set<string>();
  for (const entry of layout.trashed ?? []) {
    if (!entry.key.startsWith("subject:")) continue;
    if (trashedSeen.has(entry.key)) continue;
    trashedSeen.add(entry.key);
    trashed.push({ ...entry });
  }
  const pinSeen = new Set<string>();
  const pins: string[] = [];
  for (const key of layout.pins) {
    if (pinSeen.has(key)) continue;
    pinSeen.add(key);
    pins.push(key);
  }
  const seen = new Set<string>();
  let changed = pins.length !== layout.pins.length;
  const areas: SidebarArea[] = [];
  for (const area of layout.areas) {
    const items: string[] = [];
    for (const key of area.items) {
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(key);
    }
    if (items.length === area.items.length) {
      areas.push(area);
    } else {
      changed = true;
      areas.push({ ...area, items });
    }
  }
  const loose: string[] = [];
  for (const key of layout.loose) {
    if (seen.has(key)) continue;
    seen.add(key);
    loose.push(key);
  }
  const missingPins = pins.filter((key) => !seen.has(key));
  const finalLoose = missingPins.length === 0 ? loose : [...missingPins, ...loose];
  if (finalLoose.length !== layout.loose.length) changed = true;
  const placed = new Set<string>([...pins, ...areas.flatMap((area) => area.items), ...finalLoose]);
  for (const entry of trashed) {
    if (placed.has(entry.key)) continue;
    placed.add(entry.key);
    finalLoose.push(entry.key);
    changed = true;
  }
  if (trashed.length !== (layout.trashed?.length ?? 0)) changed = true;
  if (layout.trashed !== undefined && trashed.length === 0) changed = true;
  if (!changed) return layout;
  return layoutWith(layout, { pins, areas, loose: finalLoose, trashed });
}

export function layoutAnchorOf(
  entry: SidebarLayoutEntry,
  entryKeys: ReadonlySet<string>,
  hasLayoutKey: (key: string) => boolean,
): string {
  if (hasLayoutKey(entry.key)) return entry.key;
  if (!entry.key.startsWith("canvas:") || entry.subjectId == null) return entry.key;
  const subjectKey = `subject:${entry.subjectId}`;
  if (entryKeys.has(subjectKey) || !hasLayoutKey(subjectKey)) return entry.key;
  return subjectKey;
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

function sameValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    return left.every((item, index) => sameValue(item, right[index]));
  }
  if (!isRecord(left) || !isRecord(right)) return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every((key) => Object.hasOwn(right, key) && sameValue(left[key], right[key]));
}

export function sameSidebarLayout(left: SidebarLayout, right: SidebarLayout): boolean {
  return sameValue(normalizeSidebarLayout(left), normalizeSidebarLayout(right));
}
