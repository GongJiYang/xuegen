import { useCallback, useMemo, useRef, useState, type RefObject } from "react";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { useLiveView } from "../../core/lesson-canvas/use-live-view.js";
import type { CanvasView } from "../../core/lesson-canvas/viewport.js";
import { readCanvasView, writeCanvasView } from "../../core/canvas/view-store.js";

export interface CanvasPageLive {
  live: LiveView;
  displayView: CanvasView;
  storedView: CanvasView | null;
  viewportRef: RefObject<HTMLDivElement | null>;
  attachViewport: (element: HTMLDivElement | null) => void;
  attachWorld: (element: HTMLDivElement | null) => void;
  setView: (view: CanvasView) => void;
}

export function useCanvasPageLive(canvasId: string): CanvasPageLive {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const storedView = useMemo(() => readCanvasView(canvasId), [canvasId]);
  const rawLive = useLiveView(storedView ?? { x: 0, y: 0, scale: 1 });
  const [displayView, setDisplayView] = useState<CanvasView>(rawLive.committed);
  const { attach, get, set: rawSet, animateTo, committed } = rawLive;
  const setView = useCallback(
    (view: CanvasView): void => {
      setDisplayView(view);
      writeCanvasView(canvasId, view);
      rawSet(view);
    },
    [canvasId, rawSet],
  );
  const animateView = useCallback(
    (view: CanvasView, onDone?: () => void): void => {
      setDisplayView(view);
      writeCanvasView(canvasId, view);
      animateTo(view, onDone);
    },
    [canvasId, animateTo],
  );
  const live = useMemo<LiveView>(
    () => ({ get, set: setView, animateTo: animateView, committed, attach }),
    [get, setView, animateView, committed, attach],
  );
  const attachViewport = useCallback(
    (element: HTMLDivElement | null): void => {
      viewportRef.current = element;
      attach(worldRef.current, element);
    },
    [attach],
  );
  const attachWorld = useCallback(
    (element: HTMLDivElement | null): void => {
      worldRef.current = element;
      attach(element, viewportRef.current);
    },
    [attach],
  );
  return { live, displayView, storedView, viewportRef, attachViewport, attachWorld, setView };
}
