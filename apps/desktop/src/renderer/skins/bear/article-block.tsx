import { useRef, useState, type JSX } from "react";
import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";
import type { LessonReview } from "@shared/lesson-calls.js";
import type { CheckStatus } from "../../core/lesson-article/card-check.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { ReviewState } from "../../core/lesson-article/use-reviews.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import { useMotion } from "../../core/motion/index.js";
import { bearMotion } from "./motion.js";
import { Markdown } from "./content.js";
import { ArticlePages, articleCardClick, useArticleMarks, useOpenTermLinks } from "./article-links.js";

const DOUBT_TRANSITION: Transition = { type: "tween", duration: 0.22, ease: [0.2, 0.8, 0.2, 1] };
const OK_TRANSITION: Transition = { type: "tween", duration: 0.18, ease: [0.2, 0.8, 0.2, 1] };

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

function reviewBadge(state: ReviewState, reduceMotion: boolean): JSX.Element | null {
  if (state.status === "none") return null;
  if (state.status === "checking") {
    return (
      <span className="bear-article-review" data-state="checking">
        <span className="bear-spin" aria-hidden="true" />
        {articleStrings.reviewing}
      </span>
    );
  }
  if (state.status === "failed") {
    return (
      <span className="bear-article-review" data-state="failed">
        {articleStrings.reviewFailed}
      </span>
    );
  }
  const label = reviewLabel(state.review);
  if (state.review.verdict === "ok") {
    return (
      <motion.span
        className="bear-article-review"
        data-state="ok"
        initial={reduceMotion ? false : { scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1, transition: reduceMotion ? { duration: 0 } : OK_TRANSITION }}
      >
        {label}
      </motion.span>
    );
  }
  return (
    <span className="bear-article-review" data-state={state.review.verdict}>
      {label}
    </span>
  );
}

export function ArticleBlock({
  article,
  onAsk,
}: {
  article: ArticleState;
  onAsk?: (paragraph: number) => void;
}): JSX.Element | null {
  const ref = useRef<HTMLElement | null>(null);
  const reduceMotion = useReducedMotion() === true;
  const [fixingId, setFixingId] = useState<string | null>(null);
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
  const doubt =
    reviewState.status === "done" &&
    reviewState.review.verdict === "doubt" &&
    !article.reviews.dismissed(current)
      ? reviewState.review
      : null;
  const fixing = fixingId === current.toolCallId;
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
      <article className="bear-article-card" ref={ref} data-n={card.n} key={card.n} onClick={(event) => articleCardClick(article, event)}>
        <header className="bear-article-head">
          <span className="bear-article-label">
            {articleStrings.cardLabel(card.n)}
            {card.section ? ` · ${card.section}` : ""}
          </span>
          {card.pages && <ArticlePages article={article} pages={card.pages} />}
          {reviewBadge(reviewState, reduceMotion)}
        </header>
        <h3 className="bear-article-title">{card.title}</h3>
        <AnimatePresence initial={false}>
          {doubt !== null && (
            <motion.div
              className="bear-article-doubt"
              role="note"
              key={current.toolCallId}
              initial={reduceMotion ? false : { height: 0, opacity: 0 }}
              animate={{
                height: "auto",
                opacity: 1,
                transition: reduceMotion ? { duration: 0 } : DOUBT_TRANSITION,
              }}
              exit={
                reduceMotion
                  ? { opacity: 0, transition: { duration: 0 } }
                  : { height: 0, opacity: 0, transition: DOUBT_TRANSITION }
              }
            >
              {doubt.issues.map((item, index) => (
                <div className="bear-article-doubt-item" key={index}>
                  <b>{articleStrings.doubtTitle}</b>：「{item.claim}」
                  <div>
                    {articleStrings.bookSays}：{item.book}
                  </div>
                  <div>
                    {articleStrings.suggest}：{item.fix}
                  </div>
                </div>
              ))}
              <div className="bear-article-doubt-actions">
                <button
                  type="button"
                  className="bear-btn-primary"
                  disabled={fixing}
                  onClick={() => {
                    setFixingId(current.toolCallId);
                    article.reviews.fix(current);
                  }}
                >
                  {fixing ? articleStrings.fixing : articleStrings.fix}
                </button>
                <button
                  type="button"
                  className="bear-link"
                  onClick={() => article.reviews.dismiss(current)}
                >
                  {articleStrings.keep}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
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
            <Markdown markdown={question} terms={marks?.sets[card.paragraphs.length] ?? null} index={marks?.index ?? null} />
            {check.hints.map((hint, index) => (
              <div className="bear-article-check-hint" key={index}>
                <Markdown markdown={hint} terms={marks?.sets[card.paragraphs.length + 1 + index] ?? null} index={marks?.index ?? null} />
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
