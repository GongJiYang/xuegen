/* eslint-disable react-hooks/refs */
import { useMemo, useRef, useState, type JSX, type MouseEvent as ReactMouseEvent } from "react";
import type { MaterialSplitOutcome } from "./material-node.js";
import { MATERIAL_WIDTH } from "@shared/material.js";
import type { CanvasPageNode } from "../../core/canvas/page-model.js";
import type { CanvasStack } from "../../core/canvas/stack.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import {
  farLessonFit,
  farMaterialFit,
  fitFarMeta,
  lessonFarSummary,
  materialFarMeta,
  materialFarMetaShort,
} from "../../core/canvas/far-view.js";
import { materialOf } from "../../core/canvas/material-view.js";
import { getTeachRequest, teachKey } from "../../core/canvas/teach-store.js";
import { lessonCardOf, type LessonCardMeta, type SectionProgress } from "../../core/canvas/teach-view.js";
import type { MaterialPlaceholder } from "./canvas-material-add.js";
import { MaterialPlaceholderCard } from "./canvas-material-parts.js";
import type { MaterialListStore, MaterialListUiState } from "./material-sections.js";
import { CanvasTeachSkeleton } from "./canvas-lesson-node.js";
import { CanvasPageCard } from "./canvas-page-card.js";
import type { TeachSkeletonView } from "./canvas-page-teach-skeletons.js";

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

function sameProgress(
  left: Readonly<Record<string, SectionProgress>>,
  right: Readonly<Record<string, SectionProgress>>,
): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function sameMeta(left: LessonCardMeta, right: LessonCardMeta): boolean {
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

export function CanvasPageNodeList({
  nodes,
  sizes,
  selected,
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
}: {
  nodes: readonly CanvasPageNode[];
  sizes: ReadonlyMap<string, CanvasSize>;
  selected: string | null;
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
        const pendingNext =
          meta === undefined
            ? false
            : getTeachRequest(teachKey(canvasId, meta.materialId, meta.sectionId)).pendingNext;
        let farTitleLines: number | undefined;
        let farTitleSmall: boolean | undefined;
        let farBodyLines: number | undefined;
        let farMetaText: string | undefined;
        if (far) {
          const lesson = lessonCardOf(entry.doc);
          if (lesson !== null) {
            const fit = farLessonFit({
              cardHeight: entry.doc.height,
              cardWidth: entry.doc.width,
              scale: viewScale,
              title: lesson.card.title,
              summary: lessonFarSummary(lesson.summary, lesson.card.paragraphs),
            });
            farTitleLines = fit.titleLines;
            farTitleSmall = fit.titleSmall;
            farBodyLines = fit.summaryLines;
          } else {
            const material = materialOf(entry.doc);
            if (material !== null) {
              const progress = sectionProgressByMaterial.get(entry.id) ?? {};
              const fullMeta = materialFarMeta(material, progress);
              farMetaText = fitFarMeta(
                fullMeta,
                materialFarMetaShort(material),
                entry.doc.width * viewScale - 24,
              );
              const fit = farMaterialFit({
                cardHeight: entry.doc.height,
                cardWidth: entry.doc.width,
                scale: viewScale,
                title: material.title,
              });
              farTitleLines = fit.titleLines;
              farTitleSmall = fit.titleSmall;
              farBodyLines = fit.metaLines;
            }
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
            selected={selected === entry.id}
            color={entry.color}
            zIndex={selected === entry.id ? selectedZ : (zState.map.get(entry.id) ?? 1)}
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
            listStore={listStore}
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
