import type { PyramidNode } from "./pyramid-tree.js";

export interface LaidNode {
  node: PyramidNode;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LaidEdge {
  from: string;
  to: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  dashed: boolean;
}

export interface PyramidLayout {
  width: number;
  height: number;
  nodes: LaidNode[];
  edges: LaidEdge[];
}

export const LEVEL_Y: readonly number[] = [16, 96, 172, 246];
export const LEVEL_H: readonly number[] = [38, 32, 30, 26];

const GAP = 10;
const MARGIN = 60;
const CONCEPT_WIDTH = 64;
const OTHER_WIDTH = 66;
const CONCEPT_PADDING = 20;
const OTHER_PADDING = 22;
const CONCEPT_HEIGHT = 300;

interface Sized {
  node: PyramidNode;
  own: number;
  width: number;
  children: Sized[];
}

function ownWidth(node: PyramidNode, measure: (label: string, level: number) => number): number {
  if (node.level === 3) {
    return Math.max(CONCEPT_WIDTH, measure(node.label, node.level) + CONCEPT_PADDING);
  }
  return Math.max(OTHER_WIDTH, measure(node.label, node.level) + OTHER_PADDING);
}

function childrenWidth(children: Sized[]): number {
  if (children.length === 0) return 0;
  const total = children.reduce((sum, child) => sum + child.width, 0);
  return total + GAP * (children.length - 1);
}

function sizeOf(node: PyramidNode, measure: (label: string, level: number) => number): Sized {
  const children = node.children.map((child) => sizeOf(child, measure));
  const own = ownWidth(node, measure);
  return { node, own, width: Math.max(own, childrenWidth(children)), children };
}

function place(
  item: Sized,
  x: number,
  nodes: LaidNode[],
  edges: LaidEdge[],
): void {
  const y = LEVEL_Y[item.node.level] ?? 0;
  const h = LEVEL_H[item.node.level] ?? 0;
  const cx = x + item.width / 2;
  nodes.push({ node: item.node, x: cx - item.own / 2, y, w: item.own, h });
  if (item.children.length === 0) return;
  let cursor = x + (item.width - childrenWidth(item.children)) / 2;
  for (const child of item.children) {
    const childCx = cursor + child.width / 2;
    edges.push({
      from: item.node.key,
      to: child.node.key,
      x1: cx,
      y1: y + h,
      x2: childCx,
      y2: LEVEL_Y[child.node.level] ?? 0,
      dashed: child.node.state === "todo",
    });
    place(child, cursor, nodes, edges);
    cursor += child.width + GAP;
  }
}

function deepestLevel(nodes: LaidNode[]): number {
  return nodes.reduce((deepest, item) => Math.max(deepest, item.node.level), 0);
}

export function layoutPyramid(
  root: PyramidNode,
  measure: (label: string, level: number) => number,
): PyramidLayout {
  const sized = sizeOf(root, measure);
  const nodes: LaidNode[] = [];
  const edges: LaidEdge[] = [];
  place(sized, MARGIN, nodes, edges);
  const hasConcepts = nodes.some((item) => item.node.level === 3);
  const deepest = deepestLevel(nodes);
  return {
    width: sized.width + MARGIN * 2,
    height: hasConcepts
      ? CONCEPT_HEIGHT
      : (LEVEL_Y[deepest] ?? 0) + (LEVEL_H[deepest] ?? 0) + 30,
    nodes,
    edges,
  };
}
