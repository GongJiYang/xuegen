import { SAME_COLUMN_TOLERANCE, compareNodeOrder } from "./canvas-card-push.js";
import type { CanvasDocEdge, CanvasDocNode } from "./canvas-doc.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function sourceNodeOf(node: CanvasDocNode): string | null {
  if (node.xuegen.kind !== "answer") return null;
  const source = node.xuegen.source;
  if (!isRecord(source) || typeof source.node !== "string") return null;
  return source.node;
}

function childrenBySource(nodes: readonly CanvasDocNode[]): Map<string, CanvasDocNode[]> {
  const map = new Map<string, CanvasDocNode[]>();
  for (const node of nodes) {
    if (node.xuegen.kind !== "answer") continue;
    const source = sourceNodeOf(node);
    if (source === null) continue;
    const list = map.get(source);
    if (list === undefined) map.set(source, [node]);
    else list.push(node);
  }
  return map;
}

function chainAnswers(nodes: readonly CanvasDocNode[], asked: CanvasDocNode): CanvasDocNode[] {
  const children = childrenBySource(nodes);
  const result: CanvasDocNode[] = asked.xuegen.kind === "answer" ? [asked] : [];
  const visited = new Set<string>([asked.id]);
  const queue = [asked.id];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined) break;
    for (const child of children.get(current) ?? []) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      result.push(child);
      queue.push(child.id);
    }
  }
  return result;
}

export function flowAnswersFrom(
  nodes: readonly CanvasDocNode[],
  edges: readonly CanvasDocEdge[],
  rootId: string,
): CanvasDocNode[] {
  const flow = new Set<string>();
  for (const edge of edges) {
    if (edge.xuegen.by !== "flow") continue;
    flow.add(`${edge.fromNode}\u0000${edge.toNode}`);
  }
  const children = new Map<string, CanvasDocNode[]>();
  for (const node of nodes) {
    const source = sourceNodeOf(node);
    if (source === null) continue;
    if (!flow.has(`${source}\u0000${node.id}`)) continue;
    const list = children.get(source);
    if (list === undefined) children.set(source, [node]);
    else list.push(node);
  }
  const result: CanvasDocNode[] = [];
  const visited = new Set<string>([rootId]);
  const stack: Array<{ list: CanvasDocNode[]; index: number }> = [
    { list: children.get(rootId) ?? [], index: 0 },
  ];
  while (stack.length > 0) {
    const top = stack[stack.length - 1];
    if (top === undefined) break;
    const child = top.list[top.index];
    top.index += 1;
    if (child === undefined) {
      stack.pop();
      continue;
    }
    if (visited.has(child.id)) continue;
    visited.add(child.id);
    result.push(child);
    stack.push({ list: children.get(child.id) ?? [], index: 0 });
  }
  return result;
}

function compareBottom(left: CanvasDocNode, right: CanvasDocNode): number {
  const bottomDiff = left.y + left.height - (right.y + right.height);
  if (bottomDiff !== 0) return bottomDiff;
  if (left.y !== right.y) return left.y - right.y;
  if (left.x !== right.x) return left.x - right.x;
  if (left.id < right.id) return -1;
  if (left.id > right.id) return 1;
  return 0;
}

export function chainBottomAnswer(
  nodes: readonly CanvasDocNode[],
  asked: CanvasDocNode,
): CanvasDocNode | null {
  const answers = chainAnswers(nodes, asked);
  if (answers.length === 0) return null;
  const first =
    asked.xuegen.kind === "answer"
      ? asked
      : (answers
          .filter((node) => sourceNodeOf(node) === asked.id)
          .sort(compareNodeOrder)[0] ?? [...answers].sort(compareNodeOrder)[0]);
  if (first === undefined) return null;
  const candidates = answers.filter(
    (node) =>
      Math.abs(node.x - first.x) <= SAME_COLUMN_TOLERANCE && node.xuegen.moved !== true,
  );
  if (candidates.length === 0) return null;
  return candidates.sort(compareBottom)[candidates.length - 1] ?? null;
}
