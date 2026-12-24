import type { CanvasDocEdge, CanvasDocNode } from "../../shared/canvas-doc.js";
import {
  buildConceptNode,
  CONCEPT_HEIGHT,
  CONCEPT_WIDTH,
} from "../../shared/canvas-concept.js";
import type { CourseCard, CourseGroup } from "./select.js";

export const COURSE_CARD_GAP = 48;
export const COURSE_COLUMN_GAP = 96;
export const COURSE_GROUP_GAP = 160;
export const COURSE_COLUMNS_PER_GROUP = 4;
export const COURSE_HEADING_WIDTH = CONCEPT_WIDTH;
export const COURSE_HEADING_HEIGHT = 80;

export interface MaterialRect {
  x?: number;
  y?: number;
  width: number;
  height: number;
}

export interface LayoutInput {
  groups: readonly CourseGroup[];
  material?: MaterialRect | null;
  newId(prefix: string): string;
  startX?: number;
  startY?: number;
}

export interface LayoutOutput {
  nodes: CanvasDocNode[];
  edges: CanvasDocEdge[];
}

export function headingNode(
  id: string,
  text: string,
  x: number,
  y: number,
): CanvasDocNode {
  return {
    id,
    type: "text",
    x: Math.round(x),
    y: Math.round(y),
    width: COURSE_HEADING_WIDTH,
    height: COURSE_HEADING_HEIGHT,
    text,
    xuegen: { kind: "note", shape: "pill" },
  };
}

export function conceptNodeOf(
  card: CourseCard,
  id: string,
  x: number,
  y: number,
): CanvasDocNode {
  return buildConceptNode({
    id,
    x,
    y,
    path: card.path,
    title: card.title,
    summary: card.summary,
    course: card.course,
    chapter: card.chapter,
    section: card.section,
    pages: card.pages,
    lesson: card.lesson,
    lessonDate: card.lessonDate,
    ...(card.material === undefined ? {} : { material: card.material }),
    ...(card.sections === undefined ? {} : { sections: card.sections }),
  });
}

export function cardPositionInGroup(
  groupX: number,
  firstCardY: number,
  index: number,
): { x: number; y: number } {
  const column = Math.floor(index / COURSE_COLUMNS_PER_GROUP);
  const row = index % COURSE_COLUMNS_PER_GROUP;
  return {
    x: groupX + column * (CONCEPT_WIDTH + COURSE_COLUMN_GAP),
    y: firstCardY + row * (CONCEPT_HEIGHT + COURSE_CARD_GAP),
  };
}

export function groupWidth(cardCount: number): number {
  const columns = Math.max(1, Math.ceil(cardCount / COURSE_COLUMNS_PER_GROUP));
  return columns * CONCEPT_WIDTH + (columns - 1) * COURSE_COLUMN_GAP;
}

export function groupHeight(cardCount: number): number {
  const rows = Math.max(1, Math.min(COURSE_COLUMNS_PER_GROUP, cardCount));
  return COURSE_HEADING_HEIGHT + COURSE_CARD_GAP + rows * CONCEPT_HEIGHT + (rows - 1) * COURSE_CARD_GAP;
}

type GroupMetric = { width: number; height: number };

interface LayoutRow {
  start: number;
  end: number;
  width: number;
  height: number;
}

function rowsFromCuts(metrics: readonly GroupMetric[], cuts: readonly number[]): LayoutRow[] {
  const rows: LayoutRow[] = [];
  let start = 0;
  for (const end of cuts) {
    let width = 0;
    let height = 0;
    for (let index = start; index < end; index += 1) {
      const metric = metrics[index];
      if (metric === undefined) continue;
      width += metric.width + (index === start ? 0 : COURSE_GROUP_GAP);
      height = Math.max(height, metric.height);
    }
    if (end > start) rows.push({ start, end, width, height });
    start = end;
  }
  return rows;
}

function aspectOf(
  rows: readonly LayoutRow[],
  input: LayoutInput,
  startX: number,
  startY: number,
): number {
  const layoutLeft = input.material
    ? Math.max(startX, (input.material.x ?? 0) + input.material.width + COURSE_GROUP_GAP)
    : startX;
  let rowWidth = 0;
  let rowHeight = 0;
  for (const row of rows) {
    rowWidth = Math.max(rowWidth, row.width);
    rowHeight += row.height;
  }
  if (rows.length > 1) rowHeight += (rows.length - 1) * COURSE_GROUP_GAP;
  const materialX = input.material?.x ?? 0;
  const materialY = input.material?.y ?? startY;
  const minX = input.material ? Math.min(materialX, layoutLeft) : layoutLeft;
  const maxX = input.material
    ? Math.max(materialX + input.material.width, layoutLeft + rowWidth)
    : layoutLeft + rowWidth;
  const minY = input.material ? Math.min(materialY, startY) : startY;
  const maxY = input.material
    ? Math.max(materialY + input.material.height, startY + rowHeight)
    : startY + rowHeight;
  const width = maxX - minX;
  const height = maxY - minY;
  if (width <= 0 || height <= 0) return Number.POSITIVE_INFINITY;
  return width / height;
}

function greedyRows(metrics: readonly GroupMetric[], cap: number): LayoutRow[] {
  const rows: LayoutRow[] = [];
  let start = 0;
  while (start < metrics.length) {
    let end = start + 1;
    let width = metrics[start]?.width ?? 0;
    let height = metrics[start]?.height ?? 0;
    while (end < metrics.length) {
      const next = metrics[end];
      if (next === undefined) break;
      if (width + COURSE_GROUP_GAP + next.width > cap) break;
      width += COURSE_GROUP_GAP + next.width;
      height = Math.max(height, next.height);
      end += 1;
    }
    rows.push({ start, end, width, height });
    start = end;
  }
  return rows;
}

function refineRows(
  initial: readonly LayoutRow[],
  metrics: readonly GroupMetric[],
  input: LayoutInput,
  startX: number,
  startY: number,
): LayoutRow[] {
  let best = initial;
  const initialAspect = aspectOf(best, input, startX, startY);
  let bestCost = Number.isFinite(initialAspect) ? Math.abs(initialAspect - 1.6) : Number.POSITIVE_INFINITY;
  for (let step = 0; step < metrics.length * 4; step += 1) {
    let improved = false;
    for (let index = 0; index < best.length; index += 1) {
      const row = best[index];
      if (row === undefined) continue;
      const candidates: LayoutRow[][] = [];
      if (row.end - row.start > 1) {
        const shifted = best.map((item, at) => (at === index ? { ...item, end: item.end - 1 } : item));
        candidates.push(rowsFromCuts(metrics, shifted.map((item) => item.end)));
      }
      const next = best[index + 1];
      if (next !== undefined) {
        const moved = best.map((item, at) => {
          if (at === index) return { ...item, end: item.end + 1 };
          if (at === index + 1) return { ...item, start: item.start + 1 };
          return item;
        });
        candidates.push(rowsFromCuts(metrics, moved.map((item) => item.end)));
      }
      for (const candidate of candidates) {
        const aspect = aspectOf(candidate, input, startX, startY);
        const cost = Number.isFinite(aspect) ? Math.abs(aspect - 1.6) : Number.POSITIVE_INFINITY;
        if (cost + 1e-9 < bestCost) {
          best = candidate;
          bestCost = cost;
          improved = true;
          break;
        }
      }
      if (improved) break;
    }
    if (!improved) break;
  }
  return [...best];
}

function chooseRows(metrics: readonly GroupMetric[], input: LayoutInput, startX: number, startY: number): LayoutRow[] {
  if (metrics.length === 0) return [];
  let best: LayoutRow[] = rowsFromCuts(metrics, [metrics.length]);
  const initialAspect = aspectOf(best, input, startX, startY);
  let bestCost = Number.isFinite(initialAspect) ? Math.abs(initialAspect - 1.6) : Number.POSITIVE_INFINITY;
  if (metrics.length <= 12) {
    const total = 1 << (metrics.length - 1);
    for (let mask = 0; mask < total; mask += 1) {
      const cuts: number[] = [];
      for (let index = 0; index < metrics.length - 1; index += 1) {
        if ((mask & (1 << index)) !== 0) cuts.push(index + 1);
      }
      cuts.push(metrics.length);
      const rows = rowsFromCuts(metrics, cuts);
      const aspect = aspectOf(rows, input, startX, startY);
      const cost = Number.isFinite(aspect) ? Math.abs(aspect - 1.6) : Number.POSITIVE_INFINITY;
      if (cost + 1e-9 < bestCost) {
        best = rows;
        bestCost = cost;
      }
    }
    return best;
  }
  const caps = new Set<number>();
  for (let start = 0; start < metrics.length; start += 1) {
    let width = 0;
    for (let end = start; end < metrics.length; end += 1) {
      const metric = metrics[end];
      if (metric === undefined) continue;
      width += metric.width + (end === start ? 0 : COURSE_GROUP_GAP);
      caps.add(width);
    }
  }
  for (const cap of [...caps].sort((left, right) => left - right)) {
    const rows = greedyRows(metrics, cap);
    const aspect = aspectOf(rows, input, startX, startY);
    const cost = Number.isFinite(aspect) ? Math.abs(aspect - 1.6) : Number.POSITIVE_INFINITY;
    if (cost + 1e-9 < bestCost) {
      best = rows;
      bestCost = cost;
    }
  }
  return refineRows(best, metrics, input, startX, startY);
}

export function layoutCourseCards(input: LayoutInput): LayoutOutput {
  const startX = input.startX ?? 0;
  const startY = input.startY ?? 0;
  const layoutLeft = input.material
    ? Math.max(startX, (input.material.x ?? 0) + input.material.width + COURSE_GROUP_GAP)
    : startX;
  const metrics = input.groups.map((group) => ({
    width: groupWidth(group.cards.length),
    height: groupHeight(group.cards.length),
  }));
  const rows = chooseRows(metrics, input, startX, startY);
  const nodes: CanvasDocNode[] = [];
  const edges: CanvasDocEdge[] = [];
  let rowTop = startY;
  for (const row of rows) {
    let groupX = layoutLeft;
    for (let index = row.start; index < row.end; index += 1) {
      const group = input.groups[index];
      const metric = metrics[index];
      if (group === undefined || metric === undefined) continue;
      nodes.push(headingNode(input.newId("h"), group.heading, groupX, rowTop));
      const firstCardY = rowTop + COURSE_HEADING_HEIGHT + COURSE_CARD_GAP;
      const cardIds: string[] = [];
      group.cards.forEach((card, cardIndex) => {
        const position = cardPositionInGroup(groupX, firstCardY, cardIndex);
        const id = input.newId("c");
        cardIds.push(id);
        nodes.push(conceptNodeOf(card, id, position.x, position.y));
      });
      for (let edgeIndex = 1; edgeIndex < cardIds.length; edgeIndex += 1) {
        const fromNode = cardIds[edgeIndex - 1];
        const toNode = cardIds[edgeIndex];
        if (fromNode === undefined || toNode === undefined) continue;
        edges.push({
          id: input.newId("e"),
          fromNode,
          toNode,
          xuegen: { by: "flow" },
        });
      }
      groupX += metric.width + COURSE_GROUP_GAP;
    }
    rowTop += row.height + COURSE_GROUP_GAP;
  }
  return { nodes, edges };
}
