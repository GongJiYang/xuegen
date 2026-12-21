import type { ArticleState } from "./use-article.js";

export interface ArticleEndSummary {
  cards: number;
  checks: { right: number; partial: number; wrong: number; skipped: number };
  asks: number;
  reviewed: number;
  doubts: number;
  fixed: number;
}

export function articleEndSummary(article: ArticleState): ArticleEndSummary {
  const cards = article.view?.cards ?? [];
  const checks = { right: 0, partial: 0, wrong: 0, skipped: 0 };
  let asks = article.layout.notes.length;
  let reviewed = 0;
  let doubts = 0;
  for (const entry of cards) {
    const question = entry.card.check;
    if (question !== undefined) {
      const status = article.checks.get(entry.card.n, question).status;
      if (status === "right" || status === "partial" || status === "wrong" || status === "skipped") {
        checks[status] += 1;
      }
    }
    asks += article.asks.notesOf(entry).length;
    const review = article.reviews.stateOf(entry);
    if (review.status === "done") {
      reviewed += 1;
      if (review.review.verdict === "doubt") doubts += 1;
    }
  }
  return {
    cards: cards.length,
    checks,
    asks,
    reviewed,
    doubts,
    fixed: article.reviews.fixedCount(),
  };
}
