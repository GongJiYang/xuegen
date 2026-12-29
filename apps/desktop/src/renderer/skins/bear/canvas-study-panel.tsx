import { useContext, useState, type ReactElement } from "react";
import { createPortal } from "react-dom";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import { canvasStudyOf, type CanvasStudyCheckStatus } from "../../core/canvas/canvas-study.js";
import { canvasStudyStrings } from "../../core/canvas/study-strings.js";
import {
  readCanvasStudyHidden,
  writeCanvasStudyHidden,
} from "../../core/canvas/study-store.js";
import { useViewMode } from "../../core/canvas/view-mode.js";
import { getGradeState, useGradeVersion } from "../../core/canvas/grade-store.js";
import { exerciseStrings } from "../../core/exercise/strings.js";
import { strings } from "../../core/strings.js";
import { structureStrings } from "../../core/structure/strings.js";
import { TermIndexContext } from "../../core/terms/context.js";
import { termStrings } from "../../core/terms/strings.js";
import { InlineText } from "./inline-text.js";
import { useNarrowWindow } from "./narrow-window.js";
import { StudySlotContext } from "./study-slot.js";

type CanvasStudyTab = "terms" | "lesson" | "checks";

const STATUS_LABEL: Readonly<Record<CanvasStudyCheckStatus, string>> = {
  unanswered: canvasStudyStrings.status.unanswered,
  right: canvasStudyStrings.status.right,
  retry: canvasStudyStrings.status.retry,
};

function TermsBody({
  view,
  onGoToCard,
}: {
  view: ReturnType<typeof canvasStudyOf>;
  onGoToCard: (cardId: string, revealBlock?: boolean) => void;
}) {
  if (view.terms.length === 0) {
    return (
      <div className="bear-study-body">
        <p className="bear-study-empty">{canvasStudyStrings.empty}</p>
      </div>
    );
  }
  return (
    <div className="bear-study-body">
      <ul className="bear-cstudy-terms">
        {view.terms.map((entry) => (
          <li key={entry.term}>
            <button
              type="button"
              className="bear-cstudy-term"
              onClick={() => onGoToCard(entry.cardId)}
            >
              <b className="bear-cstudy-term-name">
                <InlineText text={entry.term} />
              </b>
              {entry.en !== null && (
                <span className="bear-cstudy-term-en">{entry.en}</span>
              )}
              {(entry.en !== null || entry.definition !== null) && (
                <span className="bear-cstudy-term-def">
                  {entry.definition ?? termStrings.noDefinition}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LessonBody({
  view,
  onGoToCard,
}: {
  view: ReturnType<typeof canvasStudyOf>;
  onGoToCard: (cardId: string, revealBlock?: boolean) => void;
}) {
  if (view.blocks.length === 0) {
    return (
      <div className="bear-study-body">
        <p className="bear-study-empty">{canvasStudyStrings.empty}</p>
      </div>
    );
  }
  return (
    <div className="bear-study-body">
      {view.blocks.map((block) => (
        <section key={block.key} className="bear-cstudy-block">
          <h3 className="bear-cstudy-block-title">
            <InlineText text={block.title} />
          </h3>
          {block.missing ? (
            <p className="bear-cstudy-missing">{canvasStudyStrings.missingSection}</p>
          ) : (
            block.items.length > 0 && (
              <ul className="bear-cstudy-plan">
                {block.items.map((item, index) => {
                  const cardId = item.cardId;
                  return (
                    <li key={index}>
                      {cardId === null ? (
                        <button type="button" className="bear-cstudy-item" disabled>
                          <InlineText text={item.title} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="bear-cstudy-item"
                          onClick={() => onGoToCard(cardId)}
                        >
                          <InlineText text={item.title} />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )
          )}
        </section>
      ))}
    </div>
  );
}

function ChecksBody({
  view,
  onGoToCard,
}: {
  view: ReturnType<typeof canvasStudyOf>;
  onGoToCard: (cardId: string, revealBlock?: boolean) => void;
}) {
  if (view.checks.length === 0) {
    return (
      <div className="bear-study-body">
        <p className="bear-study-empty">{canvasStudyStrings.empty}</p>
      </div>
    );
  }
  return (
    <div className="bear-study-body">
      <ul className="bear-cstudy-checks">
        {view.checks.map((check) => (
          <li key={check.cardId}>
            <button
              type="button"
              className="bear-cstudy-check"
              onClick={() => onGoToCard(check.cardId, true)}
            >
              <span className="bear-cstudy-check-q">
                <InlineText text={check.question} />
              </span>
              <span className="bear-cstudy-status" data-status={check.status}>
                {STATUS_LABEL[check.status]}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CanvasStudyPanel({
  canvasId,
  doc,
  lessonKey,
  onGoToCard,
}: {
  canvasId: string;
  doc: CanvasDoc;
  lessonKey: string;
  onGoToCard: (cardId: string, revealBlock?: boolean) => void;
}): ReactElement | null {
  const slot = useContext(StudySlotContext);
  const termIndex = useContext(TermIndexContext);
  const viewOnly = useViewMode("page");
  const narrow = useNarrowWindow();
  const [hidden, setHidden] = useState(readCanvasStudyHidden);
  const [tab, setTab] = useState<CanvasStudyTab>("lesson");
  useGradeVersion();
  const view = canvasStudyOf(doc, lessonKey, {
    termIndex,
    verdictOf: (nodeId) => getGradeState(canvasId, nodeId).result?.verdict ?? null,
  });
  const place = (node: ReactElement): ReactElement =>
    slot === null ? node : createPortal(node, slot);
  if (viewOnly) return null;
  if (hidden) {
    return place(
      <button
        type="button"
        className="bear-study-show"
        data-canvas-study-show=""
        onClick={() => {
          setHidden(false);
          setTab("lesson");
          writeCanvasStudyHidden(false);
        }}
      >
        {exerciseStrings.studyShow}
      </button>,
    );
  }
  const hide = (): void => {
    setHidden(true);
    writeCanvasStudyHidden(true);
  };
  return place(
    <aside
      className="bear-study bear-canvas-study"
      aria-label={exerciseStrings.studyShow}
      data-canvas-study=""
      data-canvas-narrow={narrow ? "" : undefined}
    >
      <div className="bear-tabs bear-study-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          className="bear-tab bear-study-tab"
          aria-selected={tab === "terms"}
          onClick={() => setTab("terms")}
        >
          {strings.panel.blockTerms}
        </button>
        <button
          type="button"
          role="tab"
          className="bear-tab bear-study-tab"
          aria-selected={tab === "lesson"}
          onClick={() => setTab("lesson")}
        >
          {structureStrings.lessonTab}
        </button>
        <button
          type="button"
          role="tab"
          className="bear-tab bear-study-tab"
          aria-selected={tab === "checks"}
          onClick={() => setTab("checks")}
        >
          {exerciseStrings.studyQuestions(view.checksDone, view.checksTotal)}
        </button>
        <button
          type="button"
          className="bear-study-hide bear-btn bear-btn-icon"
          aria-label={exerciseStrings.studyHide}
          onClick={hide}
        >
          ⇥
        </button>
      </div>
      {tab === "terms" ? (
        <TermsBody view={view} onGoToCard={onGoToCard} />
      ) : tab === "checks" ? (
        <ChecksBody view={view} onGoToCard={onGoToCard} />
      ) : (
        <LessonBody view={view} onGoToCard={onGoToCard} />
      )}
    </aside>,
  );
}
