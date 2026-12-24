import type { CanvasDoc, CanvasDocNode } from "../../shared/canvas-doc.js";
import { answerXuegenFrom } from "../../shared/canvas-ask.js";
import { isCardNode } from "../../shared/canvas-concept.js";

export interface LinkedCardText {
  title: string;
  text: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function nodeTitle(node: CanvasDocNode): string {
  if (node.xuegen.kind === "card") {
    const card = node.xuegen.card;
    if (isRecord(card) && typeof card.title === "string") return card.title;
  }
  if (node.xuegen.kind === "answer") {
    const answer = answerXuegenFrom(node.xuegen);
    if (answer !== null) return answer.answer.title;
  }
  if (node.xuegen.kind === "concept" && typeof node.xuegen.title === "string") return node.xuegen.title;
  if (node.xuegen.kind === "material" && typeof node.xuegen.title === "string") return node.xuegen.title;
  const firstLine = (node.text ?? "").split("\n").find((line) => line.trim() !== "");
  return firstLine?.trim() ?? "卡片";
}

export function nodeSummary(node: CanvasDocNode): string {
  if (typeof node.xuegen.summary === "string") return node.xuegen.summary;
  return "";
}

export function linkedCardsFor(
  doc: CanvasDoc,
  nodeId: string,
  options: { includeFlow?: boolean; includeNotes?: boolean; limit?: number } = {},
): LinkedCardText[] {
  const limit = options.limit ?? 3;
  const seen = new Set<string>();
  const out: LinkedCardText[] = [];
  for (const edge of doc.edges) {
    if (options.includeFlow !== true && edge.xuegen.by !== "user" && edge.xuegen.by !== "ai") continue;
    if (edge.fromNode !== nodeId && edge.toNode !== nodeId) continue;
    const otherId = edge.fromNode === nodeId ? edge.toNode : edge.fromNode;
    if (seen.has(otherId)) continue;
    seen.add(otherId);
    const node = doc.nodes.find((item) => item.id === otherId);
    if (node === undefined) continue;
    if (node.xuegen.kind === "note") {
      if (options.includeNotes !== true) continue;
      if ((node.text ?? "").trim() === "") continue;
    } else if (!isCardNode(node)) {
      continue;
    }
    out.push({ title: nodeTitle(node), text: node.text ?? "" });
    if (out.length >= limit) break;
  }
  return out;
}

export function linkedNotesFor(
  doc: CanvasDoc,
  nodeIds: readonly string[],
  limit = 3,
): LinkedCardText[] {
  const seen = new Set<string>();
  const out: LinkedCardText[] = [];
  for (let index = nodeIds.length - 1; index >= 0; index -= 1) {
    const nodeId = nodeIds[index];
    if (nodeId === undefined) continue;
    for (const edge of doc.edges) {
      if (edge.xuegen.by !== "user" && edge.xuegen.by !== "ai") continue;
      if (edge.fromNode !== nodeId && edge.toNode !== nodeId) continue;
      const otherId = edge.fromNode === nodeId ? edge.toNode : edge.fromNode;
      if (seen.has(otherId)) continue;
      const node = doc.nodes.find((item) => item.id === otherId);
      if (node === undefined || node.xuegen.kind !== "note") continue;
      if ((node.text ?? "").trim() === "") continue;
      seen.add(otherId);
      out.push({ title: nodeTitle(node), text: node.text ?? "" });
      if (out.length >= limit) return out;
    }
  }
  return out;
}
