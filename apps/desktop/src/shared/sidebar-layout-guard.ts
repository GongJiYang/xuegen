import type { SidebarLayout, SidebarRequest, SidebarUpdateOp } from "./sidebar-layout.js";
import {
  SIDEBAR_KNOWN_AREA,
  SIDEBAR_KNOWN_TOP,
  isNullableString,
  isRecord,
  isStringArray,
} from "./sidebar-layout-core.js";

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isAreaShape(value: unknown): value is { id: string; name: string; items: string[] } {
  if (!isRecord(value)) return false;
  if (!Object.keys(value).every((key) => SIDEBAR_KNOWN_AREA.includes(key))) return false;
  return isNonEmptyString(value.id) && typeof value.name === "string" && isStringArray(value.items);
}

function isSuggestionArea(value: unknown): value is { id: string; name: string; items: string[] } {
  return isAreaShape(value);
}

function isImportFolder(value: unknown): value is { id: string; name: string; files: string[] } {
  if (!isRecord(value)) return false;
  if (!Object.keys(value).every((key) => key === "id" || key === "name" || key === "files")) return false;
  return isNonEmptyString(value.id) && typeof value.name === "string" && isStringArray(value.files);
}

function isTrashedEntry(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    Object.keys(value).every((key) => key === "key" || key === "at") &&
    isNonEmptyString(value.key) &&
    value.key.startsWith("subject:") &&
    typeof value.at === "string"
  );
}

function isLayoutValue(value: unknown): value is SidebarLayout {
  if (!isRecord(value) || value.version !== 1) return false;
  if (value.hint !== undefined && value.hint !== "done") return false;
  if (value.trashed !== undefined && (!Array.isArray(value.trashed) || !value.trashed.every(isTrashedEntry))) return false;
  if (!isStringArray(value.pins) || !isStringArray(value.loose) || !Array.isArray(value.areas)) return false;
  if (
    !value.areas.every(
      (area) =>
        isRecord(area) &&
        typeof area.id === "string" &&
        typeof area.name === "string" &&
        isStringArray(area.items),
    )
  ) {
    return false;
  }
  if (value.rest !== undefined && !isRecord(value.rest)) return false;
  return Object.keys(value).every((key) => SIDEBAR_KNOWN_TOP.includes(key) || key === "rest");
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => key === "kind" || key === "op" || keys.includes(key));
}

function updateOpOf(value: Record<string, unknown>): SidebarUpdateOp | null {
  switch (value.op) {
    case "seed":
      if (!hasOnlyKeys(value, ["layout"]) || !isLayoutValue(value.layout)) return null;
      return { op: "seed", layout: value.layout };
    case "insert":
      if (!hasOnlyKeys(value, ["layout", "remove"]) || !isLayoutValue(value.layout)) return null;
      if (value.remove !== undefined && !isStringArray(value.remove)) return null;
      return {
        op: "insert",
        layout: value.layout,
        ...(value.remove === undefined ? {} : { remove: value.remove }),
      };
    case "replace":
      if (!hasOnlyKeys(value, ["expect", "next"])) return null;
      if (!isLayoutValue(value.expect) || !isLayoutValue(value.next)) return null;
      return { op: "replace", expect: value.expect, next: value.next };
    case "createArea":
    case "renameArea":
      if (!hasOnlyKeys(value, ["id", "name"])) return null;
      if (!isNonEmptyString(value.id) || typeof value.name !== "string") return null;
      return { op: value.op, id: value.id, name: value.name };
    case "deleteArea":
      if (!hasOnlyKeys(value, ["id"]) || !isNonEmptyString(value.id)) return null;
      return { op: "deleteArea", id: value.id };
    case "moveArea":
      if (!hasOnlyKeys(value, ["id", "before"])) return null;
      if (!isNonEmptyString(value.id) || !isNullableString(value.before)) return null;
      return { op: "moveArea", id: value.id, before: value.before };
    case "moveItem":
      if (!hasOnlyKeys(value, ["key", "area", "before"])) return null;
      if (
        !isNonEmptyString(value.key) ||
        !isNullableString(value.area) ||
        !isNullableString(value.before)
      ) {
        return null;
      }
      return { op: "moveItem", key: value.key, area: value.area, before: value.before };
    case "pinItem":
      if (!hasOnlyKeys(value, ["key", "before"])) return null;
      if (!isNonEmptyString(value.key) || !isNullableString(value.before)) return null;
      return { op: "pinItem", key: value.key, before: value.before };
    case "unpinItem":
      if (!hasOnlyKeys(value, ["key"]) || !isNonEmptyString(value.key)) return null;
      return { op: "unpinItem", key: value.key };
    case "applySuggestion":
      if (!hasOnlyKeys(value, ["areas"])) return null;
      if (!Array.isArray(value.areas) || !value.areas.every(isSuggestionArea)) return null;
      return {
        op: "applySuggestion",
        areas: value.areas.map((area) => ({ id: area.id, name: area.name, items: [...area.items] })),
      };
    case "trashItem":
      if (!hasOnlyKeys(value, ["key", "at"])) return null;
      if (!isNonEmptyString(value.key) || !value.key.startsWith("subject:") || value.key.length <= "subject:".length) return null;
      if (value.at !== undefined && typeof value.at !== "string") return null;
      return { op: "trashItem", key: value.key, ...(value.at === undefined ? {} : { at: value.at }) };
    case "restoreItem":
      if (!hasOnlyKeys(value, ["key"]) || !isNonEmptyString(value.key) || !value.key.startsWith("subject:") || value.key.length <= "subject:".length) return null;
      return { op: "restoreItem", key: value.key };
    case "dismissHint":
      if (!hasOnlyKeys(value, [])) return null;
      return { op: "dismissHint" };
    case "importFolders":
      if (!hasOnlyKeys(value, ["folders"])) return null;
      if (!Array.isArray(value.folders) || !value.folders.every(isImportFolder)) return null;
      return {
        op: "importFolders",
        folders: value.folders.map((folder) => ({ id: folder.id, name: folder.name, files: [...folder.files] })),
      };
    default:
      return null;
  }
}

export function isSidebarRequest(value: unknown): value is SidebarRequest {
  if (!isRecord(value)) return false;
  if (value.kind === "sidebar.read") return Object.keys(value).every((key) => key === "kind");
  if (value.kind !== "sidebar.update") return false;
  return updateOpOf(value) !== null;
}
