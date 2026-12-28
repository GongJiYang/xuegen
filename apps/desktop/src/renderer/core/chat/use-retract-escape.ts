import { useEffect, type RefObject } from "react";
import { ESCAPE_BLOCKERS } from "../nav/escape-blockers.js";

const OTHER_INPUT = "input, textarea, select, [contenteditable]";

export interface RetractEscapeOptions {
  enabled: boolean;
  rootRef: RefObject<HTMLElement | null>;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  onEscape: () => void;
  blockers?: string;
}

function focusOwnsEscape(field: HTMLTextAreaElement | null): boolean {
  const active = document.activeElement;
  if (field !== null && active === field) return true;
  if (!(active instanceof Element)) return false;
  return active.closest(OTHER_INPUT) !== null;
}

export function useRetractEscape({
  enabled,
  rootRef,
  fieldRef,
  onEscape,
  blockers,
}: RetractEscapeOptions): void {
  useEffect(() => {
    if (!enabled) return;
    const selector =
      blockers === undefined || blockers === ""
        ? ESCAPE_BLOCKERS
        : `${ESCAPE_BLOCKERS}, ${blockers}`;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (event.repeat || event.defaultPrevented) return;
      if (event.isComposing || event.keyCode === 229) return;
      const root = rootRef.current;
      if (root === null || root.closest("[hidden]") !== null) return;
      if (focusOwnsEscape(fieldRef.current)) return;
      if (event.target instanceof Element && event.target.closest(selector) !== null) return;
      if (document.querySelector(selector) !== null) return;
      event.preventDefault();
      event.stopPropagation();
      onEscape();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enabled, rootRef, fieldRef, onEscape, blockers]);
}
