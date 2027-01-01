import type { SidebarArea, SidebarLayout, SidebarLayoutEntry } from "./sidebar-layout.js";

export const SIDEBAR_KNOWN_TOP = ["version", "pins", "areas", "loose", "hint"];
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

export function layoutWith(
  layout: SidebarLayout,
  parts: { pins?: string[]; areas?: SidebarArea[]; loose?: string[]; hint?: "done" },
): SidebarLayout {
  const next: SidebarLayout = {
    version: 1,
    pins: parts.pins ?? layout.pins,
    areas: parts.areas ?? layout.areas,
    loose: parts.loose ?? layout.loose,
  };
  const hint = parts.hint ?? layout.hint;
  if (hint === "done") next.hint = "done";
  if (layout.rest !== undefined) next.rest = { ...layout.rest };
  return next;
}

export function normalizeSidebarLayout(layout: SidebarLayout): SidebarLayout {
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
  if (!changed) return layout;
  return layoutWith(layout, { pins, areas, loose: finalLoose });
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
