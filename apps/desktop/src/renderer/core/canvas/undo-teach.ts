import type {
  CanvasDoc,
  CanvasDocEdge,
  CanvasDocNode,
  CanvasLessonEntry,
  CanvasPatch,
} from "@shared/canvas-doc.js";
import { cloneValue, sameValue } from "@shared/canvas-doc-types.js";
import { lessonCardOf } from "@shared/canvas-lesson-content.js";
import {
  isLessonTarget,
  teachStateFrom,
  type TeachSectionState,
  type TeachState,
} from "@shared/canvas-teach.js";

export interface StoredTeachLesson {
  kind: "lesson";
  key: string;
  entry: CanvasLessonEntry;
  previousTeach: TeachSectionState | undefined;
  changed: boolean;
}

export interface StoredTeachMaterial {
  kind: "material";
  materialId: string;
  section: string;
  previousTeach: TeachState;
  state: TeachSectionState | undefined;
  changed: boolean;
}

export type StoredTeach = StoredTeachLesson | StoredTeachMaterial;

export interface StoredNode {
  node: CanvasDocNode;
  edges: CanvasDocEdge[];
  teach: StoredTeach | null;
}

export function mergeTeachCard(
  current: TeachSectionState,
  previous: TeachSectionState | undefined,
  id: string,
): TeachSectionState {
  const cards = [...current.cards];
  if (!cards.includes(id)) {
    const position = previous?.cards.indexOf(id) ?? -1;
    const at = position < 0 ? cards.length : Math.min(position, cards.length);
    cards.splice(at, 0, id);
  }
  return {
    ...current,
    cards,
    status: cards.length > 0 && cards.length >= current.plan.length ? "done" : "teaching",
  };
}

function withoutCard(previous: TeachSectionState, id: string): TeachSectionState {
  const rest: TeachSectionState = { ...previous };
  delete rest.ready;
  const cards = previous.cards.filter((cardId) => cardId !== id);
  return {
    ...rest,
    status: cards.length > 0 && cards.length >= previous.plan.length ? "done" : "teaching",
    cards,
  };
}

export function captureStoredTeach(doc: CanvasDoc, id: string): StoredTeach | null {
  const node = doc.nodes.find((item) => item.id === id);
  if (node === undefined) return null;
  const lesson = lessonCardOf(node);
  if (lesson !== null && isLessonTarget(lesson.source.material, lesson.source.section, lesson.source.section)) {
    const key = lesson.source.section;
    const entry = doc.xuegen.lessons?.[key];
    if (entry !== undefined) {
      const previousTeach = entry.teach;
      const changed =
        previousTeach !== undefined &&
        JSON.stringify(previousTeach) !== JSON.stringify(withoutCard(previousTeach, id));
      return {
        kind: "lesson",
        key,
        entry: cloneValue(entry),
        previousTeach: previousTeach === undefined ? undefined : cloneValue(previousTeach),
        changed,
      };
    }
  }
  const material =
    lesson === null ? undefined : doc.nodes.find((item) => item.id === lesson.source.material);
  if (lesson !== null && material !== undefined) {
    const previousTeach = teachStateFrom(material.xuegen.teach);
    const state = previousTeach[lesson.source.section];
    const nextTeach: TeachState = { ...previousTeach };
    if (state !== undefined) nextTeach[lesson.source.section] = withoutCard(state, id);
    const changed = JSON.stringify(previousTeach) !== JSON.stringify(nextTeach);
    return {
      kind: "material",
      materialId: material.id,
      section: lesson.source.section,
      previousTeach: cloneValue(previousTeach),
      state: state === undefined ? undefined : cloneValue(state),
      changed,
    };
  }
  return null;
}

export function removeNodesPatch(doc: CanvasDoc, ids: readonly string[]): CanvasPatch {
  const nodeById = new Map<string, CanvasDocNode>();
  for (const node of doc.nodes) {
    if (!nodeById.has(node.id)) nodeById.set(node.id, node);
  }
  const seen = new Set<string>();
  const removed: string[] = [];
  for (const id of ids) {
    if (seen.has(id) || !nodeById.has(id)) continue;
    seen.add(id);
    removed.push(id);
  }
  if (removed.length === 0) return {};
  const removedSet = new Set(removed);
  let workingLessons: Record<string, CanvasLessonEntry> | undefined = doc.xuegen.lessons;
  const changedLessons = new Map<string, CanvasLessonEntry>();
  const materialTeach = new Map<string, TeachState>();
  const touchedMaterials = new Set<string>();
  for (const id of removed) {
    const node = nodeById.get(id);
    if (node === undefined) continue;
    const lesson = lessonCardOf(node);
    if (lesson !== null && isLessonTarget(lesson.source.material, lesson.source.section, lesson.source.section)) {
      const key = lesson.source.section;
      const entry = workingLessons?.[key];
      if (entry !== undefined) {
        const previousTeach = entry.teach;
        if (previousTeach !== undefined) {
          const nextTeach = withoutCard(previousTeach, id);
          if (!sameValue(previousTeach, nextTeach)) {
            const nextEntry = { ...entry, teach: nextTeach };
            workingLessons = { ...(workingLessons ?? {}), [key]: nextEntry };
            changedLessons.set(key, nextEntry);
          }
        }
        continue;
      }
    }
    if (lesson === null) continue;
    const material = nodeById.get(lesson.source.material);
    if (material === undefined || removedSet.has(material.id)) continue;
    let currentTeach = materialTeach.get(material.id);
    if (currentTeach === undefined) {
      currentTeach = teachStateFrom(material.xuegen.teach);
      materialTeach.set(material.id, currentTeach);
    }
    const section = currentTeach[lesson.source.section];
    if (section === undefined) continue;
    const nextSection = withoutCard(section, id);
    if (sameValue(section, nextSection)) continue;
    currentTeach = { ...currentTeach, [lesson.source.section]: nextSection };
    materialTeach.set(material.id, currentTeach);
    touchedMaterials.add(material.id);
  }
  const patch: CanvasPatch = { removeNodes: removed };
  if (changedLessons.size > 0) patch.lessons = Object.fromEntries(changedLessons);
  if (touchedMaterials.size > 0) {
    patch.setNodes = [...touchedMaterials].map((id) => ({
      id,
      xuegen: { teach: materialTeach.get(id) },
    }));
  }
  return patch;
}

export function removeNodePatch(doc: CanvasDoc, id: string): CanvasPatch {
  if (!doc.nodes.some((node) => node.id === id)) return { removeNodes: [id] };
  return removeNodesPatch(doc, [id]);
}

export function restoreNodePatch(doc: CanvasDoc, stored: StoredNode): CanvasPatch {
  const id = stored.node.id;
  const base: CanvasPatch = {
    addNodes: [cloneValue(stored.node)],
    ...(stored.edges.length === 0 ? {} : { addEdges: cloneValue(stored.edges) }),
  };
  const teach = stored.teach;
  if (teach === null) return base;
  if (teach.kind === "lesson") {
    const latestEntry = doc.xuegen.lessons?.[teach.key];
    const latestTeach = latestEntry?.teach ?? teach.previousTeach;
    const nextEntry =
      latestEntry === undefined || latestTeach === undefined
        ? undefined
        : { ...latestEntry, teach: mergeTeachCard(latestTeach, teach.previousTeach, id) };
    if (nextEntry !== undefined) return { ...base, lessons: { [teach.key]: nextEntry } };
    if (teach.changed && teach.previousTeach !== undefined) {
      return { ...base, lessons: { [teach.key]: { ...teach.entry, teach: teach.previousTeach } } };
    }
    return base;
  }
  const latestMaterial = doc.nodes.find((item) => item.id === teach.materialId);
  const latestTeach =
    latestMaterial === undefined ? teach.previousTeach : teachStateFrom(latestMaterial.xuegen.teach);
  const latestState = latestTeach[teach.section];
  const nextState =
    latestState === undefined
      ? teach.state === undefined
        ? undefined
        : mergeTeachCard(teach.state, teach.state, id)
      : mergeTeachCard(latestState, teach.state, id);
  const nextTeach = nextState === undefined ? latestTeach : { ...latestTeach, [teach.section]: nextState };
  if (!teach.changed && latestMaterial === undefined) return base;
  return {
    ...base,
    setNodes: [{ id: teach.materialId, xuegen: { teach: nextTeach } }],
  };
}
