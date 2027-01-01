import type {
  SidebarArea,
  SidebarImportFolder,
  SidebarLayout,
  SidebarLayoutOp,
} from "./sidebar-layout.js";
import { layoutItemKeys, layoutWith, sameSidebarLayout } from "./sidebar-layout-core.js";

const AREA_NAME_MAX = 40;

function findAreaIndex(layout: SidebarLayout, id: string): number {
  return layout.areas.findIndex((area) => area.id === id);
}

function cappedName(name: string): string {
  return Array.from(name).slice(0, AREA_NAME_MAX).join("");
}

function basename(file: string): string {
  const parts = file.split(/[\\/]/);
  return parts[parts.length - 1] ?? "";
}

export function createArea(layout: SidebarLayout, input: { id: string; name: string }): SidebarLayout {
  if (findAreaIndex(layout, input.id) >= 0) return layout;
  const areas = [...layout.areas, { id: input.id, name: input.name, items: [] }];
  return layoutWith(layout, { areas, hint: "done" });
}

export function renameArea(layout: SidebarLayout, input: { id: string; name: string }): SidebarLayout {
  const index = findAreaIndex(layout, input.id);
  if (index < 0) return layout;
  const trimmed = input.name.trim();
  if (trimmed === "") return layout;
  const name = cappedName(trimmed);
  const current = layout.areas[index];
  if (current === undefined || current.name === name) return layout;
  const areas = layout.areas.map((area, at) => (at === index ? { ...area, name } : area));
  return layoutWith(layout, { areas });
}

export function deleteArea(layout: SidebarLayout, input: { id: string }): SidebarLayout {
  const index = findAreaIndex(layout, input.id);
  if (index < 0) return layout;
  const area = layout.areas[index];
  if (area === undefined) return layout;
  const movedSet = new Set(area.items);
  const loose = [...area.items, ...layout.loose.filter((key) => !movedSet.has(key))];
  const areas = layout.areas.filter((_, at) => at !== index);
  return layoutWith(layout, { areas, loose });
}

export function moveArea(layout: SidebarLayout, input: { id: string; before: string | null }): SidebarLayout {
  const index = findAreaIndex(layout, input.id);
  if (index < 0) return layout;
  if (input.before === input.id) return layout;
  const area = layout.areas[index];
  if (area === undefined) return layout;
  const rest = layout.areas.filter((_, at) => at !== index);
  const beforeIndex = input.before === null ? -1 : rest.findIndex((item) => item.id === input.before);
  const areas = [...rest];
  areas.splice(beforeIndex < 0 ? areas.length : beforeIndex, 0, area);
  if (areas.length === layout.areas.length && areas.every((item, at) => item === layout.areas[at])) return layout;
  return layoutWith(layout, { areas });
}

export function moveItem(
  layout: SidebarLayout,
  input: { key: string; area: string | null; before: string | null },
): SidebarLayout {
  if (input.before === input.key) return layout;
  const areaIndex = input.area === null ? -1 : findAreaIndex(layout, input.area);
  const targetLoose = areaIndex < 0;
  const strippedAreas = layout.areas.map((area) => {
    if (!area.items.includes(input.key)) return area;
    return { ...area, items: area.items.filter((key) => key !== input.key) };
  });
  const strippedLoose = layout.loose.filter((key) => key !== input.key);
  const targetItems = targetLoose
    ? strippedLoose
    : (strippedAreas[areaIndex]?.items ?? []);
  const beforeIndex = input.before === null ? -1 : targetItems.indexOf(input.before);
  const inserted = [...targetItems];
  inserted.splice(beforeIndex < 0 ? inserted.length : beforeIndex, 0, input.key);
  const areas = targetLoose
    ? strippedAreas
    : strippedAreas.map((area, at) => (at === areaIndex ? { ...area, items: inserted } : area));
  const loose = targetLoose ? inserted : strippedLoose;
  const next = layoutWith(layout, { areas, loose });
  return sameSidebarLayout(next, layout) ? layout : next;
}

export function pinItem(
  layout: SidebarLayout,
  input: { key: string; before?: string | null },
): SidebarLayout {
  const exists =
    layout.loose.includes(input.key) || layout.areas.some((area) => area.items.includes(input.key));
  const loose = exists ? layout.loose : [input.key, ...layout.loose];
  const currentPins = layout.pins.filter((key) => key !== input.key);
  const before = input.before ?? null;
  const beforeIndex = before === null || before === input.key ? -1 : currentPins.indexOf(before);
  const pins = [...currentPins];
  pins.splice(beforeIndex < 0 ? pins.length : beforeIndex, 0, input.key);
  const next = layoutWith(layout, { pins, loose });
  return sameSidebarLayout(next, layout) ? layout : next;
}

export function unpinItem(layout: SidebarLayout, input: { key: string }): SidebarLayout {
  if (!layout.pins.includes(input.key)) return layout;
  const pins = layout.pins.filter((key) => key !== input.key);
  const exists =
    layout.loose.includes(input.key) || layout.areas.some((area) => area.items.includes(input.key));
  const loose = exists ? layout.loose : [input.key, ...layout.loose];
  return layoutWith(layout, { pins, loose });
}

export function trashItem(
  layout: SidebarLayout,
  input: { key: string; at: string },
): SidebarLayout {
  if (!input.key.startsWith("subject:") || input.key.length <= "subject:".length) {
    throw new Error("只能把科目移到回收站。");
  }
  if (layout.trashed?.some((entry) => entry.key === input.key) === true) return layout;
  const exists =
    layout.pins.includes(input.key) ||
    layout.areas.some((area) => area.items.includes(input.key)) ||
    layout.loose.includes(input.key);
  const base = exists ? layout : layoutWith(layout, { loose: [...layout.loose, input.key] });
  const trashed = [...(base.trashed ?? []), { key: input.key, at: input.at }];
  return layoutWith(base, { trashed });
}

export function restoreItem(layout: SidebarLayout, input: { key: string }): SidebarLayout {
  if (!input.key.startsWith("subject:") || input.key.length <= "subject:".length) throw new Error("只能恢复科目。");
  if (layout.trashed?.some((entry) => entry.key === input.key) !== true) return layout;
  const trashed = layout.trashed.filter((entry) => entry.key !== input.key);
  return layoutWith(layout, { trashed });
}

export function dismissHint(layout: SidebarLayout): SidebarLayout {
  if (layout.hint === "done") return layout;
  return layoutWith(layout, { hint: "done" });
}

export function applySuggestion(layout: SidebarLayout, areas: readonly SidebarArea[]): SidebarLayout {
  const looseSet = new Set(layout.loose);
  const claimed = new Set<string>();
  const trashedKeys = new Set((layout.trashed ?? []).map((entry) => entry.key));
  const work = layout.areas.map((area) => ({ ...area, items: [...area.items] }));
  for (const area of areas) {
    const nameAt = work.findIndex((existing) => existing.name === area.name);
    if (nameAt < 0 && work.some((existing) => existing.id === area.id)) continue;
    const items = area.items.filter((key) => !trashedKeys.has(key) && looseSet.has(key) && !claimed.has(key));
    if (items.length === 0) continue;
    for (const key of items) claimed.add(key);
    if (nameAt >= 0) {
      const target = work[nameAt]!;
      const merged = [...target.items];
      for (const key of items) if (!merged.includes(key)) merged.push(key);
      work[nameAt] = { ...target, items: merged };
    } else {
      work.push({ id: area.id, name: area.name, items });
    }
  }
  const loose = layout.loose.filter((key) => !claimed.has(key));
  const next = layoutWith(layout, { areas: work, loose, hint: "done" });
  return sameSidebarLayout(next, layout) ? layout : next;
}

export function importFolders(
  layout: SidebarLayout,
  folders: readonly SidebarImportFolder[],
): SidebarLayout {
  const existingIds = new Set(layout.areas.map((area) => area.id));
  const existingKeys = new Set(layoutItemKeys(layout));
  const seenChat = new Set<string>();
  const areas = [...layout.areas];
  let changed = false;
  for (const folder of folders) {
    if (existingIds.has(folder.id)) continue;
    const items: string[] = [];
    for (const file of folder.files) {
      const name = basename(file);
      if (name === "") continue;
      const key = `chat:${name}`;
      if (seenChat.has(key) || existingKeys.has(key)) continue;
      seenChat.add(key);
      items.push(key);
    }
    existingIds.add(folder.id);
    for (const key of items) existingKeys.add(key);
    areas.push({ id: folder.id, name: folder.name, items });
    changed = true;
  }
  if (!changed) return layout;
  return layoutWith(layout, { areas });
}

export function applySidebarLayoutOp(layout: SidebarLayout, op: SidebarLayoutOp, now = ""): SidebarLayout {
  switch (op.op) {
    case "createArea":
      return createArea(layout, { id: op.id, name: op.name });
    case "renameArea":
      return renameArea(layout, { id: op.id, name: op.name });
    case "deleteArea":
      return deleteArea(layout, { id: op.id });
    case "moveArea":
      return moveArea(layout, { id: op.id, before: op.before });
    case "moveItem":
      return moveItem(layout, { key: op.key, area: op.area, before: op.before });
    case "pinItem":
      return pinItem(layout, { key: op.key, before: op.before });
    case "unpinItem":
      return unpinItem(layout, { key: op.key });
    case "applySuggestion":
      return applySuggestion(layout, op.areas);
    case "trashItem":
      return trashItem(layout, { key: op.key, at: op.at ?? now });
    case "restoreItem":
      return restoreItem(layout, { key: op.key });
    case "dismissHint":
      return dismissHint(layout);
    case "importFolders":
      return importFolders(layout, op.folders);
    case "replace":
      return sameSidebarLayout(layout, op.expect) ? op.next : layout;
  }
}

