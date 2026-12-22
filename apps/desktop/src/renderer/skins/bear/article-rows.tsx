import type { JSX } from "react";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";

export function ArticleRowList({
  article,
  rows,
}: {
  article: ArticleState;
  rows: readonly ArticleCard[];
}): JSX.Element {
  return (
    <>
      {rows.map((row) => (
        <button
          type="button"
          className="bear-article-row bear-card bear-card--sm bear-card--fill"
          key={row.card.n}
          onClick={() => article.show(row.card.n)}
        >
          <span className="bear-article-row-mark" aria-hidden="true">
            ✓
          </span>
          <span className="bear-article-row-n">{row.card.n}</span>
          <span className="bear-article-row-title">{row.card.title}</span>
        </button>
      ))}
    </>
  );
}
