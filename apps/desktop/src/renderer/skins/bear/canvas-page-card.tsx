import { memo, type JSX, type MouseEvent as ReactMouseEvent } from "react";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import { answerXuegenFrom } from "@shared/canvas-ask.js";
import { CONCEPT_WIDTH } from "@shared/canvas-concept.js";
import type { CanvasColor } from "@shared/lesson-canvas.js";
import { isFoldNode } from "@shared/canvas-fold.js";
import { isLessonTarget } from "@shared/canvas-teach.js";
import type { SectionTone } from "@shared/canvas-tone.js";
import type { MaterialKind } from "../../core/canvas/material-view.js";
import type { FoldCardInfo } from "../../core/canvas/fold-view.js";
import { conceptOf } from "../../core/canvas/concept-view.js";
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
import { ConceptNode } from "./canvas-concept-node.js";
import { CanvasFoldNode } from "./canvas-fold-node.js";
import { LessonNode } from "./canvas-lesson-node.js";
import { AnswerNode } from "./canvas-answer-node.js";
import { NoteNode } from "./canvas-nodes.js";
import { ReadOnlyNode } from "./canvas-page-nodes.js";
import { NodeSlot } from "./canvas-view-parts.js";
import { canvasPageCardPropsEqual } from "./canvas-page-card-equal.js";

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
  conceptTone?: SectionTone | undefined;
  conceptMaterialFile?: string | null | undefined;
  conceptMaterialKind?: MaterialKind | null | undefined;
  conceptSessionFile?: string | null | undefined;
  foldInfo?: FoldCardInfo | undefined;
  foldVisible?: boolean | undefined;
  onToggleFold?: ((id: string, open: boolean) => void) | undefined;
  onRetryFold?: ((key: string) => Promise<void> | void) | undefined;
  onCheckFold?: ((key: string) => void) | undefined;
  viewOnly?: boolean | undefined;
  sectionConcepts?: ReadonlyMap<string, CanvasDocNode> | undefined;
  onShowConcept?: ((nodeId: string) => void) | undefined;
  onSetConceptOpen?: ((id: string, open: boolean) => void) | undefined;
  onOpenSession?: ((file: string) => void) | undefined;
  onRelated?: ((id: string, links: readonly string[]) => void) | undefined;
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
    lessonKey: typeof node.xuegen.lesson === "string" ? node.xuegen.lesson : null,
    lessonId: null,
    lessonLabel: null,
    lessonLast: false,
    lessonDone: false,
    lessonMissing: [],
    lessonNoBook: isLessonTarget(data.source.material, data.source.section, data.source.section),
    lessonNextTarget: null,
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
  conceptTone,
  conceptMaterialFile,
  conceptMaterialKind,
  conceptSessionFile,
  foldInfo,
  foldVisible,
  onToggleFold,
  onRetryFold,
  onCheckFold,
  viewOnly = false,
  sectionConcepts,
  onShowConcept,
  onSetConceptOpen,
  onOpenSession,
  onRelated,
}: CanvasPageCardProps): JSX.Element {
  const note = pageNoteOf(node);
  const lesson = lessonCardOf(node);
  const answer = answerXuegenFrom(node.xuegen);
  const concept = conceptOf(node);
  const fold = isFoldNode(node);
  return (
    <NodeSlot
      id={node.id}
      left={node.x}
      top={node.y}
      width={note?.shape === "pill" ? CONCEPT_WIDTH : node.width}
      hidden={hidden}
      selected={selected}
      moving={moving}
      far={far}
      zIndex={zIndex}
      onMeasure={onMeasure}
      onClick={onClick}
    >
      {note === null ? (
        fold && foldInfo !== undefined ? (
          <CanvasFoldNode
            canvasId={canvasId}
            node={node}
            info={foldInfo}
            selected={selected}
            color={color}
            visible={foldVisible}
            far={far}
            viewOnly={viewOnly}
            onToggle={(open) => onToggleFold?.(node.id, open)}
            onRetryFold={onRetryFold}
            onCheckFold={onCheckFold}
          />
        ) : materialOf(node) !== null ? (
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
            sectionConcepts={sectionConcepts}
            onShowConcept={onShowConcept}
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
        ) : concept !== null ? (
          <ConceptNode
            node={node}
            selected={selected}
            color={color}
            tone={conceptTone ?? 1}
            far={far}
            farTitleLines={farTitleLines}
            farTitleSmall={farTitleSmall}
            farSummaryLines={farBodyLines}
            materialFile={conceptMaterialFile ?? null}
            materialKind={conceptMaterialKind ?? null}
            sessionFile={conceptSessionFile ?? null}
            link={link}
            linkFresh={linkFresh}
            onSelectLink={onSelectLink}
            onOpenMaterial={onOpenMaterial}
            onOpenSession={onOpenSession}
            onSetOpen={onSetConceptOpen}
            onRemove={onRemove}
            onRelated={onRelated}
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
          viewOnly={viewOnly}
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
