import { clip } from "@shared/clip.js";
import { CANVAS_NOTE_MAX, type CanvasLink, type CanvasNote, type CanvasState, type NoteShape } from "@shared/lesson-canvas.js";
import type {
  CanvasDoc,
  CanvasDocEdge,
  CanvasDocNode,
  CanvasNodePatch,
  CanvasPatch,
} from "@shared/canvas-doc.js";
import type { CanvasAction } from "../lesson-canvas/state.js";

export interface ActionExtra {
  size?: { w: number; h: number } | { width: number; height: number };
}

function randomHex8(): string {
  return crypto.randomUUID().replaceAll("-", "").slice(0, 8);
}

export function randomNoteId(): string {
  return `note:${randomHex8()}`;
}

export function randomEdgeId(): string {
  return `edge:${randomHex8()}`;
}

export const makeNoteId = randomNoteId;
export const makeEdgeId = randomEdgeId;

function shapeOf(value: unknown): NoteShape {
  if (value === "pill" || value === "sticky" || value === "box") return value;
  return "box";
}

function parentOf(node: CanvasDocNode): string | null {
  const value = node.xuegen.parent;
  return typeof value === "string" && value !== "" ? value : null;
}

function paragraphOf(node: CanvasDocNode): number | null {
  const value = node.xuegen.paragraph;
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

function quoteOf(node: CanvasDocNode): string | null {
  const value = node.xuegen.quote;
  return typeof value === "string" ? value : null;
}

export function docToState(doc: CanvasDoc): CanvasState {
  const positions: CanvasState["positions"] = {};
  const colors: CanvasState["colors"] = {};
  const notes: CanvasNote[] = [];
  for (const node of doc.nodes) {
    positions[node.id] = { x: node.x, y: node.y };
    if (node.color !== undefined) colors[node.id] = node.color;
    if (node.xuegen.kind !== "note") continue;
    notes.push({
      id: node.id,
      parent: parentOf(node),
      paragraph: paragraphOf(node),
      quote: quoteOf(node),
      text: clip(node.text ?? "", CANVAS_NOTE_MAX),
      shape: shapeOf(node.xuegen.shape),
    });
  }
  const links: CanvasLink[] = [];
  for (const edge of doc.edges) {
    if (edge.xuegen.by !== "user" && edge.xuegen.by !== "ai") continue;
    links.push({
      id: edge.id,
      from: edge.fromNode,
      to: edge.toNode,
      color: edge.color ?? null,
      label: edge.label ?? "",
    });
  }
  return { version: 1, positions, colors, notes, links };
}

function measuredSize(extra: ActionExtra): { w: number; h: number } | null {
  const size = extra.size;
  if (size === undefined) return null;
  if ("w" in size && typeof size.w === "number" && typeof size.h === "number") {
    return { w: size.w, h: size.h };
  }
  if ("width" in size && typeof size.width === "number" && typeof size.height === "number") {
    return { w: size.width, h: size.height };
  }
  return null;
}

function withMeasuredSize(
  doc: CanvasDoc,
  id: string,
  fields: CanvasNodePatch,
  extra: ActionExtra,
): CanvasNodePatch {
  const size = measuredSize(extra);
  if (size === null) return fields;
  const node = doc.nodes.find((item) => item.id === id);
  if (node === undefined) return fields;
  if (Math.abs(size.w - node.width) < 4 && Math.abs(size.h - node.height) < 4) return fields;
  return { ...fields, width: size.w, height: size.h };
}

function noteNode(note: CanvasNote, at: CanvasState["positions"][string] | null): CanvasDocNode {
  const xuegen: CanvasDocNode["xuegen"] = { kind: "note", shape: note.shape };
  if (note.parent !== null) xuegen.parent = note.parent;
  if (note.paragraph !== null) xuegen.paragraph = note.paragraph;
  if (note.quote !== null) xuegen.quote = note.quote;
  return {
    id: note.id,
    type: "text",
    x: at === null ? 0 : Math.round(at.x),
    y: at === null ? 0 : Math.round(at.y),
    width: note.shape === "pill" ? 220 : 340,
    height: 80,
    text: clip(note.text, CANVAS_NOTE_MAX),
    xuegen,
  };
}

function linkEdge(link: CanvasLink): CanvasDocEdge {
  const edge: CanvasDocEdge = {
    id: link.id,
    fromNode: link.from,
    toNode: link.to,
    xuegen: { by: "user" },
  };
  const label = clip(link.label, 80);
  if (label !== "") edge.label = label;
  if (link.color !== null) edge.color = link.color;
  return edge;
}

export function actionToPatch(doc: CanvasDoc, action: CanvasAction, extra: ActionExtra = {}): CanvasPatch | null {
  switch (action.type) {
    case "add-note": {
      const added = noteNode(action.note, action.at);
      const patch: CanvasPatch = { addNodes: [added] };
      if (action.note.parent !== null) {
        patch.addEdges = [
          {
            id: randomEdgeId(),
            fromNode: action.note.parent,
            toNode: added.id,
            xuegen: { by: "flow" },
          },
        ];
      }
      return patch;
    }
    case "edit-note":
      return {
        setNodes: [
          withMeasuredSize(doc, action.id, { id: action.id, text: clip(action.text, CANVAS_NOTE_MAX) }, extra),
        ],
      };
    case "shape":
      return {
        setNodes: [
          withMeasuredSize(doc, action.id, { id: action.id, xuegen: { shape: action.shape } }, extra),
        ],
      };
    case "color":
      return {
        setNodes: [withMeasuredSize(doc, action.id, { id: action.id, color: action.color }, extra)],
      };
    case "move":
      return {
        setNodes: [
          withMeasuredSize(
            doc,
            action.id,
            { id: action.id, x: Math.round(action.to.x), y: Math.round(action.to.y) },
            extra,
          ),
        ],
      };
    case "remove":
      return { removeNodes: [action.id] };
    case "link":
      return { addEdges: [linkEdge(action.link)] };
    case "link-color":
      return { setEdges: [{ id: action.id, color: action.color }] };
    case "link-label":
      return { setEdges: [{ id: action.id, label: clip(action.label, 80) }] };
    case "unlink":
      return { removeEdges: [action.id] };
    case "unpin":
      return null;
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function restorePatch(doc: CanvasDoc, nodeId: string): CanvasPatch {
  const node = doc.nodes.find((item) => item.id === nodeId);
  if (node === undefined) return {};
  const edges = doc.edges.filter((edge) => edge.fromNode === nodeId || edge.toNode === nodeId);
  return { addNodes: [clone(node)], addEdges: clone(edges) };
}
