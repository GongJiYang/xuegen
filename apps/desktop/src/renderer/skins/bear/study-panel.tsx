/**
 * Bear 学习栏（design lesson-layout-1206 ①②③）：今日要点 and 检查理解 share one
 * right-hand card with two tabs. The answer panel opens here, one question at a
 * time, instead of squeezing a third column beside the transcript.
 */

import { useContext, useEffect, useRef, useState, type ReactElement, type RefObject } from "react";
import type { ChatMessage } from "@shared/protocol.js";
import { TermIndexContext, TermScopeContext } from "../../core/terms/context.js";
import { termStrings } from "../../core/terms/strings.js";
import { termsTabView, type FreshTerm } from "../../core/terms/terms-view.js";
import type { TermInfo } from "../../core/terms/term-index.js";
import { createPortal } from "react-dom";
import type { PinBoard } from "../../core/chat/pin-board.js";
import { isSettled, type AnswerPanelView } from "../../core/exercise/view.js";
import { exerciseStrings } from "../../core/exercise/strings.js";
import { strings } from "../../core/strings.js";
import { AnswerPanel } from "./answer-panel.js";
import { PinDefs, jumpTo, readHidden, writeHidden } from "./pin-rail.js";
import { StructureLesson } from "./structure-lesson.js";
import { StudySlotContext, StudyTabSwitchContext, type StudyTab, type StudyTabRequest } from "./study-slot.js";
import { CourseSubjectContext } from "./tiles-context.js";
import { structureStrings } from "../../core/structure/strings.js";

function firstLine(text: string): string {
  return text.split("\n")[0]?.trim() ?? "";
}

/** Scroll the transcript to one marked term and open its hover card (a click pins it). */
function openTerm(pane: RefObject<HTMLElement | null>, key: string): void {
  const host = pane.current;
  if (host === null) return;
  const found = [...host.querySelectorAll<HTMLElement>(".xg-term")].find((element) => element.dataset["term"] === key);
  if (found === undefined) return;
  found.scrollIntoView({ block: "center" });
  found.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

function FreshRow({ entry }: { entry: FreshTerm }): ReactElement {
  return (
    <li>
      <b>{entry.term}</b>
      {entry.en !== null && <span className="bear-term-en">{entry.en}</span>}
      <span className="bear-term-def">{entry.definition}</span>
    </li>
  );
}

/** The 「术语」 tab: this lesson's fresh words, then the library terms the answers used. */
function TermsBody({ view, pane }: { view: ReturnType<typeof termsTabView>; pane: RefObject<HTMLElement | null> }): ReactElement {
  return (
    <div className="bear-study-body">
      {view.empty !== null ? (
        <p className="bear-study-empty">{view.empty}</p>
      ) : (
        <>
          {view.fresh.length > 0 && (
            <section className="bear-pin-section">
              <h3 className="bear-pin-head">{termStrings.fresh}</h3>
              <ul className="bear-pin-defs">
                {view.fresh.map((entry, index) => (
                  <FreshRow key={index} entry={entry} />
                ))}
              </ul>
            </section>
          )}
          {view.used.length > 0 && (
            <section className="bear-pin-section">
              <h3 className="bear-pin-head">
                {termStrings.used}
                <span className="bear-term-hint">{termStrings.usedHint}</span>
              </h3>
              <ul className="bear-pin-defs">
                {view.used.map((info: TermInfo) => (
                  <li key={info.key}>
                    <button
                      type="button"
                      className="bear-term-usedrow"
                      onClick={(event) => {
                        event.stopPropagation();
                        openTerm(pane, info.key);
                      }}
                    >
                      <b>{info.term}</b>
                      {info.en !== null && <span className="bear-term-en">{info.en}</span>}
                      <span className="bear-term-def">
                        {info.definition ?? termStrings.noDefinition}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p className="bear-term-foot">{termStrings.foot}</p>
        </>
      )}
    </div>
  );
}

export function StudyPanel({
  pin,
  messages,
  answerPanel,
  onOpenAnswers,
  onHiddenChange,
  pane,
}: {
  pin: PinBoard | null;
  messages: ChatMessage[];
  answerPanel: AnswerPanelView | null;
  onOpenAnswers?: ((messageId: string, index: number) => void) | undefined;
  onHiddenChange?: ((hidden: boolean) => void) | undefined;
  pane: RefObject<HTMLElement | null>;
}): ReactElement {
  const [hidden, setHidden] = useState(readHidden);
  const [tab, setTab] = useState<StudyTab>(() => (answerPanel !== null ? "questions" : "defs"));
  const slot = useContext(StudySlotContext);
  const subject = useContext(CourseSubjectContext);
  const request = useContext(StudyTabSwitchContext)?.request ?? null;
  const termIndex = useContext(TermIndexContext);
  const termScope = useContext(TermScopeContext);
  const terms = termsTabView(messages, termIndex, pin, termScope);
  // With a shell slot, the panel is its own full-height card in the third grid
  // column; without one (focus mode, bare, chicago) it stays inside the thread.
  const place = (node: ReactElement): ReactElement =>
    slot === null ? node : createPortal(node, slot);
  const wasOpen = useRef(answerPanel !== null);

  useEffect(() => {
    if (answerPanel !== null && !wasOpen.current) setTab("questions");
    wasOpen.current = answerPanel !== null;
  }, [answerPanel]);

  const seenRequest = useRef<StudyTabRequest | null>(null);

  useEffect(() => {
    if (request === null || seenRequest.current === request) return;
    seenRequest.current = request;
    writeHidden(false);
    setHidden(false);
    setTab(request.tab);
  }, [request]);

  useEffect(() => {
    onHiddenChange?.(hidden);
  }, [hidden, onHiddenChange]);

  if (hidden) {
    return place(
      <button
        type="button"
        className="bear-study-show"
        onClick={() => {
          setHidden(false);
          writeHidden(false);
        }}
      >
        {exerciseStrings.studyShow}
      </button>,
    );
  }

  const defs = pin?.defs ?? null;
  const questions = pin?.questions ?? null;
  const done = answerPanel?.questions.filter((q) => isSettled(q.status)).length ?? 0;
  const total = answerPanel?.questions.length ?? questions?.items.length ?? 0;

  const hide = (): void => {
    setHidden(true);
    writeHidden(true);
  };

  return place(
    <aside className="bear-study" aria-label={exerciseStrings.studyShow}>
      <div className="bear-tabs bear-study-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          className="bear-tab bear-study-tab"
          aria-selected={tab === "defs"}
          onClick={() => setTab("defs")}
        >
          {exerciseStrings.studyDefs}
        </button>
        <button
          type="button"
          role="tab"
          className="bear-tab bear-study-tab"
          aria-selected={tab === "questions"}
          onClick={() => setTab("questions")}
        >
          {exerciseStrings.studyQuestions(done, total)}
        </button>
        <button
          type="button"
          role="tab"
          className="bear-tab bear-study-tab"
          aria-selected={tab === "terms"}
          onClick={() => setTab("terms")}
        >
          {terms.label}
        </button>
        {subject !== null && (
          <button
            type="button"
            role="tab"
            className="bear-tab bear-study-tab"
            aria-selected={tab === "lesson"}
            onClick={() => setTab("lesson")}
          >
            {structureStrings.lessonTab}
          </button>
        )}
        <button type="button" className="bear-study-hide bear-btn bear-btn-icon" aria-label={exerciseStrings.studyHide} onClick={hide}>
          ⇥
        </button>
      </div>

      {tab === "defs" ? (
        <>
          <div className="bear-study-body">
            {defs ? (
              <PinDefs defs={defs} pane={pane} showJump={false} />
            ) : (
              <p className="bear-study-empty">{exerciseStrings.studyNoDefs}</p>
            )}
          </div>
          {defs && (
            <div className="bear-study-foot">
              <button
                type="button"
                className="bear-link bear-pin-jump"
                onClick={() => jumpTo(pane, defs.messageId)}
              >
                {strings.chat.pinJumpDefs}
              </button>
              <span className="bear-study-count">{exerciseStrings.studyTerms(defs.items.length)}</span>
            </div>
          )}
        </>
      ) : tab === "terms" ? (
        <TermsBody view={terms} pane={pane} />
      ) : tab === "lesson" && subject !== null ? (
        <StructureLesson subject={subject} />
      ) : (
        <div className="bear-study-body">
          {answerPanel ? (
            <AnswerPanel view={answerPanel} />
          ) : questions ? (
            <ol className="bear-study-qs">
              {questions.items.map((text, index) => (
                <li key={index}>
                  <button
                    type="button"
                    className="bear-study-qrow"
                    onClick={() => onOpenAnswers?.(questions.messageId, index + 1)}
                  >
                    <span className="bear-study-qtext">{firstLine(text)}</span>
                    <span className="bear-study-go">{exerciseStrings.studyAnswer}</span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="bear-study-empty">{exerciseStrings.studyNoQuestions}</p>
          )}
        </div>
      )}
    </aside>,
  );
}
