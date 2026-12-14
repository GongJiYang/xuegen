import { createContext } from "react";

export interface ContentActions {
  send(text: string): void;
  readOnly?: boolean;
}

export const ContentActionsContext = createContext<ContentActions | null>(null);
