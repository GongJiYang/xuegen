import type { CanvasDoc } from "./canvas-doc-types.js";

function sameContent(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((value, index) => sameContent(value, b[index]));
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const leftKeys = Object.keys(left).filter((key) => left[key] !== undefined);
  const rightKeys = Object.keys(right).filter((key) => right[key] !== undefined);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every((key) => Object.hasOwn(right, key) && sameContent(left[key], right[key]));
}

export function reuseNodes(prev: CanvasDoc, next: CanvasDoc): CanvasDoc {
  const prevNodes = new Map(prev.nodes.map((node) => [node.id, node]));
  let nodesSame = prev.nodes.length === next.nodes.length;
  const nodes = next.nodes.map((node, index) => {
    const old = prevNodes.get(node.id);
    if (old !== undefined && sameContent(old, node)) {
      if (prev.nodes[index] !== old) nodesSame = false;
      return old;
    }
    nodesSame = false;
    return node;
  });
  const prevEdges = new Map(prev.edges.map((edge) => [edge.id, edge]));
  let edgesSame = prev.edges.length === next.edges.length;
  const edges = next.edges.map((edge, index) => {
    const old = prevEdges.get(edge.id);
    if (old !== undefined && sameContent(old, edge)) {
      if (prev.edges[index] !== old) edgesSame = false;
      return old;
    }
    edgesSame = false;
    return edge;
  });
  const nextNodes = nodesSame ? prev.nodes : nodes;
  const nextEdges = edgesSame ? prev.edges : edges;
  if (nextNodes === next.nodes && nextEdges === next.edges) return next;
  return { ...next, nodes: nextNodes, edges: nextEdges };
}
