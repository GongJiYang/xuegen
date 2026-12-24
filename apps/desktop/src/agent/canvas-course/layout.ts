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
export const COURSE_HEADING_WIDTH = 220;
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

export function layoutCourseCards(input: LayoutInput): LayoutOutput {
  const startX = input.startX ?? 0;
  const startY = input.startY ?? 0;
  const materialRight = input.material
    ? (input.material.x ?? 0) + input.material.width + COURSE_GROUP_GAP
    : startX;
  let cursorX = materialRight;
  const nodes: CanvasDocNode[] = [];
  const edges: CanvasDocEdge[] = [];
  const firstCardY = startY + COURSE_HEADING_HEIGHT + COURSE_CARD_GAP;
  for (const group of input.groups) {
    const groupX = cursorX;
    nodes.push(headingNode(input.newId("h"), group.heading, groupX, startY));
    const cardIds: string[] = [];
    group.cards.forEach((card, index) => {
      const position = cardPositionInGroup(groupX, firstCardY, index);
      const id = input.newId("c");
      cardIds.push(id);
      nodes.push(conceptNodeOf(card, id, position.x, position.y));
    });
    for (let index = 1; index < cardIds.length; index += 1) {
      const fromNode = cardIds[index - 1];
      const toNode = cardIds[index];
      if (fromNode === undefined || toNode === undefined) continue;
      edges.push({
        id: input.newId("e"),
        fromNode,
        toNode,
        xuegen: { by: "flow" },
      });
    }
    cursorX = groupX + groupWidth(group.cards.length) + COURSE_GROUP_GAP;
  }
  return { nodes, edges };
}
