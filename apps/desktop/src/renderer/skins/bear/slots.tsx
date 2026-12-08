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
import type { ChatMessage } from "@shared/protocol.js";

import {
  Root as Accordion,
  Content as AccordionContent,
  Item as AccordionItem,
  Trigger as AccordionTrigger,
} from "@animate-ui/react/primitives/radix-ui/accordion";
import { ShimmeringText } from "@animate-ui/react/primitives/texts/shimmering";
import type {
  AssistantMessageProps,
  BoardPanelProps,
  CourseIntroCardProps,
  ExerciseProps,
  ModelPickerProps,
  NotesPanelProps,
  NoticeProps,
  ThreadProps,
  ThinkingProps,
  ToolActivityProps,
  UserMessageProps,
} from "../contract.js";
import { strings } from "../../core/strings.js";
import { exerciseStrings } from "../../core/exercise/strings.js";
import { isSettled } from "../../core/exercise/view.js";
import type { Activity } from "../../core/chat/activity.js";
import { MiniBot } from "./control-bot.js";
import { courseIntroLines } from "../../core/board/course-intro.js";
import { notesAt } from "../../core/chat/context-usage.js";
import { useMotion } from "../../core/motion/index.js";
import { useScrollMemory } from "../../core/chat/use-scroll-memory.js";
import { useFollowBottom } from "../../core/chat/use-follow-bottom.js";
import { usePresence } from "../../core/chat/use-presence.js";
import { lastAssistantMessage } from "../../core/chat/last-assistant.js";
import { thinkingFor } from "../../core/chat/thinking.js";
import { assistantTurns } from "../../core/chat/turns.js";
import { retryDisplayOf } from "../../core/chat/retry-state.js";
import { AnswerStatus } from "./answer-status.js";
import { bearMotion } from "./motion.js";
import { ControlFeed } from "./control-feed.js";
import { ChangeRow, changeRowsByMessage } from "./change-row.js";
import { DraftCard } from "./draft-card.js";
import { PlanDraftCard } from "./plan-draft-card.js";
import { TodayCardContext } from "./today-context.js";
import { TodayFloat } from "./today-float.js";
import { publishBackToLatest, clearBackToLatest } from "./back-to-latest.js";
import { SideStudy } from "./book-panel.js";
import { readHidden } from "./pin-rail.js";
import { ThreadEmpty } from "./thread-empty.js";
import { TurnSteps } from "./turn-steps.js";
import { statusKey } from "./tool-status.js";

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

/** The one soft line an automatic retry leaves behind, or null when the error block applies. */
function RetryLine({ message }: { message: ChatMessage }) {
  const display = retryDisplayOf(message);
  if (display.kind === "error" || display.kind === "hidden") return null;
  return (
    <div className="bear-message-retry" role={display.kind === "retrying" ? "status" : "note"}>
      <p>{display.text}</p>
    </div>
  );
}

/** True when the message carries a real error block (and therefore the status line). */
function showsError(message: ChatMessage): boolean {
  return message.errorMessage !== undefined && retryDisplayOf(message).kind === "error";
}

export function Thread({
  messages,
  thinking,
  noModels,
  modelsReason,
  renderMessage,
  intro,
  systemNotes,
  activity,
  pin,
  answerPanel,
  onOpenAnswers,
  header,
  older,
  feed, book, onBookAsk, onBookDigest,
}: ThreadProps) {
  const paneRef = useRef<HTMLDivElement | null>(null);
  const presence = usePresence(activity, 160);
  // Restore the reading position across a skin switch (core remembers it).
  useScrollMemory(paneRef);
  // Pin a new answer's opening line to the viewport top, then stop following.
  const answerRef = useRef<HTMLDivElement | null>(null);
  const lastAssistant = lastAssistantMessage(messages);
  const { atBottom, scrollToBottom } = useFollowBottom(paneRef, {
    answer: lastAssistant ? { key: lastAssistant.id, elementRef: answerRef } : null,
    answerStreaming: lastAssistant?.streaming ?? false,
  });
  const lastAssistantIndex = lastAssistant ? messages.indexOf(lastAssistant) : -1;
  // The button hangs on the composer's top edge (design ?d=bearv3), so the Thread
  // publishes what it takes to draw it; see back-to-latest.ts.
  useEffect(() => {
    const published = publishBackToLatest(atBottom, scrollToBottom);
    return () => clearBackToLatest(published);
  }, [atBottom, scrollToBottom]);
  const card = intro ? <CourseIntroCard card={intro.card} start={intro.start ?? null} /> : null;
  // Before the opening prompt arrives, the card belongs after the transcript.
  const cardIndex = intro ? Math.min(intro.beforeIndex, messages.length) : null;
  // One answer = one turn; its tool rows fold into a single line (open per turn).
  const turns = assistantTurns(messages);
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
      <p key={`note-${index}-${n}`} className="bear-note" role="note">
        {note.text}
      </p>
    ));
  // 今天页（总控改版 3/7 ①）：今日卡画在最上面，改了计划的卡片折成行跟在消息后。
  const todayCard = useContext(TodayCardContext);
  const changeRows = todayCard !== null && feed ? changeRowsByMessage(feed.cards) : null;
  const drafts = todayCard !== null ? feed?.drafts : undefined;
  const planDrafts = todayCard !== null ? feed?.planDrafts : undefined;

  if (feed && todayCard === null) return <ControlFeed feed={feed} older={older} renderMessage={renderMessage} />;
  const showStudy = todayCard === null && (book != null || pin !== null || (answerPanel ?? null) !== null);

  return (
    <div className={`bear-thread-wrap${showStudy && !studyHidden ? " has-study" : ""}`}>
      <div className="bear-pane bear-body" ref={paneRef} role="log">
        {header}
        {todayCard !== null && <TodayFloat card={todayCard} paneRef={paneRef} />}
        {older && (
          <button type="button" className="bear-cc-older" onClick={older.onToggle}>
            {older.label}
          </button>
        )}
        {messages.length === 0 ? (
          card ?? <ThreadEmpty book={book} header={header} noModels={noModels} modelsReason={modelsReason} />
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
                      className="bear-turn-tools"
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
                {changeCard !== undefined && feed !== null && feed !== undefined && (
                  <ChangeRow card={changeCard} onUndo={feed.onUndo} />
                )}
              </Fragment>
            );
          })
        )}
        {presence.shown && <ActivityLine activity={presence.shown} leaving={presence.leaving} />}
        {drafts !== undefined &&
          drafts.cards.map((draft) => <DraftCard key={draft.slug} card={draft} panel={drafts} />)}
        {planDrafts !== undefined &&
          planDrafts.cards.map((draft) => <PlanDraftCard key={draft.slug} card={draft} panel={planDrafts} />)}
        {messages.length > 0 && notes(messages.length)}
        {messages.length > 0 && cardIndex === messages.length && card}
      </div>
      {showStudy && (
        <SideStudy
          pin={pin} book={book} onBookAsk={onBookAsk} onBookDigest={onBookDigest}
          answerPanel={answerPanel ?? null}
          onOpenAnswers={onOpenAnswers}
          onHiddenChange={setStudyHidden}
          pane={paneRef}
        />
      )}
    </div>
  );
}

export function CourseIntroCard({ card, start }: CourseIntroCardProps) {
  const lines = courseIntroLines(card);
  const ref = useRef<HTMLElement | null>(null);
  useMotion(bearMotion, "appear", ref, [card.title]);
  return (
    <section ref={ref} className="bear-intro" aria-label={card.title}>
      <div className="bear-intro-title">{card.title}</div>
      <p>{lines.last}</p>
      <p>{lines.next}</p>
      <p>{lines.week}</p>
      {start && <button type="button" className="bear-btn-primary bear-intro-start" onClick={start.run}>{start.label}</button>}
    </section>
  );
}

export function UserMessage({ message, body, styleTag, actionLabel }: UserMessageProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const actionRef = useRef<HTMLDetailsElement | null>(null);
  useMotion(bearMotion, "appear", ref, [message.id]);
  useMotion(bearMotion, "appear", actionRef, [message.id]);
  if (actionLabel) {
    return (
      <details ref={actionRef} className="bear-you-action">
        <summary>{actionLabel}</summary>
        <div className="bear-you bear-you-action-body">{body || message.markdown}</div>
      </details>
    );
  }
  return (
    <div ref={ref} className="bear-you">
      {styleTag && <span className="bear-style-tag">{styleTag}</span>}
      {body || message.markdown}
    </div>
  );
}

export function AssistantMessage({
  message,
  onRetry,
  nodes,
  streaming,
  renderContent,
  renderToolCall,
}: AssistantMessageProps) {
  const ref = useRef<HTMLElement | null>(null);
  useMotion(bearMotion, "appear", ref, [message.id]);
  return (
    <article ref={ref} className="bear-answer" data-streaming={streaming ? "" : undefined}>
      {message.toolCalls.map((call) => (
        <div key={call.toolCallId}>{renderToolCall(call)}</div>
      ))}
      {nodes.map((node, index) => (
        <div key={index}>{renderContent(node, streaming)}</div>
      ))}
      {message.errorMessage && <RetryLine message={message} />}
      {showsError(message) && <AnswerStatus raw={message.errorMessage ?? ""} hasText={nodes.length > 0} onRetry={onRetry} />}
    </article>
  );
}

export function Thinking({ label }: ThinkingProps) {
  return (
    <div className="bear-thinking" role="status">
      <ShimmeringText text={label} />
    </div>
  );
}

/** The single line under the transcript while an answer runs: the avatar's mood, what 学根 is doing, and for how long. */
function ActivityLine({ activity, leaving }: { activity: Activity; leaving: boolean }) {
  return (
    <div className={`bear-activity${leaving ? " is-leaving" : ""}`}>
      <MiniBot mood={activity.mood} size={24} />
      <span className="bear-activity-label" key={activity.label}><Thinking label={activity.label} /></span>
      {activity.meta && (
        <span className={activity.long ? "bear-activity-meta is-long" : "bear-activity-meta"}>
          {activity.meta}
        </span>
      )}
    </div>
  );
}

export function ToolActivity({ call }: ToolActivityProps) {
  const summary = `${call.toolName} ${call.argsSummary}`.trim();
  return (
    <Accordion type="single" collapsible className="bear-tool">
      <AccordionItem value="detail">
        <AccordionTrigger className="bear-tool-summary">
          <span aria-hidden="true">▸</span>
          <span>
            {summary} · {strings.tool[statusKey(call.status)]}
          </span>
        </AccordionTrigger>
        <AccordionContent>
          <dl className="bear-tool-detail">
            {call.argsSummary && (
              <>
                <dt>{strings.tool.arguments}</dt>
                <dd>{call.argsSummary}</dd>
              </>
            )}
            {call.resultText && (
              <>
                <dt>{call.status === "error" ? strings.tool.error : strings.tool.result}</dt>
                <dd>{call.resultText}</dd>
              </>
            )}
          </dl>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

export function Exercise({ title, nodes, renderContent, status, onOpen }: ExerciseProps) {
  return (
    <section className="bear-exercise">
      <div className="bear-exercise-title">{title || strings.content.exerciseTitle}</div>
      {nodes.map((node, index) => (
        <div key={index}>{renderContent(node)}</div>
      ))}
      <div className="bear-exercise-status">
        <span className="bear-pill" data-status={status}>{exerciseStrings.status[status]}</span>
        <button type="button" className="bear-exercise-go" onClick={onOpen}>
          {isSettled(status) ? exerciseStrings.viewGrading : exerciseStrings.goAnswer}
        </button>
      </div>
    </section>
  );
}

export function ModelPicker({ models, current, onSelect, disabled }: ModelPickerProps) {
  const value = current ? `${current.provider}::${current.id}` : "";
  const label = current ? current.name : strings.topBar.modelPlaceholder;
  return (
    <select
      className="bear-model-select"
      aria-label={strings.topBar.modelTitle}
      value={value}
      disabled={disabled || models.length === 0}
      onChange={(event) => {
        const [provider, id] = event.target.value.split("::");
        if (provider && id) onSelect(provider, id);
      }}
    >
      <option value="">{models.length === 0 ? strings.topBar.modelEmpty : label}</option>
      {models.map((model) => (
        <option key={`${model.provider}::${model.id}`} value={`${model.provider}::${model.id}`}>
          {model.name} ({model.provider})
        </option>
      ))}
    </select>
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
      className="bear-notice"
      data-tone={notice.tone}
      role={notice.tone === "error" ? "alert" : "status"}
    >
      <span>
        {notice.text}
        {notice.detail && <ErrorDetail raw={notice.detail} />}
      </span>
      {notice.action && (
        <button type="button" className="bear-link bear-link-accent bear-notice-action" onClick={notice.action.run}>
          {notice.action.label}
        </button>
      )}
      {onDismiss && (
        <button type="button" className="bear-notice-dismiss" onClick={onDismiss}>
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
