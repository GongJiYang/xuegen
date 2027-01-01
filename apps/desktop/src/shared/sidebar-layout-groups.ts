import { compareText } from "./text-order.js";
import type { SidebarArea, SidebarLayout, SidebarLayoutEntry } from "./sidebar-layout.js";
import { isSubjectTrashed, layoutAnchorOf, layoutItemKeys, normalizeSidebarLayout } from "./sidebar-layout-core.js";

export interface SidebarGroupEntry extends SidebarLayoutEntry {
  today?: boolean;
  waiting?: string | null;
  busy?: boolean;
}

export interface SidebarGroupedPin<T extends SidebarGroupEntry> {
  entry: T;
  areaName: string | null;
}

export interface SidebarGroupedArea<T extends SidebarGroupEntry> {
  id: string;
  name: string;
  entries: T[];
  today: boolean;
  waiting: boolean;
  busy: boolean;
}

export interface SidebarGroups<T extends SidebarGroupEntry> {
  pins: SidebarGroupedPin<T>[];
  areas: SidebarGroupedArea<T>[];
  loose: T[];
}

function cleanLayerName(layer: string): string {
  return layer.replace(/^[A-Za-z]\s+/, "").trim();
}

export function suggestAreas(
  entries: readonly SidebarLayoutEntry[],
  layers: Readonly<Record<string, string>>,
  layout?: SidebarLayout | null,
): SidebarArea[] {
  if (layout !== undefined && layout !== null && layout.hint === "done") return [];
  const looseSet = layout === undefined || layout === null ? null : new Set(layout.loose);
  const layerOrder: string[] = [];
  for (const raw of Object.values(layers).sort(compareText)) {
    const name = cleanLayerName(raw);
    if (name === "" || layerOrder.includes(name)) continue;
    layerOrder.push(name);
  }
  const groups = new Map<string, string[]>();
  let count = 0;
  for (const entry of entries) {
    if (!entry.key.startsWith("subject:")) continue;
    const subjectId = entry.subjectId ?? entry.key.slice("subject:".length);
    if (isSubjectTrashed(layout, subjectId)) continue;
    if (looseSet !== null && !looseSet.has(entry.key)) continue;
    const raw = layers[subjectId];
    if (typeof raw !== "string") continue;
    const name = cleanLayerName(raw);
    if (name === "") continue;
    if (!layerOrder.includes(name)) layerOrder.push(name);
    const items = groups.get(name) ?? [];
    items.push(entry.key);
    groups.set(name, items);
    count += 1;
  }
  if (count < 2) return [];
  const names = [...groups.keys()].sort((left, right) => {
    const leftAt = layerOrder.indexOf(left);
    const rightAt = layerOrder.indexOf(right);
    return leftAt - rightAt;
  });
  return names.map((name, index) => ({
    id: `suggested-${index + 1}`,
    name,
    items: groups.get(name) ?? [],
  }));
}

export function groupSidebar<T extends SidebarGroupEntry>(
  entries: readonly T[],
  layout: SidebarLayout | null | undefined,
): SidebarGroups<T> {
  if (layout === undefined || layout === null) {
    return { pins: [], areas: [], loose: [...entries] };
  }
  const normalized = normalizeSidebarLayout(layout);
  const trashedKeys = new Set((normalized.trashed ?? []).map((entry) => entry.key));
  const visible = entries.filter((entry) => !trashedKeys.has(entry.key));
  const layoutKeys = new Set(layoutItemKeys(normalized));
  const entryKeys = new Set(visible.map((entry) => entry.key));
  const byAnchor = new Map<string, T[]>();
  for (const entry of visible) {
    const anchor = layoutAnchorOf(entry, entryKeys, (key) => layoutKeys.has(key));
    const list = byAnchor.get(anchor) ?? [];
    list.push(entry);
    byAnchor.set(anchor, list);
  }
  const pinnedKeys = new Set<string>();
  const pins: SidebarGroupedPin<T>[] = [];
  for (const key of normalized.pins) {
    const owner = normalized.areas.find((area) => area.items.includes(key));
    for (const entry of byAnchor.get(key) ?? []) {
      if (pinnedKeys.has(entry.key)) continue;
      pinnedKeys.add(entry.key);
      pins.push({ entry, areaName: owner?.name ?? null });
    }
  }
  const placed = new Set<string>();
  const areas: SidebarGroupedArea<T>[] = normalized.areas.map((area) => {
    const list: T[] = [];
    for (const key of area.items) {
      for (const entry of byAnchor.get(key) ?? []) {
        if (pinnedKeys.has(entry.key) || placed.has(entry.key)) continue;
        placed.add(entry.key);
        list.push(entry);
      }
    }
    return {
      id: area.id,
      name: area.name,
      entries: list,
      today: list.some((entry) => entry.today === true),
      waiting: list.some((entry) => entry.waiting !== null && entry.waiting !== undefined),
      busy: list.some((entry) => entry.busy === true),
    };
  });
  const loose: T[] = [];
  for (const entry of visible) {
    if (pinnedKeys.has(entry.key) || placed.has(entry.key)) continue;
    const anchor = layoutAnchorOf(entry, entryKeys, (key) => layoutKeys.has(key));
    if (layoutKeys.has(anchor)) continue;
    placed.add(entry.key);
    loose.push(entry);
  }
  for (const key of normalized.loose) {
    for (const entry of byAnchor.get(key) ?? []) {
      if (pinnedKeys.has(entry.key) || placed.has(entry.key)) continue;
      placed.add(entry.key);
      loose.push(entry);
    }
  }
  return { pins, areas, loose };
}
