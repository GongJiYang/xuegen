import { useCallback, useLayoutEffect, useState, type RefObject } from "react";

export interface CanvasComposerBox {
  left: number;
  width: number;
  top: number;
  height: number;
  bottom: number;
  canvasHeight: number;
}

function sameBox(previous: CanvasComposerBox | null, next: CanvasComposerBox): boolean {
  if (previous === null) return false;
  return (
    previous.left === next.left &&
    previous.width === next.width &&
    previous.top === next.top &&
    previous.height === next.height &&
    previous.bottom === next.bottom &&
    previous.canvasHeight === next.canvasHeight
  );
}

export function useCanvasComposerBox(
  viewportRef: RefObject<HTMLElement | null>,
  narrow = false,
  inset = 0,
  tight = false,
): CanvasComposerBox | null {
  const [box, setBox] = useState<CanvasComposerBox | null>(null);
  const measure = useCallback(() => {
    const canvas = viewportRef.current;
    if (canvas === null) return;
    const column = canvas.closest<HTMLElement>(".bear-column");
    const composer =
      column?.querySelector<HTMLElement>(".bear-composer") ??
      document.querySelector<HTMLElement>(".bear-composer");
    if (composer === null) return;
    const canvasRect = canvas.getBoundingClientRect();
    const composerRect = composer.getBoundingClientRect();
    const height = composer.offsetHeight || composerRect.height;
    const width = composer.offsetWidth || composerRect.width;
    const canvasHeight = canvas.clientHeight || canvasRect.height;
    const canvasWidth = canvas.clientWidth || canvasRect.width;
    if (height <= 0 || width <= 0 || canvasHeight <= 0) return;
    const top =
      composerRect.height > 0 ? composerRect.top - canvasRect.top : canvasHeight - 20 - height;
    const left =
      composerRect.width > 0 ? composerRect.left - canvasRect.left : (canvasWidth - width) / 2;
    const next: CanvasComposerBox = {
      left,
      width,
      top,
      height,
      bottom: canvasHeight - top + 16,
      canvasHeight,
    };
    setBox((previous) => (sameBox(previous, next) ? previous : next));
  }, [viewportRef]);

  useLayoutEffect(() => {
    measure();
    const canvas = viewportRef.current;
    if (canvas === null || typeof ResizeObserver === "undefined") return;
    const column = canvas.closest<HTMLElement>(".bear-column");
    const composer =
      column?.querySelector<HTMLElement>(".bear-composer") ??
      document.querySelector<HTMLElement>(".bear-composer");
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    if (composer !== null) observer.observe(composer);
    return () => observer.disconnect();
  }, [measure, viewportRef, narrow, inset, tight]);

  return box;
}
