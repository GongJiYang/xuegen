import type { AiLinkInfo } from "../../core/canvas/link-view.js";
import type { LessonCardMeta, SectionProgress } from "../../core/canvas/teach-view.js";

function sameLink(left: AiLinkInfo, right: AiLinkInfo): boolean {
  return (
    left.edgeId === right.edgeId &&
    left.label === right.label &&
    left.otherId === right.otherId &&
    left.otherTitle === right.otherTitle &&
    left.count === right.count
  );
}

export function sameProgress(
  left: Readonly<Record<string, SectionProgress>>,
  right: Readonly<Record<string, SectionProgress>>,
): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function sameMeta(left: LessonCardMeta, right: LessonCardMeta): boolean {
  return (
    left.isNewest === right.isNewest &&
    left.sectionDone === right.sectionDone &&
    left.sectionTitle === right.sectionTitle &&
    left.total === right.total &&
    left.materialFile === right.materialFile &&
    left.materialId === right.materialId &&
    left.sectionId === right.sectionId &&
    left.pagesLabel === right.pagesLabel &&
    left.materialKind === right.materialKind &&
    left.tone === right.tone
  );
}

export function stableLink(
  cache: Map<string, AiLinkInfo>,
  nodeId: string,
  next: AiLinkInfo | undefined,
): AiLinkInfo | undefined {
  if (next === undefined) return undefined;
  const cached = cache.get(nodeId);
  if (cached !== undefined && sameLink(cached, next)) return cached;
  cache.set(nodeId, next);
  return next;
}
