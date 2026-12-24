import { useCallback, useState } from "react";
import type { ToolId } from "../contract.js";

export function useKeysFocus(openTool: (tool: ToolId) => void): {
  keysFocus: number;
  openKeys: () => void;
} {
  const [keysFocus, setKeysFocus] = useState(0);
  const openKeys = useCallback(() => {
    openTool("skills");
    setKeysFocus((count) => count + 1);
  }, [openTool]);
  return { keysFocus, openKeys };
}
