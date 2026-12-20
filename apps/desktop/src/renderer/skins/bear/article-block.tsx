import { useRef, type JSX } from "react";
import type { LessonReview } from "@shared/lesson-calls.js";
import type { CheckStatus } from "../../core/lesson-article/card-check.js";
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

function isVerdict(status: CheckStatus): status is "right" | "partial" | "wrong" {
  return status === "right" || status === "partial" || status === "wrong";
}

export function ArticleBlock({
  article,
  onAsk,
}: {
  article: ArticleState;
  onAsk?: (paragraph: number) => void;
}): JSX.Element | null {
  const ref = useRef<HTMLElement | null>(null);
  const view = article.view;
  const current = view?.current ?? null;
  useMotion(bearMotion, "appear", ref, [current?.card.n ?? null]);
  if (view === null || current === null) return null;
  const card = current.card;
  const review = card.review;
  const question = card.check ?? null;
  const check = question === null ? null : article.checks.get(card.n, question);
  const asks = article.asks.notesOf(current);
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
          <span className="bear-article-row-mark" aria-hidden="true">
            ✓
          </span>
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
            <span className="bear-article-pages">{articleStrings.pages(card.pages.from, card.pages.to)}</span>
          )}
          {review && (
            <span className="bear-article-review" data-state={review.verdict}>
              {reviewLabel(review)}
            </span>
          )}
        </header>
        <h3 className="bear-article-title">{card.title}</h3>
        {card.paragraphs.map((p, i) => {
          const count = asks.filter((ask) => ask.paragraph === i).length;
          return (
            <div
              className="bear-article-p"
              key={i}
              data-para={i}
              data-asked={count > 0 ? "" : undefined}
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  onAsk?.(i);
                }
              }}
            >
              <Markdown markdown={p} />
              <button
                type="button"
                className="bear-article-p-ask"
                onClick={(event) => {
                  event.stopPropagation();
                  onAsk?.(i);
                }}
              >
                {articleStrings.askHint}
              </button>
              {count > 0 && (
                <button
                  type="button"
                  className="bear-pill bear-article-p-mark"
                  onClick={(event) => {
                    event.stopPropagation();
                    onAsk?.(i);
                  }}
                >
                  {articleStrings.asked(count)}
                </button>
              )}
            </div>
          );
        })}
        {question !== null && check !== null && (
          <div className="bear-article-check" data-status={check.status}>
            <span className="bear-article-check-label">{articleStrings.check}</span>
            <Markdown markdown={question} />
            {check.hints.map((hint, index) => (
              <div className="bear-article-check-hint" key={index}>
                <Markdown markdown={hint} />
              </div>
            ))}
            {(check.status === "idle" || check.status === "failed") && (
              <>
                <textarea
                  className="bear-article-check-input"
                  placeholder={articleStrings.answerPlaceholder}
                  value={check.draft}
                  rows={3}
                  onChange={(event) => article.checks.setDraft(card.n, question, event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                      event.preventDefault();
                      article.checks.submit(card.n, question);
                    }
                  }}
                />
                <div className="bear-article-check-actions">
                  <button
                    type="button"
                    className="bear-link"
                    disabled={check.hinting}
                    onClick={() => article.checks.hint(card.n, question)}
                  >
                    {articleStrings.hint}
                  </button>
                  <button
                    type="button"
                    className="bear-link"
                    onClick={() => article.checks.skip(card.n, question)}
                  >
                    {articleStrings.skip}
                  </button>
                  <button
                    type="button"
                    className="bear-btn-primary"
                    disabled={check.draft.trim() === ""}
                    onClick={() => article.checks.submit(card.n, question)}
                  >
                    {check.status === "failed" ? articleStrings.retry : articleStrings.submit}
                  </button>
                </div>
              </>
            )}
            {check.status === "grading" && (
              <p className="bear-article-check-wait">{articleStrings.grading}</p>
            )}
            {isVerdict(check.status) && (
              <div className="bear-article-check-result">
                <span className="bear-pill" data-status={check.status}>
                  {articleStrings.verdict[check.status]}
                </span>
                <Markdown markdown={check.feedback ?? ""} />
              </div>
            )}
            {check.status === "skipped" && (
              <p className="bear-article-check-wait">{articleStrings.skipped}</p>
            )}
            {check.status === "failed" && check.feedback !== null && (
              <p className="bear-article-check-error">{check.feedback}</p>
            )}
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
