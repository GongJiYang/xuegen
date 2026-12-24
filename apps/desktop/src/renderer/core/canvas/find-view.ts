import type { CanvasDoc, CanvasDocNode } from "@shared/canvas-doc.js";
import type { FindItem } from "@shared/canvas-find.js";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import { placementOverlaps, type PlacementRect } from "@shared/canvas-placement.js";
import { MATERIAL_HEIGHT_MAX, MATERIAL_WIDTH } from "@shared/material.js";
import { toWorld, type CanvasInsets, type CanvasView } from "../lesson-canvas/viewport.js";
import { cardTitleForAsk } from "./ask-view.js";
import { findStrings } from "./find-strings.js";
import { placeMaterialPoints } from "./material-placement.js";

export const FIND_CARD_WIDTH = 360;
export const FIND_CARD_HEIGHT = 240;
export const FIND_CARD_GAP = 24;
export const FIND_CARD_MAX_HEIGHT = 560;
export const FIND_ITEMS_TOTAL_MAX = 9;
const FIND_DOWN_TRIES = 40;

export function findKeyOf(canvasId: string, nodeId: string | null, text: string): string {
  return `${canvasId}\u0000${nodeId ?? ""}\u0000${text.trim()}`;
}

export function findMetaParts(item: FindItem): string[] {
  const parts: string[] = [findStrings.kinds[item.kind]];
  if (item.site !== undefined && item.site !== "") parts.push(item.site);
  if (item.byline !== undefined && item.byline !== "") parts.push(item.byline);
  if (item.year !== undefined && Number.isFinite(item.year)) parts.push(String(item.year));
  if (item.minutes !== undefined && Number.isFinite(item.minutes)) {
    parts.push(findStrings.minutes(item.minutes));
  }
  return parts;
}

export function findMetaLine(item: FindItem): string {
  return findMetaParts(item).join(findStrings.metaJoin);
}

export function findExcludeOf(items: readonly FindItem[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    for (const key of [item.id, item.url, item.file, item.nodeId]) {
      if (key === undefined || key === "") continue;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}


function identifiersOf(item: FindItem): string[] {
  return [item.id, item.url, item.file, item.nodeId].filter(
    (value): value is string => value !== undefined && value !== "",
  );
}

export function mergeFindItems(
  base: readonly FindItem[],
  added: readonly FindItem[],
): FindItem[] {
  const out = [...base];
  const seen = new Set(base.flatMap(identifiersOf));
  for (const item of added) {
    if (out.length >= FIND_ITEMS_TOTAL_MAX) break;
    const keys = identifiersOf(item);
    if (keys.some((key) => seen.has(key))) continue;
    for (const key of keys) seen.add(key);
    out.push(item);
  }
  return out;
}

export function findSourceKey(item: FindItem): string {
  if (item.url !== undefined && item.url !== "") return item.url;
  if (item.file !== undefined && item.file !== "") return item.file;
  return item.id;
}

function nodeMatchesItem(node: CanvasDocNode, item: FindItem): boolean {
  if (node.xuegen.kind !== "material") return false;
  const raw = node.xuegen as Record<string, unknown>;
  const url = typeof raw.url === "string" && raw.url !== "" ? raw.url : node.url;
  const file = typeof raw.file === "string" && raw.file !== "" ? raw.file : node.file;
  if (item.url !== undefined && item.url !== "" && url === item.url) return true;
  if (item.file !== undefined && item.file !== "") {
    if (file === item.file || url === item.file) return true;
  }
  return false;
}

export function findMaterialNodeId(nodes: readonly CanvasDocNode[], item: FindItem): string | null {
  for (const node of nodes) {
    if (nodeMatchesItem(node, item)) return node.id;
  }
  return null;
}

export function findAddedNodeId(
  nodes: readonly CanvasDocNode[],
  item: FindItem,
  addStates: Readonly<Record<string, { status: string; nodeId?: string }>>,
): string | null {
  const existing = findMaterialNodeId(nodes, item);
  if (existing !== null) return existing;
  const state = addStates[findSourceKey(item)];
  if (state?.status !== "added" || state.nodeId === undefined) return null;
  return nodes.some((node) => node.id === state.nodeId) ? state.nodeId : null;
}

export function findCardMaxHeight(input: {
  viewportHeight: number;
  insets: Pick<CanvasInsets, "top" | "bottom">;
  scale: number;
}): number {
  if (input.viewportHeight <= 0 || input.scale <= 0) return FIND_CARD_MAX_HEIGHT;
  const available = input.viewportHeight - input.insets.top - input.insets.bottom;
  if (available <= 0) return 0;
  return Math.min(FIND_CARD_MAX_HEIGHT, available / input.scale);
}

export function findSubtitleOf(entry: { text: string; sourceTitle: string | null }): string {
  const text = entry.text.trim();
  if (text !== "") return findStrings.forText(text);
  return findStrings.forCard(entry.sourceTitle ?? "");
}

export function findPlacement(input: {
  doc: CanvasDoc;
  nodeId: string | null;
  view?: CanvasView | undefined;
  viewport?: { w: number; h: number } | undefined;
}): CanvasPoint {
  const { doc, nodeId, view, viewport } = input;
  const obstacles = doc.nodes.map((node) => ({
    x: node.x,
    y: node.y,
    w: node.width,
    h: node.height,
  }));
  const node = nodeId === null ? undefined : doc.nodes.find((entry) => entry.id === nodeId);
  let start: CanvasPoint;
  if (node !== undefined) {
    start = { x: node.x + node.width + FIND_CARD_GAP, y: node.y };
  } else if (view !== undefined && viewport !== undefined && viewport.w > 0 && viewport.h > 0) {
    start = toWorld(view, {
      x: viewport.w / 2 - FIND_CARD_WIDTH / 2,
      y: viewport.h / 2 - FIND_CARD_HEIGHT / 2,
    });
  } else {
    start = { x: 0, y: 0 };
  }
  return placeMaterialPoints(start, 1, obstacles)[0] ?? start;
}

export function findItemPlacement(input: {
  card: PlacementRect;
  obstacles: readonly PlacementRect[];
}): CanvasPoint {
  const { card, obstacles } = input;
  const occupied = [...obstacles, card];
  const x = Math.round(card.x);
  let y = Math.round(card.y + card.h + FIND_CARD_GAP);
  for (let attempt = 0; attempt < FIND_DOWN_TRIES; attempt += 1) {
    const candidate = { x, y, w: MATERIAL_WIDTH, h: MATERIAL_HEIGHT_MAX };
    const hits = occupied.filter((rect) => placementOverlaps(candidate, rect));
    if (hits.length === 0) return { x, y };
    y = Math.round(Math.max(...hits.map((rect) => rect.y + rect.h)) + FIND_CARD_GAP);
  }
  const fallbackStart = { x: Math.round(card.x + card.w + FIND_CARD_GAP), y: Math.round(card.y) };
  return placeMaterialPoints(fallbackStart, 1, occupied)[0] ?? fallbackStart;
}

export function findSourceTitle(doc: CanvasDoc, nodeId: string | null): string | null {
  if (nodeId === null) return null;
  const node = doc.nodes.find((entry) => entry.id === nodeId);
  if (node === undefined) return null;
  return cardTitleForAsk(node);
}
