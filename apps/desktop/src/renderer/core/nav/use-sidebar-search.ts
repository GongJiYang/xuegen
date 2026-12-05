import { useCallback, useEffect, useState } from "react";

export interface SidebarSearch {
  query: string;
  open: boolean;
  setQuery(value: string): void;
  toggle(): void;
  close(): void;
}

/** 侧栏搜索会话：⌘K / Ctrl+K 开合；收起时先展开再开。 */
export function useSidebarSearch(collapsed: boolean, onExpand: () => void): SidebarSearch {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const expand = useCallback((): void => {
    if (collapsed) onExpand();
  }, [collapsed, onExpand]);

  const close = useCallback((): void => {
    setQuery("");
    setOpen(false);
  }, []);

  const toggle = useCallback((): void => {
    if (open) {
      close();
      return;
    }
    expand();
    setOpen(true);
  }, [open, close, expand]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (!event.metaKey && !event.ctrlKey) return;
      if (event.shiftKey || event.altKey) return;
      if (event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      toggle();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);

  return { query, open, setQuery, toggle, close };
}
