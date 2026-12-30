import {
  answerXuegenFrom,
  parseCardTries,
  type CanvasAnswer,
  type CardTry,
} from "./canvas-ask.js";
import { flowAnswersFrom, sourceNodeOf } from "./canvas-answer-chain.js";
import { canvasNodeReviewFrom } from "./canvas-review.js";
import type {
  CanvasDoc,
  CanvasDocNode,
  CanvasLessonEntry,
  CanvasLessonSection,
} from "./canvas-doc.js";
import {
  isLessonTarget,
  teachStateFrom,
  type TeachCard,
  type TeachSectionState,
} from "./canvas-teach.js";
import { cardFromArgs } from "./lesson-card.js";
import { materialPagesInfo, type MaterialFormat } from "./material.js";
import type { LessonReview } from "./lesson-calls.js";

export interface LessonCardSource {
  material: string;
  section: string;
  title: string;
}

export interface LessonCardData {
  card: TeachCard;
  source: LessonCardSource;
  summary: string;
  at: string;
  review?: LessonReview | undefined;
}

export interface SectionProgress {
  status: "none" | "teaching" | "done";
  lastCardId: string | null;
  done: boolean;
  total: number;
}

export interface LessonCard {
  node: CanvasDocNode;
  data: LessonCardData;
  index: number;
}

export interface LessonAskContent {
  nodeId: string;
  answer: CanvasAnswer;
  at: string;
  parentId: string | null;
}

export interface LessonCardContent {
  nodeId: string;
  data: LessonCardData;
  tries: CardTry[];
  asks: LessonAskContent[];
  materialFormat?: MaterialFormat;
  pageOffset?: number;
}

export interface LessonSectionProgress {
  label: string;
  done: boolean;
  cards: number;
  planned: number;
}

export interface LessonContent {
  cards: LessonCardContent[];
  nodeIds: string[];
  answered: boolean;
  left: string[];
  missing: string[];
  sections?: LessonSectionProgress[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringField(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === "string" ? value : "";
}

export function lessonCardOf(node: CanvasDocNode): LessonCardData | null {
  if (node.xuegen.kind !== "card") return null;
  const raw = node.xuegen as Record<string, unknown>;
  const view = cardFromArgs(raw.card);
  if (view === null) return null;
  const card: TeachCard = {
    n: view.n,
    ...(view.total !== undefined ? { total: view.total } : {}),
    title: view.title,
    covers: view.covers,
    paragraphs: view.paragraphs,
    ...(view.check !== undefined ? { check: view.check } : {}),
    terms: view.terms,
    ...(view.pages !== undefined ? { pages: view.pages } : {}),
  };
  const sourceRaw = isRecord(raw.source) ? raw.source : {};
  const review = canvasNodeReviewFrom(raw.review);
  return {
    card,
    source: {
      material: stringField(sourceRaw, "material"),
      section: stringField(sourceRaw, "section"),
      title: stringField(sourceRaw, "title") || card.title,
    },
    summary: stringField(raw, "summary"),
    at: stringField(raw, "at"),
    ...(review === null ? {} : { review }),
  };
}

export function sectionCards(doc: CanvasDoc, materialId: string, sectionId: string): CanvasDocNode[] {
  const found: Array<{ node: CanvasDocNode; n: number; index: number }> = [];
  doc.nodes.forEach((node, index) => {
    const data = lessonCardOf(node);
    if (data === null) return;
    if (data.source.material !== materialId || data.source.section !== sectionId) return;
    found.push({ node, n: data.card.n, index });
  });
  found.sort((left, right) => left.n - right.n || left.index - right.index);
  return found.map((entry) => entry.node);
}

export function maxCardTotal(cards: readonly CanvasDocNode[]): number {
  let total = 0;
  for (const node of cards) {
    const data = lessonCardOf(node);
    const value = data?.card.total ?? data?.card.n ?? 0;
    if (value > total) total = value;
  }
  return total;
}

export function sectionProgress(
  doc: CanvasDoc,
  materialNode: CanvasDocNode,
  sectionId: string,
): SectionProgress {
  const state = teachStateFrom(materialNode.xuegen.teach)[sectionId];
  const cards = sectionCards(doc, materialNode.id, sectionId);
  const planLength = state?.plan.length ?? 0;
  const total = Math.max(planLength, maxCardTotal(cards), cards.length);
  const done = planLength > 0 ? cards.length >= planLength : state?.status === "done" && cards.length > 0;
  const last = cards[cards.length - 1];
  return {
    status: cards.length === 0 ? "none" : done ? "done" : "teaching",
    lastCardId: last?.id ?? null,
    done,
    total,
  };
}

function isMaterialNode(node: CanvasDocNode): boolean {
  return (
    node.xuegen.kind === "material" &&
    typeof node.xuegen.file === "string" &&
    node.xuegen.file !== ""
  );
}

export function lessonSectionDone(doc: CanvasDoc, section: CanvasLessonSection): boolean {
  const node = doc.nodes.find((item) => item.id === section.material && isMaterialNode(item));
  if (node === undefined) return false;
  return sectionProgress(doc, node, section.section).done;
}

export function noBookLessonDone(state: TeachSectionState | undefined, cards: number): boolean {
  const planLength = state?.plan.length ?? 0;
  return planLength > 0 ? cards >= planLength : state?.status === "done" && cards > 0;
}

export function lessonCardMatchesKey(node: CanvasDocNode, key: string): boolean {
  const data = lessonCardOf(node);
  if (data === null) return false;
  return node.xuegen.lesson === key || isLessonTarget(data.source.material, data.source.section, key);
}

export function lessonCardCount(doc: CanvasDoc, key: string): number {
  let count = 0;
  for (const node of doc.nodes) {
    if (lessonCardMatchesKey(node, key)) count += 1;
  }
  return count;
}

export function lessonCardsOf(doc: CanvasDoc, key: string): LessonCard[] {
  const all: LessonCard[] = [];
  doc.nodes.forEach((node, index) => {
    if (node.xuegen.lesson !== key) return;
    const data = lessonCardOf(node);
    if (data !== null) all.push({ node, data, index });
  });
  const entry = doc.xuegen.lessons?.[key];
  const sections = entry?.sections ?? [];
  if (sections.length === 0) {
    return all.sort((left, right) => left.data.card.n - right.data.card.n || left.index - right.index);
  }
  const ordered: LessonCard[] = [];
  const used = new Set<string>();
  for (const section of sections) {
    const cards = sectionCards(doc, section.material, section.section)
      .map((node) => all.find((item) => item.node.id === node.id))
      .filter((item): item is LessonCard => item !== undefined && !used.has(item.node.id));
    for (const item of cards) {
      used.add(item.node.id);
      ordered.push(item);
    }
  }
  const rest = all
    .filter((item) => !used.has(item.node.id))
    .sort((left, right) => left.data.card.n - right.data.card.n || left.index - right.index);
  return [...ordered, ...rest];
}

function askContentOf(node: CanvasDocNode): LessonAskContent | null {
  const parsed = answerXuegenFrom(node.xuegen);
  if (parsed === null) return null;
  return {
    nodeId: node.id,
    answer: parsed.answer,
    at: parsed.at,
    parentId: sourceNodeOf(node),
  };
}

function asksOf(doc: CanvasDoc, cardId: string): LessonAskContent[] {
  const out: LessonAskContent[] = [];
  for (const node of flowAnswersFrom(doc.nodes, doc.edges, cardId)) {
    const ask = askContentOf(node);
    if (ask !== null) out.push(ask);
  }
  return out;
}

function bookSectionProgress(doc: CanvasDoc, section: CanvasLessonSection): LessonSectionProgress {
  const node = doc.nodes.find((item) => item.id === section.material && isMaterialNode(item));
  if (node === undefined) return { label: section.label, done: false, cards: 0, planned: 0 };
  const progress = sectionProgress(doc, node, section.section);
  const cards = sectionCards(doc, node.id, section.section).length;
  return { label: section.label, done: progress.done, cards, planned: progress.total };
}

function noBookSectionProgress(
  doc: CanvasDoc,
  key: string,
  entry: CanvasLessonEntry,
): LessonSectionProgress {
  const nodes = doc.nodes.filter((node) => lessonCardMatchesKey(node, key));
  const cards = nodes.length;
  const plan = entry.teach?.plan.length ?? 0;
  const planned = Math.max(plan, maxCardTotal(nodes), cards);
  return {
    label: entry.topic.trim() !== "" ? entry.topic : entry.lesson,
    done: noBookLessonDone(entry.teach, cards),
    cards,
    planned,
  };
}

function sectionProgressOf(
  doc: CanvasDoc,
  key: string,
  entry: CanvasLessonEntry,
): LessonSectionProgress[] {
  if (entry.sections.length > 0) return entry.sections.map((section) => bookSectionProgress(doc, section));
  return [noBookSectionProgress(doc, key, entry)];
}

function leftOf(
  key: string,
  entry: CanvasLessonEntry,
  sections: readonly LessonSectionProgress[],
): string[] {
  if (entry.sections.length > 0) {
    return sections.filter((section) => !section.done).map((section) => section.label);
  }
  if (sections[0]?.done === true) return [];
  return [entry.topic.trim() !== "" ? entry.topic : key];
}

function emptyContent(): LessonContent {
  return { cards: [], nodeIds: [], answered: false, left: [], missing: [] };
}

export function lessonContentOf(
  doc: CanvasDoc,
  key: string | null | undefined,
): LessonContent {
  if (key === null || key === undefined || key === "") return emptyContent();
  const entry = doc.xuegen.lessons?.[key];
  if (entry === undefined) return emptyContent();
  const cards: LessonCardContent[] = lessonCardsOf(doc, key).map((item) => {
    const pages = materialPagesInfo(doc, item.data.source.material);
    return {
      nodeId: item.node.id,
      data: item.data,
      tries: parseCardTries(item.node.xuegen.tries),
      asks: asksOf(doc, item.node.id),
      ...(pages.format === undefined ? {} : { materialFormat: pages.format }),
      ...(pages.pageOffset === undefined ? {} : { pageOffset: pages.pageOffset }),
    };
  });
  const nodeIds: string[] = [];
  for (const card of cards) {
    nodeIds.push(card.nodeId);
    for (const ask of card.asks) nodeIds.push(ask.nodeId);
  }
  const sections = sectionProgressOf(doc, key, entry);
  return {
    cards,
    nodeIds,
    answered: cards.some((card) => card.tries.length > 0),
    left: leftOf(key, entry, sections),
    missing: [...entry.missing],
    sections,
  };
}
