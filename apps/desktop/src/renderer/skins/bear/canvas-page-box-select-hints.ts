import { useEffect, type RefObject } from "react";
import { canvasStrings } from "../../core/canvas/strings.js";
import { takeBoxHint } from "../../core/canvas/box-hint.js";
import { isTextTarget } from "../../core/canvas/undo-shortcut.js";
import {
  CANVAS_PAN_EXCLUDE_SELECTOR,
  isCanvasBlankTarget,
} from "./canvas-events.js";
import type { BoxSelectLatest } from "./canvas-page-box-select-events.js";

const MOVE_LIMIT = 3;

export function useCanvasBoxPanHint({
  viewportRef,
  latestRef,
}: {
  viewportRef: RefObject<HTMLDivElement | null>;
  latestRef: RefObject<BoxSelectLatest>;
}): void {
  useEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    let candidate: { pointerId: number; startX: number; startY: number; moved: boolean } | null = null;
    const onDown = (event: PointerEvent): void => {
      candidate = null;
      if (event.button !== 0 || event.shiftKey) return;
      const latest = latestRef.current;
      if (latest.viewOnly) return;
      if (!isCanvasBlankTarget(element, event.target, CANVAS_PAN_EXCLUDE_SELECTOR)) return;
      candidate = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        moved: false,
      };
    };
    const onMove = (event: PointerEvent): void => {
      if (candidate === null || candidate.pointerId !== event.pointerId || candidate.moved) return;
      const dx = event.clientX - candidate.startX;
      const dy = event.clientY - candidate.startY;
      if (Math.abs(dx) + Math.abs(dy) > MOVE_LIMIT) candidate.moved = true;
    };
    const onUp = (event: PointerEvent): void => {
      const finished = candidate;
      if (finished === null || finished.pointerId !== event.pointerId) return;
      candidate = null;
      if (!finished.moved) return;
      const latest = latestRef.current;
      if (latest.viewOnly) return;
      if (latest.nodes.length < 2) return;
      if (latest.toast?.undo !== undefined) return;
      if (!takeBoxHint()) return;
      latest.showToast(canvasStrings.boxSelectHint);
    };
    const onCancel = (event: PointerEvent): void => {
      if (candidate !== null && candidate.pointerId === event.pointerId) candidate = null;
    };
    const onBlur = (): void => {
      candidate = null;
    };
    element.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onCancel, true);
    window.addEventListener("blur", onBlur);
    return () => {
      element.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onCancel, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [latestRef, viewportRef]);
}

export function useCanvasBoxCursor({
  viewportRef,
  viewOnly,
}: {
  viewportRef: RefObject<HTMLDivElement | null>;
  viewOnly: boolean;
}): void {
  useEffect(() => {
    const element = viewportRef.current;
    if (element === null || viewOnly) return;
    let shiftHeld = false;
    const clear = (): void => {
      delete element.dataset.boxMode;
    };
    const update = (on: boolean, target?: EventTarget | null): void => {
      if (!on || viewOnly) {
        clear();
        return;
      }
      if (isTextTarget(target ?? null) || isTextTarget(document.activeElement)) {
        clear();
        return;
      }
      element.dataset.boxMode = "";
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Shift" || event.isComposing) return;
      shiftHeld = true;
      update(true, event.target);
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.key !== "Shift") return;
      shiftHeld = false;
      clear();
    };
    const onBlur = (): void => {
      shiftHeld = false;
      clear();
    };
    const onFocusIn = (event: FocusEvent): void => {
      if (isTextTarget(event.target)) clear();
    };
    const onPointerDown = (event: PointerEvent): void => {
      if (event.shiftKey) {
        shiftHeld = true;
        update(true, event.target);
        return;
      }
      if (!shiftHeld) clear();
    };
    const onPointerMove = (event: PointerEvent): void => {
      if (event.shiftKey) {
        shiftHeld = true;
        update(true, event.target);
        return;
      }
      if (!shiftHeld) clear();
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", onBlur);
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointermove", onPointerMove, true);
    document.addEventListener("focusin", onFocusIn, true);
    return () => {
      clear();
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointermove", onPointerMove, true);
      document.removeEventListener("focusin", onFocusIn, true);
    };
  }, [viewportRef, viewOnly]);
}
