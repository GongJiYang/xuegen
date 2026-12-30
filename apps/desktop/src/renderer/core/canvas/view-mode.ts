import { useEffect, useSyncExternalStore, type RefObject } from "react";

export type ViewModeKind = "lesson" | "page";

export const VIEW_MODE_KEYS: Readonly<Record<ViewModeKind, string>> = {
  lesson: "xuegen.canvas.viewMode.lesson",
  page: "xuegen.canvas.viewMode.page",
};

const memory: Record<ViewModeKind, boolean> = { lesson: false, page: false };
const snapshots: Record<ViewModeKind, boolean | null> = { lesson: null, page: null };
const failedWrite: Record<ViewModeKind, { stored: string | null } | null> = {
  lesson: null,
  page: null,
};
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    snapshots.lesson = null;
    snapshots.page = null;
    failedWrite.lesson = null;
    failedWrite.page = null;
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const listener of listeners) listener();
}

export function viewModeKey(kind: ViewModeKind): string {
  return VIEW_MODE_KEYS[kind];
}

export function readViewMode(kind: ViewModeKind): boolean {
  if (listeners.size > 0 && snapshots[kind] !== null) return snapshots[kind];
  try {
    const raw = window.localStorage.getItem(viewModeKey(kind));
    const failed = failedWrite[kind];
    if (failed !== null) {
      if (failed.stored === raw) return snapshots[kind] ?? memory[kind];
      failedWrite[kind] = null;
    }
    return raw === "1";
  } catch {
    return snapshots[kind] ?? memory[kind];
  }
}

export function writeViewMode(kind: ViewModeKind, on: boolean): void {
  memory[kind] = on;
  snapshots[kind] = on;
  try {
    window.localStorage.setItem(viewModeKey(kind), on ? "1" : "0");
    failedWrite[kind] = null;
  } catch {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(viewModeKey(kind));
    } catch {
      stored = null;
    }
    failedWrite[kind] = { stored };
  }
  notify();
}

export function toggleViewMode(kind: ViewModeKind): void {
  writeViewMode(kind, !readViewMode(kind));
}

export function useViewMode(kind: ViewModeKind): boolean {
  return useSyncExternalStore(subscribe, () => readViewMode(kind), () => false);
}

interface ShortcutEntry {
  kind: ViewModeKind;
  elementRef?: RefObject<HTMLElement | null> | undefined;
}

const shortcutEntries: ShortcutEntry[] = [];

function entryVisible(entry: ShortcutEntry): boolean {
  const element = entry.elementRef?.current ?? null;
  return element === null || element.closest("[hidden]") === null;
}

function shortcutTarget(event: KeyboardEvent): ShortcutEntry | null {
  const visible = shortcutEntries.filter(entryVisible);
  if (visible.length === 0) return null;
  const target = event.target instanceof Element ? event.target.closest(".bear-canvas") : null;
  if (target !== null) {
    const kind: ViewModeKind = target.getAttribute("data-canvas-mode") === "page" ? "page" : "lesson";
    const match = visible.find((entry) => entry.kind === kind);
    if (match !== undefined) return match;
  }
  return visible[visible.length - 1] ?? null;
}

export const SHORTCUT_BLOCKERS =
  "[role='dialog'], dialog[open], [role='menu'], [role='listbox'], .bear-dlg, .bear-menu, .bear-pop, .bear-slash";

export function isViewModeShortcut(
  event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">,
): boolean {
  return (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "l"
  );
}

export function useViewModeShortcut(
  kind: ViewModeKind,
  enabled = true,
  elementRef?: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!enabled) return;
    const entry: ShortcutEntry = { kind, elementRef };
    shortcutEntries.push(entry);
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || !isViewModeShortcut(event)) return;
      if (!entryVisible(entry)) return;
      if (document.querySelector(SHORTCUT_BLOCKERS) !== null) return;
      if (shortcutTarget(event) !== entry) return;
      event.preventDefault();
      toggleViewMode(kind);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      const index = shortcutEntries.indexOf(entry);
      if (index >= 0) shortcutEntries.splice(index, 1);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [kind, enabled, elementRef]);
}
