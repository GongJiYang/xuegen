import type { CanvasDoc, CanvasDocNode, CanvasLessonSection } from "@shared/canvas-doc.js";
import { isLessonTarget, LESSON_TARGET } from "@shared/canvas-teach.js";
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
  const data = lessonCardOf(node);
  if (data === null) return false;
  return node.xuegen.lesson === key || isLessonTarget(data.source.material, data.source.section, key);
}

function fallbackTargetLast(doc: CanvasDoc, key: string, cards: readonly string[] | undefined): string | null {
  for (let index = (cards?.length ?? 0) - 1; index >= 0; index -= 1) {
    const id = cards?.[index];
    if (id !== undefined && doc.nodes.some((node) => node.id === id)) return id;
  }
  const found = doc.nodes.filter((node) => {
    const data = lessonCardOf(node);
    return data !== null && isLessonTarget(data.source.material, data.source.section, key);
  });
  return found[found.length - 1]?.id ?? null;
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
  const entry = doc.xuegen.lessons?.[key];
  const sections = entry?.sections ?? [];
  let cards = 0;
  for (const node of doc.nodes) {
    if (isLessonCard(node, key)) cards += 1;
  }
  const lessonLast = lastLessonCard(doc, key);
  if (entry !== undefined && sections.length === 0) {
    const state = entry.teach;
    const planLength = state?.plan.length ?? 0;
    const finished = planLength > 0 ? cards >= planLength : state?.status === "done" && cards > 0;
    return {
      cards,
      next: finished ? null : { material: LESSON_TARGET, section: key, label: entry.topic },
      last: lessonLast ?? fallbackTargetLast(doc, key, state?.cards),
      finished,
    };
  }
  let next: CanvasLessonSection | null = null;
  let finished = sections.length > 0;
  for (const section of sections) {
    if (sectionDone(doc, section)) continue;
    finished = false;
    if (next === null) next = section;
  }
  return {
    cards,
    next,
    last: lessonLast ?? fallbackLast(doc, sections),
    finished,
  };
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
    const raw = meta.lessonKey;
    let lessonLast = false;
    let lessonDone = false;
    let lessonMissing: readonly string[] = [];
    let lessonNextTarget: LessonCardMeta["lessonNextTarget"] = null;
    if (
      learningKey !== null &&
      raw === learningKey &&
      progress !== null &&
      progress.last === node.id
    ) {
      lessonLast = true;
      lessonDone = progress.finished;
      if (progress.finished) {
        lessonMissing = doc.xuegen.lessons?.[learningKey]?.missing ?? [];
      }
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
    out.set(node.id, {
      ...meta,
      lessonLast,
      lessonDone,
      lessonMissing,
      lessonNextTarget,
    });
  }
  return out;
}
