import type { CanvasState } from "@shared/lesson-canvas.js";
import type { CanvasEdgeView, CanvasNodeView } from "./graph.js";

export type CanvasAskTarget =
  | { kind: "ask"; cardN: number; paragraph: number }
  | { kind: "section"; cardN: number };

export interface ExpandedAsk {
  target: CanvasAskTarget;
  mode: "user" | "auto";
}

export interface CardAskCounts {
  paragraphs: ReadonlyMap<number, number>;
  section: number;
}

export interface AsksFoldInput {
  nodes: readonly CanvasNodeView[];
  edges: readonly CanvasEdgeView[];
  state: CanvasState;
  expanded: CanvasAskTarget | null;
  overlay: boolean;
}

export interface AsksFoldResult {
  nodes: CanvasNodeView[];
  edges: CanvasEdgeView[];
  paragraphCounts: ReadonlyMap<string, number>;
  sectionCounts: ReadonlyMap<number, number>;
  overlayIds: readonly string[];
  expandedIds: readonly string[];
}

export const ASK_FIT_WIDTH = 640 + 64 + 340 + 24 * 2;

export function asksOverlay(viewportWidth: number, scale: number): boolean {
  if (viewportWidth <= 0 || scale <= 0) return false;
  return viewportWidth / scale < ASK_FIT_WIDTH;
}

export function paragraphAskKey(cardN: number, paragraph: number): string {
  return `${cardN}:${paragraph}`;
}

export function askTargetKey(target: CanvasAskTarget | null): string | null {
  if (target === null) return null;
  return target.kind === "ask" ? `ask:${target.cardN}:${target.paragraph}` : `section:${target.cardN}`;
}

export function sameAskTarget(left: CanvasAskTarget | null, right: CanvasAskTarget | null): boolean {
  return askTargetKey(left) === askTargetKey(right);
}

function cardNOf(cardId: string): number | null {
  if (!cardId.startsWith("card:")) return null;
  const n = Number(cardId.slice("card:".length));
  return Number.isFinite(n) ? n : null;
}

export function targetOfAskNode(node: CanvasNodeView): CanvasAskTarget | null {
  if (node.kind === "ask") {
    const cardN = cardNOf(node.cardId);
    return cardN === null ? null : { kind: "ask", cardN, paragraph: node.paragraph };
  }
  if (node.kind === "question") {
    const cardN = cardNOf(node.cardId);
    return cardN === null ? null : { kind: "section", cardN };
  }
  return null;
}

function isModified(node: CanvasNodeView, state: CanvasState): boolean {
  if (Object.hasOwn(state.positions, node.id)) return true;
  if (Object.hasOwn(state.colors, node.id)) return true;
  if (state.links.some((link) => link.from === node.id || link.to === node.id)) return true;
  return state.notes.some((note) => note.parent === node.id);
}

function matchesTarget(node: CanvasNodeView, target: CanvasAskTarget): boolean {
  if (target.kind === "ask") {
    return (
      node.kind === "ask" &&
      node.cardId === `card:${target.cardN}` &&
      node.paragraph === target.paragraph
    );
  }
  return node.kind === "question" && node.cardId === `card:${target.cardN}`;
}

function countAsks(
  nodes: readonly CanvasNodeView[],
  state: CanvasState,
): { paragraphCounts: Map<string, number>; sectionCounts: Map<number, number> } {
  const paragraphCounts = new Map<string, number>();
  const sectionCounts = new Map<number, number>();
  for (const node of nodes) {
    if (node.kind !== "ask" && node.kind !== "question") continue;
    if (isModified(node, state)) continue;
    const cardN = cardNOf(node.cardId);
    if (cardN === null) continue;
    if (node.kind === "ask") {
      if (node.asks.length === 0) continue;
      const key = paragraphAskKey(cardN, node.paragraph);
      paragraphCounts.set(key, (paragraphCounts.get(key) ?? 0) + node.asks.length);
    } else {
      sectionCounts.set(cardN, (sectionCounts.get(cardN) ?? 0) + 1);
    }
  }
  return { paragraphCounts, sectionCounts };
}

export function foldAsks(input: AsksFoldInput): AsksFoldResult {
  const { paragraphCounts, sectionCounts } = countAsks(input.nodes, input.state);
  const nodes: CanvasNodeView[] = [];
  const visibleIds = new Set<string>();
  const expandedIds: string[] = [];
  const overlayIds: string[] = [];
  for (const node of input.nodes) {
    let visible = true;
    if (node.kind === "ask" || node.kind === "question") {
      const changed = isModified(node, input.state);
      const match =
        !changed && input.expanded !== null && matchesTarget(node, input.expanded);
      if (match) {
        expandedIds.push(node.id);
        if (input.overlay) overlayIds.push(node.id);
      }
      visible = changed || match;
    }
    if (!visible) continue;
    nodes.push(node);
    visibleIds.add(node.id);
  }
  const overlaySet = new Set(overlayIds);
  const edges = input.edges.filter((edge) => {
    if (!visibleIds.has(edge.from) || !visibleIds.has(edge.to)) return false;
    if (edge.kind === "ask" && overlaySet.has(edge.to)) return false;
    return true;
  });
  return { nodes, edges, paragraphCounts, sectionCounts, overlayIds, expandedIds };
}
