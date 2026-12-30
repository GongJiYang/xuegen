import type { CanvasDoc, CanvasDocNode } from "@shared/canvas-doc.js";
import {
  lessonCardOf,
  maxCardTotal,
  sectionCards,
  sectionProgress,
  type SectionProgress,
} from "@shared/canvas-lesson-content.js";
import {
  isLessonTarget,
  teachStateFrom,
  type TeachCard,
  type TeachPlanItem,
  type TeachSectionState,
} from "@shared/canvas-teach.js";
import type { MaterialFormat, MaterialSection, MaterialXuegen } from "@shared/material.js";
import { pagesLabel } from "@shared/book-pages.js";
import { sectionToneMap, type SectionTone } from "@shared/canvas-tone.js";
import { materialKindOf, materialOf, sectionRange, type MaterialKind } from "./material-view.js";

export { lessonCardOf, sectionCards, sectionProgress };
export type { LessonCardData, LessonCardSource, SectionProgress } from "@shared/canvas-lesson-content.js";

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
  lessonMissing: readonly string[];
  lessonNoBook: boolean;
  lessonNextTarget: { material: string; section: string } | null;
}

export function fallbackLessonMeta(node: CanvasDocNode, data: NonNullable<ReturnType<typeof lessonCardOf>>): LessonCardMeta {
  return {
    isNewest: true,
    sectionDone: false,
    sectionTitle: data.source.title,
    total: data.card.total ?? data.card.n,
    materialFile: null,
    materialId: data.source.material,
    sectionId: data.source.section,
    pagesLabel: null,
    materialKind: null,
    tone: 1,
    lessonKey: typeof node.xuegen.lesson === "string" ? node.xuegen.lesson : null,
    lessonId: null,
    lessonLabel: null,
    lessonLast: false,
    lessonDone: false,
    lessonMissing: [],
    lessonNoBook: isLessonTarget(data.source.material, data.source.section, data.source.section),
    lessonNextTarget: null,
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
    const noBook = isLessonTarget(materialId, sectionId, sectionId);
    const entry = noBook ? doc.xuegen.lessons?.[sectionId] : undefined;
    const materialNode = noBook ? undefined : materialById.get(materialId);
    const material = materialNode === undefined ? null : materialOf(materialNode);
    if (materialNode !== undefined && material !== null && !toneByMaterial.has(materialId)) {
      toneByMaterial.set(
        materialId,
        sectionToneMap(material.sections, materialNode.xuegen.teach, activeByMaterial.get(materialId) ?? []),
      );
    }
    const ordered = sectionCards(doc, materialId, sectionId);
    const state = noBook
      ? entry?.teach
      : materialNode === undefined
        ? undefined
        : teachStateFrom(materialNode.xuegen.teach)[sectionId];
    const tone = noBook
      ? (state?.tone ?? 1)
      : (toneByMaterial.get(materialId)?.get(sectionId) ?? 1);
    const section = material?.sections.find((item) => item.id === sectionId);
    const planLength = state?.plan.length ?? 0;
    const progress = noBook
      ? {
          status: "teaching" as const,
          lastCardId: ordered[ordered.length - 1]?.id ?? null,
          done: planLength > 0 ? ordered.length >= planLength : state?.status === "done" && ordered.length > 0,
          total: Math.max(planLength, maxCardTotal(ordered), ordered.length),
        }
      : materialNode === undefined
        ? { status: "teaching" as const, lastCardId: ordered[ordered.length - 1]?.id ?? null, done: false, total: list.length }
        : sectionProgress(doc, materialNode, sectionId);
    const slash = sectionId.indexOf("/");
    const keyLessonId = slash > 0 ? sectionId.slice(slash + 1) : sectionId;
    for (const [index, node] of ordered.entries()) {
      const data = lessonCardOf(node);
      if (data === null) continue;
      const entryByNode =
        typeof node.xuegen.lesson === "string" ? doc.xuegen.lessons?.[node.xuegen.lesson] : undefined;
      const matched = entryByNode?.sections.find(
        (item) => item.material === materialId && item.section === sectionId,
      );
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
            : lessonCardPagesLabel(data.card, section, material.format, material.pageOffset),
        tone,
        lessonKey: typeof node.xuegen.lesson === "string" ? node.xuegen.lesson : noBook ? sectionId : null,
        lessonId: entry?.lesson ?? entryByNode?.lesson ?? (noBook ? keyLessonId : null),
        lessonLabel: noBook ? (entry?.topic ?? data.source.title) : (matched?.label ?? null),
        lessonLast: false,
        lessonDone: false,
        lessonMissing: [],
        lessonNoBook: noBook,
        lessonNextTarget: null,
      });
    }
  }
  return out;
}

export function lessonCardPagesLabel(
  card: TeachCard,
  section: MaterialSection,
  format: MaterialFormat,
  pageOffset?: number,
): string | null {
  if (card.pages !== undefined) {
    if (format === "pdf") {
      return pagesLabel({ format, pageOffset, range: card.pages });
    }
    return card.pages.from === card.pages.to
      ? `p.${card.pages.from}`
      : `p.${card.pages.from}–${card.pages.to}`;
  }
  return sectionRange(section, format, pageOffset);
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
