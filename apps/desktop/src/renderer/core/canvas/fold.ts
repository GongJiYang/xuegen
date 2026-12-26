import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export interface FoldConditions {
  userExpanded: boolean;
  hasText: boolean;
  forced: boolean;
}

export function foldExpanded({ userExpanded, hasText, forced }: FoldConditions): boolean {
  return userExpanded || hasText || forced;
}

export function foldHasText(value: string): boolean {
  return value.trim().length > 0;
}

export function isFoldShortcut(
  event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">,
): boolean {
  return (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "j"
  );
}

export function isPrintableKey(
  event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey">,
): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  if (event.key === " ") return false;
  return Array.from(event.key).length === 1;
}

export interface FoldOptions {
  enabled: boolean;
  resetKey: string | null;
  hasText: boolean;
  forced: boolean;
  waiting: boolean;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  rootRef: RefObject<HTMLElement | null>;
  getCanvas: () => Element | null;
}

export interface FoldController {
  expanded: boolean;
  focusTick: number;
  expand: () => void;
  fold: (force?: boolean) => void;
}

const FOLD_INTERACTIVE =
  "button, a, input, textarea, select, label, [contenteditable], [role='menuitem'], [role='menu'], [role='dialog'], [role='button'], .bear-menu, .bear-slash";
const FOLD_IGNORE =
  ".bear-canvas-outline, .bear-canvas-tools, .bear-canvas-ending, .bear-canvas-ask, .bear-article-stack, .bear-canvas-page-title, .bear-canvas-float, .bear-canvas-sel-float, .bear-canvas-sel-tool, .bear-canvas-back, .bear-canvas-error, .bear-canvas-failure, .bear-canvas-toast";
const FOREIGN_EDITABLE =
  "input, textarea, select, [contenteditable], [role='dialog'], [role='menu'], [role='listbox'], .bear-menu, .bear-dlg, .bear-drawer, .bear-canvas-outline";

function hiddenRoot(root: Element | null): boolean {
  return root !== null && root.closest("[hidden]") !== null;
}

function foldClickTarget(target: EventTarget | null, root: Element | null, canvas: Element): boolean {
  if (!(target instanceof Element)) return false;
  if (!canvas.contains(target)) return false;
  if (root !== null && root.contains(target)) return false;
  if (target.closest(FOLD_INTERACTIVE) !== null) return false;
  if (target.closest(FOLD_IGNORE) !== null) return false;
  return true;
}

export function useFold({
  enabled,
  resetKey,
  hasText,
  forced,
  waiting,
  fieldRef,
  rootRef,
  getCanvas,
}: FoldOptions): FoldController {
  const [state, setState] = useState<{ key: string | null; userExpanded: boolean }>({
    key: resetKey,
    userExpanded: false,
  });
  const [focusTick, setFocusTick] = useState(0);
  if (state.key !== resetKey) setState({ key: resetKey, userExpanded: false });
  if (!enabled && state.userExpanded) setState({ key: state.key, userExpanded: false });
  if (waiting && state.userExpanded) setState({ key: state.key, userExpanded: false });
  const userExpanded = enabled && state.key === resetKey && !waiting ? state.userExpanded : false;
  const expanded = !enabled || foldExpanded({ userExpanded, hasText, forced });
  const latest = useRef({ enabled, hasText, forced, expanded, fieldRef });
  useEffect(() => {
    latest.current = { enabled, hasText, forced, expanded, fieldRef };
  }, [enabled, hasText, forced, expanded, fieldRef]);

  const expand = useCallback((): void => {
    setState((previous) =>
      previous.userExpanded ? previous : { key: previous.key, userExpanded: true },
    );
    setFocusTick((tick) => tick + 1);
  }, []);

  const fold = useCallback((force = false): void => {
    const current = latest.current;
    if (!current.enabled) return;
    if (!force && (current.hasText || current.forced)) return;
    setState((previous) =>
      previous.userExpanded ? { key: previous.key, userExpanded: false } : previous,
    );
  }, []);

  useEffect(() => {
    if (focusTick === 0 || !expanded) return;
    const field = fieldRef.current;
    if (field !== null) field.focus();
  }, [focusTick, expanded, fieldRef]);

  useEffect(() => {
    if (!enabled) return;
    let down: { id: number; x: number; y: number; moved: boolean } | null = null;
    const onPointerDown = (event: PointerEvent): void => {
      if (event.button !== 0) return;
      const current = latest.current;
      if (!current.enabled) return;
      const root = rootRef.current;
      if (hiddenRoot(root)) return;
      const canvas = getCanvas();
      if (canvas === null) return;
      if (!foldClickTarget(event.target, root, canvas)) return;
      down = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    };
    const onPointerMove = (event: PointerEvent): void => {
      if (down === null || event.pointerId !== down.id) return;
      if (Math.abs(event.clientX - down.x) + Math.abs(event.clientY - down.y) > 3) {
        down.moved = true;
      }
    };
    const onPointerUp = (event: PointerEvent): void => {
      const started = down;
      if (started === null || event.pointerId !== started.id) return;
      down = null;
      if (started.moved) return;
      if (Math.abs(event.clientX - started.x) + Math.abs(event.clientY - started.y) > 3) return;
      const root = rootRef.current;
      if (hiddenRoot(root)) return;
      const canvas = getCanvas();
      if (canvas === null) return;
      if (!foldClickTarget(event.target, root, canvas)) return;
      fold();
    };
    const onPointerCancel = (): void => {
      down = null;
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("pointermove", onPointerMove, true);
    document.addEventListener("pointerup", onPointerUp, true);
    document.addEventListener("pointercancel", onPointerCancel, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("pointermove", onPointerMove, true);
      document.removeEventListener("pointerup", onPointerUp, true);
      document.removeEventListener("pointercancel", onPointerCancel, true);
    };
  }, [enabled, fold, getCanvas, rootRef]);

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      const current = latest.current;
      if (!current.enabled || event.defaultPrevented) return;
      if (hiddenRoot(rootRef.current)) return;
      if (isFoldShortcut(event)) {
        event.preventDefault();
        if (!current.expanded) expand();
        else if (!current.hasText && !current.forced) fold();
        return;
      }
      if (event.key !== "Escape" || !current.expanded) return;
      const active = document.activeElement;
      const field = current.fieldRef.current;
      if (active instanceof Element && active !== field) {
        if (active.closest(FOREIGN_EDITABLE) !== null) return;
      }
      if (current.hasText || current.forced) return;
      event.preventDefault();
      fold();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, expand, fold, rootRef]);

  return { expanded, focusTick, expand, fold };
}
