/**
 * Bear 答题栏（设计稿 lesson-layout-1206 ②③）。
 *
 * One question at a time inside the learning panel: the round's dots switch the
 * focus, only that question's card is drawn, and its stem folds away once the
 * answer is settled. State and actions come from `core/exercise/view.ts`.
 */

import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { exerciseStrings } from "../../core/exercise/strings.js";
import { isSettled, type AnswerPanelView } from "../../core/exercise/view.js";
import type { QuestionState } from "../../core/exercise/answer-state.js";
import { Markdown } from "./content.js";

const MINE_CLAMP = 120;
const FEEDBACK_CLAMP = 240;
const TEXTAREA_MAX = 176;
const HINT_LIMIT = 3;

function hintLabel(question: QuestionState): string {
  if (question.pending === "hint") return exerciseStrings.hinting;
  if (question.hints.length >= HINT_LIMIT) return exerciseStrings.hintsUsed;
  return exerciseStrings.hint;
}

function resize(el: HTMLTextAreaElement): void {
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight, TEXTAREA_MAX)}px`;
}

interface QuestionCardProps {
  question: QuestionState;
  expanded: ReadonlySet<string>;
  onToggle(key: string): void;
  view: AnswerPanelView;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  ask: string;
  onAsk(text: string): void;
}

function QuestionCard({
  question,
  expanded,
  onToggle,
  view,
  textareaRef,
  ask,
  onAsk,
}: QuestionCardProps): React.ReactNode {
  const status = question.status;
  const settled = isSettled(status);
  const mineKey = `${question.index}-mine`, fbKey = `${question.index}-fb`;
  const answer = question.answer ?? "", feedback = question.feedback ?? "";
  const mineClamped = answer.length > MINE_CLAMP && !expanded.has(mineKey);
  const fbClamped = feedback.length > FEEDBACK_CLAMP && !expanded.has(fbKey);
  const earlierHints = question.hints.slice(0, -1);
  const latestHint = question.hints[question.hints.length - 1];

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      view.onSubmit(question.index);
    }
  };

  const stem = (
    <div className="bear-ap-stem">
      <Markdown markdown={question.stem} />
    </div>
  );

  return (
    <section className="bear-card-lg bear-ap-card">
      <div className="bear-ap-qhead">
        <b className="bear-ap-qtitle">{exerciseStrings.questionHead(question.index)}</b>
        <span className="bear-chip bear-chip--quiet bear-pill" data-status={status}>
          {exerciseStrings.status[status]}
        </span>
        <span className="bear-ap-hintcount">
          {exerciseStrings.hintsUsedCount(question.hints.length)}
        </span>
      </div>

      {settled ? (
        <details className="bear-ap-stemfold">
          <summary>{exerciseStrings.questionFold}</summary>
          {stem}
        </details>
      ) : (
        stem
      )}

      {latestHint !== undefined && (
        <div className="bear-ap-hints">
          {earlierHints.length > 0 && (
            <details>
              <summary>{exerciseStrings.earlierHints(earlierHints.length)}</summary>
              {earlierHints.map((hint, i) => (
                <div className="bear-ap-hint" key={`hint-${i}`}>
                  <Markdown markdown={hint} />
                </div>
              ))}
            </details>
          )}
          <div className="bear-ap-hint-now">
            <b>{exerciseStrings.hintOf(question.hints.length, HINT_LIMIT)}</b>
            <Markdown markdown={latestHint} />
          </div>
        </div>
      )}

      {status === "open" && (
        <>
          <textarea
            ref={textareaRef}
            className="bear-textarea bear-ap-input"
            rows={3}
            value={question.draft}
            placeholder={exerciseStrings.placeholder}
            onChange={(event) => {
              view.onDraft(question.index, event.target.value);
              resize(event.target);
            }}
            onKeyDown={onKeyDown}
          />
          <div className="bear-ap-acts">
            <button
              type="button" className="bear-btn bear-btn--md bear-btn-secondary"
              disabled={question.pending !== null || question.hints.length >= HINT_LIMIT}
              onClick={() => view.onHint(question.index)}
            >
              {hintLabel(question)}
            </button>
            <span className="bear-ap-left">{exerciseStrings.hintsLeft(HINT_LIMIT - question.hints.length)}</span>
            <button
              type="button" className="bear-btn bear-btn--md bear-btn-secondary"
              disabled={question.pending !== null}
              onClick={() => view.onSkip(question.index)}
            >
              {exerciseStrings.skip}
            </button>
            <button
              type="button"
              className="bear-ap-submit bear-btn bear-btn-primary bear-btn--md"
              disabled={question.pending !== null}
              onClick={() => view.onSubmit(question.index)}
            >
              {exerciseStrings.submit} <kbd>⌘↵</kbd>
            </button>
          </div>
        </>
      )}

      {status === "grading" && (
        <>
          {answer !== "" && <div className="bear-ap-mine">{answer}</div>}
          <p className="bear-ap-fb">{exerciseStrings.status.grading}</p>
        </>
      )}

      {settled && (
        <>
          {answer !== "" && (
            <>
              <div className="bear-ap-mylabel">{exerciseStrings.myAnswer}</div>
              <div className="bear-ap-mine" data-clamp={mineClamped ? "" : undefined}>
                {answer}
              </div>
            </>
          )}
          {answer.length > MINE_CLAMP && (
            <button type="button" className="bear-link bear-ap-more" onClick={() => onToggle(mineKey)}>
              {mineClamped ? exerciseStrings.expand : exerciseStrings.collapse}
            </button>
          )}
          {feedback !== "" && (
            <div className="bear-ap-fb" data-clamp={fbClamped ? "" : undefined}>
              <b>{exerciseStrings.gradingLabel}</b>
              <Markdown markdown={feedback} />
            </div>
          )}
          {feedback.length > FEEDBACK_CLAMP && (
            <button type="button" className="bear-link bear-ap-more" onClick={() => onToggle(fbKey)}>
              {fbClamped ? exerciseStrings.expand : exerciseStrings.collapse}
            </button>
          )}
          {question.followups.map((followup, i) => (
            <div className="bear-ap-followup" key={`fu-${i}`}>
              <p className="bear-ap-ask">{followup.ask}</p>
              {followup.reply !== null && (
                <div className="bear-ap-fb">
                  <Markdown markdown={followup.reply} />
                </div>
              )}
            </div>
          ))}
          <div className="bear-ap-followup-row">
            <input
              className="bear-input bear-ap-followup-input"
              value={ask}
              placeholder={exerciseStrings.followupPlaceholder}
              onChange={(event) => onAsk(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  if (ask.trim() !== "") {
                    view.onFollowup(question.index, ask);
                    onAsk("");
                  }
                }
              }}
            />
            <button
              type="button" className="bear-btn bear-btn--md bear-btn-secondary"
              onClick={() => {
                if (ask.trim() !== "") {
                  view.onFollowup(question.index, ask);
                  onAsk("");
                }
              }}
            >
              {exerciseStrings.followupSend}
            </button>
          </div>
        </>
      )}

      {question.error !== null && (
        <button
          type="button"
          className="bear-link bear-ap-retry"
          onClick={() => {
            view.onDraft(question.index, answer);
            view.onSubmit(question.index);
          }}
        >
          {exerciseStrings.retry}
        </button>
      )}
    </section>
  );
}

export function AnswerPanel({ view }: { view: AnswerPanelView }): React.ReactNode {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [asks, setAsks] = useState<Record<number, string>>({});

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    resize(el);
  }, [view.focus]);

  const toggle = (key: string): void =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const target = view.focus ?? view.questions[0]?.index ?? null;
  const focused = view.questions.find((q) => q.index === target) ?? view.questions[0];
  const done = view.questions.filter((q) => isSettled(q.status)).length;

  const move = (delta: number): void => {
    const current = view.questions.findIndex((q) => q.index === target);
    if (current < 0) return;
    const next = view.questions[current + delta];
    if (next) view.onFocus(next.index);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    const tag = (event.target as HTMLElement).tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      move(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      move(1);
    } else if (event.key === "Escape") {
      event.stopPropagation();
      view.onClose();
    }
  };

  return (
    <section className="bear-ap" role="complementary" aria-label={exerciseStrings.panelTitle} onKeyDown={onKeyDown}>
      <div className="bear-ap-nav">
        <span className="bear-ap-round">{exerciseStrings.roundLabel(view.round)}</span>
        <div className="bear-ap-dots">
          {view.questions.map((question) => (
            <button
              type="button"
              key={question.index}
              className="bear-ap-dot"
              data-status={question.status}
              aria-current={question.index === target}
              aria-label={exerciseStrings.questionHead(question.index)}
              onClick={() => view.onFocus(question.index)}
            >
              {question.index}
            </button>
          ))}
        </div>
      </div>

      {focused && (
        <QuestionCard
          question={focused}
          expanded={expanded}
          onToggle={toggle}
          view={view}
          textareaRef={textareaRef}
          ask={asks[focused.index] ?? ""}
          onAsk={(text) => setAsks((current) => ({ ...current, [focused.index]: text }))}
        />
      )}

      <footer className="bear-ap-foot">
        <span>{exerciseStrings.footDone(done, view.questions.length)}</span>
        <button type="button" className="bear-ap-back bear-btn bear-btn-secondary bear-btn--md" onClick={view.onClose}>
          {exerciseStrings.backToLesson}
        </button>
      </footer>
    </section>
  );
}
