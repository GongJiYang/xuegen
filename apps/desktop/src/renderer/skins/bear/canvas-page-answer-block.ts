import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasInsets } from "../../core/lesson-canvas/viewport.js";
import { revealVertical } from "../../core/lesson-canvas/viewport.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { viewportSize } from "./canvas-view-parts.js";

export function useCanvasPageAnswerBlock({
  doc,
  sizes,
  far,
  live,
  viewportRef,
  visibleInsets,
}: {
  doc: CanvasDoc;
  sizes: ReadonlyMap<string, CanvasSize>;
  far: boolean;
  live: LiveView;
  viewportRef: RefObject<HTMLDivElement | null>;
  visibleInsets: CanvasInsets;
}): (nodeId: string) => void {
  const refs = useRef({ doc, sizes, far, visibleInsets });
  useEffect(() => {
    refs.current = { doc, sizes, far, visibleInsets };
  }, [doc, sizes, far, visibleInsets]);

  return useCallback(
    (nodeId: string): void => {
      const latest = refs.current;
      if (latest.far) return;
      const viewportEl = viewportRef.current;
      if (viewportEl === null) return;
      const viewport = viewportSize(viewportEl);
      if (viewport.w <= 0 || viewport.h <= 0) return;
      const slot = Array.from(viewportEl.querySelectorAll<HTMLElement>("[data-node-slot]")).find(
        (element) => element.dataset.nodeSlot === nodeId,
      );
      if (slot === undefined) return;
      const check = slot.querySelector<HTMLElement>(".bear-lesson-check");
      if (check === null) return;
      const frame = viewportEl.getBoundingClientRect();
      const questionRect = check.querySelector<HTMLElement>(".bear-lesson-check-q")?.getBoundingClientRect() ?? null;
      const gradeRect = check.querySelector<HTMLElement>(".bear-grade")?.getBoundingClientRect() ?? null;
      const checkRect = check.getBoundingClientRect();
      let left = 0;
      let top = 0;
      let right = 0;
      let bottom = 0;
      let measured = false;
      if (questionRect !== null && gradeRect !== null && questionRect.height > 0 && gradeRect.height > 0) {
        left = Math.min(questionRect.left, gradeRect.left);
        top = questionRect.top;
        right = Math.max(questionRect.right, gradeRect.right);
        bottom = gradeRect.bottom;
        measured = true;
      } else if (gradeRect !== null && gradeRect.height > 0) {
        left = gradeRect.left;
        top = gradeRect.top;
        right = gradeRect.right;
        bottom = gradeRect.bottom;
        measured = true;
      } else if (checkRect.height > 0) {
        left = checkRect.left;
        top = checkRect.top;
        right = checkRect.right;
        bottom = checkRect.bottom;
        measured = true;
      }
      const view = live.get();
      let rect: { x: number; y: number; w: number; h: number };
      if (measured) {
        rect = {
          x: (left - frame.left - view.x) / view.scale,
          y: (top - frame.top - view.y) / view.scale,
          w: (right - left) / view.scale,
          h: (bottom - top) / view.scale,
        };
      } else {
        const node = latest.doc.nodes.find((entry) => entry.id === nodeId);
        if (node === undefined) return;
        const size = latest.sizes.get(nodeId);
        rect = { x: node.x, y: node.y, w: size?.w ?? node.width, h: size?.h ?? node.height };
      }
      const next = revealVertical(view, rect, viewport, latest.visibleInsets);
      if (next !== view) live.animateTo(next);
    },
    [live, viewportRef],
  );
}
