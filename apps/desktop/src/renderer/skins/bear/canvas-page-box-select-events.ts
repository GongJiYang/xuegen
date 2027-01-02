import { useEffect, useRef, type RefObject } from "react";
import { toWorld } from "../../core/lesson-canvas/viewport.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import type { CanvasPageNode } from "../../core/canvas/page-model.js";
import { mergeBoxSelection } from "../../core/canvas/box-select.js";
import { markBoxSelectionDone } from "../../core/canvas/box-hint.js";
import { stopNoteEdit } from "../../core/canvas/note-edit-store.js";
import { CANVAS_OVERLAY_SELECTOR, isCanvasBlankTarget } from "./canvas-events.js";
import { cancelFrame, releaseCapture, requestFrame } from "./canvas-view-drag-edge.js";
import {
  applyHits,
  boxAt,
  clearHits,
  createBoxElement,
  hitsOf,
  paintBox,
  presentIds,
  setCaptured,
  snapshotCards,
  type ActiveBox,
} from "./canvas-page-box-select-dom.js";

export interface BoxSelectToast {
  message: string;
  undo?: (() => void) | undefined;
  undoLabel?: string | undefined;
}

export interface BoxSelectLatest {
  nodes: readonly CanvasPageNode[];
  selectedIds: readonly string[];
  setSelectedIds: (ids: readonly string[]) => void;
  live: LiveView;
  toast: BoxSelectToast | null;
  showToast: (message: string, undo?: (() => void) | undefined, undoLabel?: string | undefined) => void;
  viewOnly: boolean;
}

const MOVE_LIMIT = 3;

export function useCanvasBoxSelectEvents({
  canvasId,
  viewportRef,
  latestRef,
  viewOnly,
}: {
  canvasId: string;
  viewportRef: RefObject<HTMLDivElement | null>;
  latestRef: RefObject<BoxSelectLatest>;
  viewOnly: boolean;
}): void {
  const gestureRef = useRef<ActiveBox | null>(null);
  const cancelRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    let listening = false;
    let suppressClick = false;
    let suppressTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleSuppressClear = (): void => {
      if (suppressTimer !== null) clearTimeout(suppressTimer);
      suppressTimer = setTimeout(() => {
        suppressTimer = null;
        suppressClick = false;
      }, 0);
    };

    const paintGesture = (gesture: ActiveBox): void => {
      gesture.frame = null;
      if (gestureRef.current !== gesture || !gesture.moved) return;
      const latest = latestRef.current;
      const view = latest.live.get();
      const box = boxAt(gesture, view);
      paintBox(gesture, box, view);
      applyHits(gesture, hitsOf(gesture, box, presentIds(latest)));
    };

    const scheduleFrame = (gesture: ActiveBox): void => {
      if (gesture.frame !== null) return;
      gesture.frame = requestFrame(() => paintGesture(gesture));
    };

    const cleanupGesture = (gesture: ActiveBox): void => {
      if (gesture.frame !== null) {
        cancelFrame(gesture.frame);
        gesture.frame = null;
      }
      if (gesture.boxElement !== null) {
        gesture.boxElement.remove();
        gesture.boxElement = null;
      }
      clearHits(gesture);
      if (gesture.captured) releaseCapture(element, gesture.pointerId);
      delete element.dataset.moving;
      delete element.dataset.boxing;
      if (gestureRef.current === gesture) gestureRef.current = null;
      detachWindow();
      scheduleSuppressClear();
    };

    const cancelGesture = (): void => {
      const gesture = gestureRef.current;
      if (gesture === null) return;
      cleanupGesture(gesture);
    };
    cancelRef.current = cancelGesture;

    const startMoving = (gesture: ActiveBox): void => {
      gesture.moved = true;
      const view = latestRef.current.live.get();
      const snapshot = snapshotCards(element, gesture.rootRect, view);
      gesture.cards = snapshot.cards;
      gesture.cardElements = snapshot.elements;
      element.dataset.moving = "";
      gesture.boxElement = createBoxElement(element);
    };

    const finishGesture = (gesture: ActiveBox, event: PointerEvent): void => {
      gesture.lastX = event.clientX;
      gesture.lastY = event.clientY;
      if (gesture.frame !== null) {
        cancelFrame(gesture.frame);
        gesture.frame = null;
      }
      const latest = latestRef.current;
      const view = latest.live.get();
      const box = boxAt(gesture, view);
      paintBox(gesture, box, view);
      const present = presentIds(latest);
      const hits = hitsOf(gesture, box, present);
      applyHits(gesture, hits);
      const originals = gesture.originals.filter((id) => present.has(id));
      latest.setSelectedIds(mergeBoxSelection(originals, hits));
      if (hits.length > 0) markBoxSelectionDone();
      cleanupGesture(gesture);
    };

    const onWindowMove = (event: PointerEvent): void => {
      const gesture = gestureRef.current;
      if (gesture === null || gesture.pointerId !== event.pointerId) return;
      gesture.lastX = event.clientX;
      gesture.lastY = event.clientY;
      if (!gesture.moved) {
        const dx = event.clientX - gesture.startX;
        const dy = event.clientY - gesture.startY;
        if (Math.abs(dx) + Math.abs(dy) <= MOVE_LIMIT) return;
        startMoving(gesture);
      }
      scheduleFrame(gesture);
    };

    const onWindowUp = (event: PointerEvent): void => {
      const gesture = gestureRef.current;
      if (gesture === null || gesture.pointerId !== event.pointerId) return;
      if (!gesture.moved) {
        cleanupGesture(gesture);
        return;
      }
      finishGesture(gesture, event);
    };

    const onWindowCancel = (event: PointerEvent): void => {
      const gesture = gestureRef.current;
      if (gesture === null || gesture.pointerId !== event.pointerId) return;
      cancelGesture();
    };

    const onWindowBlur = (): void => {
      cancelGesture();
    };

    const onWindowKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || gestureRef.current === null) return;
      event.preventDefault();
      event.stopPropagation();
      cancelGesture();
    };

    const onWindowWheel = (): void => {
      const gesture = gestureRef.current;
      if (gesture === null || !gesture.moved) return;
      scheduleFrame(gesture);
    };

    function detachWindow(): void {
      if (!listening) return;
      listening = false;
      window.removeEventListener("pointermove", onWindowMove, true);
      window.removeEventListener("pointerup", onWindowUp, true);
      window.removeEventListener("pointercancel", onWindowCancel, true);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("keydown", onWindowKeyDown, true);
      window.removeEventListener("wheel", onWindowWheel);
    }

    const attachWindow = (): void => {
      if (listening) return;
      listening = true;
      window.addEventListener("pointermove", onWindowMove, true);
      window.addEventListener("pointerup", onWindowUp, true);
      window.addEventListener("pointercancel", onWindowCancel, true);
      window.addEventListener("blur", onWindowBlur);
      window.addEventListener("keydown", onWindowKeyDown, true);
      window.addEventListener("wheel", onWindowWheel, { passive: true });
    };

    const onPointerDown = (event: PointerEvent): void => {
      if (event.button !== 0 || !event.shiftKey) return;
      const latest = latestRef.current;
      if (latest.viewOnly || gestureRef.current !== null) return;
      if (!isCanvasBlankTarget(element, event.target, CANVAS_OVERLAY_SELECTOR)) return;
      event.preventDefault();
      event.stopPropagation();
      stopNoteEdit();
      element.focus({ preventScroll: true });
      const rootRect = element.getBoundingClientRect();
      const startWorld = toWorld(latest.live.get(), {
        x: event.clientX - rootRect.left,
        y: event.clientY - rootRect.top,
      });
      const captured = setCaptured(element, event.pointerId);
      suppressClick = true;
      if (suppressTimer !== null) {
        clearTimeout(suppressTimer);
        suppressTimer = null;
      }
      element.dataset.boxing = "";
      gestureRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        rootRect,
        startWorld,
        originals: [...latest.selectedIds],
        moved: false,
        captured,
        cards: [],
        cardElements: new Map(),
        boxElement: null,
        frame: null,
        hitIds: new Set(),
      };
      attachWindow();
    };

    const onMouseDown = (event: MouseEvent): void => {
      if (event.button !== 0 || gestureRef.current === null) return;
      event.preventDefault();
      event.stopPropagation();
    };

    const onClick = (event: MouseEvent): void => {
      if (!suppressClick && gestureRef.current === null) return;
      if (event.target instanceof Element && event.target.closest(CANVAS_OVERLAY_SELECTOR) !== null) return;
      event.preventDefault();
      event.stopPropagation();
      if (gestureRef.current === null) suppressClick = false;
    };

    element.addEventListener("pointerdown", onPointerDown, true);
    element.addEventListener("mousedown", onMouseDown, true);
    element.addEventListener("click", onClick, true);
    return () => {
      cancelGesture();
      cancelRef.current = () => undefined;
      if (suppressTimer !== null) clearTimeout(suppressTimer);
      detachWindow();
      element.removeEventListener("pointerdown", onPointerDown, true);
      element.removeEventListener("mousedown", onMouseDown, true);
      element.removeEventListener("click", onClick, true);
    };
  }, [canvasId, latestRef, viewportRef]);

  useEffect(() => {
    if (!viewOnly) return;
    cancelRef.current();
  }, [viewOnly]);
}
