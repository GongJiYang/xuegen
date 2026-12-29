import { useState, type JSX } from "react";
import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";
import type { LessonReview } from "@shared/lesson-calls.js";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { NodeArticle } from "../../core/lesson-article/use-article.js";
import type { ReviewState } from "../../core/lesson-article/use-reviews.js";
import { DUR, EASE_EM } from "./motion-tokens.js";
import { useAskDisabled } from "../../core/lesson-canvas/ask-availability.js";
import { InlineMarkdown } from "./inline-text.js";

const DOUBT_TRANSITION: Transition = { type: "tween", duration: DUR.enter, ease: EASE_EM };
const OK_TRANSITION: Transition = { type: "tween", duration: DUR.enter, ease: EASE_EM };

function reviewLabel(review: LessonReview): string {
  if (review.kept === true) return articleStrings.reviewOk;
  switch (review.verdict) {
    case "ok":
      return articleStrings.reviewOk;
    case "doubt":
      return articleStrings.reviewDoubt(review.issues.length);
    case "unchecked":
      return articleStrings.reviewSkipped;
  }
}

export function ReviewBadge({ state }: { state: ReviewState }): JSX.Element | null {
  const reduceMotion = useReducedMotion() === true;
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
      <span className="bear-article-review" data-state="failed" title={state.error}>
        {articleStrings.reviewFailed}
      </span>
    );
  }
  const label = reviewLabel(state.review);
  if (state.review.verdict === "ok" || state.review.kept === true) {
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

export function DoubtBox({ article, card }: { article: NodeArticle; card: ArticleCard }): JSX.Element {
  const reduceMotion = useReducedMotion() === true;
  const disabled = useAskDisabled();
  const [fixingId, setFixingId] = useState<string | null>(null);
  const reviewState = article.reviews.stateOf(card);
  const doubt =
    reviewState.status === "done" &&
    reviewState.review.verdict === "doubt" &&
    !article.reviews.dismissed(card)
      ? reviewState.review
      : null;
  const fixing = fixingId === card.toolCallId;
  return (
    <AnimatePresence initial={false}>
      {doubt !== null && (
        <motion.div
          className="bear-article-doubt bear-card bear-card--sm bear-card--warn"
          role="note"
          key={card.toolCallId}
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
          {doubt.issues.map((item, index) => {
            const bookLabel = `${articleStrings.bookSays}：`;
            const bookHasLabel =
              item.book.trimStart().startsWith(bookLabel) || item.book.trimStart().startsWith("原书:");
            return (
              <div className="bear-article-doubt-item" key={index}>
                <b>{articleStrings.doubtTitle}</b>：「<InlineMarkdown markdown={item.claim} />」
                <div>
                  {bookHasLabel ? null : `${articleStrings.bookSays}：`}
                  <InlineMarkdown markdown={item.book} />
                </div>
                <div>
                  {articleStrings.suggest}：<InlineMarkdown markdown={item.fix} />
                </div>
              </div>
            );
          })}
          <div className="bear-article-doubt-actions">
            <button
              type="button"
              className="bear-btn bear-btn-primary"
              disabled={fixing || disabled}
              onClick={() => {
                if (disabled) return;
                setFixingId(card.toolCallId);
                article.reviews.fix(card);
              }}
            >
              {fixing ? articleStrings.fixing : articleStrings.fix}
            </button>
            <button type="button" className="bear-link" onClick={() => article.reviews.dismiss(card)}>
              {articleStrings.keep}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
