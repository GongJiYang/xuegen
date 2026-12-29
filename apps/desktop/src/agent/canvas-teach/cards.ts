import type { CanvasDoc, CanvasDocEdge, CanvasDocNode } from "../../shared/canvas-doc.js";
import { isLessonKey } from "../../shared/canvas-doc-types.js";
import type { PlacementRect } from "../../shared/canvas-placement.js";
import type {
  TeachCard,
  TeachPlanItem,
  TeachSectionState,
  TeachState,
} from "../../shared/canvas-teach.js";
import { buildTeachCardNode } from "../../shared/canvas-teach.js";
import { sectionReleaseTone } from "../../shared/canvas-tone.js";
import { placeTeachCard, type TeachCardRect } from "../../shared/canvas-teach-placement.js";
import type { MaterialSection, MaterialXuegen } from "../../shared/material.js";
import { answerRectsFor, isRecord, rectOf, uniqueId } from "../canvas/nodes.js";
import type { CanvasTeachDeps } from "./deps.js";
import { cardPageRange } from "../canvas/read-section.js";
import { linkedCardsFor, linkedNotesFor, type LinkedCardText } from "../canvas/linked.js";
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
  item: TeachPlanItem,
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
  doc: CanvasDoc;
  materialNode: CanvasDocNode;
  section: MaterialSection;
  teach: TeachState;
  state: TeachSectionState;
  card: TeachCard;
  summary: string;
  lesson?: string | undefined;
  deps: CanvasTeachDeps;
}

export function releaseCard(input: ReleaseInput): { nodeId: string; done: boolean } {
  const { doc, materialNode, section, teach, state, deps } = input;
  const previousId = state.cards[state.cards.length - 1];
  const previousNode =
    previousId === undefined
      ? undefined
      : doc.nodes.find((node) => node.id === previousId && node.xuegen.kind === "card");
  const placement = placeTeachCard({
    material: {
      x: materialNode.x,
      y: materialNode.y,
      width: materialNode.width,
      height: materialNode.height,
    },
    previous: previousNode === undefined ? null : rectOf(previousNode),
    sectionHasCards: state.cards.length > 0,
    materialCards: materialCardRects(doc, materialNode.id, teach),
    obstacles: doc.nodes.map(rectOf),
    sectionCards: sectionCardRects(doc, state),
    answerCards: answerRectsFor(doc, materialNode.id, section.id),
    materialAnswerCards: answerRectsFor(doc, materialNode.id),
    card: input.card,
  });
  const nodeId = uniqueId(deps, doc, "c");
  const at = deps.now();
  const lesson = lessonOnCard(doc, materialNode, section, input.lesson);
  const node = buildTeachCardNode({
    id: nodeId,
    x: placement.x,
    y: placement.y,
    height: placement.height,
    card: input.card,
    summary: input.summary,
    source: { material: materialNode.id, section: section.id, title: section.title },
    at,
    lesson,
  });
  const edge: CanvasDocEdge = {
    id: uniqueId(deps, doc, "e"),
    fromNode: previousNode === undefined ? materialNode.id : previousNode.id,
    toNode: nodeId,
    xuegen: { by: "flow" },
  };
  const cards = [...state.cards, nodeId];
  const done = cards.length >= state.plan.length;
  const nextSection: TeachSectionState = {
    status: done ? "done" : "teaching",
    plan: state.plan,
    cards,
    tone: state.tone ?? sectionReleaseTone(teach, section.id),
  };
  const nextTeach: TeachState = { ...teach, [section.id]: nextSection };
  deps.patchDoc(
    input.canvasId,
    {
      addNodes: [node],
      addEdges: [edge],
      setNodes: [{ id: materialNode.id, xuegen: { teach: nextTeach } }],
    },
    at,
  );
  return { nodeId, done };
}
