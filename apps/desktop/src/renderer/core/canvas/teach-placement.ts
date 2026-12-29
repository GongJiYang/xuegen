import type { CanvasDoc, CanvasDocNode } from "@shared/canvas-doc.js";
import { LESSON_TARGET, type TeachCard } from "@shared/canvas-teach.js";
import { firstLessonCardPoint, placeTeachCard } from "@shared/canvas-teach-placement.js";
import { answerRectsFor } from "@shared/canvas-ask.js";
import { lessonCardOf, sectionCards } from "./teach-view.js";

export interface TeachPlacement {
  x: number;
  y: number;
  height: number;
}

function rectOf(node: CanvasDocNode): { x: number; y: number; w: number; h: number } {
  return { x: node.x, y: node.y, w: node.width, h: node.height };
}

export function teachPlacementForSection(
  doc: CanvasDoc,
  materialNode: CanvasDocNode,
  sectionId: string,
  nextN: number,
): TeachPlacement {
  const cards = sectionCards(doc, materialNode.id, sectionId);
  const previous = cards[cards.length - 1];
  const materialCards = doc.nodes
    .filter((node) => {
      const data = lessonCardOf(node);
      return data !== null && data.source.material === materialNode.id;
    })
    .map(rectOf);
  const card: TeachCard = { n: nextN, title: "", covers: [], paragraphs: [], terms: [] };
  return placeTeachCard({
    material: { x: materialNode.x, y: materialNode.y, width: materialNode.width, height: materialNode.height },
    previous: previous === undefined ? null : rectOf(previous),
    sectionHasCards: cards.length > 0,
    materialCards,
    obstacles: doc.nodes.map(rectOf),
    sectionCards: cards.map((node) => ({ ...rectOf(node), moved: node.xuegen.moved === true })),
    answerCards: answerRectsFor(doc, materialNode.id, sectionId),
    materialAnswerCards: answerRectsFor(doc, materialNode.id),
    card,
  });
}

export function teachPlacementForLessonTarget(
  doc: CanvasDoc,
  lessonKey: string,
  nextN: number,
): TeachPlacement {
  const cards = sectionCards(doc, LESSON_TARGET, lessonKey);
  const previous = cards[cards.length - 1];
  const obstacles = doc.nodes.map(rectOf);
  const card: TeachCard = { n: nextN, title: "", covers: [], paragraphs: [], terms: [] };
  return placeTeachCard({
    start: firstLessonCardPoint(obstacles),
    previous: previous === undefined ? null : rectOf(previous),
    sectionHasCards: cards.length > 0,
    materialCards: cards.map(rectOf),
    obstacles,
    sectionCards: cards.map((node) => ({ ...rectOf(node), moved: node.xuegen.moved === true })),
    answerCards: answerRectsFor(doc, LESSON_TARGET, lessonKey),
    materialAnswerCards: answerRectsFor(doc, LESSON_TARGET, lessonKey),
    card,
  });
}
