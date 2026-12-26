import { useContext, useRef, useState, type ReactElement } from "react";
import { motion, useReducedMotion, type Transition } from "motion/react";
import type { ChatMessage } from "@shared/protocol.js";
import { ArticleContext } from "../../core/lesson-article/article-context.js";
import { articleEndSummary } from "../../core/lesson-article/end-summary.js";
import { endArticle } from "../../core/lesson-article/strings.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { withActionMarker } from "../../core/chat/action-marker.js";
import { aheadText } from "../../core/chat/lesson-actions.js";
import { textMessage } from "../../core/chat/text-message.js";
import { endStrings } from "../../core/chat/end-strings.js";
import { endCardOf } from "../../core/chat/end-results.js";
import { NextLessonContext } from "../../core/course-compact/next-lesson-context.js";
import { strings } from "../../core/strings.js";
import { compactStrings } from "../../core/course-compact/strings.js";
import { CanvasEndContext } from "./canvas-end-context.js";
import { DUR, EASE_EM } from "./motion-tokens.js";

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
  return (
    <span className="bear-end-seg" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          className="bear-end-seg-btn"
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

export function EndCard({ message, body }: { message: ChatMessage; body: string }): ReactElement {
  const scope = useContext(AskContext);
  const article = useContext(ArticleContext);
  const nextLesson = useContext(NextLessonContext);
  const canvasRender = useContext(CanvasEndContext);
  const inCanvas = canvasRender !== null;
  const [amount, setAmount] = useState<string | null>(null);
  const [level, setLevel] = useState<string | null>(null);
  const [aheadSent, setAheadSent] = useState(false);
  const aheadLock = useRef(false);
  const reduceMotion = useReducedMotion() === true;
  const messages = scope?.messages ?? [];
  const found = messages.findIndex((entry) => entry.id === message.id);
  const view = endCardOf(body, messages, found === -1 ? messages.length : found, scope?.streaming === true);
  const next = view.phase === "done" && nextLesson !== undefined ? nextLesson : view.next;
  const aheadLesson = inCanvas && view.phase === "done" && nextLesson !== undefined && nextLesson !== null ? nextLesson : null;
  const report = inCanvas && view.phase === "done" && view.report !== null ? view.report : null;
  const goAhead = (): void => {
    if (aheadLock.current || aheadLesson === null || scope === null) return;
    aheadLock.current = true;
    setAheadSent(true);
    scope.send(aheadText(aheadLesson.id));
  };
  const summary = article === null ? null : articleEndSummary(article);
  const checksText =
    summary === null ? "" : endArticle.checks(summary.checks, summary.asks);
  const undo = (): void => scope?.send(withActionMarker(strings.lesson.undoClosePrompt, "undo-close"));
  const sendFeedback = (nextAmount: string | null, nextLevel: string | null): void => {
    setAmount(nextAmount);
    setLevel(nextLevel);
    if (nextAmount === null || nextLevel === null || article === null || scope === null) return;
    const report = article.checks.takeReport();
    scope.send(
      withActionMarker(endArticle.feedbackPrompt(nextAmount, nextLevel, report), "answers", {
        slug: null,
        title: "下课反馈",
      }),
    );
  };

  return (
    <section className="bear-end-card bear-card">
      <header>
        <b>{endStrings.title(view.lesson)}</b>
        <span className="bear-ri-grow" />
        <button type="button" className="bear-btn bear-btn-ghost" onClick={undo}>
          {endStrings.undo}
        </button>
      </header>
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
        {view.phase === "done" && `✓ ${report !== null ? endStrings.doneHere : endStrings.done}`}
      </p>
      {report !== null && canvasRender !== null && (
        <div className="bear-end-report">
          <AskContext.Provider value={null}>
            {canvasRender(textMessage("canvas-end-report", report, messages), false)}
          </AskContext.Provider>
        </div>
      )}
      {summary !== null && (
        <>
          <p className="bear-end-row">
            {endArticle.cards(summary.cards, summary.reviewed, summary.doubts, summary.fixed)}
          </p>
          {checksText !== "" && <p className="bear-end-row">{checksText}</p>}
          {view.phase === "done" && (
            <>
              <div className="bear-end-feedback">
                <span>{endArticle.amount}</span>
                <Seg
                  name="amount"
                  label={endArticle.amount}
                  options={endArticle.amounts}
                  value={amount}
                  onChange={(next) => sendFeedback(next, level)}
                />
                <span>{endArticle.difficulty}</span>
                <Seg
                  name="level"
                  label={endArticle.difficulty}
                  options={endArticle.levels}
                  value={level}
                  onChange={(next) => sendFeedback(amount, next)}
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
        </>
      )}
      {aheadLesson !== null && (
        <button
          type="button"
          className="bear-btn bear-btn-primary bear-btn--md bear-end-ahead"
          disabled={aheadSent}
          onClick={goAhead}
        >
          {compactStrings.ahead(aheadLesson.id)}
        </button>
      )}
    </section>
  );
}
