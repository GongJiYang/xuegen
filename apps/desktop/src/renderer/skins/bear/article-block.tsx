import { useRef, type JSX } from "react";
import type { CheckStatus } from "../../core/lesson-article/card-check.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import { useMotion } from "../../core/motion/index.js";
import { bearMotion } from "./motion.js";
import { Markdown } from "./content.js";
import { InlineText } from "./inline-text.js";
import { ArticlePages, articleCardClick, useArticleMarks, useOpenTermLinks } from "./article-links.js";
import { ArticleRowList } from "./article-rows.js";
import { DoubtBox, ReviewBadge } from "./article-review.js";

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
  const card = current?.card ?? null;
  const question = card?.check ?? null;
  const check = card === null || question === null ? null : article.checks.get(card.n, question);
  const marks = useArticleMarks(card, question, check?.hints);
  useOpenTermLinks(ref, article.stack.activeLinks, -1);
  if (view === null || current === null || card === null) return null;
  const reviewState = article.reviews.stateOf(current);
  const asks = article.asks.notesOf(current);
  return (
    <section className="bear-article" aria-label={articleStrings.label}>
      {view.read.hidden > 0 && (
        <div className="bear-article-row bear-article-earlier bear-card bear-card--sm bear-card--fill">
          {articleStrings.earlier(view.read.hidden)}
        </div>
      )}
      <ArticleRowList article={article} rows={view.read.rows} />
      <article className="bear-card-lg bear-article-card" ref={ref} data-n={card.n} key={card.n} onClick={(event) => articleCardClick(article, event)}>
        <header className="bear-article-head">
          <span className="bear-article-label">
            {articleStrings.cardLabel(card.n)}
            {card.section ? ` · ${card.section}` : ""}
          </span>
          {card.pages && <ArticlePages article={article} pages={card.pages} />}
          <ReviewBadge state={reviewState} />
        </header>
        <h3 className="bear-article-title">
          <InlineText text={card.title} />
        </h3>
        <DoubtBox article={article} card={current} />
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
              <Markdown markdown={p} terms={marks?.sets[i] ?? null} index={marks?.index ?? null} />
              <button
                type="button"
                className="bear-chip bear-chip--accent bear-article-p-ask"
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
                  className="bear-chip bear-pill bear-article-p-mark"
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
            <Markdown markdown={question} terms={marks?.sets[card.paragraphs.length] ?? null} index={marks?.index ?? null} />
            {check.hints.map((hint, index) => (
              <div className="bear-article-check-hint" key={index}>
                <Markdown markdown={hint} terms={marks?.sets[card.paragraphs.length + 1 + index] ?? null} index={marks?.index ?? null} />
              </div>
            ))}
            {(check.status === "idle" || check.status === "failed") && (
              <>
                <textarea
                  className="bear-textarea bear-textarea--body bear-article-check-input"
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
                    className="bear-link bear-link--inherit"
                    disabled={check.hinting}
                    onClick={() => article.checks.hint(card.n, question)}
                  >
                    {articleStrings.hint}
                  </button>
                  <button
                    type="button"
                    className="bear-link bear-link--inherit"
                    onClick={() => article.checks.skip(card.n, question)}
                  >
                    {articleStrings.skip}
                  </button>
                  <button
                    type="button"
                    className="bear-btn bear-btn-primary"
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
                <span className="bear-chip bear-chip--quiet bear-pill" data-status={check.status}>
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
            className="bear-btn bear-btn-primary bear-article-next"
            disabled={article.writing || article.canAsk === false}
            onClick={article.next}
          >
            {article.writing ? articleStrings.writing : articleStrings.next}
          </button>
        </footer>
      </article>
    </section>
  );
}
