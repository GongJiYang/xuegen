import { useCallback, useState } from "react";
import type { ToolId } from "../contract.js";

interface KeysFocusRequest {
  count: number;
  source: string | null;
  handled: boolean;
}

export function useKeysFocus(openTool: (tool: ToolId) => void): {
  keysFocus: number;
  keysFocusSource: string | null;
  keysFocusHandled: boolean;
  openKeys: (sourceId?: string) => void;
  markKeysFocusHandled: (request: number) => void;
} {
  const [request, setRequest] = useState<KeysFocusRequest>({ count: 0, source: null, handled: true });
  const openKeys = useCallback((sourceId?: string) => {
    openTool("skills");
    setRequest((current) => ({ count: current.count + 1, source: sourceId ?? null, handled: false }));
  }, [openTool]);
  const markKeysFocusHandled = useCallback((count: number) => {
    setRequest((current) => (current.count === count && !current.handled ? { ...current, handled: true } : current));
  }, []);
  return {
    keysFocus: request.count,
    keysFocusSource: request.source,
    keysFocusHandled: request.handled,
    openKeys,
    markKeysFocusHandled,
  };
}
