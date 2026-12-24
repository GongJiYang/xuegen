import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasView } from "../../core/lesson-canvas/viewport.js";
import { backTopForOverlap, type ScreenRect } from "../../core/canvas/ask-view.js";
import type { CanvasPageBack } from "./canvas-page-learning.js";

const BACK_GAP = 8;

function relativeRect(rect: DOMRect, canvas: DOMRect): ScreenRect {
  const left = rect.left - canvas.left;
  const top = rect.top - canvas.top;
  return { left, top, right: left + rect.width, bottom: top + rect.height };
}

export function useCanvasBackDrop({
  viewportRef,
  back,
  selected,
  doc,
  positions,
  sizes,
  view,
  toolVersion = 0,
}: {
  viewportRef: RefObject<HTMLDivElement | null>;
  back: CanvasPageBack | null;
  selected: string | null;
  doc: CanvasDoc;
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  view: CanvasView;
  toolVersion?: number | undefined;
}): number | null {
  const [top, setTop] = useState<number | null>(null);
  const topRef = useRef<number | null>(null);
  const baseTopRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    const element = viewportRef.current;
    const update = (value: number | null): void => {
      if (topRef.current === value) return;
      topRef.current = value;
      setTop(value);
    };
    if (element === null || back === null || selected === null) {
      baseTopRef.current = null;
      update(null);
      return;
    }
    const backEl = element.querySelector<HTMLElement>(".bear-canvas-back");
    const toolEl = element.querySelector<HTMLElement>(".bear-canvas-node-tool");
    if (backEl === null || toolEl === null) {
      baseTopRef.current = null;
      update(null);
      return;
    }
    const canvasRect = element.getBoundingClientRect();
    const backRect = relativeRect(backEl.getBoundingClientRect(), canvasRect);
    if (topRef.current === null || baseTopRef.current === null) {
      baseTopRef.current = backRect.top;
    }
    const baseTop = baseTopRef.current;
    const baseBack: ScreenRect = {
      left: backRect.left,
      top: baseTop,
      right: backRect.right,
      bottom: baseTop + (backRect.bottom - backRect.top),
    };
    const tool = relativeRect(toolEl.getBoundingClientRect(), canvasRect);
    update(backTopForOverlap(baseBack, tool, BACK_GAP));
  }, [viewportRef, back, selected, doc, positions, sizes, view, toolVersion]);
  return top;
}
