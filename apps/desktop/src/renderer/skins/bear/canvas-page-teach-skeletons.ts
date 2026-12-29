import type { CanvasDoc, CanvasDocNode } from "@shared/canvas-doc.js";
import { isLessonTarget, TEACH_CARD_WIDTH } from "@shared/canvas-teach.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { materialKindOf, materialOf, sectionRange } from "../../core/canvas/material-view.js";
import { lessonCardOf, sectionCards } from "../../core/canvas/teach-view.js";
import {
  teachPlacementForLessonTarget,
  teachPlacementForSection,
} from "../../core/canvas/teach-placement.js";
import {
  getAllTeachRequests,
  teachKeyParts,
} from "../../core/canvas/teach-store.js";

export interface TeachSkeletonView {
  key: string;
  materialId: string;
  sectionId: string;
  sectionTitle: string;
  x: number;
  y: number;
  width: number;
  n: number;
  phaseText: string | null;
  error: string | null;
}

function materialNodeById(doc: CanvasDoc, id: string): CanvasDocNode | undefined {
  return doc.nodes.find((node) => node.id === id && materialOf(node) !== null);
}

function cardArrived(cards: readonly CanvasDocNode[], state: TeachSkeletonState): boolean {
  if (!state.pendingNext || state.pendingN === null) return false;
  return cards.some((card) => lessonCardOf(card)?.card.n === state.pendingN);
}

type TeachSkeletonState = ReturnType<typeof getAllTeachRequests>[number]["state"];

export function buildTeachSkeletons(doc: CanvasDoc, canvasId: string): TeachSkeletonView[] {
  const out: TeachSkeletonView[] = [];
  for (const entry of getAllTeachRequests()) {
    const state = entry.state;
    if (!state.skeleton) continue;
    if (!state.pendingNext && state.error === null && !state.placeholder) continue;
    const parts = teachKeyParts(entry.key);
    if (parts === null || parts.canvasId !== canvasId) continue;
    if (isLessonTarget(parts.materialId, parts.sectionId, parts.sectionId)) {
      const lesson = doc.xuegen.lessons?.[parts.sectionId];
      if (lesson === undefined) continue;
      const cards = sectionCards(doc, parts.materialId, parts.sectionId);
      if (cardArrived(cards, state)) continue;
      const n = cards.length + 1;
      const placement = teachPlacementForLessonTarget(doc, parts.sectionId, n);
      out.push({
        key: entry.key,
        materialId: parts.materialId,
        sectionId: parts.sectionId,
        sectionTitle: lesson.topic,
        x: placement.x,
        y: placement.y,
        width: TEACH_CARD_WIDTH,
        n,
        phaseText: state.error !== null ? null : `${lesson.lesson} · ${canvasStrings.teachWriting(n)}`,
        error: state.error,
      });
      continue;
    }
    const materialNode = materialNodeById(doc, parts.materialId);
    if (materialNode === undefined) continue;
    const material = materialOf(materialNode);
    if (material === null) continue;
    const section = material.sections.find((item) => item.id === parts.sectionId);
    if (section === undefined) continue;
    const cards = sectionCards(doc, parts.materialId, parts.sectionId);
    if (cardArrived(cards, state)) continue;
    const n = cards.length + 1;
    const placement = teachPlacementForSection(doc, materialNode, parts.sectionId, n);
    const range = sectionRange(section, material.format, material.pageOffset);
    const kind = materialKindOf(material);
    out.push({
      key: entry.key,
      materialId: parts.materialId,
      sectionId: parts.sectionId,
      sectionTitle: section.title,
      x: placement.x,
      y: placement.y,
      width: TEACH_CARD_WIDTH,
      n,
      phaseText:
        state.error !== null
          ? null
          : state.phase === "writing"
            ? canvasStrings.teachWriting(n)
            : canvasStrings.teachReading(range, kind),
      error: state.error,
    });
  }
  return out;
}
