/**
 * Bear 答题栏（设计稿 answer-panel-1205 ②③④）。
 *
 * 题目列表分为收起行和展开题：展开的题显示题干、提示、输入或批改、追问。
 * 所有状态与动作都来自 `core/exercise/view.ts`；这里只画界面和临时展开态。
 */

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { exerciseStrings } from "../../core/exercise/strings.js";
import { isSettled, type AnswerPanelView } from "../../core/exercise/view.js";
import type { QuestionState } from "../../core/exercise/answer-state.js";
import { Markdown } from "./content.js";

const MINE_CLAMP = 120;
const FEEDBACK_CLAMP = 240;
const TEXTAREA_MAX = 176;

function firstLine(text: string): string {
  return text.split("\n")[0]?.trim() ?? "";
}

function hintLabel(question: QuestionState): string {
  if (question.pending === "hint") return exerciseStrings.hinting;
  if (question.hints.length >= 3) return exerciseStrings.hintsUsed;
  return exerciseStrings.hint;
}

function resize(el: HTMLTextAreaElement): void {
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight, TEXTAREA_MAX)}px`;
}

interface QuestionSectionProps {
  question: QuestionState;
  open: boolean;
  expanded: ReadonlySet<string>;
  onToggle(key: string): void;
  view: AnswerPanelView;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  ask: string;
  onAsk(text: string): void;
}

function QuestionSection({
  question,
  open,
  expanded,
  onToggle,
  view,
  textareaRef,
  ask,
  onAsk,
}: QuestionSectionProps): React.ReactNode {
  const status = question.status;
  const settled = isSettled(status);

  if (!open) {
    return (
      <section className="bear-ap-q" data-open="false">
        <button type="button" className="bear-ap-row" onClick={() => view.onFocus(question.index)}>
          <span className="bear-ap-num">{question.index}</span>
          <span className="bear-pill" data-status={status}>
            {exerciseStrings.status[status]}
          </span>
          <span className="bear-ap-rowtext">
            <Markdown markdown={firstLine(question.stem)} />
          </span>
          <span aria-hidden="true">▸</span>
        </button>
      </section>
    );
  }

  const mineKey = `${question.index}-mine`;
  const fbKey = `${question.index}-fb`;
  const answer = question.answer ?? "";
  const feedback = question.feedback ?? "";
  const mineLong = answer.length > MINE_CLAMP;
  const fbLong = feedback.length > FEEDBACK_CLAMP;
  const mineClamped = mineLong && !expanded.has(mineKey);
  const fbClamped = fbLong && !expanded.has(fbKey);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      view.onSubmit(question.index);
    }
  };

  return (
    <section className="bear-ap-q" data-open="true">
      <div className="bear-ap-qhead">
        <span className="bear-ap-num">{question.index}</span>
        <span className="bear-pill" data-status={status}>
          {exerciseStrings.status[status]}
        </span>
        <span className="bear-ap-caret" aria-hidden="true">▾</span>
      </div>
      <div className="bear-ap-stem">
        <Markdown markdown={question.stem} />
      </div>

      {question.hints.map((hint, i) => (
        <div className="bear-ap-hint" key={`hint-${i}`}>
          {exerciseStrings.hintLabel}
          <Markdown markdown={hint} />
        </div>
      ))}

      {status === "open" && (
        <>
          <textarea
            ref={textareaRef}
            className="bear-ap-input"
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
              type="button"
              className="bear-ap-submit"
              disabled={question.pending !== null}
              onClick={() => view.onSubmit(question.index)}
            >
              {exerciseStrings.submit}
            </button>
            <kbd>⌘ Enter</kbd>
            <span className="bear-ap-spacer" />
            <button
              type="button"
              disabled={question.pending !== null || question.hints.length >= 3}
              onClick={() => view.onHint(question.index)}
            >
              {hintLabel(question)}
            </button>
            <button
              type="button"
              disabled={question.pending !== null}
              onClick={() => view.onSkip(question.index)}
            >
              {exerciseStrings.skip}
            </button>
          </div>
        </>
      )}

      {status === "grading" && (
        <>
          <div className="bear-ap-mine">{answer}</div>
          <p className="bear-ap-fb">{exerciseStrings.status.grading}</p>
          <div className="bear-ap-acts">
            <button type="button" className="bear-ap-submit" disabled>
              {exerciseStrings.submit}
            </button>
            <span className="bear-ap-spacer" />
            <button type="button" disabled>
              {hintLabel(question)}
            </button>
            <button type="button" disabled>
              {exerciseStrings.skip}
            </button>
          </div>
        </>
      )}

      {settled && (
        <>
          {answer !== "" && (
            <div className="bear-ap-mine" data-clamp={mineClamped ? "" : undefined}>
              {answer}
            </div>
          )}
          {mineLong && (
            <button type="button" className="bear-ap-more" onClick={() => onToggle(mineKey)}>
              {mineClamped ? exerciseStrings.expand : exerciseStrings.collapse}
            </button>
          )}
          {feedback !== "" && (
            <div className="bear-ap-fb" data-clamp={fbClamped ? "" : undefined}>
              <Markdown markdown={feedback} />
            </div>
          )}
          {fbLong && (
            <button type="button" className="bear-ap-more" onClick={() => onToggle(fbKey)}>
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
          <div className="bear-ap-acts">
            <input
              className="bear-ap-followup-input"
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
              type="button"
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
          className="bear-ap-retry"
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

  const done = view.questions.filter((q) => isSettled(q.status)).length;
  const total = view.questions.length;
  const allDone = total > 0 && done === total;

  return (
    <aside
      className="bear-answer-panel"
      role="complementary"
      aria-label={exerciseStrings.panelTitle}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          view.onClose();
        }
      }}
    >
      <header className="bear-ap-head">
        <b>{exerciseStrings.panelTitle}</b>
        <span className="bear-ap-meta">{exerciseStrings.panelMeta(view.round, total)}</span>
        <button type="button" className="bear-ap-close" aria-label="关闭" onClick={view.onClose}>
          ×
        </button>
      </header>
      <div className="bear-ap-list">
        {view.questions.map((question) => (
          <QuestionSection
            key={question.index}
            question={question}
            open={question.index === view.focus}
            expanded={expanded}
            onToggle={toggle}
            view={view}
            textareaRef={textareaRef}
            ask={asks[question.index] ?? ""}
            onAsk={(text) => setAsks((current) => ({ ...current, [question.index]: text }))}
          />
        ))}
      </div>
      <footer className="bear-ap-foot">
        <span>{allDone ? exerciseStrings.footDone(done, total) : exerciseStrings.footNote}</span>
        <button
          type="button"
          className={`bear-ap-back${allDone ? " is-primary" : ""}`}
          onClick={view.onClose}
        >
          {exerciseStrings.backToLesson}
        </button>
      </footer>
    </aside>
  );
}
