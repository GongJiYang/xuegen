import { createContext, useContext } from "react";

export const AskDisabledContext = createContext(false);

export function useAskDisabled(): boolean {
  return useContext(AskDisabledContext);
}
