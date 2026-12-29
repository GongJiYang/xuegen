import type { CanvasDoc, CanvasDocNode, CanvasLessonSection } from "@shared/canvas-doc.js";
import {
  lessonCardOf,
  sectionCards,
  sectionProgress,
  type LessonCardMeta,
} from "./teach-view.js";
import { materialOf } from "./material-view.js";

export interface LessonProgress {
  cards: number;
  next: CanvasLessonSection | null;
  last: string | null;
  finished: boolean;
}

function isLessonCard(node: CanvasDocNode, key: string): boolean {
  return node.xuegen.lesson === key && lessonCardOf(node) !== null;
}

function sectionDone(doc: CanvasDoc, section: CanvasLessonSection): boolean {
  const node = doc.nodes.find((item) => item.id === section.material && materialOf(item) !== null);
  if (node === undefined) return false;
  return sectionProgress(doc, node, section.section).done;
}

function lastLessonCard(doc: CanvasDoc, key: string): string | null {
  let best: { id: string; at: string; index: number } | null = null;
  for (let index = 0; index < doc.nodes.length; index += 1) {
    const node = doc.nodes[index]!;
    if (!isLessonCard(node, key)) continue;
    const at = lessonCardOf(node)?.at ?? "";
    if (best === null || at > best.at || (at === best.at && index > best.index)) {
      best = { id: node.id, at, index };
    }
  }
  return best?.id ?? null;
}

function fallbackLast(doc: CanvasDoc, sections: readonly CanvasLessonSection[]): string | null {
  let last: string | null = null;
  for (const section of sections) {
    const cards = sectionCards(doc, section.material, section.section);
    const tail = cards[cards.length - 1];
    if (tail !== undefined) last = tail.id;
  }
  return last;
}

export function lessonProgressOf(doc: CanvasDoc, key: string): LessonProgress {
  const sections = doc.xuegen.lessons?.[key]?.sections ?? [];
  let cards = 0;
  for (const node of doc.nodes) {
    if (isLessonCard(node, key)) cards += 1;
  }
  let next: CanvasLessonSection | null = null;
  let finished = sections.length > 0;
  for (const section of sections) {
    if (sectionDone(doc, section)) continue;
    finished = false;
    if (next === null) next = section;
  }
  const lessonLast = lastLessonCard(doc, key);
  return {
    cards,
    next,
    last: lessonLast ?? fallbackLast(doc, sections),
    finished,
  };
}

function lessonHeaderOf(
  doc: CanvasDoc,
  node: CanvasDocNode,
  meta: LessonCardMeta,
): { lessonId: string | null; lessonLabel: string | null } {
  const raw = node.xuegen.lesson;
  if (typeof raw !== "string") return { lessonId: null, lessonLabel: null };
  const entry = doc.xuegen.lessons?.[raw];
  if (entry === undefined) return { lessonId: null, lessonLabel: null };
  const matched = entry.sections.find(
    (section) => section.material === meta.materialId && section.section === meta.sectionId,
  );
  return { lessonId: entry.lesson, lessonLabel: matched?.label ?? null };
}

export function enrichLessonCards(
  doc: CanvasDoc,
  base: ReadonlyMap<string, LessonCardMeta>,
): Map<string, LessonCardMeta> {
  const learningKey = doc.xuegen.learning ?? null;
  const progress = learningKey === null ? null : lessonProgressOf(doc, learningKey);
  const out = new Map<string, LessonCardMeta>();
  for (const node of doc.nodes) {
    const meta = base.get(node.id);
    if (meta === undefined) continue;
    const raw = typeof node.xuegen.lesson === "string" ? node.xuegen.lesson : null;
    const header = lessonHeaderOf(doc, node, meta);
    let lessonLast = false;
    let lessonDone = false;
    let lessonNextTarget: LessonCardMeta["lessonNextTarget"] = null;
    if (
      learningKey !== null &&
      raw === learningKey &&
      progress !== null &&
      progress.last === node.id
    ) {
      lessonLast = true;
      lessonDone = progress.finished;
      if (
        !progress.finished &&
        progress.next !== null &&
        (progress.next.material !== meta.materialId || progress.next.section !== meta.sectionId)
      ) {
        lessonNextTarget = {
          material: progress.next.material,
          section: progress.next.section,
        };
      }
    }
    const inLearning = learningKey !== null && raw === learningKey;
    out.set(node.id, {
      ...meta,
      lessonKey: raw,
      lessonId: inLearning ? header.lessonId : null,
      lessonLabel: inLearning ? header.lessonLabel : null,
      lessonLast,
      lessonDone,
      lessonNextTarget,
    });
  }
  return out;
}
