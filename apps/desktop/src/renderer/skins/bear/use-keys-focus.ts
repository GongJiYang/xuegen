import { useCallback, useState } from "react";
import type { ToolId } from "../contract.js";

export function useKeysFocus(openTool: (tool: ToolId) => void): {
  keysFocus: number;
  keysFocusSource: string | null;
  openKeys: (sourceId?: string) => void;
} {
  const [keysFocus, setKeysFocus] = useState(0);
  const [keysFocusSource, setKeysFocusSource] = useState<string | null>(null);
  const openKeys = useCallback((sourceId?: string) => {
    openTool("skills");
    setKeysFocusSource(sourceId ?? null);
    setKeysFocus((count) => count + 1);
  }, [openTool]);
  return { keysFocus, keysFocusSource, openKeys };
}
