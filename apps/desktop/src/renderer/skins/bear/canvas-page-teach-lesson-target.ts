import type { CanvasDoc } from "@shared/canvas-doc.js";
import { isLessonTarget } from "@shared/canvas-teach.js";
import {
  teachPlacementForLessonTarget,
  teachPlacementForSection,
  type TeachPlacement,
} from "../../core/canvas/teach-placement.js";
import { sectionCards } from "../../core/canvas/teach-view.js";
import { materialNodeById } from "./canvas-page-teach-helpers.js";

function lessonContainsSection(doc: CanvasDoc, key: string, materialId: string, sectionId: string): boolean {
  const entry = doc.xuegen.lessons?.[key];
  if (entry === undefined) return false;
  return entry.sections.some(
    (section) => section.material === materialId && section.section === sectionId,
  );
}

export function placementOf(
  doc: CanvasDoc,
  materialId: string,
  sectionId: string,
  nextN: number,
): TeachPlacement | null {
  if (isLessonTarget(materialId, sectionId, sectionId)) {
    return teachPlacementForLessonTarget(doc, sectionId, nextN);
  }
  const materialNode = materialNodeById(doc, materialId);
  if (materialNode === undefined) return null;
  return teachPlacementForSection(doc, materialNode, sectionId, nextN);
}

export function lessonKeyForSection(
  doc: CanvasDoc,
  materialId: string,
  sectionId: string,
): string | undefined {
  if (isLessonTarget(materialId, sectionId, sectionId)) {
    return doc.xuegen.lessons?.[sectionId] === undefined ? undefined : sectionId;
  }
  const learningKey = doc.xuegen.learning;
  if (
    learningKey !== undefined &&
    lessonContainsSection(doc, learningKey, materialId, sectionId)
  ) {
    return learningKey;
  }
  const cards = sectionCards(doc, materialId, sectionId);
  const last = cards[cards.length - 1];
  const lastKey = last === undefined ? undefined : last.xuegen.lesson;
  if (
    typeof lastKey === "string" &&
    lessonContainsSection(doc, lastKey, materialId, sectionId)
  ) {
    return lastKey;
  }
  return undefined;
}
