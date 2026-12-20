import { useCallback, useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "../motion/index.js";
import type { CanvasView } from "./viewport.js";

export const VIEW_ANIMATION_MS = 320;

export interface CanvasViewport {
  view: CanvasView;
  setView(view: CanvasView): void;
  animateTo(view: CanvasView): void;
}

function eased(from: CanvasView, to: CanvasView, t: number): CanvasView {
  const e = 1 - (1 - t) ** 3;
  return {
    x: from.x + (to.x - from.x) * e,
    y: from.y + (to.y - from.y) * e,
    scale: from.scale + (to.scale - from.scale) * e,
  };
}

export function useCanvasViewport(initial: CanvasView): CanvasViewport {
  const [view, setViewState] = useState(initial);
  const currentRef = useRef(initial);
  const frameRef = useRef<number | null>(null);

  const cancel = useCallback(() => {
    if (frameRef.current === null) return;
    cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
  }, []);

  const setView = useCallback((next: CanvasView) => {
    cancel();
    currentRef.current = next;
    setViewState(next);
  }, [cancel]);

  const animateTo = useCallback((target: CanvasView) => {
    cancel();
    if (prefersReducedMotion()) {
      currentRef.current = target;
      setViewState(target);
      return;
    }
    const from = currentRef.current;
    let start = performance.now();
    const step = (timestamp: number): void => {
      const now = typeof timestamp === "number" ? timestamp : performance.now();
      if (now < start) start = now;
      const t = Math.min(1, (now - start) / VIEW_ANIMATION_MS);
      const next = eased(from, target, t);
      currentRef.current = next;
      setViewState(next);
      if (t < 1) {
        frameRef.current = requestAnimationFrame(step);
      } else {
        frameRef.current = null;
      }
    };
    frameRef.current = requestAnimationFrame(step);
  }, [cancel]);

  useEffect(() => cancel, [cancel]);

  return { view, setView, animateTo };
}
