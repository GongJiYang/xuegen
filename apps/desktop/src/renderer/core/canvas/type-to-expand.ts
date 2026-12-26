import { useEffect, useRef, type RefObject } from "react";
import { flushSync } from "react-dom";
import { isPrintableKey } from "./fold.js";

const BLOCKED_ACTIVE =
  "input, textarea, select, [contenteditable], [role='dialog'], [role='menu'], [role='listbox'], [role='textbox'], .bear-menu, .bear-slash, .bear-dlg, .bear-drawer, .bear-canvas-outline";
const BLOCKED_OPEN = "[role='dialog'], [role='menu'], [role='listbox']";

export function useTypeToExpand({
  enabled,
  expand,
  fieldRef,
  rootRef,
}: {
  enabled: boolean;
  expand: () => void;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  rootRef: RefObject<HTMLElement | null>;
}): void {
  const latest = useRef({ enabled, expand });
  useEffect(() => {
    latest.current = { enabled, expand };
  }, [enabled, expand]);
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!latest.current.enabled) return;
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
      if (!isPrintableKey(event)) return;
      const root = rootRef.current;
      if (root !== null && root.closest("[hidden]") !== null) return;
      const active = document.activeElement;
      if (active instanceof Element && active.closest(BLOCKED_ACTIVE) !== null) return;
      if (event.target instanceof Element && event.target.closest(BLOCKED_ACTIVE) !== null) return;
      if (document.querySelector(BLOCKED_OPEN) !== null) return;
      flushSync(() => latest.current.expand());
      const field = fieldRef.current;
      if (field === null) return;
      field.focus();
      const end = field.value.length;
      field.setSelectionRange(end, end);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enabled, fieldRef, rootRef]);
}
