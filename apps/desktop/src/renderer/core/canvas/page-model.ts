import type { CanvasColor, CanvasLink, CanvasNote, NoteShape } from "@shared/lesson-canvas.js";
import type { CanvasDoc, CanvasDocEdge, CanvasDocNode } from "@shared/canvas-doc.js";
import type { CanvasEdgeView } from "../lesson-canvas/graph.js";

export interface CanvasPageNode {
  id: string;
  doc: CanvasDocNode;
  note: CanvasNote | null;
  color: CanvasColor | null;
}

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

export function pageNoteOf(node: CanvasDocNode): CanvasNote | null {
  if (node.xuegen.kind !== "note") return null;
  return {
    id: node.id,
    parent: parentOf(node),
    paragraph: paragraphOf(node),
    quote: quoteOf(node),
    text: node.text ?? "",
    shape: shapeOf(node.xuegen.shape),
  };
}

export function pageNodes(doc: CanvasDoc): CanvasPageNode[] {
  return doc.nodes.map((node) => ({
    id: node.id,
    doc: node,
    note: pageNoteOf(node),
    color: node.color ?? null,
  }));
}

function edgeOf(edge: CanvasDocEdge): CanvasEdgeView {
  const flow = edge.xuegen.by === "flow";
  return {
    id: flow ? edge.id : `link:${edge.id}`,
    from: edge.fromNode,
    to: edge.toNode,
    kind: flow ? "flow" : "link",
    paragraph: null,
    color: edge.color ?? null,
    label: edge.label ?? "",
    ai: edge.xuegen.by === "ai",
  };
}

export function pageEdges(doc: CanvasDoc): CanvasEdgeView[] {
  return doc.edges.map(edgeOf);
}

export function pageLinks(doc: CanvasDoc): CanvasLink[] {
  return doc.edges
    .filter((edge) => edge.xuegen.by !== "flow")
    .map((edge) => ({
      id: edge.id,
      from: edge.fromNode,
      to: edge.toNode,
      color: edge.color ?? null,
      label: edge.label ?? "",
    }));
}

export function fileNameOf(path: string): string {
  const parts = path.split(/[\\/]/);
  const last = parts[parts.length - 1] ?? "";
  return last === "" ? path : last;
}
