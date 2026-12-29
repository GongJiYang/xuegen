import { useCallback, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import { TEACH_CARD_WIDTH } from "@shared/canvas-teach.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import {
  getTeachRequest,
  retryTeachNext,
  startTeachNext,
  teachKey,
} from "../../core/canvas/teach-store.js";
import {
  sectionCards,
  teachPlacementForSection,
} from "../../core/canvas/teach-view.js";
import { lessonProgressOf } from "../../core/canvas/lesson-progress.js";
import { materialNodeById } from "./canvas-page-teach-helpers.js";

function lessonContainsSection(doc: CanvasDoc, key: string, materialId: string, sectionId: string): boolean {
  const entry = doc.xuegen.lessons?.[key];
  if (entry === undefined) return false;
  return entry.sections.some(
    (section) => section.material === materialId && section.section === sectionId,
  );
}

function lessonKeyForSection(
  doc: CanvasDoc,
  materialId: string,
  sectionId: string,
): string | undefined {
  const learningKey = doc.xuegen.learning;
  if (
    learningKey !== undefined &&
    lessonContainsSection(doc, learningKey, materialId, sectionId)
  ) {
    return learningKey;
  }
  const cards = sectionCards(doc, materialId, sectionId);
  const last = cards[cards.length - 1];
  const lastKey = last === undefined ? undefined : last.xuegen.lesson;
  if (
    typeof lastKey === "string" &&
    lessonContainsSection(doc, lastKey, materialId, sectionId)
  ) {
    return lastKey;
  }
  return undefined;
}

export function useTeachLessonActions({
  canvasId,
  docRef,
  sizesRef,
  aheadRef,
  canLink,
  panRect,
  farRef,
  trackTyping,
}: {
  canvasId: string;
  docRef: RefObject<CanvasDoc>;
  sizesRef: RefObject<ReadonlyMap<string, CanvasSize>>;
  aheadRef: RefObject<boolean>;
  canLink: () => boolean;
  panRect: (rect: { x: number; y: number; w: number; h: number }, zoomTo100?: boolean) => boolean;
  farRef: RefObject<boolean>;
  trackTyping: (key: string) => () => void;
}): {
  startLessonSection: (
    materialId: string,
    sectionId: string,
    lessonKey: string,
    sourceDoc?: CanvasDoc,
  ) => void;
  focusLessonCard: (nodeId: string, sourceDoc?: CanvasDoc) => void;
  onTeachSection: (materialId: string, sectionId: string) => void;
  onNextCard: (materialId: string, sectionId: string) => void;
  onRetryTeach: (materialId: string, sectionId: string) => void;
} {
  const startLessonSection = useCallback(
    (
      materialId: string,
      sectionId: string,
      lessonKey: string,
      sourceDoc?: CanvasDoc,
    ): void => {
      const currentDoc = sourceDoc ?? docRef.current;
      const materialNode = materialNodeById(currentDoc, materialId);
      if (materialNode === undefined) return;
      const key = teachKey(canvasId, materialId, sectionId);
      if (getTeachRequest(key).pendingNext) return;
      const cards = sectionCards(currentDoc, materialId, sectionId);
      const placement = teachPlacementForSection(currentDoc, materialNode, sectionId, cards.length + 1);
      startTeachNext({
        canvasId,
        materialId,
        sectionId,
        skeleton: true,
        ahead: aheadRef.current,
        canLink,
        lesson: lessonKey,
      });
      panRect(
        { x: placement.x, y: placement.y, w: TEACH_CARD_WIDTH, h: placement.height },
        farRef.current,
      );
    },
    [canvasId, panRect, aheadRef, canLink, farRef, docRef],
  );

  const focusLessonCard = useCallback(
    (nodeId: string, sourceDoc?: CanvasDoc): void => {
      const currentDoc = sourceDoc ?? docRef.current;
      const node = currentDoc.nodes.find((entry) => entry.id === nodeId);
      if (node === undefined) return;
      const size = sizesRef.current.get(nodeId);
      panRect(
        { x: node.x, y: node.y, w: node.width, h: size?.h ?? node.height },
        farRef.current,
      );
    },
    [panRect, farRef, docRef, sizesRef],
  );

  const onTeachSection = useCallback(
    (materialId: string, sectionId: string): void => {
      const materialNode = materialNodeById(docRef.current, materialId);
      if (materialNode === undefined) return;
      const cards = sectionCards(docRef.current, materialId, sectionId);
      const placement = teachPlacementForSection(docRef.current, materialNode, sectionId, cards.length + 1);
      const key = teachKey(canvasId, materialId, sectionId);
      const lesson = lessonKeyForSection(docRef.current, materialId, sectionId);
      if (cards.length > 0) {
        if (getTeachRequest(key).pendingNext) return;
        trackTyping(key);
        startTeachNext({
          canvasId,
          materialId,
          sectionId,
          skeleton: false,
          ahead: aheadRef.current,
          canLink,
          ...(lesson === undefined ? {} : { lesson }),
        });
        return;
      }
      startTeachNext({
        canvasId,
        materialId,
        sectionId,
        skeleton: true,
        ahead: aheadRef.current,
        canLink,
        ...(lesson === undefined ? {} : { lesson }),
      });
      panRect({ x: placement.x, y: placement.y, w: TEACH_CARD_WIDTH, h: placement.height });
    },
    [canvasId, panRect, trackTyping, aheadRef, canLink, docRef],
  );

  const onNextCard = useCallback(
    (materialId: string, sectionId: string): void => {
      const currentDoc = docRef.current;
      const learningKey = currentDoc.xuegen.learning;
      const entry = learningKey === undefined ? undefined : currentDoc.xuegen.lessons?.[learningKey];
      if (
        learningKey !== undefined &&
        entry !== undefined &&
        entry.sections.some(
          (section) => section.material === materialId && section.section === sectionId,
        )
      ) {
        const progress = lessonProgressOf(currentDoc, learningKey);
        const cards = sectionCards(currentDoc, materialId, sectionId);
        const newest = cards[cards.length - 1];
        const next = progress.next;
        if (
          next !== null &&
          progress.last === newest?.id &&
          (next.material !== materialId || next.section !== sectionId)
        ) {
          startLessonSection(next.material, next.section, learningKey, currentDoc);
          return;
        }
      }
      const key = teachKey(canvasId, materialId, sectionId);
      if (getTeachRequest(key).pendingNext) return;
      trackTyping(key);
      const lesson = lessonKeyForSection(currentDoc, materialId, sectionId);
      startTeachNext({
        canvasId,
        materialId,
        sectionId,
        skeleton: false,
        ahead: aheadRef.current,
        canLink,
        ...(lesson === undefined ? {} : { lesson }),
      });
    },
    [canvasId, trackTyping, aheadRef, canLink, startLessonSection, docRef],
  );

  const onRetryTeach = useCallback(
    (materialId: string, sectionId: string): void => {
      const lesson = lessonKeyForSection(docRef.current, materialId, sectionId);
      retryTeachNext({
        canvasId,
        materialId,
        sectionId,
        ahead: aheadRef.current,
        canLink,
        ...(lesson === undefined ? {} : { lesson }),
      });
    },
    [canvasId, aheadRef, canLink, docRef],
  );

  return {
    startLessonSection,
    focusLessonCard,
    onTeachSection,
    onNextCard,
    onRetryTeach,
  };
}
