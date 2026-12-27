import { useContext, type JSX } from "react";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import type { PaneTarget } from "../../core/lesson-article/stack.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import { useBookPage } from "../../core/lesson-article/use-book-page.js";
import { useWikiPage } from "../../core/lesson-article/use-wiki-page.js";
import { TermIndexContext, useTermInfo } from "../../core/terms/context.js";
import { planTerms } from "../../core/terms/mark-terms.js";
import { Markdown } from "./content.js";
import { InlineText } from "./inline-text.js";
import { paneLinkKey } from "./article-links.js";

const EMPTY_CARDS: ArticleCard[] = [];

export function paneCards(article: ArticleState): ArticleCard[] {
  return article.view?.cards ?? EMPTY_CARDS;
}

function backlinkCards(cards: readonly ArticleCard[], target: PaneTarget): ArticleCard[] {
  if (target.kind === "term") {
    return cards.filter(
      (entry) =>
        entry.card.terms.includes(target.term) ||
        entry.card.paragraphs.some((paragraph) => paragraph.includes(target.term)),
    );
  }
  if (target.kind === "book") {
    return cards.filter((entry) => {
      const pages = entry.card.pages;
      return pages !== undefined && pages.from <= target.to && target.from <= pages.to;
    });
  }
  const label = articleStrings.cardLabel(target.n);
  return cards.filter(
    (entry) =>
      entry.card.n !== target.n &&
      entry.card.paragraphs.some((paragraph) => paragraph.includes(label)),
  );
}

export function PaneBacklinks({
  article,
  index,
  target,
}: {
  article: ArticleState;
  index: number;
  target: PaneTarget;
}): JSX.Element {
  const cards = backlinkCards(paneCards(article), target);
  return (
    <footer className="bear-article-backlinks">
      <b>{articleStrings.backlinks}</b>
      {cards.length === 0 ? (
        <span>{articleStrings.noBacklinks}</span>
      ) : (
        cards.map((entry) => {
          const next: PaneTarget = { kind: "card", n: entry.card.n };
          const key = paneLinkKey(index, next);
          return (
            <button
              type="button"
              className="bear-link bear-link--md bear-article-backlink"
              key={entry.card.n}
              data-open={article.stack.activeLinks.has(key) ? "" : undefined}
              onClick={() => article.stack.open(next, index, key)}
            >
              {articleStrings.cardLabel(entry.card.n)} · <InlineText text={entry.card.title} />
            </button>
          );
        })
      )}
    </footer>
  );
}

export function TermPaneBody({
  target,
}: {
  target: Extract<PaneTarget, { kind: "term" }>;
}): JSX.Element {
  const lookup = useTermInfo();
  const info = lookup(target.term, target.subject);
  const page = useWikiPage(info?.path ? info.path : null);
  const termIndex = useContext(TermIndexContext);
  const markdown = page?.status === "ready" ? page.value.markdown : null;
  const terms = termIndex === null || markdown === null ? null : planTerms([markdown], termIndex)[0];
  if (page === null) {
    return (
      <div className="bear-article-termdef">
        {info?.definition ? <Markdown markdown={info.definition} /> : null}
        <p>{articleStrings.noPage}</p>
      </div>
    );
  }
  if (page.status === "loading") return <p>{articleStrings.loading}</p>;
  if (page.status === "error") return <p className="bear-article-pane-error">{page.message}</p>;
  return <Markdown markdown={page.value.markdown} terms={terms ?? null} index={termIndex} />;
}

export function BookPaneBody({
  article,
  course,
  index,
  target,
}: {
  article: ArticleState;
  course: string | null;
  index: number;
  target: Extract<PaneTarget, { kind: "book" }>;
}): JSX.Element {
  const state = useBookPage(course, target.from, target.to);
  const prev = target.from - 1;
  const next = target.to + 1;
  return (
    <>
      {state.status === "loading" && <p>{articleStrings.loading}</p>}
      {state.status === "error" && (
        <p className="bear-article-pane-error" role="alert">
          {state.message}
        </p>
      )}
      {state.status === "ready" && (
        <>
          <div className="bear-article-pane-sub">{state.value.label}</div>
          <div className="bear-article-booktext">{state.value.text}</div>
        </>
      )}
      <div className="bear-article-booknav">
        <button
          type="button"
          className="bear-link"
          disabled={target.from <= 1}
          onClick={() => article.stack.open({ kind: "book", from: prev, to: prev }, index - 1, null)}
        >
          ‹ p.{prev}
        </button>
        <button
          type="button"
          className="bear-link"
          onClick={() => article.stack.open({ kind: "book", from: next, to: next }, index - 1, null)}
        >
          p.{next} ›
        </button>
      </div>
    </>
  );
}

export function CardPaneBody({
  article,
  target,
}: {
  article: ArticleState;
  target: Extract<PaneTarget, { kind: "card" }>;
}): JSX.Element | null {
  const entry = paneCards(article).find((item) => item.card.n === target.n);
  const termIndex = useContext(TermIndexContext);
  const paragraphs = entry?.card.paragraphs ?? [];
  const sets = termIndex === null ? null : planTerms(paragraphs, termIndex);
  if (entry === undefined) return null;
  return (
    <>
      <h3 className="bear-article-title">
        <InlineText text={entry.card.title} />
      </h3>
      {paragraphs.map((paragraph, position) => (
        <div className="bear-article-pane-p" key={position}>
          <Markdown markdown={paragraph} terms={sets?.[position] ?? null} index={termIndex} />
        </div>
      ))}
    </>
  );
}
