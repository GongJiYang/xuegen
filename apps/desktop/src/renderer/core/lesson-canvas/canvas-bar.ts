import { useSyncExternalStore } from "react";

export interface CanvasBar {
  shown: number;
  total: number | null;
  outlineOpen: boolean;
  scale: number;
  writing: boolean;
  canGenerate: boolean;
  viewOnly: boolean;
  toggleOutline(): void;
  toggleView(): void;
  next(): void;
  zoomIn(): void;
  zoomOut(): void;
  fitAll(): void;
}

let snapshot: CanvasBar | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): CanvasBar | null {
  return snapshot;
}

function notify(): void {
  for (const listener of listeners) listener();
}

function sameCanvasBar(left: CanvasBar, right: CanvasBar): boolean {
  return (
    left.shown === right.shown &&
    left.total === right.total &&
    left.outlineOpen === right.outlineOpen &&
    left.scale === right.scale &&
    left.writing === right.writing &&
    left.canGenerate === right.canGenerate &&
    left.viewOnly === right.viewOnly &&
    left.toggleOutline === right.toggleOutline &&
    left.toggleView === right.toggleView &&
    left.next === right.next &&
    left.zoomIn === right.zoomIn &&
    left.zoomOut === right.zoomOut &&
    left.fitAll === right.fitAll
  );
}

export function publishCanvasBar(next: CanvasBar): CanvasBar {
  if (snapshot !== null && sameCanvasBar(snapshot, next)) {
    return snapshot;
  }
  snapshot = next;
  notify();
  return next;
}

export function clearCanvasBar(published: CanvasBar): void {
  if (snapshot !== published) return;
  snapshot = null;
  notify();
}

export function useCanvasBar(): CanvasBar | null {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
