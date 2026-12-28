import type { ReactElement } from "react";
import type { ChatMessage } from "@shared/protocol.js";
import type { CourseRecordSummary } from "@shared/course-end.js";
import { motion, useReducedMotion, type Transition } from "motion/react";
import { articleEndSummary } from "../../core/lesson-article/end-summary.js";
import { endArticle } from "../../core/lesson-article/strings.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { EndCardView } from "../../core/chat/end-results.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { textMessage } from "../../core/chat/text-message.js";
import { endStrings } from "../../core/chat/end-strings.js";
import { compactStrings } from "../../core/course-compact/strings.js";
import type { NextLesson } from "../../core/course-compact/next-lesson-context.js";
import type { CanvasRenderMessage } from "./canvas-end-context.js";
import { EndCardSummary } from "./end-card-summary.js";
import { DUR, EASE_EM } from "./motion-tokens.js";
import { useAskDisabled } from "../../core/lesson-canvas/ask-availability.js";

const SEG_TRANSITION: Transition = { type: "tween", duration: DUR.enter, ease: EASE_EM };
const TIP_TRANSITION: Transition = { type: "tween", duration: DUR.enter, ease: EASE_EM };

function Seg({
  name,
  label,
  options,
  value,
  onChange,
}: {
  name: string;
  label: string;
  options: readonly string[];
  value: string | null;
  onChange: (value: string) => void;
}): ReactElement {
  const reduceMotion = useReducedMotion() === true;
  const disabled = useAskDisabled();
  return (
    <span className="bear-end-seg" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          className="bear-end-seg-btn"
          disabled={disabled}
          onClick={() => onChange(option)}
        >
          {value === option && (
            <motion.span
              className="bear-end-seg-pill"
              layoutId={`bear-end-seg-${name}`}
              transition={reduceMotion ? { duration: 0 } : SEG_TRANSITION}
            />
          )}
          <span className="bear-end-seg-text">{option}</span>
        </button>
      ))}
    </span>
  );
}

export function EndCardContent({
  view,
  summary,
  next,
  report,
  canvasRender,
  article,
  messages,
  amount,
  level,
  onAmount,
  onLevel,
  aheadLesson,
  aheadSent,
  onAhead,
}: {
  view: EndCardView;
  summary: CourseRecordSummary | null | undefined;
  next: { id: string; date: string } | null;
  report: string | null;
  canvasRender: CanvasRenderMessage | null;
  article: ArticleState | null;
  messages: readonly ChatMessage[];
  amount: string | null;
  level: string | null;
  onAmount: (value: string) => void;
  onLevel: (value: string) => void;
  aheadLesson: NextLesson | null;
  aheadSent: boolean;
  onAhead: () => void;
}): ReactElement {
  const reduceMotion = useReducedMotion() === true;
  const disabled = useAskDisabled();
  const articleSummary = article === null ? null : articleEndSummary(article);
  const checksText = articleSummary === null ? "" : endArticle.checks(articleSummary.checks, articleSummary.asks);
  const hasSummary = summary !== undefined && summary !== null;
  return (
    <>
      {hasSummary ? (
        <EndCardSummary
          summary={summary}
          lesson={view.lesson}
          next={next}
          time={view.time}
          report={report}
          canvasRender={canvasRender}
          articleSummary={articleSummary}
          checksText={checksText}
          messages={messages}
        />
      ) : (
        <>
          {view.time !== null && (
            <p className="bear-end-row" data-ok="">
              ✓ {view.phase === "done" ? endStrings.recordedDone(view.time) : endStrings.recorded(view.time)}
            </p>
          )}
          {next !== null && (
            <p className="bear-end-row" data-ok="">
              ✓ {endStrings.next(next.id, next.date)}
            </p>
          )}
          <p
            className="bear-end-row"
            data-run={view.phase === "working" ? "" : undefined}
            data-wait={view.phase === "waiting" ? "" : undefined}
            data-ok={view.phase === "done" ? "" : undefined}
          >
            {view.phase === "working" && `◌ ${endStrings.working}`}
            {view.phase === "waiting" && endStrings.waiting}
            {view.phase === "failed" && endStrings.failed}
            {view.phase === "done" && `✓ ${canvasRender !== null ? endStrings.doneHere : endStrings.done}`}
          </p>
          {report !== null && canvasRender !== null && summary === null && (
            <div className="bear-end-report">
              <AskContext.Provider value={null}>
                {canvasRender(textMessage("canvas-end-report", report, messages), false)}
              </AskContext.Provider>
            </div>
          )}
          {articleSummary !== null && (
            <>
              <p className="bear-end-row">
                {endArticle.cards(
                  articleSummary.cards,
                  articleSummary.reviewed,
                  articleSummary.doubts,
                  articleSummary.fixed,
                )}
              </p>
              {checksText !== "" && <p className="bear-end-row">{checksText}</p>}
            </>
          )}
        </>
      )}
      {articleSummary !== null && view.phase === "done" && (
        <>
          <div className="bear-end-feedback">
            <span>{endArticle.amount}</span>
            <Seg
              name="amount"
              label={endArticle.amount}
              options={endArticle.amounts}
              value={amount}
              onChange={onAmount}
            />
            <span>{endArticle.difficulty}</span>
            <Seg
              name="level"
              label={endArticle.difficulty}
              options={endArticle.levels}
              value={level}
              onChange={onLevel}
            />
          </div>
          {amount !== null && level !== null && (
            <motion.p
              className="bear-end-tip"
              initial={reduceMotion ? false : { y: 8, opacity: 0 }}
              animate={{
                y: 0,
                opacity: 1,
                transition: reduceMotion ? { duration: 0 } : TIP_TRANSITION,
              }}
            >
              {endArticle.tip}
            </motion.p>
          )}
        </>
      )}
      {aheadLesson !== null && (
        <button
          type="button"
          className="bear-btn bear-btn-primary bear-btn--md bear-end-ahead"
          disabled={aheadSent || disabled}
          onClick={onAhead}
        >
          {compactStrings.ahead(aheadLesson.id)}
        </button>
      )}
    </>
  );
}
