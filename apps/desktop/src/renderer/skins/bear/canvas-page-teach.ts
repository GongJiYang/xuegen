import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import { TEACH_CARD_WIDTH } from "@shared/canvas-teach.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { reveal, type CanvasInsets, type CanvasView } from "../../core/lesson-canvas/viewport.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { materialOf } from "../../core/canvas/material-view.js";
import {
  lessonCardMetaMap,
  materialSectionProgress,
  sectionCards,
  teachPlacementForSection,
  type LessonCardMeta,
  type SectionProgress,
} from "../../core/canvas/teach-view.js";
import {
  dismissTeachSkeleton,
  getAllTeachRequests,
  getTeachRequest,
  retryTeachNext,
  startTeachNext,
  teachKey,
  useTeachRequestsVersion,
} from "../../core/canvas/teach-store.js";
import { viewportSize } from "./canvas-view-parts.js";
import { buildTeachSkeletons, type TeachSkeletonView } from "./canvas-page-teach-skeletons.js";
import {
  materialNodeById,
  sameView,
  trackTypingRecord,
  type NextInteraction,
} from "./canvas-page-teach-helpers.js";
import { useReadyHintDismiss } from "./canvas-page-ready-hint.js";
import { useCanvasPageTeachPlugins } from "./canvas-page-teach-plugins.js";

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
  recordLearned,
  displayView,
  visibleInsets,
}: {
  canvasId: string;
  doc: CanvasDoc;
  sizes: ReadonlyMap<string, CanvasSize>;
  live: LiveView;
  viewportRef: RefObject<HTMLDivElement | null>;
  setView: (view: CanvasView) => void;
  reload: () => void;
  ahead: boolean;
  showToast: (message: string) => void;
  recordLearned: (nodeId: string) => void;
  displayView: CanvasView;
  visibleInsets: CanvasInsets;
}): CanvasPageTeach {
  const { aheadRef, canLink } = useCanvasPageTeachPlugins(canvasId, ahead);
  const teachVersion = useTeachRequestsVersion();
  const docRef = useRef(doc);
  const sizesRef = useRef(sizes);
  const liveRef = useRef(live);
  const viewportRefLatest = useRef(viewportRef);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);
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
  const lessonMeta = useMemo(() => lessonCardMetaMap(doc), [doc]);
  const [nextReadyNodeId, setNextReadyNodeId] = useState<string | null>(null);
  const recordsRef = useRef(new Map<string, NextInteraction>());
  const seqRef = useRef(new Map<string, number>());
  const waitingPanRef = useRef<string[]>([]);
  const waitingReadyRef = useRef<string | null>(null);
  const reloadRef = useRef(reload);
  const showToastRef = useRef(showToast);
  useEffect(() => {
    reloadRef.current = reload;
    showToastRef.current = showToast;
  }, [reload, showToast]);

  const panRect = useCallback(
    (rect: { x: number; y: number; w: number; h: number }): boolean => {
      const viewport = viewportSize(viewportRefLatest.current.current);
      if (viewport.w <= 0 || viewport.h <= 0) return false;
      const current = liveRef.current.get();
      const next = reveal(current, rect, viewport, visibleInsets);
      if (!sameView(next, current)) setView(next);
      return true;
    },
    [setView, visibleInsets],
  );

  const panToNode = useCallback(
    (nodeId: string): boolean => {
      const node = docRef.current.nodes.find((entry) => entry.id === nodeId);
      if (node === undefined) return false;
      const size = sizesRef.current.get(nodeId);
      return panRect({ x: node.x, y: node.y, w: node.width, h: size?.h ?? node.height });
    },
    [panRect],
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
    (key: string): (() => void) => trackTypingRecord(recordsRef.current, key, liveRef.current.get()),
    [],
  );

  const onTeachSection = useCallback(
    (materialId: string, sectionId: string): void => {
      const materialNode = materialNodeById(docRef.current, materialId);
      if (materialNode === undefined) return;
      const cards = sectionCards(docRef.current, materialId, sectionId);
      const placement = teachPlacementForSection(docRef.current, materialNode, sectionId, cards.length + 1);
      const key = teachKey(canvasId, materialId, sectionId);
      if (cards.length > 0) {
        if (getTeachRequest(key).pendingNext) return;
        trackTyping(key);
        startTeachNext({ canvasId, materialId, sectionId, skeleton: false, ahead: aheadRef.current, canLink });
        return;
      }
      startTeachNext({ canvasId, materialId, sectionId, skeleton: true, ahead: aheadRef.current, canLink });
      panRect({ x: placement.x, y: placement.y, w: TEACH_CARD_WIDTH, h: placement.height });
    },
    [canvasId, panRect, trackTyping, aheadRef, canLink],
  );

  const onNextCard = useCallback(
    (materialId: string, sectionId: string): void => {
      const key = teachKey(canvasId, materialId, sectionId);
      if (getTeachRequest(key).pendingNext) return;
      trackTyping(key);
      startTeachNext({ canvasId, materialId, sectionId, skeleton: false, ahead: aheadRef.current, canLink });
    },
    [canvasId, trackTyping, aheadRef, canLink],
  );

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

  const onRetryTeach = useCallback(
    (materialId: string, sectionId: string): void => {
      retryTeachNext({ canvasId, materialId, sectionId, ahead: aheadRef.current, canLink });
    },
    [canvasId, aheadRef, canLink],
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
  };
}
