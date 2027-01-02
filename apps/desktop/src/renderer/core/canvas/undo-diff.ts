import type {
  CanvasDoc,
  CanvasDocEdge,
  CanvasDocNode,
  CanvasPatch,
} from "@shared/canvas-doc.js";
import { cloneValue } from "@shared/canvas-doc-types.js";
import { captureStoredTeach, type StoredNode } from "./undo-teach.js";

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
