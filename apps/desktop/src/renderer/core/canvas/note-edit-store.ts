import { useSyncExternalStore } from "react";

let editingId: string | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function snapshotOf(id: string): boolean {
  return editingId === id;
}

function serverSnapshot(): boolean {
  return false;
}

export function startNoteEdit(id: string): void {
  if (editingId === id) return;
  editingId = id;
  notify();
}

export function stopNoteEdit(id?: string): void {
  if (editingId === null) return;
  if (id !== undefined && editingId !== id) return;
  editingId = null;
  notify();
}

export function useNoteEditing(id: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => snapshotOf(id),
    serverSnapshot,
  );
}
