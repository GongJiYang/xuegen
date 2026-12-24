import type { CanvasDoc, CanvasDocEdge, CanvasDocNode } from "../../shared/canvas-doc.js";
import {
  CONCEPT_HEIGHT,
  CONCEPT_WIDTH,
  isConceptNode,
} from "../../shared/canvas-concept.js";
import { placementOverlaps } from "../../shared/canvas-placement.js";
import {
  cardPositionInGroup,
  conceptNodeOf,
  COURSE_CARD_GAP,
  COURSE_COLUMN_GAP,
  COURSE_COLUMNS_PER_GROUP,
  COURSE_GROUP_GAP,
  COURSE_HEADING_HEIGHT,
  headingNode,
  layoutCourseCards,
  type MaterialRect,
} from "./layout.js";
import type { CourseCard, CourseGroup } from "./select.js";

export interface PlanResult {
  addNodes: CanvasDocNode[];
  addEdges: CanvasDocEdge[];
  placed: string[];
  added: number;
}

function unique(values: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

export function placedPathsOf(doc: CanvasDoc, course: string): Set<string> {
  const out = new Set<string>();
  for (const path of doc.xuegen.placed ?? []) out.add(path);
  for (const node of doc.nodes) {
    if (!isConceptNode(node) || node.xuegen.course !== course) continue;
    if (typeof node.xuegen.path === "string") out.add(node.xuegen.path);
  }
  return out;
}

export function planNewCanvas(input: {
  groups: readonly CourseGroup[];
  material: MaterialRect | null;
  newId(prefix: string): string;
}): PlanResult {
  const layout = layoutCourseCards({
    groups: input.groups,
    material: input.material,
    newId: input.newId,
  });
  const paths = input.groups.flatMap((group) => group.cards.map((card) => card.path));
  return {
    addNodes: layout.nodes,
    addEdges: layout.edges,
    placed: unique(paths),
    added: paths.length,
  };
}

function chapterOf(node: CanvasDocNode): string | null {
  if (node.xuegen.kind !== "concept") return null;
  return typeof node.xuegen.chapter === "string" ? node.xuegen.chapter : null;
}

function groupNodes(doc: CanvasDoc, course: string, chapter: string | null): CanvasDocNode[] {
  return doc.nodes.filter(
    (node) => isConceptNode(node) && node.xuegen.course === course && chapterOf(node) === chapter,
  );
}

function overlapWith(node: CanvasDocNode, obstacles: readonly CanvasDocNode[]): CanvasDocNode[] {
  const rect = { x: node.x, y: node.y, w: node.width, h: node.height };
  return obstacles.filter((other) => {
    if (other.id === node.id) return false;
    return placementOverlaps(rect, { x: other.x, y: other.y, w: other.width, h: other.height });
  });
}

function avoidOverlap(
  x: number,
  y: number,
  width: number,
  height: number,
  obstacles: readonly CanvasDocNode[],
): { x: number; y: number } {
  let nextY = Math.round(y);
  for (let attempt = 0; attempt <= obstacles.length + 1; attempt += 1) {
    const probe: CanvasDocNode = {
      id: "__probe__",
      type: "text",
      x: Math.round(x),
      y: nextY,
      width,
      height,
      xuegen: { kind: "note" },
    };
    const hits = overlapWith(probe, obstacles);
    if (hits.length === 0) return { x: Math.round(x), y: nextY };
    let bottom = Number.NEGATIVE_INFINITY;
    for (const hit of hits) bottom = Math.max(bottom, hit.y + hit.height);
    nextY = Math.round(bottom + COURSE_CARD_GAP);
  }
  return { x: Math.round(x), y: nextY };
}

function lastOf(nodes: readonly CanvasDocNode[]): CanvasDocNode | null {
  if (nodes.length === 0) return null;
  const sorted = [...nodes].sort((left, right) => {
    if (left.x !== right.x) return left.x - right.x;
    if (left.y !== right.y) return left.y - right.y;
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
  });
  return sorted[sorted.length - 1] ?? null;
}

function appendToExistingGroup(input: {
  doc: CanvasDoc;
  existing: CanvasDocNode[];
  cards: readonly CourseCard[];
  newId(prefix: string): string;
}): PlanResult {
  const addNodes: CanvasDocNode[] = [];
  const addEdges: CanvasDocEdge[] = [];
  const obstacles: CanvasDocNode[] = [...input.doc.nodes];
  const existing = [...input.existing];
  const rightmostX = Math.max(...existing.map((node) => node.x));
  const rightColumn = existing.filter((node) => Math.abs(node.x - rightmostX) <= 8);
  let countInColumn = rightColumn.length;
  let columnX = rightmostX;
  let columnTop = Math.min(...existing.map((node) => node.y));
  let previous = lastOf(existing);
  for (const card of input.cards) {
    let x = columnX;
    let y = 0;
    if (countInColumn < COURSE_COLUMNS_PER_GROUP) {
      const bottom = Math.max(
        ...existing
          .filter((node) => Math.abs(node.x - columnX) <= 8)
          .map((node) => node.y + node.height),
      );
      y = bottom + COURSE_CARD_GAP;
    } else {
      columnX = columnX + CONCEPT_WIDTH + COURSE_COLUMN_GAP;
      x = columnX;
      y = columnTop;
      countInColumn = 0;
    }
    const safe = avoidOverlap(x, y, CONCEPT_WIDTH, CONCEPT_HEIGHT, obstacles);
    const id = input.newId("c");
    const node = conceptNodeOf(card, id, safe.x, safe.y);
    addNodes.push(node);
    obstacles.push(node);
    if (previous !== null) {
      addEdges.push({
        id: input.newId("e"),
        fromNode: previous.id,
        toNode: id,
        xuegen: { by: "flow" },
      });
    }
    previous = node;
    existing.push(node);
    countInColumn += 1;
    if (columnTop === Number.POSITIVE_INFINITY) columnTop = safe.y;
  }
  return { addNodes, addEdges, placed: input.cards.map((card) => card.path), added: input.cards.length };
}

function addNewGroup(input: {
  group: CourseGroup;
  doc: CanvasDoc;
  newId(prefix: string): string;
}): PlanResult {
  const rightEdge = input.doc.nodes.reduce((max, node) => Math.max(max, node.x + node.width), 0);
  const groupX = input.doc.nodes.length > 0 ? rightEdge + COURSE_GROUP_GAP : 0;
  const firstCardY = COURSE_HEADING_HEIGHT + COURSE_CARD_GAP;
  const addNodes: CanvasDocNode[] = [
    headingNode(input.newId("h"), input.group.heading, groupX, 0),
  ];
  const addEdges: CanvasDocEdge[] = [];
  const cardIds: string[] = [];
  input.group.cards.forEach((card, index) => {
    const position = cardPositionInGroup(groupX, firstCardY, index);
    const id = input.newId("c");
    cardIds.push(id);
    addNodes.push(conceptNodeOf(card, id, position.x, position.y));
  });
  for (let index = 1; index < cardIds.length; index += 1) {
    const fromNode = cardIds[index - 1];
    const toNode = cardIds[index];
    if (fromNode === undefined || toNode === undefined) continue;
    addEdges.push({
      id: input.newId("e"),
      fromNode,
      toNode,
      xuegen: { by: "flow" },
    });
  }
  return {
    addNodes,
    addEdges,
    placed: input.group.cards.map((card) => card.path),
    added: input.group.cards.length,
  };
}

export function planSupplementCanvas(input: {
  doc: CanvasDoc;
  groups: readonly CourseGroup[];
  course: string;
  newId(prefix: string): string;
}): PlanResult {
  const placed = placedPathsOf(input.doc, input.course);
  const missingGroups = input.groups
    .map((group) => ({
      group,
      cards: group.cards.filter((card) => !placed.has(card.path)),
    }))
    .filter((item) => item.cards.length > 0);
  if (missingGroups.length === 0) {
    return { addNodes: [], addEdges: [], placed: [...placed], added: 0 };
  }
  const addNodes: CanvasDocNode[] = [];
  const addEdges: CanvasDocEdge[] = [];
  const addedPaths: string[] = [];
  let workingDoc: CanvasDoc = input.doc;
  for (const item of missingGroups) {
    const existing = groupNodes(workingDoc, input.course, item.group.chapter);
    if (existing.length > 0) {
      const result = appendToExistingGroup({
        doc: workingDoc,
        existing,
        cards: item.cards,
        newId: input.newId,
      });
      addNodes.push(...result.addNodes);
      addEdges.push(...result.addEdges);
      addedPaths.push(...result.placed);
      workingDoc = { ...workingDoc, nodes: [...workingDoc.nodes, ...result.addNodes] };
    } else {
      const result = addNewGroup({
        group: { ...item.group, cards: item.cards },
        doc: workingDoc,
        newId: input.newId,
      });
      addNodes.push(...result.addNodes);
      addEdges.push(...result.addEdges);
      addedPaths.push(...result.placed);
      workingDoc = { ...workingDoc, nodes: [...workingDoc.nodes, ...result.addNodes] };
    }
  }
  return {
    addNodes,
    addEdges,
    placed: unique([...(input.doc.xuegen.placed ?? []), ...placedPathsOf(input.doc, input.course), ...addedPaths]),
    added: addedPaths.length,
  };
}
