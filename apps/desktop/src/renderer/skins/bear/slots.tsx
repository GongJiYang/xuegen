/**
 * Bear skin slots (message level).
 *
 * The slots other than the Shell, the Composer and the drawer panels: the
 * single-column thread, soft user messages with a rule line, typeset answers,
 * the shimmering thinking indicator, collapsible tool rows, the accent-lined
 * exercise box, the course intro card, the model picker, and one-line notices.
 * Text comes from `core/strings.ts`; only markup and class names live here.
 */

import { Fragment, useContext, useEffect, useRef, useState } from "react";

import type {
  BoardPanelProps,
  CourseIntroCardProps,
  ExerciseProps,
  NotesPanelProps,
  NoticeProps,
  ThreadProps,
} from "../contract.js";
import { strings } from "../../core/strings.js";
import { exerciseStrings } from "../../core/exercise/strings.js";
import { isSettled } from "../../core/exercise/view.js";
import { ActivityLine } from "./activity-line.js";
import { courseIntroLines } from "../../core/board/course-intro.js";
import { notesAt } from "../../core/chat/context-usage.js";
import { useMotion } from "../../core/motion/index.js";
import { useScrollMemory } from "../../core/chat/use-scroll-memory.js";
import { useFollowBottom } from "../../core/chat/use-follow-bottom.js";
import { usePresence } from "../../core/chat/use-presence.js";
import { lastAssistantMessage } from "../../core/chat/last-assistant.js";
import { thinkingFor } from "../../core/chat/thinking.js";
import { assistantTurns } from "../../core/chat/turns.js";
import { bearMotion } from "./motion.js";
import { ControlFeed } from "./control-feed.js";
import { ChangeRow, changeRowsByMessage } from "./change-row.js";
import { DraftCard } from "./draft-card.js";
import { PlanDraftCard } from "./plan-draft-card.js";
import { TodayCardContext } from "./today-context.js";
import { CourseSubjectContext } from "./tiles-context.js";
import { LessonSlot } from "./lesson-card.js";
import { TodayFloat } from "./today-float.js";
import { publishBackToLatest, clearBackToLatest } from "./back-to-latest.js";
import { SideStudy } from "./book-panel.js";
import { readHidden } from "./pin-rail.js";
import { ThreadEmpty } from "./thread-empty.js";
import { TurnSteps } from "./turn-steps.js";
import { ToolActivity } from "./tool-activity.js";
import { TermHover } from "./term-popover.js";
import { articleCards } from "../../core/lesson-article/cards.js";
import { useArticle } from "../../core/lesson-article/use-article.js";
import { useLearning } from "../../core/settings/learning-context.js";
import { learningValue } from "@shared/learning-flow/settings.js";
import { useLessonView } from "../../core/lesson-views/context.js";
import { activeLessonView } from "../../core/lesson-views/registry.js";
import { ArticleBlock } from "./article-block.js";
import type { TermClick } from "../../core/lesson-canvas/use-term-to-stack.js";
import { CanvasView } from "./canvas-view.js";
import { InlineText } from "./inline-text.js";
import { plainMath } from "@shared/math-text.js";
import { AskDisabledContext } from "../../core/lesson-canvas/ask-availability.js";

/**
 * The expandable "详情" holding an error's raw text.
 *
 * The translated summary is what the user reads; the original upstream text
 * lives here so it is available without drowning the message in JSON.
 */
export function ErrorDetail({ raw }: { raw: string }) {
  return (
    <details className="bear-error-detail">
      <summary>{strings.chat.errorDetail}</summary>
      <pre>{raw}</pre>
    </details>
  );
}

export function Thread({
  messages,
  thinking,
  noModels,
  renderMessage,
  intro,
  systemNotes,
  activity,
  pin,
  answerPanel,
  onOpenAnswers,
  header,
  older,
  feed, book, onBookAsk, onBookDigest, termReader,
}: ThreadProps) {
  const paneRef = useRef<HTMLDivElement | null>(null);
  const termClickRef = useRef<TermClick | null>(null);
  const presence = usePresence(activity, 160);
  // Restore the reading position across a skin switch (core remembers it).
  useScrollMemory(paneRef);
  // Pin a new answer's opening line to the viewport top, then stop following.
  const answerRef = useRef<HTMLDivElement | null>(null);
  const lastAssistant = lastAssistantMessage(messages);
  const lessonView = useLessonView();
  const mode = activeLessonView(lessonView.prefs, articleCards(messages).length > 0);
  const { atBottom, scrollToBottom } = useFollowBottom(paneRef, {
    answer: lastAssistant ? { key: lastAssistant.id, elementRef: answerRef } : null,
    answerStreaming: lastAssistant?.streaming ?? false,
    enabled: mode !== "canvas",
  });
  const lastAssistantIndex = lastAssistant ? messages.indexOf(lastAssistant) : -1;
  // The button hangs on the composer's top edge (design ?d=bearv3), so the Thread
  // publishes what it takes to draw it; see back-to-latest.ts.
  useEffect(() => {
    const published = publishBackToLatest(atBottom, scrollToBottom);
    return () => clearBackToLatest(published);
  }, [atBottom, scrollToBottom]);
  const card = intro ? (<><CourseIntroCard card={intro.card} start={intro.start ?? null} /><LessonSlot /></>) : null;
  // Before the opening prompt arrives, the card belongs after the transcript.
  const cardIndex = intro ? Math.min(intro.beforeIndex, messages.length) : null;
  // One answer = one turn; its tool rows fold into a single line (open per turn).
  const turns = assistantTurns(messages);
  const learning = useLearning();
  const article = useArticle(messages, {
    prefetch: mode === "canvas" && learningValue(learning, "ahead"),
    review: learningValue(learning, "review"),
    canAsk: !noModels,
  });
  const [openTurns, setOpenTurns] = useState<ReadonlySet<string>>(() => new Set());
  const [studyHidden, setStudyHidden] = useState(readHidden);
  const toggleTurn = (key: string): void =>
    setOpenTurns((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const notes = (index: number) =>
    notesAt(systemNotes, index, messages.length).map((note, n) => (
      <p key={`note-${index}-${n}`} className="bear-note" role="note">{note.text}</p>
    ));
  // 今天页（总控改版 3/7 ①）：今日卡画在最上面，改了计划的卡片折成行跟在消息后。
  const todayCard = useContext(TodayCardContext);
  const subject = useContext(CourseSubjectContext);
  const changeRows = todayCard !== null && feed ? changeRowsByMessage(feed.cards) : null;
  const drafts = todayCard !== null ? feed?.drafts : undefined;
  const planDrafts = todayCard !== null ? feed?.planDrafts : undefined;

  if (feed && todayCard === null) {
    return (
      <AskDisabledContext.Provider value={noModels}>
        <ControlFeed feed={feed} older={older} renderMessage={renderMessage} />
      </AskDisabledContext.Provider>
    );
  }
  const showStudy = todayCard === null && (subject !== null || book != null || pin !== null || (answerPanel ?? null) !== null);

  return (
    <AskDisabledContext.Provider value={noModels}>
    <div className={`bear-thread-wrap${showStudy && !studyHidden ? " has-study" : ""}`}>
      <div className="bear-pane bear-body" ref={paneRef} role="log">
        {header}
        {mode === "canvas" ? (
          <CanvasView article={article} renderMessage={renderMessage} termClickRef={termClickRef} />
        ) : (
          <>
            {todayCard !== null && <TodayFloat card={todayCard} paneRef={paneRef} />}
            {older && (
              <button type="button" className="bear-link bear-link--soft bear-cc-older" onClick={older.onToggle}>
                {older.label}
              </button>
            )}
            {messages.length === 0 ? (
              card ?? <ThreadEmpty book={book} today={header !== null || todayCard !== null} />
            ) : (
              messages.map((message, index) => {
                const turn = turns[index] ?? null;
                const open = turn !== null && openTurns.has(turn.key);
                const hasText = message.markdown.trim() !== "" || !!message.errorMessage;
                const changeCard = changeRows?.get(message.id);
                return (
                  <Fragment key={message.id}>
                    {notes(index)}
                    {cardIndex === index && card}
                    {turn?.first && turn.toolCount > 0 && (
                      <Fragment>
                        <button
                          type="button"
                          className="bear-link bear-link--soft bear-link--md bear-turn-tools"
                          aria-expanded={open}
                          onClick={() => toggleTurn(turn.key)}
                        >
                          <span aria-hidden="true">{open ? "▾" : "▸"}</span>
                          {turn.label}
                        </button>
                        {open && <TurnSteps groups={turn.groups} renderCall={(call) => <ToolActivity call={call} />} />}
                      </Fragment>
                    )}
                    <div
                      ref={index === lastAssistantIndex ? answerRef : undefined}
                      data-message-id={message.id}
                      className="bear-turn-part"
                      data-turn={turn ? "" : undefined}
                      data-tools-open={open ? "" : undefined}
                      data-turn-last={turn?.last ? "" : undefined}
                      data-has-text={hasText ? "" : undefined}
                    >
                      {renderMessage(message, thinkingFor(messages, index, thinking))}
                    </div>
                    {article.view?.current?.messageId === message.id && <ArticleBlock article={article} />}
                    {changeCard !== undefined && feed !== null && feed !== undefined && (
                      <ChangeRow card={changeCard} onUndo={feed.onUndo} />
                    )}
                  </Fragment>
                );
              })
            )}
            {presence.shown && <ActivityLine activity={presence.shown} leaving={presence.leaving} />}
            {drafts !== undefined && drafts.cards.map((draft) => <DraftCard key={draft.slug} card={draft} panel={drafts} />)}
            {planDrafts !== undefined && planDrafts.cards.map((draft) => <PlanDraftCard key={draft.slug} card={draft} panel={planDrafts} />)}
            {messages.length > 0 && notes(messages.length)}
            {messages.length > 0 && cardIndex === messages.length && card}
          </>
        )}
        <TermHover pane={paneRef} termReader={termReader} renderMessage={renderMessage} onTermClick={mode === "canvas" ? (term, subject, target) => termClickRef.current?.(term, subject, target) ?? false : undefined} />
      </div>
      {showStudy && (
        <SideStudy
          pin={pin} messages={messages} book={book} onBookAsk={onBookAsk} onBookDigest={onBookDigest}
          answerPanel={answerPanel ?? null}
          onOpenAnswers={onOpenAnswers}
          onHiddenChange={setStudyHidden}
          pane={paneRef}
        />
      )}
    </div>
    </AskDisabledContext.Provider>
  );
}

export function CourseIntroCard({ card, start }: CourseIntroCardProps) {
  const lines = courseIntroLines(card);
  const ref = useRef<HTMLElement | null>(null);
  useMotion(bearMotion, "appear", ref, [card.title]);
  return (
    <section ref={ref} className="bear-intro" aria-label={plainMath(card.title)}>
      <div className="bear-intro-title">{card.title}</div>
      <p>
        <InlineText text={lines.last} />
      </p>
      <p>
        <InlineText text={lines.next} />
      </p>
      <p>{lines.week}</p>
      {start && <button type="button" className="bear-btn bear-btn-primary bear-btn--md bear-intro-start" disabled={start.disabled === true} onClick={start.run}>{start.label}</button>}
    </section>
  );
}

export { AssistantMessage, UserMessage } from "./message-slots.js";

export { ToolActivity, ModelPicker } from "./tool-activity.js";

export { Thinking } from "./activity-line.js";

export function Exercise({ title, nodes, renderContent, status, onOpen }: ExerciseProps) {
  return (
    <section className="bear-exercise">
      <div className="bear-exercise-title">{title || strings.content.exerciseTitle}</div>
      {nodes.map((node, index) => <div key={index}>{renderContent(node)}</div>)}
      <div className="bear-exercise-status">
        <span className="bear-chip bear-chip--quiet bear-pill" data-status={status}>{exerciseStrings.status[status]}</span>
        <button type="button" className="bear-link bear-link--md bear-exercise-go" onClick={onOpen}>
          {isSettled(status) ? exerciseStrings.viewGrading : exerciseStrings.goAnswer}
        </button>
      </div>
    </section>
  );
}

/**
 * A one-line notice: error tone in --danger, info in --soft; dismissible.
 * The Shell lists them at the top of the reading column, one per line.
 */
export function Notice({ notice, onDismiss }: NoticeProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  useMotion(bearMotion, "appear", ref, [notice.text]);
  return (
    <div
      ref={ref}
      className="bear-notice bear-card bear-card--sm bear-card--fill"
      data-tone={notice.tone}
      role={notice.tone === "error" ? "alert" : "status"}
    >
      <span>
        {notice.text}
        {notice.detail && <ErrorDetail raw={notice.detail} />}
      </span>
      {notice.action && (
        <button type="button" className="bear-link bear-link--md bear-notice-action" onClick={notice.action.run}>
          {notice.action.label}
        </button>
      )}
      {onDismiss && (
        <button type="button" className="bear-link bear-link--soft bear-link--md bear-notice-dismiss" onClick={onDismiss}>
          {strings.chat.dismiss}
        </button>
      )}
    </div>
  );
}

export function BoardPanel(_props: BoardPanelProps) {
  return (
    <section data-slot="board" aria-label={strings.panels.boardTitle}>
      <p className="bear-muted">{strings.panels.boardEmpty}</p>
    </section>
  );
}

export function NotesPanel(_props: NotesPanelProps) {
  return (
    <section data-slot="notes" aria-label={strings.panels.notesTitle}>
      <p className="bear-muted">{strings.panels.notesEmpty}</p>
    </section>
  );
}
