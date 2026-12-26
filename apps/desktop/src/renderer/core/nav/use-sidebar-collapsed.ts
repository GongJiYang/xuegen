import { useCallback, useEffect, useRef, useState } from "react";

export const SIDEBAR_KEY = "xuegen.sidebar.collapsed";

const NARROW_QUERY = "(max-width: 1399px)";

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) === "1";
  } catch {
    return false;
  }
}

function writeCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(SIDEBAR_KEY, collapsed ? "1" : "0");
  } catch {
    // Storage can be unavailable (private mode); the toggle still works in memory.
  }
}

function isNarrow(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia(NARROW_QUERY).matches;
}

const ESCAPE_BLOCKERS =
  "[role='dialog'], [role='menu'], [role='listbox'], dialog[open], .bear-menu, .bear-pop, .bear-side-folder-menu, input.bear-side-search";

function escapeTaken(event: KeyboardEvent): boolean {
  if (event.defaultPrevented) return true;
  const target = event.target;
  if (target instanceof HTMLInputElement) return true;
  if (target instanceof Element && target.closest(ESCAPE_BLOCKERS) !== null) return true;
  if (typeof document === "undefined") return false;
  return document.querySelector(ESCAPE_BLOCKERS) !== null;
}

/** 侧栏的收起状态：本地记住，⌘B 切换；窄窗默认收起，点 ◧ / ⌘B 可临时展开，不记住。 */
export function useSidebarCollapsed(): [
  collapsed: boolean,
  toggle: () => void,
  floating: boolean,
  collapse: () => void,
] {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [narrow, setNarrow] = useState(isNarrow);
  // Narrow windows are only collapsed by default, not locked; a temporary open
  // is not stored and is discarded when the window crosses the breakpoint.
  const [narrowOpen, setNarrowOpen] = useState(false);
  const narrowRef = useRef(narrow);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(NARROW_QUERY);
    const onChange = (event: MediaQueryListEvent): void => {
      narrowRef.current = event.matches;
      setNarrow(event.matches);
      setNarrowOpen(false);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const toggle = useCallback((): void => {
    if (narrowRef.current) {
      setNarrowOpen((prev) => !prev);
      return;
    }
    setCollapsed((prev) => {
      const next = !prev;
      writeCollapsed(next);
      return next;
    });
  }, []);

  const collapse = useCallback((): void => {
    if (narrowRef.current) setNarrowOpen(false);
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (!event.metaKey && !event.ctrlKey) return;
      if (event.shiftKey || event.altKey) return;
      if (event.key.toLowerCase() !== "b") return;
      event.preventDefault();
      toggle();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);

  const showing = narrow ? !narrowOpen : collapsed;
  const floating = narrow && narrowOpen;

  useEffect(() => {
    if (!floating) return;
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key !== "Escape") return;
      if (escapeTaken(event)) return;
      collapse();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [floating, collapse]);

  return [showing, toggle, floating, collapse];
}
