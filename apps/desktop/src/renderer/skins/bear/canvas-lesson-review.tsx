import { useState, type JSX } from "react";
import type { CanvasReviewBefore } from "@shared/canvas-review.js";
import type { LessonReview } from "@shared/lesson-calls.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import { InlineMarkdown } from "./inline-text.js";
import { reviewViewOf, type LessonReviewView } from "../../core/canvas/review-view.js";
import {
  getReviewState,
  startReview,
  useReviewVersion,
  type ReviewCardState,
} from "../../core/canvas/review-store.js";

export interface LessonReviewUi {
  view: LessonReviewView | null;
  state: ReviewCardState;
  expanded: boolean;
  before: CanvasReviewBefore;
  toggle: () => void;
}

export function useLessonReview(
  canvasId: string,
  nodeId: string,
  review: LessonReview | undefined,
  before: CanvasReviewBefore,
): LessonReviewUi {
  useReviewVersion();
  const state = getReviewState(canvasId, nodeId);
  const [expanded, setExpanded] = useState(false);
  return {
    view: reviewViewOf(review, state),
    state,
    expanded,
    before,
    toggle: () => setExpanded((value) => !value),
  };
}

export function LessonReviewBadge({
  canvasId,
  nodeId,
  ui,
}: {
  canvasId: string;
  nodeId: string;
  ui: LessonReviewUi;
}): JSX.Element | null {
  const view = ui.view;
  if (view === null) return null;
  if (view.kind === "checking") {
    return (
      <span className="bear-lesson-review" data-state="checking">
        <span className="bear-spin" aria-hidden="true" />
        {articleStrings.reviewing}
      </span>
    );
  }
  if (view.kind === "failed") {
    const reason = view.error.trim();
    const title =
      reason === "" ? articleStrings.reviewFailedTitle : `${reason} · ${articleStrings.reviewFailedTitle}`;
    return (
      <button
        type="button"
        className="bear-lesson-review"
        data-state="failed"
        title={title}
        onClick={() => startReview({ canvasId, nodeId, action: "check" })}
      >
        {articleStrings.reviewFailed}
      </button>
    );
  }
  if (view.kind === "ok") {
    return (
      <span className="bear-lesson-review" data-state="ok">
        {articleStrings.reviewOk}
      </span>
    );
  }
  if (view.kind === "unchecked") {
    return (
      <span
        className="bear-lesson-review"
        data-state="unchecked"
        title={view.reason === "" ? undefined : view.reason}
      >
        {articleStrings.reviewSkipped}
      </span>
    );
  }
  return (
    <button
      type="button"
      className="bear-lesson-review"
      data-state="doubt"
      aria-expanded={ui.expanded}
      onClick={ui.toggle}
    >
      {articleStrings.reviewDoubt(view.review.issues.length)}
    </button>
  );
}

export function LessonReviewDoubt({
  canvasId,
  nodeId,
  ui,
}: {
  canvasId: string;
  nodeId: string;
  ui: LessonReviewUi;
}): JSX.Element | null {
  const view = ui.view;
  if (view === null || view.kind !== "doubt" || !ui.expanded) return null;
  const pending = ui.state.pending;
  const fixing = pending === "fix";
  return (
    <div className="bear-article-doubt bear-lesson-doubt" role="note">
      {view.review.issues.map((item, index) => {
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
          disabled={pending !== null}
          onClick={() => startReview({ canvasId, nodeId, action: "fix", before: ui.before })}
        >
          {fixing ? articleStrings.fixing : articleStrings.fix}
        </button>
        <button
          type="button"
          className="bear-link"
          disabled={pending !== null}
          onClick={() => startReview({ canvasId, nodeId, action: "keep" })}
        >
          {articleStrings.keep}
        </button>
      </div>
    </div>
  );
}
