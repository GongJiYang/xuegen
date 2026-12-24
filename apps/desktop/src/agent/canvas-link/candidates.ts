import type { CanvasDoc, CanvasDocNode } from "../../shared/canvas-doc.js";
import { LINK_PER_SECTION_MAX } from "../../shared/canvas-link.js";
import { isCardKind, isCardNode } from "../../shared/canvas-concept.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sourceOf(node: CanvasDocNode): Record<string, unknown> {
  const source = node.xuegen.source;
  return isRecord(source) ? source : {};
}

interface CardSourceKey {
  material: string;
  section: string;
}

function cardSourceOf(node: CanvasDocNode): CardSourceKey | null {
  if (node.xuegen.kind !== "card") return null;
  const source = sourceOf(node);
  if (typeof source.material !== "string" || typeof source.section !== "string") return null;
  if (source.material === "" || source.section === "") return null;
  return { material: source.material, section: source.section };
}

function sameCardSection(left: CardSourceKey | null, right: CardSourceKey | null): boolean {
  return (
    left !== null &&
    right !== null &&
    left.material === right.material &&
    left.section === right.section
  );
}

interface ConceptGroupKey {
  course: string;
  chapter: string | null;
}

function conceptGroupOf(node: CanvasDocNode): ConceptGroupKey | null {
  if (node.xuegen.kind !== "concept") return null;
  if (typeof node.xuegen.course !== "string" || node.xuegen.course === "") return null;
  const chapter = typeof node.xuegen.chapter === "string" ? node.xuegen.chapter : null;
  return { course: node.xuegen.course, chapter };
}

function sameConceptGroup(left: ConceptGroupKey | null, right: ConceptGroupKey | null): boolean {
  return left !== null && right !== null && left.course === right.course && left.chapter === right.chapter;
}

function conceptGroupIds(doc: CanvasDoc, node: CanvasDocNode): Set<string> {
  const ids = new Set<string>([node.id]);
  const own = conceptGroupOf(node);
  if (own === null) return ids;
  for (const other of doc.nodes) {
    if (other.xuegen.kind !== "concept") continue;
    if (sameConceptGroup(own, conceptGroupOf(other))) ids.add(other.id);
  }
  return ids;
}

function cardGroupIds(doc: CanvasDoc, node: CanvasDocNode): Set<string> {
  const ids = new Set<string>([node.id]);
  const own = cardSourceOf(node);
  if (own === null) return ids;
  for (const other of doc.nodes) {
    if (other.xuegen.kind !== "card") continue;
    if (sameCardSection(own, cardSourceOf(other))) ids.add(other.id);
  }
  return ids;
}

function answerTopId(doc: CanvasDoc, node: CanvasDocNode): string {
  const byId = new Map(doc.nodes.map((item) => [item.id, item]));
  const seen = new Set<string>();
  let current = node;
  let topId = node.id;
  for (;;) {
    if (seen.has(current.id)) return topId;
    seen.add(current.id);
    if (current.xuegen.kind !== "answer") return current.id;
    const source = sourceOf(current);
    const nextId = typeof source.node === "string" && source.node !== "" ? source.node : null;
    if (nextId === null) return current.id;
    const next = byId.get(nextId);
    if (next === undefined) return current.id;
    if (next.xuegen.kind !== "answer") return next.id;
    current = next;
    topId = next.id;
  }
}

function answerGroupIds(doc: CanvasDoc, node: CanvasDocNode): Set<string> {
  const top = answerTopId(doc, node);
  const ids = new Set<string>([node.id]);
  for (const other of doc.nodes) {
    if (other.xuegen.kind !== "answer") continue;
    if (answerTopId(doc, other) === top) ids.add(other.id);
  }
  return ids;
}

function groupAiEdgeCount(doc: CanvasDoc, groupIds: Set<string>): number {
  return doc.edges.filter(
    (edge) => edge.xuegen.by === "ai" && groupIds.has(edge.toNode),
  ).length;
}

function connectedTo(doc: CanvasDoc, nodeId: string): Set<string> {
  const ids = new Set<string>();
  for (const edge of doc.edges) {
    if (edge.fromNode === nodeId) ids.add(edge.toNode);
    if (edge.toNode === nodeId) ids.add(edge.fromNode);
  }
  return ids;
}

function hasAiEdgeToGroup(
  doc: CanvasDoc,
  candidateId: string,
  groupIds: Set<string>,
): boolean {
  return doc.edges.some(
    (edge) =>
      edge.xuegen.by === "ai" &&
      ((edge.fromNode === candidateId && groupIds.has(edge.toNode)) ||
        (edge.toNode === candidateId && groupIds.has(edge.fromNode))),
  );
}

export function linkCandidates(doc: CanvasDoc, node: CanvasDocNode): CanvasDocNode[] {
  if (!isCardKind(node.xuegen.kind)) return [];
  const groupIds =
    node.xuegen.kind === "card"
      ? cardGroupIds(doc, node)
      : node.xuegen.kind === "concept"
        ? conceptGroupIds(doc, node)
        : answerGroupIds(doc, node);
  if (groupAiEdgeCount(doc, groupIds) >= LINK_PER_SECTION_MAX) return [];
  const connected = connectedTo(doc, node.id);
  const ownCardSource = node.xuegen.kind === "card" ? cardSourceOf(node) : null;
  const ownConceptGroup = node.xuegen.kind === "concept" ? conceptGroupOf(node) : null;
  const answerTop = node.xuegen.kind === "answer" ? answerTopId(doc, node) : null;
  const out: CanvasDocNode[] = [];
  for (const candidate of doc.nodes) {
    if (!isCardNode(candidate)) continue;
    if (candidate.id === node.id) continue;
    if (connected.has(candidate.id)) continue;
    if (node.xuegen.kind === "card") {
      if (
        candidate.xuegen.kind === "card" &&
        sameCardSection(ownCardSource, cardSourceOf(candidate))
      ) {
        continue;
      }
    } else if (node.xuegen.kind === "concept") {
      if (
        candidate.xuegen.kind === "concept" &&
        sameConceptGroup(ownConceptGroup, conceptGroupOf(candidate))
      ) {
        continue;
      }
    } else {
      if (candidate.id === answerTop) continue;
      if (candidate.xuegen.kind === "answer" && answerTopId(doc, candidate) === answerTop) {
        continue;
      }
    }
    if (hasAiEdgeToGroup(doc, candidate.id, groupIds)) continue;
    out.push(candidate);
  }
  return out;
}
