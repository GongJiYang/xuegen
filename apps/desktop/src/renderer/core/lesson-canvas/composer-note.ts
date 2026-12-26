import { useEffect, useSyncExternalStore } from "react";

export interface ComposerNote {
  hint: string;
  endCard: boolean;
}

let snapshot: ComposerNote | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ComposerNote | null {
  return snapshot;
}

function notify(): void {
  for (const listener of listeners) listener();
}

export function publishComposerNote(hint: string, endCard: boolean): ComposerNote {
  if (snapshot !== null && snapshot.hint === hint && snapshot.endCard === endCard) {
    return snapshot;
  }
  const next = { hint, endCard };
  snapshot = next;
  notify();
  return next;
}

export function clearComposerNote(published: ComposerNote): void {
  if (snapshot !== published) return;
  snapshot = null;
  notify();
}

export function useComposerNote(): ComposerNote | null {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function usePublishComposerNote(hint: string | null, endCard: boolean): void {
  useEffect(() => {
    if (hint === null) return;
    const published = publishComposerNote(hint, endCard);
    return () => {
      clearComposerNote(published);
    };
  }, [hint, endCard]);
}
