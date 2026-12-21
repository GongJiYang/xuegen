import { useContext, useLayoutEffect, useMemo, type JSX, type MouseEvent, type RefObject } from "react";
import type { LessonCardView } from "@shared/lesson-card.js";
import { paneKey, type PaneTarget } from "../../core/lesson-article/stack.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { NodeArticle } from "../../core/lesson-article/use-article.js";
import { TermIndexContext } from "../../core/terms/context.js";
import { planTerms } from "../../core/terms/mark-terms.js";
import type { TermIndex } from "../../core/terms/term-index.js";

export function paneLinkKey(index: number, target: PaneTarget): string {
  return `${index}:${paneKey(target)}`;
}

export interface ArticleMarks {
  index: TermIndex;
  sets: Set<string>[];
}

export function useArticleMarks(
  card: LessonCardView | null,
  question: string | null,
  hints: readonly string[] | undefined,
): ArticleMarks | null {
  const termIndex = useContext(TermIndexContext);
  return useMemo(() => {
    if (termIndex === null || card === null) return null;
    const texts = [...card.paragraphs, ...(question === null ? [] : [question]), ...(hints ?? [])];
    return { index: termIndex, sets: planTerms(texts, termIndex) };
  }, [card, question, hints, termIndex]);
}

export function useOpenTermLinks(
  ref: RefObject<HTMLElement | null>,
  activeLinks: ReadonlySet<string>,
  fromIndex: number,
): void {
  useLayoutEffect(() => {
    const host = ref.current;
    if (host === null) return;
    for (const span of host.querySelectorAll<HTMLElement>(".xg-term")) {
      const term = span.dataset["term"];
      if (term === undefined) continue;
      const target: PaneTarget = { kind: "term", term, subject: span.dataset["subject"] ?? null };
      if (activeLinks.has(paneLinkKey(fromIndex, target))) span.setAttribute("data-open", "");
      else span.removeAttribute("data-open");
    }
  });
}

export function termClickTarget(found: HTMLElement): PaneTarget | null {
  const term = found.dataset["term"];
  if (term === undefined) return null;
  return { kind: "term", term, subject: found.dataset["subject"] ?? null };
}

export function articleCardClick(article: NodeArticle, event: MouseEvent<HTMLElement>): void {
  const found = event.target instanceof Element ? event.target.closest(".xg-term") : null;
  if (!(found instanceof HTMLElement)) return;
  const target = termClickTarget(found);
  if (target === null) return;
  event.preventDefault();
  event.stopPropagation();
  article.stack.open(target, -1, paneLinkKey(-1, target));
}

export function ArticlePages({
  article,
  pages,
}: {
  article: NodeArticle;
  pages: { from: number; to: number };
}): JSX.Element {
  const target: PaneTarget = { kind: "book", from: pages.from, to: pages.to };
  const key = paneLinkKey(-1, target);
  return (
    <button
      type="button"
      className="bear-link bear-article-pages"
      data-open={article.stack.activeLinks.has(key) ? "" : undefined}
      onClick={() => article.stack.open(target, -1, key)}
    >
      {articleStrings.pages(pages.from, pages.to)}
    </button>
  );
}
