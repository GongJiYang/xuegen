import type { CanvasDoc, CanvasDocNode } from "../../shared/canvas-doc.js";
import { isLessonKey } from "../../shared/canvas-doc-types.js";
import type { TeachCard } from "../../shared/canvas-teach.js";
import type { TeachPageRange } from "../canvas/read-section.js";
import type { MaterialSection, MaterialXuegen } from "../../shared/material.js";
import type { LessonCardView } from "../../shared/lesson-card.js";
import type { LessonReview } from "../../shared/lesson-calls.js";
import { canvasNodeReviewFrom } from "../../shared/canvas-review.js";
import { cardFromArgs } from "../../shared/lesson-card.js";
import { teachStateFrom } from "../../shared/canvas-teach.js";
import { materialOf } from "../canvas/nodes.js";
import { cardRange } from "../canvas-teach/cards.js";

export interface ReviewCardTarget {
  node: CanvasDocNode;
  cardView: LessonCardView;
  card: TeachCard;
  materialNode: CanvasDocNode;
  material: MaterialXuegen;
  section: MaterialSection;
  range: TeachPageRange | undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function teachCardOf(view: LessonCardView): TeachCard {
  return {
    n: view.n,
    ...(view.total !== undefined ? { total: view.total } : {}),
    title: view.title,
    covers: view.covers,
    paragraphs: view.paragraphs,
    ...(view.check !== undefined ? { check: view.check } : {}),
    terms: view.terms,
    ...(view.pages !== undefined ? { pages: view.pages } : {}),
  };
}

function rangeOf(
  material: MaterialXuegen,
  materialNode: CanvasDocNode,
  section: MaterialSection,
  card: TeachCard,
): TeachPageRange | undefined {
  if (card.pages !== undefined) return cardRange(material, section, card.pages);
  const state = teachStateFrom(materialNode.xuegen.teach)[section.id];
  const planItem = state?.plan[card.n - 1];
  if (planItem === undefined) return undefined;
  if (planItem.from === undefined && planItem.to === undefined) return undefined;
  return cardRange(material, section, planItem);
}

export function reviewCardTarget(doc: CanvasDoc, nodeId: string): ReviewCardTarget | null {
  const node = doc.nodes.find((item) => item.id === nodeId);
  if (node === undefined || node.xuegen.kind !== "card") return null;
  if (typeof node.xuegen.lesson !== "string" || !isLessonKey(node.xuegen.lesson)) return null;
  const view = cardFromArgs(node.xuegen.card);
  if (view === null) return null;
  const source = node.xuegen.source;
  if (!isRecord(source)) return null;
  if (typeof source.material !== "string" || typeof source.section !== "string") return null;
  const materialNode = doc.nodes.find((item) => item.id === source.material);
  if (materialNode === undefined || materialNode.xuegen.kind !== "material") return null;
  const material = materialOf(materialNode);
  if (material === null) return null;
  const section = material.sections.find((item) => item.id === source.section);
  if (section === undefined) return null;
  const card = teachCardOf(view);
  const cardView: LessonCardView = {
    ...view,
    section: section.title,
  };
  return {
    node,
    cardView,
    card,
    materialNode,
    material,
    section,
    range: rangeOf(material, materialNode, section, card),
  };
}

export function validReviewOf(node: CanvasDocNode): LessonReview | null {
  return canvasNodeReviewFrom(node.xuegen.review);
}

export function contentSnapshot(node: CanvasDocNode): string {
  return JSON.stringify([node.xuegen.card ?? null, node.text ?? "", node.xuegen.summary ?? ""]);
}
