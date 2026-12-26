import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactElement } from "react";
import { createPortal } from "react-dom";
import type { ChatMessage } from "@shared/protocol.js";
import { ArticleContext } from "../../core/lesson-article/article-context.js";
import { endArticle } from "../../core/lesson-article/strings.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { waitingAsk } from "../../core/chat/ask.js";
import { withActionMarker } from "../../core/chat/action-marker.js";
import { aheadText } from "../../core/chat/lesson-actions.js";
import { endPromptFields, endStrings } from "../../core/chat/end-strings.js";
import { endCardOf } from "../../core/chat/end-results.js";
import { endingMaxHeight } from "../../core/lesson-canvas/ending-height.js";
import { closeFinishOrdinal, endSeenKey, hasSeenEnd, markEndSeen } from "../../core/chat/end-seen.js";
import { NextLessonContext } from "../../core/course-compact/next-lesson-context.js";
import { strings } from "../../core/strings.js";
import { compactStrings } from "../../core/course-compact/strings.js";
import { CanvasEndBarContext, CanvasEndContext } from "./canvas-end-context.js";
import { EndCardContent } from "./end-card-content.js";

function statusText(phase: "working" | "waiting" | "failed" | "done"): string {
  if (phase === "working") return `◌ ${endStrings.barWorking}`;
  if (phase === "waiting") return endStrings.barWaiting;
  if (phase === "failed") return endStrings.failed;
  return `✓ ${endStrings.doneHere}`;
}

export function EndCard({ message, body }: { message: ChatMessage; body: string }): ReactElement {
  const scope = useContext(AskContext);
  const article = useContext(ArticleContext);
  const nextLesson = useContext(NextLessonContext);
  const canvasRender = useContext(CanvasEndContext);
  const endBar = useContext(CanvasEndBarContext);
  const inCanvas = canvasRender !== null;
  const inBar = endBar !== null;
  const [amount, setAmount] = useState<string | null>(null);
  const [level, setLevel] = useState<string | null>(null);
  const [aheadSent, setAheadSent] = useState(false);
  const aheadLock = useRef(false);
  const handledDone = useRef<string | null>(null);
  const messages = scope?.messages ?? [];
  const found = messages.findIndex((entry) => entry.id === message.id);
  const view = endCardOf(body, messages, found === -1 ? messages.length : found, scope?.streaming === true);
  const next = view.phase === "done" && nextLesson !== undefined ? nextLesson : view.next;
  const aheadLesson = inCanvas && view.phase === "done" && nextLesson !== undefined && nextLesson !== null ? nextLesson : null;
  const report = inCanvas && view.phase === "done" && view.report !== null ? view.report : null;
  const barSetOpen = endBar?.setOpen;
  const asking = waitingAsk(messages) !== null;
  const seenKey = endSeenKey(
    scope?.sessionId,
    endPromptFields(body)?.heading ?? null,
    closeFinishOrdinal(messages, found),
  );
  const wasAsking = useRef(asking);
  useEffect(() => {
    if (!inBar || barSetOpen === undefined || view.phase !== "done" || seenKey === null) return;
    if (handledDone.current === seenKey) return;
    handledDone.current = seenKey;
    if (hasSeenEnd(seenKey)) return;
    markEndSeen(seenKey);
    barSetOpen(true);
  }, [inBar, barSetOpen, view.phase, seenKey]);
  useLayoutEffect(() => {
    if (!inBar || barSetOpen === undefined) {
      wasAsking.current = asking;
      return;
    }
    if (asking && !wasAsking.current) barSetOpen(false);
    wasAsking.current = asking;
  }, [inBar, barSetOpen, asking]);
  const goAhead = (): void => {
    if (aheadLock.current || aheadLesson === null || scope === null) return;
    aheadLock.current = true;
    setAheadSent(true);
    scope.send(aheadText(aheadLesson.id));
  };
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
  const content = (
    <EndCardContent
      view={view}
      next={next}
      report={report}
      canvasRender={canvasRender}
      article={article}
      messages={messages}
      amount={amount}
      level={level}
      onAmount={(value) => sendFeedback(value, level)}
      onLevel={(value) => sendFeedback(amount, value)}
      aheadLesson={aheadLesson}
      aheadSent={aheadSent}
      onAhead={goAhead}
    />
  );
  if (endBar !== null) {
    const open = endBar.open;
    return (
      <>
        <section className="bear-end-card bear-end-bar" data-open={open ? "" : undefined}>
          <b className="bear-end-bar-title">{endStrings.title(view.lesson)}</b>
          <span
            className="bear-end-bar-status"
            data-run={view.phase === "working" ? "" : undefined}
            data-wait={view.phase === "waiting" ? "" : undefined}
            data-ok={view.phase === "done" ? "" : undefined}
          >
            {statusText(view.phase)}
          </span>
          <button type="button" className="bear-btn bear-btn-ghost" onClick={undo}>
            {endStrings.undo}
          </button>
          {!open && aheadLesson !== null && (
            <button
              type="button"
              className="bear-btn bear-btn-primary bear-end-ahead"
              disabled={aheadSent}
              onClick={goAhead}
            >
              {compactStrings.ahead(aheadLesson.id)}
            </button>
          )}
          <button
            type="button"
            className="bear-btn bear-btn-ghost bear-end-bar-toggle"
            aria-expanded={open}
            aria-label={open ? endStrings.collapse : endStrings.expand}
            onClick={() => endBar.setOpen(!open)}
          >
            <span>{open ? endStrings.collapse : endStrings.expand}</span>
            <span aria-hidden="true">{open ? "⌃" : "⌄"}</span>
          </button>
        </section>
        {open &&
          endBar.overlay !== null &&
          createPortal(
            <div
              className="bear-canvas-ending"
              style={
                endBar.composerTop === null
                  ? undefined
                  : { maxHeight: endingMaxHeight(endBar.composerTop, 48, asking) }
              }
            >
              <section className="bear-end-card bear-card">{content}</section>
            </div>,
            endBar.overlay,
          )}
      </>
    );
  }
  return (
    <section className="bear-end-card bear-card">
      <header>
        <b>{endStrings.title(view.lesson)}</b>
        <span className="bear-ri-grow" />
        <button type="button" className="bear-btn bear-btn-ghost" onClick={undo}>
          {endStrings.undo}
        </button>
      </header>
      {content}
    </section>
  );
}
