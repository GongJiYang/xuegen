import { articleStrings } from "./article-strings.js";
import type { SessionRole } from "@shared/protocol.js";

export type ArticleSavedNode =
  | { kind: "article-saved"; title: string; path: string; words: number }
  | { kind: "article-saved"; error: string };

export function canTrashAfterArticle(role: SessionRole | null | undefined): boolean {
  return role === null || role === undefined || role.kind === "free";
}

function broken(): ArticleSavedNode {
  return { kind: "article-saved", error: articleStrings.broken };
}

export function parseArticleSaved(code: string): ArticleSavedNode {
  let raw: unknown;
  try {
    raw = JSON.parse(code);
  } catch {
    return broken();
  }
  if (typeof raw !== "object" || raw === null) return broken();
  const { title, path, words } = raw as Record<string, unknown>;
  if (typeof title !== "string" || title.trim() === "") return broken();
  if (typeof path !== "string" || !path.startsWith("wiki/articles/")) return broken();
  if (typeof words !== "number" || !Number.isInteger(words) || words < 0) return broken();
  return { kind: "article-saved", title: title.trim(), path, words };
}
