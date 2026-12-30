import { findEmptyPoint } from "./canvas-placement.js";
import { lessonContentOf } from "./canvas-lesson-content.js";
import type { CanvasColor } from "./lesson-canvas.js";
import {
  isLessonKey,
  isRecord,
  type CanvasDoc,
  type CanvasDocEdge,
  type CanvasDocNode,
  type CanvasNodeXuegen,
  type CanvasPatch,
} from "./canvas-doc-types.js";

export const FOLD_NODE_WIDTH = 480;
export const FOLD_NODE_HEIGHT = 148;
export const FOLD_NODE_GAP = 48;

export interface FoldXuegen extends CanvasNodeXuegen {
  kind: "fold";
  lesson: string;
  open: boolean;
  at: string;
}

export function isFoldXuegen(value: unknown): value is FoldXuegen {
  if (!isRecord(value)) return false;
  return (
    value.kind === "fold" &&
    isLessonKey(value.lesson) &&
    typeof value.open === "boolean" &&
    typeof value.at === "string" &&
    value.at !== ""
  );
}

export function isFoldNode(node: CanvasDocNode | null | undefined): node is CanvasDocNode & { xuegen: FoldXuegen } {
  return node !== null && node !== undefined && isFoldXuegen(node.xuegen);
}

export function foldNodeOf(doc: CanvasDoc, key: string): CanvasDocNode | null {
  return doc.nodes.find((node) => isFoldNode(node) && node.xuegen.lesson === key) ?? null;
}

export function lessonLabelOf(key: string): string {
  const at = key.indexOf("/");
  return at < 0 ? key : key.slice(at + 1);
}

function newFoldId(): string {
  const raw = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;
  return `fold:${raw.replaceAll("-", "").slice(0, 8)}`;
}

export interface FoldNodeInput {
  id?: string;
  lesson: string;
  topic: string;
  open: boolean;
  at: string;
  x: number;
  y: number;
  color?: CanvasColor | null;
}

export function buildFoldNode(input: FoldNodeInput): CanvasDocNode {
  const label = lessonLabelOf(input.lesson);
  const topic = input.topic.trim();
  const node: CanvasDocNode = {
    id: input.id ?? newFoldId(),
    type: "text",
    x: Math.round(input.x),
    y: Math.round(input.y),
    width: FOLD_NODE_WIDTH,
    height: FOLD_NODE_HEIGHT,
    text: topic === "" ? `${label} 学的` : `${label} 学的 · ${topic}`,
    xuegen: {
      kind: "fold",
      lesson: input.lesson,
      open: input.open,
      at: input.at,
    },
  };
  if (input.color !== undefined && input.color !== null) node.color = input.color;
  return node;
}

function edgePriority(edge: CanvasDocEdge): number {
  if (edge.xuegen.by === "user") return 0;
  if (edge.xuegen.by === "ai") return 1;
  return 2;
}

function pairOf(from: string, to: string): string {
  return from < to ? `${from}\u0000${to}` : `${to}\u0000${from}`;
}

export function foldedDoc(doc: CanvasDoc): CanvasDoc {
  const hidden = new Set<string>();
  for (const node of doc.nodes) {
    if (!isFoldNode(node) || node.xuegen.open === true) continue;
    for (const id of lessonContentOf(doc, node.xuegen.lesson).nodeIds) hidden.add(id);
  }
  if (hidden.size === 0) return doc;
  const present = new Set(doc.nodes.map((node) => node.id));
  const hiddenIds = new Set([...hidden].filter((id) => present.has(id)));
  if (hiddenIds.size === 0) return doc;
  const foldOf = new Map<string, string>();
  for (const node of doc.nodes) {
    if (!isFoldNode(node) || node.xuegen.open === true) continue;
    for (const id of lessonContentOf(doc, node.xuegen.lesson).nodeIds) {
      if (hiddenIds.has(id) && !foldOf.has(id)) foldOf.set(id, node.id);
    }
  }
  const nodes = doc.nodes.filter((node) => !hiddenIds.has(node.id));
  const winners = new Map<string, { index: number; edge: CanvasDocEdge }>();
  const candidates: Array<{ index: number; edge: CanvasDocEdge; pair: string }> = [];
  doc.edges.forEach((edge, index) => {
    const fromFold = foldOf.get(edge.fromNode);
    const toFold = foldOf.get(edge.toNode);
    if (fromFold !== undefined && toFold !== undefined) return;
    const from = fromFold ?? edge.fromNode;
    const to = toFold ?? edge.toNode;
    if (from === to) return;
    const next = from === edge.fromNode && to === edge.toNode ? edge : { ...edge, fromNode: from, toNode: to };
    const pair = pairOf(from, to);
    candidates.push({ index, edge: next, pair });
    const winner = winners.get(pair);
    if (winner === undefined || edgePriority(next) < edgePriority(winner.edge)) {
      winners.set(pair, { index, edge: next });
    }
  });
  const keptIds = new Set([...winners.values()].map((entry) => entry.edge.id));
  const edges = candidates
    .filter((entry) => winners.get(entry.pair)?.index === entry.index && keptIds.has(entry.edge.id))
    .sort((left, right) => left.index - right.index)
    .map((entry) => entry.edge);
  return { ...doc, nodes, edges };
}

export function foldPatchForFinish(
  doc: CanvasDoc,
  key: string,
  at: string,
): Partial<CanvasPatch> | null {
  const content = lessonContentOf(doc, key);
  const firstId = content.cards[0]?.nodeId;
  if (firstId === undefined) return null;
  const existing = foldNodeOf(doc, key);
  if (existing !== null) {
    if (isFoldNode(existing) && existing.xuegen.open === false) return null;
    return { setNodes: [{ id: existing.id, xuegen: { open: false } }] };
  }
  const first = doc.nodes.find((node) => node.id === firstId);
  if (first === undefined) return null;
  const start = { x: first.x, y: first.y - FOLD_NODE_HEIGHT - FOLD_NODE_GAP };
  const obstacles = doc.nodes.map((node) => ({ x: node.x, y: node.y, w: node.width, h: node.height }));
  const point = findEmptyPoint(start, { w: FOLD_NODE_WIDTH, h: FOLD_NODE_HEIGHT }, obstacles);
  const topic = doc.xuegen.lessons?.[key]?.topic ?? "";
  const node = buildFoldNode({
    lesson: key,
    topic,
    open: false,
    at,
    x: point.x,
    y: point.y,
    color: first.color ?? null,
  });
  return { addNodes: [node] };
}

export function removeFoldPatch(doc: CanvasDoc, key: string): Partial<CanvasPatch> | null {
  const fold = foldNodeOf(doc, key);
  if (fold === null) return null;
  return { removeNodes: [fold.id] };
}

export function foldOfNode(doc: CanvasDoc, nodeId: string): CanvasDocNode | null {
  if (doc.nodes.every((node) => node.id !== nodeId)) return null;
  for (const node of doc.nodes) {
    if (!isFoldNode(node) || node.xuegen.open === true) continue;
    if (lessonContentOf(doc, node.xuegen.lesson).nodeIds.includes(nodeId)) return node;
  }
  return null;
}

export function expandFoldForNodePatch(doc: CanvasDoc, nodeId: string): Partial<CanvasPatch> | null {
  const fold = foldOfNode(doc, nodeId);
  if (fold === null) return null;
  return { setNodes: [{ id: fold.id, xuegen: { open: true } }] };
}
