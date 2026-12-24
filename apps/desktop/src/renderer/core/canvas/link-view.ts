import type { CanvasDoc, CanvasDocEdge } from "@shared/canvas-doc.js";
import type { CanvasInsets } from "../lesson-canvas/viewport.js";
import { cardTitleForAsk } from "./ask-view.js";

export interface AiLinkInfo {
  edgeId: string;
  label: string;
  otherId: string;
  otherTitle: string;
  count: number;
}

interface BestLink {
  edge: CanvasDocEdge;
  otherId: string;
  at: string;
}

function atOf(edge: CanvasDocEdge): string {
  const value = edge.xuegen.at;
  return typeof value === "string" ? value : "";
}

export function aiLinksByNode(doc: CanvasDoc): Map<string, AiLinkInfo> {
  const titles = new Map<string, string>();
  for (const node of doc.nodes) {
    const title = cardTitleForAsk(node);
    titles.set(node.id, title ?? "");
  }
  const best = new Map<string, BestLink>();
  const counts = new Map<string, number>();
  for (const edge of doc.edges) {
    if (edge.xuegen.by !== "ai") continue;
    const at = atOf(edge);
    for (const [self, other] of [
      [edge.fromNode, edge.toNode],
      [edge.toNode, edge.fromNode],
    ] as const) {
      counts.set(self, (counts.get(self) ?? 0) + 1);
      const current = best.get(self);
      if (current !== undefined && at < current.at) continue;
      best.set(self, { edge, otherId: other, at });
    }
  }
  const out = new Map<string, AiLinkInfo>();
  for (const [nodeId, entry] of best) {
    out.set(nodeId, {
      edgeId: entry.edge.id,
      label: entry.edge.label ?? "",
      otherId: entry.otherId,
      otherTitle: titles.get(entry.otherId) ?? "",
      count: counts.get(nodeId) ?? 1,
    });
  }
  return out;
}

export function aiLinkOther(edge: CanvasDocEdge, originNodeId: string | null): string {
  if (originNodeId === edge.fromNode) return edge.toNode;
  if (originNodeId === edge.toNode) return edge.fromNode;
  return edge.fromNode;
}

export function truncateLinkTitle(title: string, max = 12): string {
  const chars = [...title];
  if (chars.length <= max) return title;
  return `${chars.slice(0, max - 1).join("")}…`;
}

export interface WhyBadgeRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type WhyAnchorTarget =
  | { mid: { x: number; y: number } }
  | { badge: WhyBadgeRect };

export type WhyAnchorInput =
  | {
      mid: { x: number; y: number };
      size: { w: number; h: number };
      viewport: { w: number; h: number };
      insets: CanvasInsets;
    }
  | {
      badge: WhyBadgeRect;
      size: { w: number; h: number };
      viewport: { w: number; h: number };
      insets: CanvasInsets;
    };

export function whyBadgeRect(input: {
  origin: { x: number; y: number };
  offset: WhyBadgeRect;
  view: { x: number; y: number; scale: number };
}): WhyBadgeRect {
  const { origin, offset, view } = input;
  return {
    left: (origin.x + offset.left) * view.scale + view.x,
    right: (origin.x + offset.right) * view.scale + view.x,
    top: (origin.y + offset.top) * view.scale + view.y,
    bottom: (origin.y + offset.bottom) * view.scale + view.y,
  };
}

export function whyAnchor(input: WhyAnchorInput): { left: number; top: number } {
  const { size, viewport, insets } = input;
  const gap = 8;
  const minLeft = insets.left;
  const maxLeft = Math.max(minLeft, viewport.w - insets.right - size.w);
  const minTop = insets.top;
  const maxTop = Math.max(minTop, viewport.h - insets.bottom - size.h);
  let cardLeft: number;
  let cardTop: number;
  if ("badge" in input) {
    const { badge } = input;
    cardLeft = Math.min(Math.max(badge.right - size.w, minLeft), maxLeft);
    const below = badge.bottom + gap;
    const above = badge.top - gap - size.h;
    cardTop = below + size.h > viewport.h - insets.bottom ? above : below;
    cardTop = Math.min(Math.max(cardTop, minTop), maxTop);
  } else {
    const { mid } = input;
    cardLeft = Math.min(Math.max(mid.x - size.w / 2, minLeft), maxLeft);
    cardTop = Math.min(Math.max(mid.y - gap - size.h, minTop), maxTop);
  }
  return { left: cardLeft + size.w / 2, top: cardTop + size.h + gap };
}
