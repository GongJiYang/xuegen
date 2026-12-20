import { createContext } from "react";
import type { ArticleState } from "./use-article.js";

export const ArticleContext = createContext<ArticleState | null>(null);
