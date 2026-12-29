import type { CanvasDoc, CanvasDocNode } from "@shared/canvas-doc.js";
import {
  teachStateFrom,
  type TeachCard,
  type TeachPlanItem,
  type TeachSectionState,
} from "@shared/canvas-teach.js";
import { placeTeachCard } from "@shared/canvas-teach-placement.js";
import { answerRectsFor } from "@shared/canvas-ask.js";
import { cardFromArgs } from "@shared/lesson-card.js";
import type { MaterialFormat, MaterialSection, MaterialXuegen } from "@shared/material.js";
import { sectionToneMap, type SectionTone } from "@shared/canvas-tone.js";
import { materialKindOf, materialOf, sectionRange, type MaterialKind } from "./material-view.js";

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
}

export interface SectionProgress {
  status: "none" | "teaching" | "done";
  lastCardId: string | null;
  done: boolean;
  total: number;
}

export interface LessonCardMeta {
  isNewest: boolean;
  sectionDone: boolean;
  sectionTitle: string;
  total: number;
  materialFile: string | null;
  materialId: string;
  sectionId: string;
  pagesLabel: string | null;
  materialKind: MaterialKind | null;
  tone: SectionTone;
  lessonKey: string | null;
  lessonId: string | null;
  lessonLabel: string | null;
  lessonLast: boolean;
  lessonDone: boolean;
  lessonNextTarget: { material: string; section: string } | null;
}

export interface TeachPlacement {
  x: number;
  y: number;
  height: number;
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
  return {
    card,
    source: {
      material: stringField(sourceRaw, "material"),
      section: stringField(sourceRaw, "section"),
      title: stringField(sourceRaw, "title") || card.title,
    },
    summary: stringField(raw, "summary"),
    at: stringField(raw, "at"),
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

function maxCardTotal(cards: readonly CanvasDocNode[]): number {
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

export function materialSectionProgress(
  doc: CanvasDoc,
  materialNode: CanvasDocNode,
): Record<string, SectionProgress> {
  const material = materialOf(materialNode);
  if (material === null) return {};
  const out: Record<string, SectionProgress> = {};
  for (const section of material.sections) {
    out[section.id] = sectionProgress(doc, materialNode, section.id);
  }
  return out;
}

export function lessonCardMetaMap(doc: CanvasDoc): Map<string, LessonCardMeta> {
  const bySection = new Map<string, CanvasDocNode[]>();
  for (const node of doc.nodes) {
    const data = lessonCardOf(node);
    if (data === null) continue;
    const key = `${data.source.material}\u0000${data.source.section}`;
    const list = bySection.get(key) ?? [];
    list.push(node);
    bySection.set(key, list);
  }
  const materialById = new Map(doc.nodes.map((node) => [node.id, node]));
  const activeByMaterial = new Map<string, string[]>();
  for (const key of bySection.keys()) {
    const [materialId = "", sectionId = ""] = key.split("\u0000");
    const list = activeByMaterial.get(materialId) ?? [];
    list.push(sectionId);
    activeByMaterial.set(materialId, list);
  }
  const toneByMaterial = new Map<string, Map<string, SectionTone>>();
  const out = new Map<string, LessonCardMeta>();
  for (const [key, list] of bySection) {
    const [materialId = "", sectionId = ""] = key.split("\u0000");
    const materialNode = materialById.get(materialId);
    const material = materialNode === undefined ? null : materialOf(materialNode);
    if (materialNode !== undefined && material !== null && !toneByMaterial.has(materialId)) {
      toneByMaterial.set(
        materialId,
        sectionToneMap(material.sections, materialNode.xuegen.teach, activeByMaterial.get(materialId) ?? []),
      );
    }
    const tone = toneByMaterial.get(materialId)?.get(sectionId) ?? 1;
    const section = material?.sections.find((item) => item.id === sectionId);
    const ordered = sectionCards(doc, materialId, sectionId);
    const state = materialNode === undefined ? undefined : teachStateFrom(materialNode.xuegen.teach)[sectionId];
    const progress = materialNode === undefined
      ? { status: "teaching" as const, lastCardId: ordered[ordered.length - 1]?.id ?? null, done: false, total: list.length }
      : sectionProgress(doc, materialNode, sectionId);
    for (const [index, node] of ordered.entries()) {
      const data = lessonCardOf(node);
      if (data === null) continue;
      const entry = typeof node.xuegen.lesson === "string" ? doc.xuegen.lessons?.[node.xuegen.lesson] : undefined;
      const matched = entry?.sections.find((item) => item.material === materialId && item.section === sectionId);
      out.set(node.id, {
        isNewest: index === ordered.length - 1,
        sectionDone: progress.done,
        sectionTitle: data.source.title || data.card.title,
        total: data.card.total ?? progress.total ?? state?.plan.length ?? ordered.length,
        materialFile: material?.file ?? null,
        materialId,
        sectionId,
        materialKind: material === null ? null : materialKindOf(material),
        pagesLabel:
          material === null || section === undefined
            ? null
            : lessonCardPagesLabel(data.card, section, material.format),
        tone,
        lessonKey: typeof node.xuegen.lesson === "string" ? node.xuegen.lesson : null,
        lessonId: entry?.lesson ?? null,
        lessonLabel: matched?.label ?? null,
        lessonLast: false,
        lessonDone: false,
        lessonNextTarget: null,
      });
    }
  }
  return out;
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

export function lessonCardPagesLabel(
  card: TeachCard,
  section: MaterialSection,
  format: MaterialFormat,
): string | null {
  if (card.pages !== undefined) {
    return card.pages.from === card.pages.to
      ? `p.${card.pages.from}`
      : `p.${card.pages.from}–${card.pages.to}`;
  }
  return sectionRange(section, format);
}

export function materialSectionOf(
  material: MaterialXuegen,
  sectionId: string,
): MaterialSection | undefined {
  return material.sections.find((section) => section.id === sectionId);
}

export function cardPlanItemOf(state: TeachSectionState | undefined, n: number): TeachPlanItem | undefined {
  return state?.plan[n - 1];
}

export function findLessonCardNode(doc: CanvasDoc, id: string): CanvasDocNode | undefined {
  return doc.nodes.find((node) => node.id === id);
}
