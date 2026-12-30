import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { CanvasDoc, CanvasPatch } from "@shared/canvas-doc.js";
import { expandFoldForNodePatch } from "@shared/canvas-fold.js";
import { TEACH_CARD_WIDTH } from "@shared/canvas-teach.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { type CanvasInsets, type CanvasView } from "../../core/lesson-canvas/viewport.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { materialOf } from "../../core/canvas/material-view.js";
import {
  lessonCardMetaMap,
  materialSectionProgress,
  sectionCards,
  type LessonCardMeta,
  type SectionProgress,
} from "../../core/canvas/teach-view.js";
import { teachPlacementForSection } from "../../core/canvas/teach-placement.js";
import {
  dismissTeachSkeleton,
  getAllTeachRequests,
  useTeachRequestsVersion,
} from "../../core/canvas/teach-store.js";
import { enrichLessonCards } from "../../core/canvas/lesson-progress.js";
import { useTeachPan } from "./canvas-page-teach-pan.js";
import { buildTeachSkeletons, type TeachSkeletonView } from "./canvas-page-teach-skeletons.js";
import {
  materialNodeById,
  sameView,
  trackTypingRecord,
  type NextInteraction,
} from "./canvas-page-teach-helpers.js";
import { useReadyHintDismiss } from "./canvas-page-ready-hint.js";
import { useCanvasPageTeachPlugins } from "./canvas-page-teach-plugins.js";
import { useTeachLessonActions } from "./canvas-page-teach-lesson.js";

export interface CanvasPageTeach {
  teachVersion: number;
  sectionProgressByMaterial: ReadonlyMap<string, Record<string, SectionProgress>>;
  lessonMeta: ReadonlyMap<string, LessonCardMeta>;
  skeletons: readonly TeachSkeletonView[];
  nextReadyNodeId: string | null;
  onTeachSection: (materialId: string, sectionId: string) => void;
  onShowSection: (materialId: string, sectionId: string) => void;
  onNextCard: (materialId: string, sectionId: string) => void;
  onRetryTeach: (materialId: string, sectionId: string) => void;
  onDismissTeach: (materialId: string, sectionId: string) => void;
  onGoNextReady: () => void;
  startLessonSection: (
    materialId: string,
    sectionId: string,
    lessonKey: string,
    sourceDoc?: CanvasDoc,
  ) => void;
  focusLessonCard: (nodeId: string, sourceDoc?: CanvasDoc) => void;
}

export function useCanvasPageTeach({
  canvasId,
  doc,
  sizes,
  live,
  viewportRef,
  setView,
  reload,
  ahead,
  showToast,
  apply,
  recordLearned,
  displayView,
  visibleInsets,
  far,
  onNextReleased,
}: {
  canvasId: string;
  doc: CanvasDoc;
  sizes: ReadonlyMap<string, CanvasSize>;
  live: LiveView;
  viewportRef: RefObject<HTMLDivElement | null>;
  setView: (view: CanvasView) => void;
  reload: () => Promise<CanvasDoc | null>;
  ahead: boolean;
  showToast: (message: string) => void;
  apply: (patch: CanvasPatch) => void;
  recordLearned: (nodeId: string) => void;
  displayView: CanvasView;
  visibleInsets: CanvasInsets;
  far: boolean;
  onNextReleased?: ((nodeId: string) => void) | undefined;
}): CanvasPageTeach {
  const { aheadRef, canLink } = useCanvasPageTeachPlugins(canvasId, ahead);
  const teachVersion = useTeachRequestsVersion();
  const docRef = useRef(doc);
  const sizesRef = useRef(sizes);
  const liveRef = useRef(live);
  const viewportRefLatest = useRef(viewportRef);
  const farRef = useRef(far);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);
  useEffect(() => {
    farRef.current = far;
  }, [far]);
  useEffect(() => {
    sizesRef.current = sizes;
  }, [sizes]);
  useEffect(() => {
    liveRef.current = live;
  }, [live]);
  useEffect(() => {
    viewportRefLatest.current = viewportRef;
  }, [viewportRef]);

  const sectionProgressByMaterial = useMemo(() => {
    const map = new Map<string, Record<string, SectionProgress>>();
    for (const node of doc.nodes) {
      if (materialOf(node) === null) continue;
      map.set(node.id, materialSectionProgress(doc, node));
    }
    return map;
  }, [doc]);
  const baseLessonMeta = useMemo(() => lessonCardMetaMap(doc), [doc]);
  const lessonMeta = useMemo(() => enrichLessonCards(doc, baseLessonMeta), [doc, baseLessonMeta]);
  const [nextReadyNodeId, setNextReadyNodeId] = useState<string | null>(null);
  const recordsRef = useRef(new Map<string, NextInteraction>());
  const seqRef = useRef(new Map<string, number>());
  const waitingPanRef = useRef<string[]>([]);
  const waitingReadyRef = useRef<string | null>(null);
  const reloadRef = useRef(reload);
  const showToastRef = useRef(showToast);
  const onNextReleasedRef = useRef(onNextReleased);
  useEffect(() => {
    reloadRef.current = reload;
    showToastRef.current = showToast;
    onNextReleasedRef.current = onNextReleased;
  }, [reload, showToast, onNextReleased]);

  const { panRect, panTarget } = useTeachPan({ liveRef, viewportRefLatest, setView, visibleInsets });

  const panToNode = useCallback(
    (nodeId: string): boolean => {
      const node = docRef.current.nodes.find((entry) => entry.id === nodeId);
      if (node === undefined) return false;
      const expand = expandFoldForNodePatch(docRef.current, nodeId);
      if (expand !== null) apply(expand);
      const size = sizesRef.current.get(nodeId);
      return panRect({ x: node.x, y: node.y, w: node.width, h: size?.h ?? node.height });
    },
    [panRect, apply],
  );

  const clearRecord = useCallback((key: string): NextInteraction | undefined => {
    const record = recordsRef.current.get(key);
    if (record === undefined) return undefined;
    recordsRef.current.delete(key);
    record.cleanup();
    return record;
  }, []);

  const handleArrival = useCallback(
    (key: string, nodeId: string): void => {
      const record = clearRecord(key);
      if (record === undefined) return;
      const moved = record.typed || !sameView(liveRef.current.get(), record.view);
      if (moved) {
        setNextReadyNodeId(nodeId);
        return;
      }
      if (!panToNode(nodeId)) waitingPanRef.current.push(nodeId);
    },
    [clearRecord, panToNode],
  );

  useEffect(() => {
    let changed = false;
    for (const entry of getAllTeachRequests()) {
      const previous = seqRef.current.get(entry.key);
      if (previous === undefined) {
        seqRef.current.set(entry.key, entry.state.replySeq);
        continue;
      }
      if (previous === entry.state.replySeq) continue;
      seqRef.current.set(entry.key, entry.state.replySeq);
      changed = true;
      const reply = entry.state.lastReply;
      if (reply === null) continue;
      if (reply.action === "prepare") continue;
      if (reply.ok) {
        if (reply.nodeId !== undefined) {
          recordLearned(reply.nodeId);
          handleArrival(entry.key, reply.nodeId);
          onNextReleasedRef.current?.(reply.nodeId);
        }
      } else if (!entry.state.skeleton) {
        showToastRef.current(reply.error ?? canvasStrings.teachFailed);
      }
    }
    if (changed) reloadRef.current();
  }, [teachVersion, handleArrival, recordLearned]);

  useEffect(() => {
    if (waitingPanRef.current.length === 0) return;
    const remaining: string[] = [];
    for (const nodeId of waitingPanRef.current) {
      if (!panToNode(nodeId)) {
        remaining.push(nodeId);
        continue;
      }
      if (waitingReadyRef.current === nodeId) {
        waitingReadyRef.current = null;
        setNextReadyNodeId(null);
      }
    }
    waitingPanRef.current = remaining;
  }, [doc, sizes, panToNode]);

  useReadyHintDismiss({
    nodeId: nextReadyNodeId,
    clear: setNextReadyNodeId,
    doc,
    sizes,
    displayView,
    viewportRef,
    visibleInsets,
  });

  useEffect(
    () => () => {
      for (const record of recordsRef.current.values()) record.cleanup();
      recordsRef.current.clear();
    },
    [],
  );

  const skeletons: readonly TeachSkeletonView[] = buildTeachSkeletons(doc, canvasId);

  const trackTyping = useCallback(
    (key: string, afterPan = false): (() => void) => {
      const view = (afterPan ? panTarget() : null) ?? liveRef.current.get();
      return trackTypingRecord(recordsRef.current, key, view);
    },
    [panTarget],
  );

  const {
    startLessonSection,
    focusLessonCard,
    onTeachSection,
    onNextCard,
    onRetryTeach,
  } = useTeachLessonActions({
    canvasId,
    docRef,
    sizesRef,
    aheadRef,
    canLink,
    panRect,
    farRef,
    trackTyping,
    apply,
    reload,
    showToast,
  });

  const onShowSection = useCallback(
    (materialId: string, sectionId: string): void => {
      const materialNode = materialNodeById(docRef.current, materialId);
      if (materialNode === undefined) return;
      const cards = sectionCards(docRef.current, materialId, sectionId);
      const last = cards[cards.length - 1];
      if (last !== undefined) {
        panToNode(last.id);
        return;
      }
      const placement = teachPlacementForSection(docRef.current, materialNode, sectionId, cards.length + 1);
      panRect({ x: placement.x, y: placement.y, w: TEACH_CARD_WIDTH, h: placement.height });
    },
    [panRect, panToNode],
  );

  const onDismissTeach = useCallback(
    (materialId: string, sectionId: string): void => {
      dismissTeachSkeleton(canvasId, materialId, sectionId);
    },
    [canvasId],
  );

  const onGoNextReady = useCallback((): void => {
    if (nextReadyNodeId === null) return;
    if (panToNode(nextReadyNodeId)) {
      setNextReadyNodeId(null);
      return;
    }
    waitingReadyRef.current = nextReadyNodeId;
    waitingPanRef.current.push(nextReadyNodeId);
    reloadRef.current();
  }, [nextReadyNodeId, panToNode]);

  return {
    teachVersion,
    sectionProgressByMaterial,
    lessonMeta,
    skeletons,
    nextReadyNodeId,
    onTeachSection,
    onShowSection,
    onNextCard,
    onRetryTeach,
    onDismissTeach,
    onGoNextReady,
    startLessonSection,
    focusLessonCard,
  };
}
