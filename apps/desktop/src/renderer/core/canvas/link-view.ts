import type { CanvasDoc, CanvasDocEdge } from "@shared/canvas-doc.js";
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

export {
  whyAnchor,
  whyBadgeRect,
  whyLineAvoid,
  whyMidPlace,
  type WhyAnchorInput,
  type WhyAnchorTarget,
  type WhyAvoid,
  type WhyBadgeRect,
  type WhyMidPlaceInput,
  type WhyMidPlacement,
  type WhyPoint,
} from "./why-place.js";
