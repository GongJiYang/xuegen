import { createContext } from "react";

export interface ArticleActions {
  file: string;
  onTrashed(): void;
}

export interface ContentActions {
  send(text: string): void;
  readOnly?: boolean;
  article?: ArticleActions | null;
}

export const ContentActionsContext = createContext<ContentActions | null>(null);
