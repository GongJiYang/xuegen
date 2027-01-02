import type {
  CanvasDoc,
  CanvasDocEdge,
  CanvasDocNode,
  CanvasEdgePatch,
  CanvasLessonEntry,
  CanvasNodePatch,
  CanvasPatch,
} from "@shared/canvas-doc.js";
import { cloneValue } from "@shared/canvas-doc-types.js";
import { removeNodePatch, restoreNodePatch, type StoredNode } from "./undo-teach.js";
import type { StepChange, StepKind } from "./undo-diff.js";

export { diffStep } from "./undo-diff.js";
export type { PositionValue, StepChange, StepKind } from "./undo-diff.js";
export { mergeTeachCard, removeNodePatch, removeNodesPatch, restoreNodePatch } from "./undo-teach.js";
export type { StoredNode, StoredTeach, StoredTeachLesson, StoredTeachMaterial } from "./undo-teach.js";

export interface UndoStep {
  id: string;
  kind: StepKind;
  changes: StepChange[];
}

export type RevertStatus = "done" | "partial" | "blocked";

export interface RevertResult {
  patch: CanvasPatch;
  status: RevertStatus;
  movedIds: string[];
}

function colorOf(value: string | undefined): string | null {
  return value ?? null;
}

function textOf(node: CanvasDocNode): string {
  return node.text ?? "";
}

function shapeOf(node: CanvasDocNode): string | null {
  const shape = node.xuegen.shape;
  return typeof shape === "string" ? shape : null;
}

function labelOf(edge: CanvasDocEdge): string {
  return edge.label ?? "";
}

function mergeNodeFields(map: Map<string, CanvasNodePatch>, id: string, fields: CanvasNodePatch): void {
  const previous = map.get(id) ?? { id };
  const next: CanvasNodePatch = { ...previous, ...fields, id };
  if (previous.xuegen !== undefined && fields.xuegen !== undefined) {
    next.xuegen = {
      ...(previous.xuegen as Record<string, unknown>),
      ...(fields.xuegen as Record<string, unknown>),
    };
  }
  map.set(id, next);
}

function mergeEdgeFields(map: Map<string, CanvasEdgePatch>, id: string, fields: CanvasEdgePatch): void {
  map.set(id, { ...(map.get(id) ?? { id }), ...fields, id });
}

function noteBlocked(doc: CanvasDoc, step: UndoStep): boolean {
  if (step.kind !== "note" && step.kind !== "material") return false;
  for (const change of step.changes) {
    if (change.type !== "node-add") continue;
    const node = doc.nodes.find((item) => item.id === change.id);
    if (node === undefined) continue;
    if (node.xuegen.teach !== undefined && node.xuegen.teach !== null) return true;
    if (doc.edges.some((edge) => edge.fromNode === change.id && edge.xuegen.by === "flow")) return true;
  }
  return false;
}

function foldMissingFinish(doc: CanvasDoc, stored: StoredNode): boolean {
  if (stored.node.xuegen.kind !== "fold") return false;
  const key = stored.node.xuegen.lesson;
  if (typeof key !== "string") return true;
  return doc.xuegen.lessons?.[key]?.finish === undefined;
}

function restorePosition(change: Extract<StepChange, { type: "node-delete" }>): { key: string; position: number } | null {
  const teach = change.stored.teach;
  if (teach === null) return null;
  if (teach.kind === "lesson") {
    const index = teach.previousTeach?.cards.indexOf(change.id) ?? -1;
    return {
      key: `lesson:${teach.key}`,
      position: index < 0 ? Number.MAX_SAFE_INTEGER : index,
    };
  }
  const cards = teach.state?.cards ?? teach.previousTeach[teach.section]?.cards ?? [];
  const index = cards.indexOf(change.id);
  return {
    key: `material:${teach.materialId}:${teach.section}`,
    position: index < 0 ? Number.MAX_SAFE_INTEGER : index,
  };
}

function orderRestores(changes: readonly StepChange[]): StepChange[] {
  const ordered = [...changes];
  const groups = new Map<string, number[]>();
  ordered.forEach((change, index) => {
    if (change.type !== "node-delete") return;
    const slot = restorePosition(change);
    if (slot === null) return;
    const indices = groups.get(slot.key);
    if (indices === undefined) groups.set(slot.key, [index]);
    else indices.push(index);
  });
  for (const indices of groups.values()) {
    if (indices.length < 2) continue;
    const entries: Array<{ index: number; change: StepChange; position: number }> = [];
    for (const index of indices) {
      const change = ordered[index];
      if (change === undefined || change.type !== "node-delete") continue;
      const slot = restorePosition(change);
      entries.push({ index, change, position: slot?.position ?? Number.MAX_SAFE_INTEGER });
    }
    entries.sort((left, right) => left.position - right.position || left.index - right.index);
    indices.forEach((slotIndex, order) => {
      const entry = entries[order];
      if (entry !== undefined) ordered[slotIndex] = entry.change;
    });
  }
  return ordered;
}

function mergeWorkingNode(nodes: CanvasDocNode[], fields: CanvasNodePatch): void {
  const index = nodes.findIndex((node) => node.id === fields.id);
  const node = nodes[index];
  if (node === undefined) return;
  const xuegen = fields.xuegen;
  if (typeof xuegen === "object" && xuegen !== null) {
    nodes[index] = {
      ...node,
      xuegen: { ...node.xuegen, ...(xuegen as Record<string, unknown>) } as CanvasDocNode["xuegen"],
    };
    return;
  }
  nodes[index] = { ...node, ...fields, id: node.id };
}

export function revertStep(doc: CanvasDoc, step: UndoStep): RevertResult {
  if (noteBlocked(doc, step)) return { patch: {}, status: "blocked", movedIds: [] };
  const addNodes: CanvasDocNode[] = [];
  const removeNodes: string[] = [];
  const addEdges: CanvasDocEdge[] = [];
  const removeEdges: string[] = [];
  const nodeFields = new Map<string, CanvasNodePatch>();
  const edgeFields = new Map<string, CanvasEdgePatch>();
  const lessons: Record<string, CanvasLessonEntry | null> = {};
  const movedIds: string[] = [];
  let done = 0;
  const currentNodes = new Map(doc.nodes.map((node) => [node.id, node]));
  const currentEdges = new Map(doc.edges.map((edge) => [edge.id, edge]));
  const addedNodeIds = new Set<string>();
  const restoringNodeIds = new Set<string>();
  const removingNodeIds = new Set<string>();
  for (const change of step.changes) {
    if (change.type === "node-delete" && !currentNodes.has(change.id) && !foldMissingFinish(doc, change.stored)) {
      restoringNodeIds.add(change.id);
    }
    if (change.type === "node-add" && currentNodes.has(change.id)) removingNodeIds.add(change.id);
  }
  const workingNodes = [...doc.nodes];
  const workingNodeIds = new Set(workingNodes.map((node) => node.id));
  const workingDoc: CanvasDoc = { ...doc, nodes: workingNodes };
  const applyPatchPart = (part: CanvasPatch): void => {
    for (const node of part.addNodes ?? []) {
      addNodes.push(node);
      addedNodeIds.add(node.id);
      if (!workingNodeIds.has(node.id)) {
        workingNodes.push(node);
        workingNodeIds.add(node.id);
      }
    }
    for (const fields of part.setNodes ?? []) {
      if (restoringNodeIds.has(fields.id) || removingNodeIds.has(fields.id)) continue;
      mergeNodeFields(nodeFields, fields.id, fields);
      mergeWorkingNode(workingNodes, fields);
    }
    for (const id of part.removeNodes ?? []) {
      removeNodes.push(id);
      const index = workingNodes.findIndex((node) => node.id === id);
      if (index >= 0) workingNodes.splice(index, 1);
      workingNodeIds.delete(id);
    }
    for (const edge of part.addEdges ?? []) addEdges.push(edge);
    for (const fields of part.setEdges ?? []) mergeEdgeFields(edgeFields, fields.id, fields);
    for (const id of part.removeEdges ?? []) removeEdges.push(id);
    if (part.lessons !== undefined) {
      const nextLessons = { ...(workingDoc.xuegen.lessons ?? {}) };
      for (const [key, entry] of Object.entries(part.lessons)) {
        lessons[key] = entry;
        if (entry === null) delete nextLessons[key];
        else nextLessons[key] = entry;
      }
      workingDoc.xuegen = { ...workingDoc.xuegen, lessons: nextLessons };
    }
  };
  for (const change of orderRestores(step.changes)) {
    if (change.type === "node-add") {
      if (!currentNodes.has(change.id)) continue;
      applyPatchPart(removeNodePatch(workingDoc, change.id));
      done += 1;
      continue;
    }
    if (change.type === "node-delete") {
      if (currentNodes.has(change.id) || addedNodeIds.has(change.id)) continue;
      if (foldMissingFinish(doc, change.stored)) continue;
      applyPatchPart(restoreNodePatch(workingDoc, change.stored));
      done += 1;
      continue;
    }
    if (change.type === "node-field") {
      const node = currentNodes.get(change.id);
      if (node === undefined) continue;
      if (change.field === "position") {
        const current = { x: node.x, y: node.y, moved: typeof node.xuegen.moved === "boolean" ? node.xuegen.moved : null };
        if (
          current.x !== change.after.x ||
          current.y !== change.after.y ||
          current.moved !== change.after.moved
        ) {
          continue;
        }
        mergeNodeFields(nodeFields, change.id, {
          id: change.id,
          x: change.before.x,
          y: change.before.y,
          xuegen: { moved: change.before.moved },
        });
        movedIds.push(change.id);
        done += 1;
        continue;
      }
      if (change.field === "color") {
        if (colorOf(node.color) !== change.after) continue;
        mergeNodeFields(nodeFields, change.id, { id: change.id, color: change.before });
        done += 1;
        continue;
      }
      if (change.field === "text") {
        if (textOf(node) !== (change.after ?? "")) continue;
        mergeNodeFields(nodeFields, change.id, { id: change.id, text: change.before ?? "" });
        done += 1;
        continue;
      }
      if (shapeOf(node) !== change.after) continue;
      mergeNodeFields(nodeFields, change.id, { id: change.id, xuegen: { shape: change.before } });
      done += 1;
      continue;
    }
    if (change.type === "edge-add") {
      if (!currentEdges.has(change.id)) continue;
      removeEdges.push(change.id);
      done += 1;
      continue;
    }
    if (change.type === "edge-delete") {
      if (currentEdges.has(change.id)) continue;
      const endpoints =
        (currentNodes.has(change.edge.fromNode) || addedNodeIds.has(change.edge.fromNode)) &&
        (currentNodes.has(change.edge.toNode) || addedNodeIds.has(change.edge.toNode));
      if (!endpoints) continue;
      addEdges.push(cloneValue(change.edge));
      done += 1;
      continue;
    }
    if (change.field === "color") {
      const edge = currentEdges.get(change.id);
      if (edge === undefined || colorOf(edge.color) !== change.after) continue;
      mergeEdgeFields(edgeFields, change.id, { id: change.id, color: change.before });
      done += 1;
      continue;
    }
    const edge = currentEdges.get(change.id);
    if (edge === undefined || labelOf(edge) !== (change.after ?? "")) continue;
    mergeEdgeFields(edgeFields, change.id, { id: change.id, label: change.before ?? "" });
    done += 1;
  }
  const patch: CanvasPatch = {};
  if (addNodes.length > 0) patch.addNodes = addNodes;
  if (nodeFields.size > 0) patch.setNodes = [...nodeFields.values()];
  if (removeNodes.length > 0) patch.removeNodes = removeNodes;
  const presentNodeIds = new Set(currentNodes.keys());
  for (const node of addNodes) presentNodeIds.add(node.id);
  for (const id of removeNodes) presentNodeIds.delete(id);
  const seenAddEdges = new Set<string>();
  const finalAddEdges: CanvasDocEdge[] = [];
  for (const edge of addEdges) {
    if (seenAddEdges.has(edge.id) || currentEdges.has(edge.id)) continue;
    if (!presentNodeIds.has(edge.fromNode) || !presentNodeIds.has(edge.toNode)) continue;
    seenAddEdges.add(edge.id);
    finalAddEdges.push(edge);
  }
  if (finalAddEdges.length > 0) patch.addEdges = finalAddEdges;
  if (edgeFields.size > 0) patch.setEdges = [...edgeFields.values()];
  if (removeEdges.length > 0) patch.removeEdges = removeEdges;
  if (Object.keys(lessons).length > 0) patch.lessons = lessons;
  const total = step.changes.length;
  const status: RevertStatus = total > 0 && done === total ? "done" : done > 0 ? "partial" : "blocked";
  return { patch, status, movedIds };
}
