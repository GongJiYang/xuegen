/**
 * The 今日卡 view shared with the 今日条, within the Bear skin.
 *
 * The card view is built by `core/board/control-card` and drawn by `ControlCard`;
 * the 今日条 needs only its summary, so the card publishes the whole view here
 * (same module-level store pattern as `back-to-latest.ts`). `useSyncExternalStore`
 * needs a stable snapshot for an unchanged state, so the view object is reused.
 */

import { useSyncExternalStore } from "react";
import type { ControlCardView } from "../../core/board/control-card.js";

let snapshot: ControlCardView | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ControlCardView | null {
  return snapshot;
}

function notify(): void {
  for (const listener of listeners) listener();
}

/** Publish the card view for the strip; returns the value to keep for clearing. */
export function publishTodayView(view: ControlCardView): ControlCardView {
  if (snapshot === view) return snapshot;
  snapshot = view;
  notify();
  return view;
}

/** Forget a published view, but only while it is still the current one. */
export function clearTodayView(view: ControlCardView): void {
  if (snapshot !== view) return;
  snapshot = null;
  notify();
}

/** Subscribe to the current card view (null while there is no card). */
export function useTodayView(): ControlCardView | null {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
