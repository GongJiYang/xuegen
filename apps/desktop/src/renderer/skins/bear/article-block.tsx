import { useRef, type JSX } from "react";
import type { LessonReview } from "@shared/lesson-calls.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import { useMotion } from "../../core/motion/index.js";
import { bearMotion } from "./motion.js";
import { Markdown } from "./content.js";

function reviewLabel(review: LessonReview): string {
  switch (review.verdict) {
    case "ok":
      return articleStrings.reviewOk;
    case "doubt":
      return articleStrings.reviewDoubt(review.issues.length);
    case "unchecked":
      return articleStrings.reviewSkipped;
  }
}

export function ArticleBlock({ article }: { article: ArticleState }): JSX.Element | null {
  const ref = useRef<HTMLElement | null>(null);
  const view = article.view;
  const current = view?.current ?? null;
  useMotion(bearMotion, "appear", ref, [current?.card.n ?? null]);
  if (view === null || current === null) return null;
  const card = current.card;
  const review = card.review;
  return (
    <section className="bear-article" aria-label={articleStrings.label}>
      {view.read.hidden > 0 && (
        <div className="bear-article-row bear-article-earlier">
          {articleStrings.earlier(view.read.hidden)}
        </div>
      )}
      {view.read.rows.map((row) => (
        <button
          type="button"
          className="bear-article-row"
          key={row.card.n}
          onClick={() => article.show(row.card.n)}
        >
          <span className="bear-article-row-mark" aria-hidden="true">✓</span>
          <span className="bear-article-row-n">{row.card.n}</span>
          <span className="bear-article-row-title">{row.card.title}</span>
        </button>
      ))}
      <article className="bear-article-card" ref={ref} data-n={card.n} key={card.n}>
        <header className="bear-article-head">
          <span className="bear-article-label">
            {articleStrings.cardLabel(card.n)}
            {card.section ? ` · ${card.section}` : ""}
          </span>
          {card.pages && (
            <span className="bear-article-pages">
              {articleStrings.pages(card.pages.from, card.pages.to)}
            </span>
          )}
          {review && (
            <span className="bear-article-review" data-state={review.verdict}>
              {reviewLabel(review)}
            </span>
          )}
        </header>
        <h3 className="bear-article-title">{card.title}</h3>
        {card.paragraphs.map((p, i) => (
          <div className="bear-article-p" key={i}>
            <Markdown markdown={p} />
          </div>
        ))}
        {card.check && (
          <div className="bear-article-check">
            <span className="bear-article-check-label">{articleStrings.check}</span>
            <Markdown markdown={card.check} />
          </div>
        )}
        <footer className="bear-article-foot">
          <button
            type="button"
            className="bear-btn-primary bear-article-next"
            disabled={article.writing}
            onClick={article.next}
          >
            {article.writing ? articleStrings.writing : articleStrings.next}
          </button>
        </footer>
      </article>
    </section>
  );
}
