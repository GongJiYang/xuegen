import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { FindItem } from "@shared/canvas-find.js";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import { toWorld, type CanvasView } from "../lesson-canvas/viewport.js";
import { cardTitleForAsk } from "./ask-view.js";
import { findStrings } from "./find-strings.js";
import { placeMaterialPoints } from "./material-placement.js";

export const FIND_CARD_WIDTH = 360;
export const FIND_CARD_HEIGHT = 240;
export const FIND_CARD_GAP = 24;
export const FIND_ITEMS_TOTAL_MAX = 9;

export function findKeyOf(canvasId: string, nodeId: string | null, text: string): string {
  return `${canvasId}\u0000${nodeId ?? ""}\u0000${text.trim()}`;
}

export function findMetaLine(item: FindItem): string {
  const parts: string[] = [findStrings.kinds[item.kind]];
  if (item.site !== undefined && item.site !== "") parts.push(item.site);
  if (item.byline !== undefined && item.byline !== "") parts.push(item.byline);
  if (item.year !== undefined && Number.isFinite(item.year)) parts.push(String(item.year));
  if (item.minutes !== undefined && Number.isFinite(item.minutes)) {
    parts.push(findStrings.minutes(item.minutes));
  }
  return parts.join(findStrings.metaJoin);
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

export function findSourceTitle(doc: CanvasDoc, nodeId: string | null): string | null {
  if (nodeId === null) return null;
  const node = doc.nodes.find((entry) => entry.id === nodeId);
  if (node === undefined) return null;
  return cardTitleForAsk(node);
}
