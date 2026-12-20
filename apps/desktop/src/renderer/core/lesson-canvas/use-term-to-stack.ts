import { useLayoutEffect } from "react";
import type { ArticleState } from "../lesson-article/use-article.js";
import { paneKey, type PaneTarget } from "../lesson-article/stack.js";

export type TermClick = (term: string, subject: string | null, target: HTMLElement) => boolean;

export function useTermToStack(
  article: ArticleState,
  termClickRef?: { current: TermClick | null },
): void {
  useLayoutEffect(() => {
    if (termClickRef === undefined) return;
    termClickRef.current = (term, subject, target) => {
      const pane = target.closest(".bear-article-pane");
      const host = pane?.closest(".bear-article-stack") ?? null;
      let index = -1;
      if (pane !== null && host !== null) {
        index = Array.from(host.querySelectorAll(".bear-article-pane")).indexOf(pane);
      }
      const next: PaneTarget = { kind: "term", term, subject };
      article.stack.open(next, index, `${index}:${paneKey(next)}`);
      return true;
    };
    return () => {
      termClickRef.current = null;
    };
  });
}
