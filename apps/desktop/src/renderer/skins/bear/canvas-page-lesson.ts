import { useCallback, useEffect, useRef, useState } from "react";
import type { CanvasDoc, CanvasLessonEntry } from "@shared/canvas-doc.js";
import { foldNodeOf } from "@shared/canvas-fold.js";
import { LESSON_TARGET } from "@shared/canvas-teach.js";
import * as client from "../../core/client.js";
import { todayKey } from "../../core/today.js";
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";
import {
  getTeachRequest,
  stopTeachNext,
  teachKey,
  useTeachRequestsVersion,
} from "../../core/canvas/teach-store.js";
import { sectionCards } from "../../core/canvas/teach-view.js";
import { lessonProgressOf } from "../../core/canvas/lesson-progress.js";
import { clearFinishState } from "../../core/canvas/finish-store.js";
import { waitForCanvasWrites } from "../../core/canvas/write-gate.js";
import { courseLineStrings } from "../../core/canvas/course-line.js";
import { useStudyRouteView } from "./study-route.js";

export interface CanvasPageLessonState {
  cards: number;
  writing: number | null;
  finished: boolean;
}

export interface CanvasPageLesson {
  state: CanvasPageLessonState | null;
  starting: boolean;
  onStudyLesson: (courseSlug: string, lessonId: string) => void;
  onStopLesson: () => void;
}

export function useCanvasPageLesson({
  canvasId,
  doc,
  reload,
  showToast,
  onCanvasChanged,
  startSection,
  focusCard,
}: {
  canvasId: string;
  doc: CanvasDoc;
  reload: () => Promise<CanvasDoc | null>;
  showToast: (message: string) => void;
  onStudyCourse?: ((courseSlug: string, lessonId: string) => void) | undefined;
  onCanvasChanged?: (() => void) | undefined;
  startSection: (
    materialId: string,
    sectionId: string,
    lessonKey: string,
    sourceDoc: CanvasDoc,
  ) => void;
  focusCard: (nodeId: string, sourceDoc: CanvasDoc) => void;
}): CanvasPageLesson {
  const teachOn = useCanvasPlugin("teach");
  const studyRoute = useStudyRouteView();
  const request = studyRoute?.pending ?? null;
  const consumeRequest = studyRoute?.consume;
  const [starting, setStarting] = useState(false);
  const docRef = useRef(doc);
  const canvasIdRef = useRef(canvasId);
  const ticketRef = useRef(0);
  const busyRef = useRef(false);
  const handledRequestRef = useRef<number | null>(null);
  useEffect(() => {
    docRef.current = doc;
    canvasIdRef.current = canvasId;
  }, [doc, canvasId]);
  useEffect(
    () => () => {
      ticketRef.current += 1;
      busyRef.current = false;
    },
    [canvasId],
  );

  useTeachRequestsVersion();
  const lessonKey = doc.xuegen.learning ?? null;
  const lessonEntry = lessonKey === null ? undefined : doc.xuegen.lessons?.[lessonKey];
  const progress = lessonKey === null ? null : lessonProgressOf(doc, lessonKey);
  const writing =
    lessonEntry !== undefined &&
    (lessonEntry.sections.length > 0
      ? lessonEntry.sections.some((section) =>
          getTeachRequest(teachKey(canvasId, section.material, section.section)).pendingNext,
        )
      : lessonKey !== null &&
        getTeachRequest(teachKey(canvasId, LESSON_TARGET, lessonKey)).pendingNext);
  const state: CanvasPageLessonState | null =
    progress === null
      ? null
      : { cards: progress.cards, writing: writing ? progress.cards + 1 : null, finished: progress.finished };

  const onStudyLesson = useCallback(
    (courseSlug: string, lessonId: string): void => {
      if (!teachOn || busyRef.current) return;
      const id = canvasIdRef.current;
      busyRef.current = true;
      setStarting(true);
      ticketRef.current += 1;
      const ticket = ticketRef.current;
      void (async () => {
        try {
          await waitForCanvasWrites(id);
          const result = await client.data({
            kind: "canvas.startLesson",
            id,
            course: courseSlug,
            lesson: lessonId,
            today: todayKey(),
          });
          if (ticketRef.current !== ticket || canvasIdRef.current !== id) return;
          if (!result.ok) {
            showToast(result.error);
            return;
          }
          const data = result.data;
          onCanvasChanged?.();
          const fresh = await reload();
          if (ticketRef.current !== ticket || canvasIdRef.current !== id) return;
          let currentDoc = fresh ?? docRef.current;
          if (currentDoc === null) return;
          const key = `${data.course}/${data.lesson}`;
          if (currentDoc.xuegen.lessons?.[key]?.finish === undefined) {
            clearFinishState(id, key);
          }
          if (currentDoc.xuegen.lessons?.[key] === undefined) {
            const entry: CanvasLessonEntry = {
              course: data.course,
              lesson: data.lesson,
              topic: data.topic,
              sections: data.sections,
              missing: data.missing,
              at: currentDoc.xuegen.updated,
            };
            currentDoc = {
              ...currentDoc,
              xuegen: {
                ...currentDoc.xuegen,
                learning: key,
                lessons: { ...(currentDoc.xuegen.lessons ?? {}), [key]: entry },
              },
            };
          }
          const progress = lessonProgressOf(currentDoc, key);
          if (progress.finished || progress.next === null) {
            if (progress.last !== null) focusCard(progress.last, currentDoc);
            return;
          }
          const cards = sectionCards(currentDoc, progress.next.material, progress.next.section);
          const last = cards[cards.length - 1];
          if (last !== undefined) {
            focusCard(last.id, currentDoc);
            return;
          }
          startSection(progress.next.material, progress.next.section, key, currentDoc);
        } catch (error) {
          if (ticketRef.current !== ticket || canvasIdRef.current !== id) return;
          showToast(error instanceof Error ? error.message : String(error));
        } finally {
          if (ticketRef.current === ticket) {
            busyRef.current = false;
            setStarting(false);
          }
        }
      })();
    },
    [teachOn, onCanvasChanged, reload, startSection, focusCard, showToast],
  );

  useEffect(() => {
    if (request === null || handledRequestRef.current === request.nonce) return;
    if (doc.xuegen.subject !== request.subjectId) return;
    const timer = setTimeout(() => {
      handledRequestRef.current = request.nonce;
      consumeRequest?.(request.nonce);
      if (request.view === true) {
        const key = `${request.course}/${request.lesson}`;
        const fold = foldNodeOf(doc, key);
        if (fold !== null && fold.xuegen.open === false) {
          focusCard(fold.id, doc);
          return;
        }
        const progress = lessonProgressOf(doc, key);
        if (progress.last !== null) focusCard(progress.last, doc);
        return;
      }
      if (!teachOn) {
        showToast(courseLineStrings.teachOffHint);
        return;
      }
      onStudyLesson(request.course, request.lesson);
    }, 0);
    return () => clearTimeout(timer);
  }, [request, doc, doc.xuegen.subject, teachOn, onStudyLesson, focusCard, showToast, consumeRequest]);

  const onStopLesson = useCallback((): void => {
    const currentDoc = docRef.current;
    const free = currentDoc.xuegen.free;
    if (free !== undefined) {
      const freeKey = teachKey(canvasId, free.material, free.section);
      if (getTeachRequest(freeKey).pendingNext) {
        stopTeachNext({ canvasId, materialId: free.material, sectionId: free.section });
      }
    }
    const key = currentDoc.xuegen.learning ?? null;
    const entry = key === null ? undefined : currentDoc.xuegen.lessons?.[key];
    if (entry === undefined) return;
    for (const section of entry.sections) {
      const requestKey = teachKey(canvasId, section.material, section.section);
      if (!getTeachRequest(requestKey).pendingNext) continue;
      stopTeachNext({
        canvasId,
        materialId: section.material,
        sectionId: section.section,
      });
    }
    if (key !== null && entry.sections.length === 0) {
      const requestKey = teachKey(canvasId, LESSON_TARGET, key);
      if (getTeachRequest(requestKey).pendingNext) {
        stopTeachNext({ canvasId, materialId: LESSON_TARGET, sectionId: key, lesson: key });
      }
    }
  }, [canvasId]);

  return { state, starting, onStudyLesson, onStopLesson };
}
