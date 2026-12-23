import { memo, type JSX, type MouseEvent as ReactMouseEvent } from "react";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { CanvasColor } from "@shared/lesson-canvas.js";
import { materialOf } from "../../core/canvas/material-view.js";
import { pageNoteOf } from "../../core/canvas/page-model.js";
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
  listStore?: MaterialListStore | undefined;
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
  listStore,
}: CanvasPageCardProps): JSX.Element {
  const note = pageNoteOf(node);
  const lesson = lessonCardOf(node);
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
          />
        ) : lesson !== null ? (
          <LessonNode
            node={node}
            data={lesson}
            meta={lessonMeta ?? fallbackMeta(node, lesson)}
            selected={selected}
            color={color}
            pendingNext={pendingNext}
            onOpen={onOpenMaterial}
            onNext={onNextCard}
          />
        ) : (
          <ReadOnlyNode node={node} color={color} selected={selected} />
        )
      ) : (
        <NoteNode
          note={note}
          selected={selected}
          color={color}
          label={canvasStrings.note}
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
});
