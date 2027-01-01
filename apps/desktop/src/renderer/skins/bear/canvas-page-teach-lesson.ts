import { useCallback, type RefObject } from "react";
import type { CanvasDoc, CanvasPatch } from "@shared/canvas-doc.js";
import * as client from "../../core/client.js";
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";
import { todayKey } from "../../core/today.js";
import { expandFoldForNodePatch } from "@shared/canvas-fold.js";
import { isLessonTarget, TEACH_CARD_WIDTH } from "@shared/canvas-teach.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import {
  getTeachRequest,
  retryTeachNext,
  setTeachPlaceholder,
  startTeachNext,
  teachKey,
} from "../../core/canvas/teach-store.js";
import { sectionCards } from "../../core/canvas/teach-view.js";
import { lessonProgressOf } from "../../core/canvas/lesson-progress.js";
import { materialNodeById } from "./canvas-page-teach-helpers.js";
import { choiceForSection, freeSectionOf } from "./canvas-page-teach-free.js";
import { lessonKeyForSection, placementOf } from "./canvas-page-teach-lesson-target.js";
import { waitForCanvasWrites } from "../../core/canvas/write-gate.js";

export function useTeachLessonActions({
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
}: {
  canvasId: string;
  docRef: RefObject<CanvasDoc>;
  sizesRef: RefObject<ReadonlyMap<string, CanvasSize>>;
  aheadRef: RefObject<boolean>;
  canLink: () => boolean;
  panRect: (rect: { x: number; y: number; w: number; h: number }, zoomTo100?: boolean) => boolean;
  farRef: RefObject<boolean>;
  trackTyping: (key: string, afterPan?: boolean) => () => void;
  apply: (patch: CanvasPatch) => void;
  reload: () => Promise<CanvasDoc | null>;
  showToast: (message: string) => void;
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
      if (!isLessonTarget(materialId, sectionId, sectionId) && materialNodeById(currentDoc, materialId) === undefined) {
        return;
      }
      const key = teachKey(canvasId, materialId, sectionId);
      if (getTeachRequest(key).pendingNext) return;
      const cards = sectionCards(currentDoc, materialId, sectionId);
      const placement = placementOf(currentDoc, materialId, sectionId, cards.length + 1);
      if (placement === null) return;
      startTeachNext({
        canvasId,
        materialId,
        sectionId,
        skeleton: true,
        ahead: aheadRef.current,
        canLink,
        lesson: lessonKey,
        n: cards.length + 1,
      });
      panRect(
        { x: placement.x, y: placement.y, w: TEACH_CARD_WIDTH, h: placement.height },
        farRef.current,
      );
      trackTyping(key, true);
    },
    [canvasId, panRect, aheadRef, canLink, farRef, docRef, trackTyping],
  );

  const focusLessonCard = useCallback(
    (nodeId: string, sourceDoc?: CanvasDoc): void => {
      const currentDoc = sourceDoc ?? docRef.current;
      const node = currentDoc.nodes.find((entry) => entry.id === nodeId);
      if (node === undefined) return;
      const expand = expandFoldForNodePatch(docRef.current, nodeId);
      if (expand !== null) apply(expand);
      const size = sizesRef.current.get(nodeId);
      panRect(
        { x: node.x, y: node.y, w: node.width, h: size?.h ?? node.height },
        farRef.current,
      );
    },
    [panRect, farRef, docRef, sizesRef, apply],
  );

  const courseOn = useCanvasPlugin("course");
  const onTeachSection = useCallback(
    (materialId: string, sectionId: string): void => {
      const currentDoc = docRef.current;
      const placement = placementOf(currentDoc, materialId, sectionId, sectionCards(currentDoc, materialId, sectionId).length + 1);
      if (placement === null) return;
      const cards = sectionCards(currentDoc, materialId, sectionId);
      const key = teachKey(canvasId, materialId, sectionId);
      const lesson = lessonKeyForSection(currentDoc, materialId, sectionId);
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
          n: cards.length + 1,
        });
        return;
      }
      const subject = currentDoc.xuegen.subject;
      const ask = courseOn && lesson === undefined && subject !== null && subject !== "";
      if (!ask) {
        startTeachNext({
          canvasId,
          materialId,
          sectionId,
          skeleton: true,
          ahead: aheadRef.current,
          canLink,
          ...(lesson === undefined ? {} : { lesson }),
          n: cards.length + 1,
        });
        panRect({ x: placement.x, y: placement.y, w: TEACH_CARD_WIDTH, h: placement.height });
        return;
      }
      if (getTeachRequest(key).placeholder || getTeachRequest(key).pendingNext) return;
      const n = cards.length + 1;
      const teachNormal = (withFree: boolean): void => {
        startTeachNext({
          canvasId,
          materialId,
          sectionId,
          skeleton: true,
          ahead: aheadRef.current,
          canLink,
          n,
        });
        if (!withFree) return;
        const free = freeSectionOf(docRef.current, materialId, sectionId);
        if (free !== null) apply({ free });
      };
      setTeachPlaceholder({ canvasId, materialId, sectionId, ahead: aheadRef.current, canLink });
      panRect({ x: placement.x, y: placement.y, w: TEACH_CARD_WIDTH, h: placement.height });
      void choiceForSection(canvasId, materialId, sectionId).then((choice) => {
        if (choice !== null && choice.learned) {
          teachNormal(false);
          return;
        }
        if (choice === null || choice.exact === null) {
          teachNormal(true);
          return;
        }
        const exact = choice.exact;
        void waitForCanvasWrites(canvasId)
          .then(() =>
            client.data({
              kind: "canvas.startLesson",
              id: canvasId,
              course: exact.course,
              lesson: exact.lesson,
              today: todayKey(),
            }),
          )
          .then((result) => {
            if (!result.ok) {
              showToast(result.error);
              teachNormal(true);
              return;
            }
            reload();
            startTeachNext({
              canvasId,
              materialId,
              sectionId,
              skeleton: true,
              ahead: aheadRef.current,
              canLink,
              lesson: `${exact.course}/${exact.lesson}`,
              n,
            });
          })
          .catch((error: unknown) => {
            showToast(error instanceof Error ? error.message : String(error));
            teachNormal(true);
          });
      });
    },
    [canvasId, panRect, trackTyping, aheadRef, canLink, docRef, courseOn, apply, reload, showToast],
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
      const cards = sectionCards(currentDoc, materialId, sectionId);
      startTeachNext({
        canvasId,
        materialId,
        sectionId,
        skeleton: false,
        ahead: aheadRef.current,
        canLink,
        ...(lesson === undefined ? {} : { lesson }),
        n: cards.length + 1,
      });
    },
    [canvasId, trackTyping, aheadRef, canLink, startLessonSection, docRef],
  );

  const onRetryTeach = useCallback(
    (materialId: string, sectionId: string): void => {
      const lesson = lessonKeyForSection(docRef.current, materialId, sectionId);
      const cards = sectionCards(docRef.current, materialId, sectionId);
      retryTeachNext({
        canvasId,
        materialId,
        sectionId,
        ahead: aheadRef.current,
        canLink,
        ...(lesson === undefined ? {} : { lesson }),
        n: cards.length + 1,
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
