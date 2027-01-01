import type { SidebarLayout, SidebarLayoutOp } from "@shared/sidebar-layout.js";
import { navStrings } from "../../core/nav/strings.js";

export const SIDEBAR_DRAG_MIME = "application/x-xuegen-sidebar";

export type SidebarDragSource =
  | { kind: "entry"; key: string; pinned: boolean }
  | { kind: "area"; id: string };

export type SidebarDropMark = "before" | "after" | "into";

export function areaItemsOf(layout: SidebarLayout | null | undefined, areaId: string | null): string[] {
  if (layout === null || layout === undefined) return [];
  if (areaId === null) return layout.loose;
  return layout.areas.find((area) => area.id === areaId)?.items ?? [];
}

export function areaOfKey(layout: SidebarLayout | null | undefined, key: string): string | null {
  if (layout === null || layout === undefined) return null;
  for (const area of layout.areas) {
    if (area.items.includes(key)) return area.id;
  }
  return null;
}

export function areaNameOf(layout: SidebarLayout | null | undefined, areaId: string | null): string {
  if (areaId === null) return navStrings.unclassified;
  return layout?.areas.find((area) => area.id === areaId)?.name ?? navStrings.unclassified;
}

export function firstOfArea(
  layout: SidebarLayout | null | undefined,
  areaId: string | null,
  exclude?: string,
): string | null {
  const first = areaItemsOf(layout, areaId).find((key) => key !== exclude);
  return first ?? null;
}

export function moveEntryOp(
  layout: SidebarLayout,
  key: string,
  targetAreaId: string | null,
  targetKey: string | null,
  position: "before" | "after",
): SidebarLayoutOp {
  if (targetKey === null) {
    return { op: "moveItem", key, area: targetAreaId, before: firstOfArea(layout, targetAreaId, key) };
  }
  const items = areaItemsOf(layout, targetAreaId).filter((item) => item !== key);
  const at = items.indexOf(targetKey);
  const before =
    at < 0
      ? position === "before"
        ? targetKey
        : null
      : position === "before"
        ? targetKey
        : (items[at + 1] ?? null);
  return { op: "moveItem", key, area: targetAreaId, before };
}

export function pinEntryOp(
  layout: SidebarLayout,
  key: string,
  targetKey: string | null,
  position: "before" | "after",
): SidebarLayoutOp {
  const pins = layout.pins.filter((item) => item !== key);
  if (targetKey === null) return { op: "pinItem", key, before: null };
  const at = pins.indexOf(targetKey);
  const before =
    at < 0
      ? position === "before"
        ? targetKey
        : null
      : position === "before"
        ? targetKey
        : (pins[at + 1] ?? null);
  return { op: "pinItem", key, before };
}

export function moveAreaOp(
  layout: SidebarLayout,
  id: string,
  targetId: string | null,
  position: "before" | "after",
): SidebarLayoutOp {
  const areas = layout.areas.filter((area) => area.id !== id);
  if (targetId === null) return { op: "moveArea", id, before: null };
  const at = areas.findIndex((area) => area.id === targetId);
  const before =
    at < 0
      ? position === "before"
        ? targetId
        : null
      : position === "before"
        ? targetId
        : (areas[at + 1]?.id ?? null);
  return { op: "moveArea", id, before };
}
