import { isCanvasId } from "./canvas-doc.js";

export type FindPrefer = "auto" | "article" | "paper";
export type FindDirection = "article" | "paper";
export type FindKind = "article" | "discussion" | "paper" | "book" | "own";

export interface FindItem {
  id: string;
  kind: FindKind;
  title: string;
  site?: string;
  byline?: string;
  year?: number;
  minutes?: number;
  why: string;
  url?: string;
  file?: string;
  nodeId?: string;
  canAdd: boolean;
}

export interface CanvasFindRequest {
  type: "canvas-find";
  requestId: string;
  canvasId: string;
  nodeId: string | null;
  text: string;
  prefer: FindPrefer;
  exclude: string[];
}

export type CanvasFindReply =
  | {
      type: "canvas-find-reply";
      requestId: string;
      ok: true;
      direction: FindDirection;
      note: string;
      items: FindItem[];
    }
  | {
      type: "canvas-find-reply";
      requestId: string;
      ok: false;
      code: "no-key" | "not-ready" | "failed";
      error: string;
    };

export const FIND_ITEMS_MAX = 3;
export const FIND_WHY_MAX = 60;
export const FIND_TEXT_MAX = 500;
export const FIND_EXCLUDE_MAX = 60;

const KINDS: readonly FindKind[] = ["article", "discussion", "paper", "book", "own"];
const PREFERS: readonly FindPrefer[] = ["auto", "article", "paper"];
const REQUEST_KEYS = ["type", "requestId", "canvasId", "nodeId", "text", "prefer", "exclude"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isShortId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim() !== "" &&
    value.length <= 200 &&
    !/[\r\n\0]/.test(value)
  );
}

function charLength(value: string): number {
  return [...value].length;
}

function isExcludeList(value: unknown): value is string[] {
  if (!Array.isArray(value) || value.length > FIND_EXCLUDE_MAX) return false;
  return value.every(
    (item) => typeof item === "string" && item.trim() !== "" && item.length <= 1000 && !/[\r\n\0]/.test(item),
  );
}

export function isCanvasFindRequest(value: unknown): boolean {
  if (!isRecord(value) || value.type !== "canvas-find") return false;
  if (!Object.keys(value).every((key) => REQUEST_KEYS.includes(key))) return false;
  if (typeof value.requestId !== "string" || value.requestId.trim() === "") return false;
  if (typeof value.canvasId !== "string" || !isCanvasId(value.canvasId)) return false;
  if (value.nodeId !== null && !isShortId(value.nodeId)) return false;
  if (typeof value.text !== "string") return false;
  const text = value.text.trim();
  if (charLength(text) > FIND_TEXT_MAX) return false;
  if (value.nodeId === null && text === "") return false;
  if (typeof value.prefer !== "string" || !PREFERS.includes(value.prefer as FindPrefer)) return false;
  return isExcludeList(value.exclude);
}

function httpUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (parsed.hostname === "") return null;
    return trimmed;
  } catch {
    return null;
  }
}

function optionalText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function optionalUrl(value: unknown): { ok: true; url?: string } | { ok: false } {
  if (value === undefined || value === null) return { ok: true };
  if (typeof value === "string" && value.trim() === "") return { ok: true };
  const url = httpUrl(value);
  return url === null ? { ok: false } : { ok: true, url };
}

function optionalFile(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function cleanItem(raw: unknown): FindItem | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (id === "" || title === "") return null;
  if (typeof raw.kind !== "string" || !KINDS.includes(raw.kind as FindKind)) return null;
  const urlResult = optionalUrl(raw.url);
  if (!urlResult.ok) return null;
  const file = optionalFile(raw.file);
  const canAdd = raw.canAdd === true;
  if (canAdd && urlResult.url === undefined && file === undefined) return null;
  const whyRaw = typeof raw.why === "string" ? raw.why.trim() : "";
  const item: FindItem = {
    id,
    kind: raw.kind as FindKind,
    title,
    why: [...whyRaw].slice(0, FIND_WHY_MAX).join(""),
    canAdd,
  };
  const site = optionalText(raw.site);
  const byline = optionalText(raw.byline);
  const nodeId = optionalText(raw.nodeId);
  const year = finiteNumber(raw.year);
  const minutes = finiteNumber(raw.minutes);
  if (site !== undefined) item.site = site;
  if (byline !== undefined) item.byline = byline;
  if (year !== undefined) item.year = year;
  if (minutes !== undefined) item.minutes = minutes;
  if (urlResult.url !== undefined) item.url = urlResult.url;
  if (file !== undefined) item.file = file;
  if (nodeId !== undefined) item.nodeId = nodeId;
  return item;
}

export function cleanFindItems(raw: unknown): FindItem[] {
  if (!Array.isArray(raw)) return [];
  const out: FindItem[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    const item = cleanItem(entry);
    if (item === null) continue;
    const keys = [item.id, item.url, item.file].filter(
      (key): key is string => key !== undefined && key !== "",
    );
    if (keys.some((key) => seen.has(key))) continue;
    for (const key of keys) seen.add(key);
    out.push(item);
    if (out.length >= FIND_ITEMS_MAX) break;
  }
  return out;
}
