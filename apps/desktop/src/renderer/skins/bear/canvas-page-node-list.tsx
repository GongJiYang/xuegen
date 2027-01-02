/* eslint-disable react-hooks/refs */
import { useMemo, useRef, useState, type JSX, type MouseEvent as ReactMouseEvent } from "react";
import type { MaterialSplitOutcome } from "./material-node.js";
import { MATERIAL_WIDTH } from "@shared/material.js";
import type { CanvasPageNode } from "../../core/canvas/page-model.js";
import type { CanvasStack } from "../../core/canvas/stack.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import { farOverlayForNode } from "../../core/canvas/page-far.js";
import type { LessonCardMeta, SectionProgress } from "../../core/canvas/teach-view.js";
import type { AiLinkInfo } from "../../core/canvas/link-view.js";
import { cardPendingNext, sameMeta, sameProgress, stableLink } from "./canvas-page-node-cache.js";
import type { MaterialPlaceholder } from "./canvas-material-add.js";
import { MaterialPlaceholderCard } from "./canvas-material-parts.js";
import type { MaterialListStore, MaterialListUiState } from "./material-sections.js";
import { CanvasTeachSkeleton } from "./canvas-lesson-node.js";
import { CanvasAnswerSkeleton, type AnswerSkeletonView } from "./canvas-answer-node.js";
import { CanvasPageCard } from "./canvas-page-card.js";
import type { TeachSkeletonView } from "./canvas-page-teach-skeletons.js";
import type { CanvasPageConcepts } from "./canvas-page-concepts.js";
import type { FoldBinding } from "../../core/canvas/fold-view.js";

interface ZState {
  map: Map<string, number>;
  order: string[];
  max: number;
}

function advanceZ(prev: ZState, orderedIds: readonly string[]): ZState {
  const present = new Set(orderedIds);
  const sameOrder =
    prev.order.length === orderedIds.length && orderedIds.every((id, index) => id === prev.order[index]);
  let map = prev.map;
  let max = prev.max;
  let changed = !sameOrder;
  const copyMap = (): void => {
    if (map === prev.map) map = new Map(prev.map);
  };
  for (const id of prev.map.keys()) {
    if (present.has(id)) continue;
    copyMap();
    map.delete(id);
    changed = true;
  }
  const prevIndex = new Map(prev.order.map((id, index) => [id, index]));
  for (const id of orderedIds) {
    if (!map.has(id)) {
      copyMap();
      max += 1;
      map.set(id, max);
      changed = true;
    }
  }
  orderedIds.forEach((id, index) => {
    const previous = prevIndex.get(id);
    if (previous === undefined || index <= previous) return;
    copyMap();
    max += 1;
    map.set(id, max);
    changed = true;
  });
  if (!changed) return prev;
  return { map, order: [...orderedIds], max };
}

export function CanvasPageNodeList({
  nodes,
  sizes,
  selectedIds,
  measure,
  onSlotClick,
  onEditNote,
  onRemoveNode,
  openMaterial,
  splitMaterial,
  placeholders,
  dismissPlaceholder,
  stacks,
  movingIds,
  viewScale,
  far,
  onExpandStack,
  canvasId,
  teachVersion,
  sectionProgressByMaterial,
  lessonMeta,
  skeletons,
  onTeachSection,
  onShowSection,
  onNextCard,
  onRetryTeach,
  onDismissTeach,
  onRevealBlock,
  onLearn,
  answerSkeletons,
  onRetryAnswer,
  onDismissAnswer,
  aiLinks,
  freshEdges,
  onSelectLink,
  concepts,
  onShowConcept,
  fold,
  viewOnly = false,
}: {
  nodes: readonly CanvasPageNode[];
  sizes: ReadonlyMap<string, CanvasSize>;
  selectedIds: readonly string[];
  measure: (id: string, element: HTMLElement) => void;
  onSlotClick: (event: ReactMouseEvent<HTMLDivElement>) => void;
  onEditNote: (id: string, text: string) => void;
  onRemoveNode: (id: string) => void;
  openMaterial: (file: string) => void;
  splitMaterial: (nodeId: string) => Promise<MaterialSplitOutcome>;
  placeholders: readonly MaterialPlaceholder[];
  dismissPlaceholder: (key: string) => void;
  stacks: readonly CanvasStack[];
  movingIds: ReadonlySet<string>;
  viewScale: number;
  far: boolean;
  onExpandStack: (topId: string) => void;
  canvasId: string;
  teachVersion: number;
  sectionProgressByMaterial: ReadonlyMap<string, Record<string, SectionProgress>>;
  lessonMeta: ReadonlyMap<string, LessonCardMeta>;
  skeletons: readonly TeachSkeletonView[];
  onTeachSection: (materialId: string, sectionId: string) => void;
  onShowSection: (materialId: string, sectionId: string) => void;
  onNextCard: (materialId: string, sectionId: string) => void;
  onRetryTeach: (materialId: string, sectionId: string) => void;
  onDismissTeach: (materialId: string, sectionId: string) => void;
  onRevealBlock?: ((nodeId: string) => void) | undefined;
  onLearn?: ((nodeId: string) => void) | undefined;
  answerSkeletons: readonly AnswerSkeletonView[];
  onRetryAnswer: (key: string) => void;
  onDismissAnswer: (key: string) => void;
  aiLinks: ReadonlyMap<string, AiLinkInfo>;
  freshEdges: ReadonlySet<string>;
  onSelectLink?: ((linkId: string, nodeId: string) => void) | undefined;
  concepts: CanvasPageConcepts;
  onShowConcept: (nodeId: string) => void;
  fold?: FoldBinding | undefined;
  viewOnly?: boolean | undefined;
}): JSX.Element {
  const ids = nodes.map((entry) => entry.id);
  const [domOrder, setDomOrder] = useState<string[]>(() => ids);
  const listStateRef = useRef(new Map<string, MaterialListUiState>());
  const listStore = useMemo<MaterialListStore>(
    () => ({
      get: (materialId) => listStateRef.current.get(materialId),
      set: (materialId, state) => {
        listStateRef.current.set(materialId, state);
      },
    }),
    [],
  );
  const progressCache = useRef(new Map<string, Readonly<Record<string, SectionProgress>>>());
  const metaCache = useRef(new Map<string, LessonCardMeta>());
  const linkCache = useRef(new Map<string, AiLinkInfo>());
  const present = new Set(ids);
  const kept = domOrder.filter((id) => present.has(id));
  const keptSet = new Set(kept);
  const added = ids.filter((id) => !keptSet.has(id));
  const nextOrder = [...kept, ...added];
  if (nextOrder.length !== domOrder.length || nextOrder.some((id, index) => id !== domOrder[index])) {
    setDomOrder(nextOrder);
  }
  const nodeById = new Map(nodes.map((entry) => [entry.id, entry]));
  const orderedNodes = nextOrder.flatMap((id) => {
    const entry = nodeById.get(id);
    return entry === undefined ? [] : [entry];
  });
  const [storedZ, setStoredZ] = useState<ZState>(() => ({ map: new Map(), order: [], max: 0 }));
  const orderedIds = orderedNodes.map((entry) => entry.id);
  const zState = advanceZ(storedZ, orderedIds);
  if (zState !== storedZ) setStoredZ(zState);
  const selectedZ = zState.max + 1;
  const stackByTop = new Map(stacks.map((stack) => [stack.top, stack]));
  return (
    <>
      {orderedNodes.map((entry) => {
        const stack = stackByTop.get(entry.id);
        const below = stack === undefined ? 0 : stack.members.length - 1;
        const nextProgress = sectionProgressByMaterial.get(entry.id);
        let progress = nextProgress;
        if (nextProgress !== undefined) {
          const cached = progressCache.current.get(entry.id);
          if (cached !== undefined && sameProgress(cached, nextProgress)) progress = cached;
          else progressCache.current.set(entry.id, nextProgress);
        }
        const nextMeta = lessonMeta.get(entry.id);
        let meta = nextMeta;
        if (nextMeta !== undefined) {
          const cached = metaCache.current.get(entry.id);
          if (cached !== undefined && sameMeta(cached, nextMeta)) meta = cached;
          else metaCache.current.set(entry.id, nextMeta);
        }
        const link = stableLink(linkCache.current, entry.id, aiLinks.get(entry.id));
        const pendingNext = cardPendingNext(canvasId, meta);
        let farTitleLines: number | undefined;
        let farTitleSmall: boolean | undefined;
        let farBodyLines: number | undefined;
        let farMetaText: string | undefined;
        if (far) {
          const size = sizes.get(entry.id);
          const overlay = farOverlayForNode({
            node: entry.doc,
            cardWidth: size?.w ?? entry.doc.width,
            cardHeight: size?.h ?? entry.doc.height,
            scale: viewScale,
            progress: sectionProgressByMaterial.get(entry.id) ?? {},
          });
          if (overlay !== null) {
            farTitleLines = overlay.farTitleLines;
            farTitleSmall = overlay.farTitleSmall;
            farBodyLines = overlay.farBodyLines;
            farMetaText = overlay.farMetaText;
          }
        }
        return (
          <CanvasPageCard
            key={entry.id}
            node={entry.doc}
            farTitleLines={farTitleLines}
            farTitleSmall={farTitleSmall}
            farBodyLines={farBodyLines}
            farMetaText={farMetaText}
            selected={selectedIds.includes(entry.id)}
            color={entry.color}
            zIndex={selectedIds.includes(entry.id) ? selectedZ : (zState.map.get(entry.id) ?? 1)}
            moving={movingIds.has(entry.id)}
            hidden={!sizes.has(entry.id)}
            stackBelow={below}
            viewScale={below > 0 ? (far ? 0.3 : viewScale) : 1}
            far={far}
            canvasId={canvasId}
            teachVersion={teachVersion}
            sectionProgress={progress}
            lessonMeta={meta}
            pendingNext={pendingNext}
            onMeasure={measure}
            onClick={onSlotClick}
            onEditNote={onEditNote}
            onRemove={onRemoveNode}
            onOpenMaterial={openMaterial}
            onSplitMaterial={splitMaterial}
            onExpandStack={onExpandStack}
            onTeachSection={onTeachSection}
            onShowSection={onShowSection}
            onNextCard={onNextCard}
            onRevealBlock={onRevealBlock}
            onLearn={onLearn}
            listStore={listStore}
            link={link}
            linkFresh={link !== undefined && freshEdges.has(link.edgeId)}
            onSelectLink={viewOnly ? undefined : onSelectLink}
            conceptTone={concepts.tones.get(entry.id)}
            conceptMaterialFile={concepts.materials.get(entry.id)?.file ?? null}
            conceptMaterialKind={concepts.materials.get(entry.id)?.kind ?? null}
            conceptSessionFile={concepts.sessions.get(entry.id) ?? null}
            foldInfo={fold?.foldInfos?.get(entry.id)} foldVisible={fold?.visibleIds?.has(entry.id)}
            onToggleFold={fold?.onToggleFold} onRetryFold={fold?.onRetryFold} onCheckFold={fold?.onCheckFold} onFoldNotify={fold?.onNotify} onMakeCards={entry.doc.xuegen.kind === "fold" ? fold?.onMakeCards : undefined} agentReady={entry.doc.xuegen.kind === "fold" ? fold?.agentReady : undefined}
            viewOnly={viewOnly}
            sectionConcepts={concepts.sectionConcepts.get(entry.id)}
            onShowConcept={onShowConcept}
            onSetConceptOpen={concepts.onSetOpen}
            onOpenSession={concepts.onOpenSession}
            onRelated={concepts.onRelated}
          />
        );
      })}
      {skeletons.map((skeleton) => (
        <CanvasTeachSkeleton
          key={skeleton.key}
          skeleton={skeleton}
          onRetry={() => onRetryTeach(skeleton.materialId, skeleton.sectionId)}
          onDismiss={() => onDismissTeach(skeleton.materialId, skeleton.sectionId)}
        />
      ))}
      {answerSkeletons.map((skeleton) => (
        <CanvasAnswerSkeleton
          key={skeleton.key}
          skeleton={skeleton}
          onRetry={() => onRetryAnswer(skeleton.key)}
          onDismiss={() => onDismissAnswer(skeleton.key)}
        />
      ))}
      {placeholders.map((placeholder) => (
        <div
          key={placeholder.key}
          className="bear-canvas-slot"
          style={{ left: placeholder.x, top: placeholder.y, width: MATERIAL_WIDTH }}
          data-placeholder-slot={placeholder.key}
        >
          <MaterialPlaceholderCard
            title={placeholder.title}
            status={placeholder.status}
            error={placeholder.error}
            onDismiss={() => dismissPlaceholder(placeholder.key)}
          />
        </div>
      ))}
    </>
  );
}
