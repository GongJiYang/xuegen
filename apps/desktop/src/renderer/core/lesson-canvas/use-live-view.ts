import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { prefersReducedMotion } from "../motion/index.js";
import type { CanvasView } from "./viewport.js";

export const VIEW_ANIMATION_MS = 320;
export const VIEW_SETTLE_MS = 120;
const GRID_SIZE = 24;

export interface LiveView {
  get(): CanvasView;
  set(view: CanvasView): void;
  animateTo(view: CanvasView, onDone?: () => void): void;
  committed: CanvasView;
  attach(world: HTMLElement | null, viewport: HTMLElement | null): void;
}

function eased(from: CanvasView, to: CanvasView, t: number): CanvasView {
  const e = 1 - (1 - t) ** 3;
  return {
    x: from.x + (to.x - from.x) * e,
    y: from.y + (to.y - from.y) * e,
    scale: from.scale + (to.scale - from.scale) * e,
  };
}

function sameView(a: CanvasView, b: CanvasView): boolean {
  return a.x === b.x && a.y === b.y && a.scale === b.scale;
}

export function useLiveView(initial: CanvasView, settleMs = VIEW_SETTLE_MS): LiveView {
  const [committed, setCommitted] = useState(initial);
  const currentRef = useRef(initial);
  const worldRef = useRef<HTMLElement | null>(null);
  const viewportRef = useRef<HTMLElement | null>(null);
  const paintFrameRef = useRef<number | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const get = useCallback((): CanvasView => currentRef.current, []);

  const apply = useCallback((view: CanvasView) => {
    const world = worldRef.current;
    if (world !== null) {
      world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
    }
    const viewport = viewportRef.current;
    if (viewport !== null) {
      viewport.style.backgroundSize = `${GRID_SIZE * view.scale}px ${GRID_SIZE * view.scale}px`;
      viewport.style.backgroundPosition = `${view.x}px ${view.y}px`;
      if (typeof viewport.style.setProperty === "function") {
        viewport.style.setProperty("--far-k", String(1 / view.scale));
      }
    }
  }, []);

  const clearMoving = useCallback(() => {
    const viewport = viewportRef.current;
    if (viewport !== null && viewport.dataset.boxing === undefined) delete viewport.dataset.moving;
  }, []);

  const markMoving = useCallback(() => {
    const viewport = viewportRef.current;
    if (viewport !== null) viewport.dataset.moving = "";
  }, []);

  const commit = useCallback(() => {
    const next = currentRef.current;
    setCommitted((previous) => (sameView(previous, next) ? previous : next));
  }, []);

  const clearSettle = useCallback(() => {
    if (settleTimerRef.current === null) return;
    clearTimeout(settleTimerRef.current);
    settleTimerRef.current = null;
  }, []);

  const cancelAnimation = useCallback(() => {
    if (animationFrameRef.current === null) return;
    cancelAnimationFrame(animationFrameRef.current);
    animationFrameRef.current = null;
  }, []);

  const writeNow = useCallback(() => {
    if (paintFrameRef.current !== null) {
      cancelAnimationFrame(paintFrameRef.current);
      paintFrameRef.current = null;
    }
    apply(currentRef.current);
  }, [apply]);

  const schedulePaint = useCallback(() => {
    if (paintFrameRef.current !== null) return;
    paintFrameRef.current = requestAnimationFrame(() => {
      paintFrameRef.current = null;
      apply(currentRef.current);
    });
  }, [apply]);

  const attach = useCallback(
    (world: HTMLElement | null, viewport: HTMLElement | null) => {
      worldRef.current = world;
      viewportRef.current = viewport;
      if (world !== null || viewport !== null) apply(currentRef.current);
    },
    [apply],
  );

  const set = useCallback(
    (view: CanvasView) => {
      if (sameView(currentRef.current, view)) return;
      cancelAnimation();
      clearSettle();
      currentRef.current = view;
      markMoving();
      schedulePaint();
      settleTimerRef.current = setTimeout(() => {
        settleTimerRef.current = null;
        commit();
        clearMoving();
      }, settleMs);
    },
    [cancelAnimation, clearMoving, clearSettle, commit, markMoving, schedulePaint, settleMs],
  );

  const animateTo = useCallback(
    (target: CanvasView, onDone?: () => void) => {
      cancelAnimation();
      clearSettle();
      if (prefersReducedMotion()) {
        currentRef.current = target;
        writeNow();
        clearMoving();
        commit();
        onDone?.();
        return;
      }
      const from = currentRef.current;
      markMoving();
      let start = performance.now();
      const step = (timestamp: number): void => {
        const now = typeof timestamp === "number" ? timestamp : performance.now();
        if (now < start) start = now;
        const t = Math.min(1, (now - start) / VIEW_ANIMATION_MS);
        currentRef.current = t < 1 ? eased(from, target, t) : target;
        writeNow();
        if (t < 1) {
          animationFrameRef.current = requestAnimationFrame(step);
          return;
        }
        animationFrameRef.current = null;
        commit();
        settleTimerRef.current = setTimeout(() => {
          settleTimerRef.current = null;
          clearMoving();
        }, settleMs);
        onDone?.();
      };
      animationFrameRef.current = requestAnimationFrame(step);
    },
    [cancelAnimation, clearMoving, clearSettle, commit, markMoving, settleMs, writeNow],
  );

  useEffect(
    () => () => {
      cancelAnimation();
      clearSettle();
      if (paintFrameRef.current !== null) {
        cancelAnimationFrame(paintFrameRef.current);
        paintFrameRef.current = null;
      }
    },
    [cancelAnimation, clearSettle],
  );

  return { get, set, animateTo, committed, attach };
}

export function useCanvasWarm(ref: RefObject<HTMLElement | null>, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const element = ref.current;
    if (element === null) return;
    const warm = (): void => {
      element.dataset.warm = "";
    };
    const cool = (): void => {
      if (element.dataset.moving !== undefined) return;
      delete element.dataset.warm;
    };
    const blur = (): void => {
      delete element.dataset.warm;
    };
    const visibility = (): void => {
      if (document.visibilityState === "visible") warm();
    };
    element.addEventListener("pointerenter", warm);
    element.addEventListener("pointerdown", warm);
    element.addEventListener("pointerleave", cool);
    element.addEventListener("wheel", warm, { passive: true });
    window.addEventListener("focus", warm);
    window.addEventListener("blur", blur);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      element.removeEventListener("pointerenter", warm);
      element.removeEventListener("pointerdown", warm);
      element.removeEventListener("pointerleave", cool);
      element.removeEventListener("wheel", warm);
      window.removeEventListener("focus", warm);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [ref, enabled]);
}
