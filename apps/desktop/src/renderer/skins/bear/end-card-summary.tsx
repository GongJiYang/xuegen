import type { ReactElement } from "react";
import type { ChatMessage } from "@shared/protocol.js";
import type { CourseRecordSummary } from "@shared/course-end.js";
import type { ArticleEndSummary } from "../../core/lesson-article/end-summary.js";
import { endArticle } from "../../core/lesson-article/strings.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { endStrings } from "../../core/chat/end-strings.js";
import { textMessage } from "../../core/chat/text-message.js";
import type { CanvasRenderMessage } from "./canvas-end-context.js";
import { InlineMarkdown } from "./inline-text.js";

export function EndCardSummary({
  summary,
  lesson,
  next,
  time,
  report,
  canvasRender,
  articleSummary,
  checksText,
  messages,
}: {
  summary: CourseRecordSummary;
  lesson: string;
  next: { id: string; date: string } | null;
  time: string | null;
  report: string | null;
  canvasRender: CanvasRenderMessage | null;
  articleSummary: ArticleEndSummary | null;
  checksText: string;
  messages: readonly ChatMessage[];
}): ReactElement {
  const showNext = next !== null && next.id !== lesson;
  const cardsText = articleSummary === null ? null : endArticle.cards(
    articleSummary.cards,
    articleSummary.reviewed,
    articleSummary.doubts,
    articleSummary.fixed,
  );
  const hasDetails =
    (report !== null && canvasRender !== null) ||
    time !== null ||
    cardsText !== null ||
    checksText !== "";
  return (
    <>
      {canvasRender === null && (
        <p className="bear-end-state">{endStrings.state[summary.state]}</p>
      )}
      <dl className="bear-end-summary">
        <dt>{endStrings.summaryLabels.reached}</dt>
        <dd>
          <InlineMarkdown markdown={summary.reached} />
        </dd>
        <dt>{endStrings.summaryLabels.left}</dt>
        <dd>
          <InlineMarkdown markdown={summary.left} />
        </dd>
        <dt>{endStrings.summaryLabels.next}</dt>
        <dd>
          <InlineMarkdown markdown={summary.next} />
        </dd>
      </dl>
      {showNext && next !== null && (
        <p className="bear-end-next">{endStrings.next(next.id, next.date)}</p>
      )}
      {hasDetails && (
        <details className="bear-end-details">
          <summary>{endStrings.details}</summary>
          {report !== null && canvasRender !== null && (
            <div className="bear-end-report">
              <AskContext.Provider value={null}>
                {canvasRender(textMessage("canvas-end-report", report, messages), false)}
              </AskContext.Provider>
            </div>
          )}
          {time !== null && <p className="bear-end-row">{endStrings.recordedDone(time)}</p>}
          {cardsText !== null && <p className="bear-end-row">{cardsText}</p>}
          {checksText !== "" && <p className="bear-end-row">{checksText}</p>}
        </details>
      )}
    </>
  );
}
