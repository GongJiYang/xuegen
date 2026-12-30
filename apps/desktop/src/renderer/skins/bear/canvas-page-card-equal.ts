import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { CanvasPageCardProps } from "./canvas-page-card.js";

function sameSectionConcepts(
  left: ReadonlyMap<string, CanvasDocNode> | undefined,
  right: ReadonlyMap<string, CanvasDocNode> | undefined,
): boolean {
  if (left === right) return true;
  if (left === undefined || right === undefined || left.size !== right.size) return false;
  for (const [key, value] of left) {
    if (right.get(key) !== value) return false;
  }
  return true;
}

export function canvasPageCardPropsEqual(left: CanvasPageCardProps, right: CanvasPageCardProps): boolean {
  if (left === right) return true;
  if (left.node !== right.node) return false;
  if (left.selected !== right.selected || left.color !== right.color) return false;
  if (left.zIndex !== right.zIndex || left.moving !== right.moving || left.hidden !== right.hidden) return false;
  if (left.stackBelow !== right.stackBelow || left.far !== right.far) return false;
  if (
    left.farTitleLines !== right.farTitleLines ||
    left.farTitleSmall !== right.farTitleSmall ||
    left.farBodyLines !== right.farBodyLines ||
    left.farMetaText !== right.farMetaText
  ) {
    return false;
  }
  if (left.stackBelow > 0 && left.viewScale !== right.viewScale) return false;
  if (left.viewOnly !== right.viewOnly) return false;
  if (left.canvasId !== right.canvasId || left.teachVersion !== right.teachVersion) return false;
  if (left.sectionProgress !== right.sectionProgress || left.lessonMeta !== right.lessonMeta) return false;
  if (left.pendingNext !== right.pendingNext || left.listStore !== right.listStore) return false;
  if (left.onMeasure !== right.onMeasure || left.onClick !== right.onClick) return false;
  if (left.onEditNote !== right.onEditNote || left.onRemove !== right.onRemove) return false;
  if (left.onOpenMaterial !== right.onOpenMaterial || left.onSplitMaterial !== right.onSplitMaterial) return false;
  if (left.onExpandStack !== right.onExpandStack) return false;
  if (left.onTeachSection !== right.onTeachSection || left.onShowSection !== right.onShowSection) return false;
  if (left.onNextCard !== right.onNextCard) return false;
  if (left.onRevealBlock !== right.onRevealBlock) return false;
  if (left.onLearn !== right.onLearn) return false;
  if (left.link !== right.link || left.linkFresh !== right.linkFresh) return false;
  if (left.onSelectLink !== right.onSelectLink) return false;
  if (left.conceptTone !== right.conceptTone) return false;
  if (left.foldInfo !== right.foldInfo || left.foldVisible !== right.foldVisible) return false;
  if (left.onToggleFold !== right.onToggleFold || left.onRetryFold !== right.onRetryFold) return false;
  if (left.onCheckFold !== right.onCheckFold) return false;
  if (left.onFoldNotify !== right.onFoldNotify) return false;
  if (left.onMakeCards !== right.onMakeCards || left.agentReady !== right.agentReady) return false;
  if (
    left.conceptMaterialFile !== right.conceptMaterialFile ||
    left.conceptMaterialKind !== right.conceptMaterialKind ||
    left.conceptSessionFile !== right.conceptSessionFile
  ) {
    return false;
  }
  if (!sameSectionConcepts(left.sectionConcepts, right.sectionConcepts)) return false;
  if (left.onShowConcept !== right.onShowConcept) return false;
  if (left.onSetConceptOpen !== right.onSetConceptOpen) return false;
  if (left.onOpenSession !== right.onOpenSession) return false;
  if (left.onRelated !== right.onRelated) return false;
  return true;
}
