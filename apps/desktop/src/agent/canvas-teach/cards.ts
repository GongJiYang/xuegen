import type { CanvasDoc, CanvasDocEdge, CanvasDocNode } from "../../shared/canvas-doc.js";
import { isLessonKey } from "../../shared/canvas-doc-types.js";
import type { PlacementRect } from "../../shared/canvas-placement.js";
import type {
  TeachCard,
  TeachSectionState,
  TeachState,
} from "../../shared/canvas-teach.js";
import { buildTeachCardNode, isLessonTarget, LESSON_TARGET } from "../../shared/canvas-teach.js";
import { placeTeachCard, firstLessonCardPoint, type TeachCardRect } from "../../shared/canvas-teach-placement.js";
import { pagesLabel } from "../../shared/book-pages.js";
import type { MaterialSection, MaterialXuegen } from "../../shared/material.js";
import { answerRectsFor, isRecord, rectOf, uniqueId } from "../canvas/nodes.js";
import type { CanvasTeachDeps } from "./deps.js";
import { cardPageRange } from "../canvas/read-section.js";
import { linkedCardsFor, linkedNotesFor, type LinkedCardText } from "../canvas/linked.js";
import { progressPatch, targetTone, type TeachTarget } from "./target.js";
import type { PriorCardSummary } from "./prompt.js";

function sectionCardRects(doc: CanvasDoc, state: TeachSectionState): TeachCardRect[] {
  const out: TeachCardRect[] = [];
  for (const id of state.cards) {
    const node = doc.nodes.find((item) => item.id === id && item.xuegen.kind === "card");
    if (node === undefined) continue;
    out.push({ ...rectOf(node), moved: node.xuegen.moved === true });
  }
  return out;
}

function materialCardRects(doc: CanvasDoc, materialId: string, teach: TeachState): PlacementRect[] {
  const ids = new Set<string>();
  for (const state of Object.values(teach)) {
    for (const id of state.cards) ids.add(id);
  }
  for (const node of doc.nodes) {
    if (node.xuegen.kind !== "card") continue;
    const source = node.xuegen.source;
    if (isRecord(source) && source.material === materialId) ids.add(node.id);
  }
  return doc.nodes.filter((node) => ids.has(node.id)).map(rectOf);
}

function cardInfoOf(node: CanvasDocNode | undefined): { title: string; summary: string } | null {
  if (node === undefined) return null;
  if (node.xuegen.kind === "concept") {
    if (typeof node.xuegen.title !== "string") return null;
    const summary = typeof node.xuegen.summary === "string" ? node.xuegen.summary : "";
    return { title: node.xuegen.title, summary };
  }
  if (node.xuegen.kind !== "card") return null;
  const card = node.xuegen.card;
  if (!isRecord(card) || typeof card.title !== "string") return null;
  const summary = typeof node.xuegen.summary === "string" ? node.xuegen.summary : "";
  return { title: card.title, summary };
}

export function priorCardsFrom(doc: CanvasDoc, state: TeachSectionState): PriorCardSummary[] {
  const out: PriorCardSummary[] = [];
  for (const id of state.cards) {
    const info = cardInfoOf(doc.nodes.find((node) => node.id === id));
    if (info !== null) out.push(info);
  }
  return out;
}

export function otherCardsFrom(doc: CanvasDoc, state: TeachSectionState): PriorCardSummary[] {
  const own = new Set(state.cards);
  return doc.nodes
    .filter((node) => (node.xuegen.kind === "card" || node.xuegen.kind === "concept") && !own.has(node.id))
    .map((node) => {
      const info = cardInfoOf(node);
      const at = typeof node.xuegen.at === "string" ? node.xuegen.at : "";
      return info === null ? null : { ...info, at };
    })
    .filter((item): item is PriorCardSummary & { at: string } => item !== null)
    .sort((a, b) => (a.at === b.at ? 0 : a.at < b.at ? 1 : -1))
    .slice(0, 12)
    .map((item) => ({ title: item.title, summary: item.summary }));
}

export function linkedCardsFrom(doc: CanvasDoc, state: TeachSectionState): LinkedCardText[] {
  const previousId = state.cards[state.cards.length - 1];
  const linkedCards = previousId === undefined ? [] : linkedCardsFor(doc, previousId, { limit: 3 });
  return [...linkedCards, ...linkedNotesFor(doc, state.cards, 3)];
}

export function cardRange(
  material: MaterialXuegen,
  section: MaterialSection,
  item: { from?: number; to?: number },
): { from?: number; to?: number } | undefined {
  return cardPageRange(material, section, item);
}

function lessonOnCard(
  doc: CanvasDoc,
  materialNode: CanvasDocNode,
  section: MaterialSection,
  lesson: string | undefined,
): string | undefined {
  if (lesson === undefined || !isLessonKey(lesson)) return undefined;
  const entry = doc.xuegen.lessons?.[lesson];
  if (entry === undefined) return undefined;
  const inside = entry.sections.some(
    (item) => item.material === materialNode.id && item.section === section.id,
  );
  return inside ? lesson : undefined;
}

export interface ReleaseInput {
  canvasId: string;
  target: TeachTarget;
  state: TeachSectionState;
  card: TeachCard;
  summary: string;
  lesson?: string | undefined;
  deps: CanvasTeachDeps;
}

function lessonCardRects(doc: CanvasDoc, key: string, state: TeachSectionState): PlacementRect[] {
  const ids = new Set<string>(state.cards);
  for (const node of doc.nodes) {
    if (node.xuegen.kind !== "card") continue;
    const source = node.xuegen.source;
    if (!isRecord(source)) continue;
    if (typeof source.material !== "string" || typeof source.section !== "string") continue;
    if (isLessonTarget(source.material, source.section, key)) ids.add(node.id);
  }
  return doc.nodes.filter((node) => ids.has(node.id)).map(rectOf);
}

function previousCardOf(doc: CanvasDoc, state: TeachSectionState): CanvasDocNode | undefined {
  const previousId = state.cards[state.cards.length - 1];
  return previousId === undefined
    ? undefined
    : doc.nodes.find((node) => node.id === previousId && node.xuegen.kind === "card");
}

function placeForRelease(input: ReleaseInput, previousNode: CanvasDocNode | undefined): { x: number; y: number; height: number } {
  const { target, state } = input;
  const doc = target.doc;
  const sectionCards = sectionCardRects(doc, state);
  const obstacles = doc.nodes.map(rectOf);
  if (target.kind === "lesson") {
    return placeTeachCard({
      start: firstLessonCardPoint(obstacles),
      previous: previousNode === undefined ? null : rectOf(previousNode),
      sectionHasCards: state.cards.length > 0,
      materialCards: lessonCardRects(doc, target.lessonKey, state),
      obstacles,
      sectionCards,
      answerCards: answerRectsFor(doc, LESSON_TARGET, target.lessonKey),
      materialAnswerCards: answerRectsFor(doc, LESSON_TARGET, target.lessonKey),
      card: input.card,
    });
  }
  return placeTeachCard({
    material: {
      x: target.materialNode.x,
      y: target.materialNode.y,
      width: target.materialNode.width,
      height: target.materialNode.height,
    },
    previous: previousNode === undefined ? null : rectOf(previousNode),
    sectionHasCards: state.cards.length > 0,
    materialCards: materialCardRects(doc, target.materialNode.id, target.teach),
    obstacles,
    sectionCards,
    answerCards: answerRectsFor(doc, target.materialNode.id, target.section.id),
    materialAnswerCards: answerRectsFor(doc, target.materialNode.id),
    card: input.card,
  });
}

function sourceAndLesson(
  input: ReleaseInput,
  target: TeachTarget,
): { source: { material: string; section: string; title: string }; lesson: string | undefined } {
  if (target.kind === "lesson") {
    return {
      source: { material: LESSON_TARGET, section: target.lessonKey, title: target.topic },
      lesson: target.lessonKey,
    };
  }
  return {
    source: {
      material: target.materialNode.id,
      section: target.section.id,
      title: target.section.title,
    },
    lesson: lessonOnCard(target.doc, target.materialNode, target.section, input.lesson),
  };
}

function edgeFor(
  doc: CanvasDoc,
  target: TeachTarget,
  previousNode: CanvasDocNode | undefined,
  nodeId: string,
  deps: CanvasTeachDeps,
): CanvasDocEdge | null {
  const fromNode = previousNode?.id ?? (target.kind === "material" ? target.materialNode.id : null);
  if (fromNode === null) return null;
  return {
    id: uniqueId(deps, doc, "e"),
    fromNode,
    toNode: nodeId,
    xuegen: { by: "flow" },
  };
}

export function releaseCard(input: ReleaseInput): { nodeId: string; done: boolean } {
  const { target, state, deps } = input;
  const previousNode = previousCardOf(target.doc, state);
  const placement = placeForRelease(input, previousNode);
  const nodeId = uniqueId(deps, target.doc, "c");
  const at = deps.now();
  const { source, lesson } = sourceAndLesson(input, target);
  const pages =
    target.kind === "material" && input.card.pages !== undefined
      ? pagesLabel({
          format: target.material.format,
          pageOffset: target.material.pageOffset,
          range: input.card.pages,
        })
      : undefined;
  const node = buildTeachCardNode({
    id: nodeId,
    x: placement.x,
    y: placement.y,
    height: placement.height,
    card: input.card,
    summary: input.summary,
    source,
    at,
    lesson,
    ...(pages === undefined ? {} : { pagesLabel: pages }),
  });
  const edge = edgeFor(target.doc, target, previousNode, nodeId, deps);
  const cards = [...state.cards, nodeId];
  const done = cards.length >= state.plan.length;
  const nextState: TeachSectionState = {
    status: done ? "done" : "teaching",
    plan: state.plan,
    cards,
    tone: state.tone ?? targetTone(target),
  };
  deps.patchDoc(
    input.canvasId,
    {
      addNodes: [node],
      ...(edge === null ? {} : { addEdges: [edge] }),
      ...progressPatch(target, nextState),
    },
    at,
  );
  return { nodeId, done };
}
