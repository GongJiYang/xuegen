import type { Root as HastRoot } from "hast";
import { markdownToHast } from "./markdown-to-hast.js";

export const MARKDOWN_CACHE_LIMIT = 500;

const cache = new Map<string, HastRoot>();

export function markdownToHastCached(markdown: string): HastRoot {
  const cached = cache.get(markdown);
  if (cached !== undefined) {
    cache.delete(markdown);
    cache.set(markdown, cached);
    return cached;
  }
  const tree = markdownToHast(markdown);
  cache.set(markdown, tree);
  if (cache.size > MARKDOWN_CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return tree;
}
