import { memo, type JSX, type MouseEvent as ReactMouseEvent } from "react";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import { answerXuegenFrom } from "@shared/canvas-ask.js";
import type { CanvasColor } from "@shared/lesson-canvas.js";
import { materialOf } from "../../core/canvas/material-view.js";
import { pageNoteOf } from "../../core/canvas/page-model.js";
import type { AiLinkInfo } from "../../core/canvas/link-view.js";
import { stackCapsuleScale } from "../../core/canvas/stack.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import {
  lessonCardOf,
  type LessonCardMeta,
  type SectionProgress,
} from "../../core/canvas/teach-view.js";
import { MaterialNode, type MaterialSplitOutcome } from "./material-node.js";
import type { MaterialListStore } from "./material-sections.js";
import { LessonNode } from "./canvas-lesson-node.js";
import { AnswerNode } from "./canvas-answer-node.js";
import { NoteNode } from "./canvas-nodes.js";
import { ReadOnlyNode } from "./canvas-page-nodes.js";
import { NodeSlot } from "./canvas-view-parts.js";

export interface CanvasPageCardProps {
  node: CanvasDocNode;
  selected: boolean;
  color: CanvasColor | null;
  zIndex: number;
  moving: boolean;
  hidden: boolean;
  stackBelow: number;
  viewScale: number;
  far: boolean;
  farTitleLines?: number | undefined;
  farTitleSmall?: boolean | undefined;
  farBodyLines?: number | undefined;
  farMetaText?: string | undefined;
  canvasId: string;
  teachVersion: number;
  sectionProgress?: Readonly<Record<string, SectionProgress>> | undefined;
  lessonMeta?: LessonCardMeta | undefined;
  pendingNext: boolean;
  onMeasure: (id: string, element: HTMLElement) => void;
  onClick: (event: ReactMouseEvent<HTMLDivElement>) => void;
  onEditNote: (id: string, text: string) => void;
  onRemove: (id: string) => void;
  onOpenMaterial: (file: string) => void;
  onSplitMaterial: (nodeId: string) => Promise<MaterialSplitOutcome>;
  onExpandStack: (topId: string) => void;
  onTeachSection: (materialId: string, sectionId: string) => void;
  onShowSection: (materialId: string, sectionId: string) => void;
  onNextCard: (materialId: string, sectionId: string) => void;
  onRevealBlock?: ((nodeId: string) => void) | undefined;
  onLearn?: ((nodeId: string) => void) | undefined;
  listStore?: MaterialListStore | undefined;
  link?: AiLinkInfo | undefined;
  linkFresh?: boolean | undefined;
  onSelectLink?: ((linkId: string, nodeId: string) => void) | undefined;
}

function fallbackMeta(node: CanvasDocNode, data: NonNullable<ReturnType<typeof lessonCardOf>>): LessonCardMeta {
  return {
    isNewest: true,
    sectionDone: false,
    sectionTitle: data.source.title,
    total: data.card.total ?? data.card.n,
    materialFile: null,
    materialId: data.source.material,
    sectionId: data.source.section,
    pagesLabel: null,
    materialKind: null,
    tone: 1,
  };
}

export const CanvasPageCard = memo(function CanvasPageCard({
  node,
  selected,
  color,
  zIndex,
  moving,
  hidden,
  stackBelow,
  viewScale,
  far,
  farTitleLines,
  farTitleSmall,
  farBodyLines,
  farMetaText,
  canvasId,
  teachVersion,
  sectionProgress,
  lessonMeta,
  pendingNext,
  onMeasure,
  onClick,
  onEditNote,
  onRemove,
  onOpenMaterial,
  onSplitMaterial,
  onExpandStack,
  onTeachSection,
  onShowSection,
  onNextCard,
  onRevealBlock,
  onLearn,
  listStore,
  link,
  linkFresh,
  onSelectLink,
}: CanvasPageCardProps): JSX.Element {
  const note = pageNoteOf(node);
  const lesson = lessonCardOf(node);
  const answer = answerXuegenFrom(node.xuegen);
  return (
    <NodeSlot
      id={node.id}
      left={node.x}
      top={node.y}
      width={node.width}
      hidden={hidden}
      selected={selected}
      moving={moving}
      far={far}
      zIndex={zIndex}
      onMeasure={onMeasure}
      onClick={onClick}
    >
      {note === null ? (
        materialOf(node) !== null ? (
          <MaterialNode
            node={node}
            selected={selected}
            color={color}
            canvasId={canvasId}
            teachVersion={teachVersion}
            sectionProgress={sectionProgress}
            onOpen={onOpenMaterial}
            onSplit={onSplitMaterial}
            onTeachSection={onTeachSection}
            onShowSection={onShowSection}
            listStore={listStore}
            far={far}
            farTitleLines={farTitleLines}
            farTitleSmall={farTitleSmall}
            farMetaLines={farBodyLines}
            farMetaText={farMetaText}
          />
        ) : lesson !== null ? (
          <LessonNode
            canvasId={canvasId}
            node={node}
            data={lesson}
            meta={lessonMeta ?? fallbackMeta(node, lesson)}
            selected={selected}
            color={color}
            pendingNext={pendingNext}
            far={far}
            farTitleLines={farTitleLines}
            farTitleSmall={farTitleSmall}
            farSummaryLines={farBodyLines}
            onOpen={onOpenMaterial}
            onNext={onNextCard}
            onRevealBlock={onRevealBlock}
            onLearn={onLearn}
            link={link}
            linkFresh={linkFresh}
            onSelectLink={onSelectLink}
          />
        ) : answer !== null ? (
          <AnswerNode
            node={node}
            data={answer}
            selected={selected}
            color={color}
            far={far}
            farTitleLines={farTitleLines}
            farTitleSmall={farTitleSmall}
            farSummaryLines={farBodyLines}
            link={link}
            linkFresh={linkFresh}
            onSelectLink={onSelectLink}
          />
        ) : (
          <ReadOnlyNode node={node} color={color} selected={selected} far={far} />
        )
      ) : (
        <NoteNode
          note={note}
          selected={selected}
          color={color}
          label={canvasStrings.note}
          far={far}
          onText={(text) => onEditNote(node.id, text)}
          onRemove={() => onRemove(node.id)}
        />
      )}
      {stackBelow > 0 && (
        <button
          type="button"
          className="bear-chip bear-canvas-stack-cap"
          aria-label={canvasStrings.stackCap(stackBelow)}
          style={{ transform: `scale(${stackCapsuleScale(viewScale)})` }}
          onClick={(event) => {
            event.stopPropagation();
            onExpandStack(node.id);
          }}
        >
          {`+${stackBelow}`}
        </button>
      )}
    </NodeSlot>
  );
}, canvasPageCardPropsEqual);

function canvasPageCardPropsEqual(left: CanvasPageCardProps, right: CanvasPageCardProps): boolean {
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
  return true;
}
