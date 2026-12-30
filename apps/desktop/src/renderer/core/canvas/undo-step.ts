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
import {
  captureStoredTeach,
  removeNodePatch,
  restoreNodePatch,
  type StoredNode,
} from "./undo-teach.js";

export { mergeTeachCard, removeNodePatch, restoreNodePatch } from "./undo-teach.js";
export type { StoredNode, StoredTeach, StoredTeachLesson, StoredTeachMaterial } from "./undo-teach.js";

export type StepKind = "move" | "remove" | "link" | "color" | "note" | "edit" | "tidy" | "material";

export interface PositionValue {
  x: number;
  y: number;
  moved: boolean | null;
}

export type StepChange =
  | { type: "node-add"; id: string }
  | { type: "node-delete"; id: string; stored: StoredNode }
  | { type: "node-field"; id: string; field: "position"; before: PositionValue; after: PositionValue }
  | { type: "node-field"; id: string; field: "color" | "text" | "shape"; before: string | null; after: string | null }
  | { type: "edge-add"; id: string }
  | { type: "edge-delete"; id: string; edge: CanvasDocEdge }
  | { type: "edge-field"; id: string; field: "color" | "label"; before: string | null; after: string | null };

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

function positionOf(node: CanvasDocNode): PositionValue {
  const moved = node.xuegen.moved;
  return { x: node.x, y: node.y, moved: typeof moved === "boolean" ? moved : null };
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

function deleteStored(before: CanvasDoc, afterEdges: Map<string, CanvasDocEdge>, id: string): StoredNode {
  const node = before.nodes.find((item) => item.id === id);
  const edges = before.edges.filter(
    (edge) => (edge.fromNode === id || edge.toNode === id) && !afterEdges.has(edge.id),
  );
  return {
    node: node === undefined ? ({} as CanvasDocNode) : cloneValue(node),
    edges: cloneValue(edges),
    teach: captureStoredTeach(before, id),
  };
}

export function diffStep(before: CanvasDoc, after: CanvasDoc, patch: CanvasPatch): StepChange[] {
  const changes: StepChange[] = [];
  const beforeNodes = new Map(before.nodes.map((node) => [node.id, node]));
  const afterNodes = new Map(after.nodes.map((node) => [node.id, node]));
  const beforeEdges = new Map(before.edges.map((edge) => [edge.id, edge]));
  const afterEdges = new Map(after.edges.map((edge) => [edge.id, edge]));
  const nodeIds = new Set<string>();
  for (const node of patch.addNodes ?? []) nodeIds.add(node.id);
  for (const fields of patch.setNodes ?? []) nodeIds.add(fields.id);
  for (const id of patch.removeNodes ?? []) nodeIds.add(id);
  const deleted = new Set<string>();
  for (const id of nodeIds) {
    const oldNode = beforeNodes.get(id);
    const newNode = afterNodes.get(id);
    if (oldNode === undefined && newNode !== undefined) {
      changes.push({ type: "node-add", id });
      continue;
    }
    if (oldNode !== undefined && newNode === undefined) {
      deleted.add(id);
      changes.push({ type: "node-delete", id, stored: deleteStored(before, afterEdges, id) });
      continue;
    }
    if (oldNode === undefined || newNode === undefined) continue;
    const positionBefore = positionOf(oldNode);
    const positionAfter = positionOf(newNode);
    if (
      positionBefore.x !== positionAfter.x ||
      positionBefore.y !== positionAfter.y ||
      positionBefore.moved !== positionAfter.moved
    ) {
      changes.push({ type: "node-field", id, field: "position", before: positionBefore, after: positionAfter });
    }
    const colorBefore = colorOf(oldNode.color);
    const colorAfter = colorOf(newNode.color);
    if (colorBefore !== colorAfter) {
      changes.push({ type: "node-field", id, field: "color", before: colorBefore, after: colorAfter });
    }
    const textBefore = textOf(oldNode);
    const textAfter = textOf(newNode);
    if (textBefore !== textAfter) {
      changes.push({ type: "node-field", id, field: "text", before: textBefore, after: textAfter });
    }
    const shapeBefore = shapeOf(oldNode);
    const shapeAfter = shapeOf(newNode);
    if (shapeBefore !== shapeAfter) {
      changes.push({ type: "node-field", id, field: "shape", before: shapeBefore, after: shapeAfter });
    }
  }
  const edgeIds = new Set<string>();
  for (const edge of patch.addEdges ?? []) edgeIds.add(edge.id);
  for (const fields of patch.setEdges ?? []) edgeIds.add(fields.id);
  for (const id of patch.removeEdges ?? []) edgeIds.add(id);
  for (const id of edgeIds) {
    const oldEdge = beforeEdges.get(id);
    const newEdge = afterEdges.get(id);
    if (oldEdge !== undefined && (deleted.has(oldEdge.fromNode) || deleted.has(oldEdge.toNode))) continue;
    if (oldEdge === undefined && newEdge !== undefined) {
      changes.push({ type: "edge-add", id });
      continue;
    }
    if (oldEdge !== undefined && newEdge === undefined) {
      changes.push({ type: "edge-delete", id, edge: cloneValue(oldEdge) });
      continue;
    }
    if (oldEdge === undefined || newEdge === undefined) continue;
    const colorBefore = colorOf(oldEdge.color);
    const colorAfter = colorOf(newEdge.color);
    if (colorBefore !== colorAfter) {
      changes.push({ type: "edge-field", id, field: "color", before: colorBefore, after: colorAfter });
    }
    const labelBefore = labelOf(oldEdge);
    const labelAfter = labelOf(newEdge);
    if (labelBefore !== labelAfter) {
      changes.push({ type: "edge-field", id, field: "label", before: labelBefore, after: labelAfter });
    }
  }
  return changes;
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
  const applyPatchPart = (part: CanvasPatch): void => {
    for (const node of part.addNodes ?? []) {
      addNodes.push(node);
      addedNodeIds.add(node.id);
    }
    for (const fields of part.setNodes ?? []) mergeNodeFields(nodeFields, fields.id, fields);
    for (const id of part.removeNodes ?? []) removeNodes.push(id);
    for (const edge of part.addEdges ?? []) addEdges.push(edge);
    for (const fields of part.setEdges ?? []) mergeEdgeFields(edgeFields, fields.id, fields);
    for (const id of part.removeEdges ?? []) removeEdges.push(id);
    for (const [key, entry] of Object.entries(part.lessons ?? {})) lessons[key] = entry;
  };
  for (const change of step.changes) {
    if (change.type === "node-add") {
      if (!currentNodes.has(change.id)) continue;
      applyPatchPart(removeNodePatch(doc, change.id));
      done += 1;
      continue;
    }
    if (change.type === "node-delete") {
      if (currentNodes.has(change.id)) continue;
      if (foldMissingFinish(doc, change.stored)) continue;
      applyPatchPart(restoreNodePatch(doc, change.stored));
      done += 1;
      continue;
    }
    if (change.type === "node-field") {
      const node = currentNodes.get(change.id);
      if (node === undefined) continue;
      if (change.field === "position") {
        const current = positionOf(node);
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
  if (addEdges.length > 0) patch.addEdges = addEdges;
  if (edgeFields.size > 0) patch.setEdges = [...edgeFields.values()];
  if (removeEdges.length > 0) patch.removeEdges = removeEdges;
  if (Object.keys(lessons).length > 0) patch.lessons = lessons;
  const total = step.changes.length;
  const status: RevertStatus = total > 0 && done === total ? "done" : done > 0 ? "partial" : "blocked";
  return { patch, status, movedIds };
}
