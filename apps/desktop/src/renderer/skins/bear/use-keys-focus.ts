import { useCallback, useState } from "react";
import type { ToolId } from "../contract.js";

export type KeysTarget =
  | { kind: "source"; id: string }
  | { kind: "models" }
  | { kind: "exa" };

interface KeysFocusRequest {
  count: number;
  target: KeysTarget | null;
  handled: boolean;
}

export function useKeysFocus(openTool: (tool: ToolId) => void): {
  keysFocus: number;
  keysFocusTarget: KeysTarget | null;
  keysFocusHandled: boolean;
  openKeys: (target?: KeysTarget) => void;
  markKeysFocusHandled: (request: number) => void;
} {
  const [request, setRequest] = useState<KeysFocusRequest>({ count: 0, target: null, handled: true });
  const openKeys = useCallback((target: KeysTarget = { kind: "models" }) => {
    openTool("skills");
    setRequest((current) => ({ count: current.count + 1, target, handled: false }));
  }, [openTool]);
  const markKeysFocusHandled = useCallback((count: number) => {
    setRequest((current) => (current.count === count && !current.handled ? { ...current, handled: true } : current));
  }, []);
  return {
    keysFocus: request.count,
    keysFocusTarget: request.target,
    keysFocusHandled: request.handled,
    openKeys,
    markKeysFocusHandled,
  };
}
