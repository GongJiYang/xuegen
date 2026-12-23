import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasView } from "../../core/lesson-canvas/viewport.js";
import { rectsOverlap } from "../../core/canvas/ask-view.js";
import type { CanvasPageBack } from "./canvas-page-learning.js";

const DROP_SHIFT = 40;

export function useCanvasBackDrop({
  viewportRef,
  back,
  selected,
  doc,
  positions,
  sizes,
  view,
}: {
  viewportRef: RefObject<HTMLDivElement | null>;
  back: CanvasPageBack | null;
  selected: string | null;
  doc: CanvasDoc;
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  view: CanvasView;
}): boolean {
  const [dropped, setDropped] = useState(false);
  const droppedRef = useRef(false);
  useLayoutEffect(() => {
    const element = viewportRef.current;
    const update = (value: boolean): void => {
      if (droppedRef.current === value) return;
      droppedRef.current = value;
      setDropped(value);
    };
    if (element === null || back === null || selected === null) {
      update(false);
      return;
    }
    const backEl = element.querySelector<HTMLElement>(".bear-canvas-back");
    const toolEl = element.querySelector<HTMLElement>(".bear-canvas-node-tool");
    if (backEl === null || toolEl === null) {
      update(false);
      return;
    }
    const backRect = backEl.getBoundingClientRect();
    const toolRect = toolEl.getBoundingClientRect();
    const baseBack = droppedRef.current
      ? {
          left: backRect.left,
          right: backRect.right,
          top: backRect.top - DROP_SHIFT,
          bottom: backRect.bottom - DROP_SHIFT,
        }
      : backRect;
    update(rectsOverlap(baseBack, toolRect));
  }, [viewportRef, back, selected, doc, positions, sizes, view]);
  return dropped;
}
