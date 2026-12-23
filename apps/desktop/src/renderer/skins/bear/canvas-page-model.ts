import { useMemo } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasLink, CanvasPoint, CanvasState } from "@shared/lesson-canvas.js";
import { docToState } from "../../core/canvas/doc-view.js";
import { pageEdges, pageLinks, pageNodes, type CanvasPageNode } from "../../core/canvas/page-model.js";
import type { CanvasEdgeView } from "../../core/lesson-canvas/graph.js";

export function useCanvasPageModel(doc: CanvasDoc): {
  nodes: CanvasPageNode[];
  edges: CanvasEdgeView[];
  links: CanvasLink[];
  state: CanvasState;
  positions: ReadonlyMap<string, CanvasPoint>;
  obstacles: Array<{ x: number; y: number; w: number; h: number }>;
} {
  const nodes = useMemo(() => pageNodes(doc), [doc]);
  const edges = useMemo(() => pageEdges(doc), [doc]);
  const links = useMemo(() => pageLinks(doc), [doc]);
  const state = useMemo<CanvasState>(() => docToState(doc), [doc]);
  const positions = useMemo<ReadonlyMap<string, CanvasPoint>>(
    () => new Map(doc.nodes.map((node) => [node.id, { x: node.x, y: node.y }])),
    [doc],
  );
  const obstacles = useMemo(
    () => doc.nodes.map((node) => ({ x: node.x, y: node.y, w: node.width, h: node.height })),
    [doc],
  );
  return { nodes, edges, links, state, positions, obstacles };
}
