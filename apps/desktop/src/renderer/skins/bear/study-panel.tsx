/**
 * Bear 学习栏（design lesson-layout-1206 ①②③）：今日要点 and 检查理解 share one
 * right-hand card with two tabs. The answer panel opens here, one question at a
 * time, instead of squeezing a third column beside the transcript.
 */

import { useContext, useEffect, useRef, useState, type ReactElement, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { PinBoard } from "../../core/chat/pin-board.js";
import { isSettled, type AnswerPanelView } from "../../core/exercise/view.js";
import { exerciseStrings } from "../../core/exercise/strings.js";
import { strings } from "../../core/strings.js";
import { AnswerPanel } from "./answer-panel.js";
import { PinDefs, jumpTo, readHidden, writeHidden } from "./pin-rail.js";
import { StudySlotContext } from "./study-slot.js";

type StudyTab = "defs" | "questions";

function firstLine(text: string): string {
  return text.split("\n")[0]?.trim() ?? "";
}

export function StudyPanel({
  pin,
  answerPanel,
  onOpenAnswers,
  onHiddenChange,
  pane,
}: {
  pin: PinBoard | null;
  answerPanel: AnswerPanelView | null;
  onOpenAnswers?: ((messageId: string, index: number) => void) | undefined;
  onHiddenChange?: ((hidden: boolean) => void) | undefined;
  pane: RefObject<HTMLElement | null>;
}): ReactElement {
  const [hidden, setHidden] = useState(readHidden);
  const [tab, setTab] = useState<StudyTab>(() => (answerPanel !== null ? "questions" : "defs"));
  const slot = useContext(StudySlotContext);
  // With a shell slot, the panel is its own full-height card in the third grid
  // column; without one (focus mode, bare, chicago) it stays inside the thread.
  const place = (node: ReactElement): ReactElement =>
    slot === null ? node : createPortal(node, slot);
  const wasOpen = useRef(answerPanel !== null);

  useEffect(() => {
    if (answerPanel !== null && !wasOpen.current) setTab("questions");
    wasOpen.current = answerPanel !== null;
  }, [answerPanel]);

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
      <div className="bear-study-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          className="bear-study-tab"
          aria-selected={tab === "defs"}
          onClick={() => setTab("defs")}
        >
          {exerciseStrings.studyDefs}
        </button>
        <button
          type="button"
          role="tab"
          className="bear-study-tab"
          aria-selected={tab === "questions"}
          onClick={() => setTab("questions")}
        >
          {exerciseStrings.studyQuestions(done, total)}
        </button>
        <button type="button" className="bear-study-hide" aria-label={exerciseStrings.studyHide} onClick={hide}>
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
                className="bear-pin-jump"
                onClick={() => jumpTo(pane, defs.messageId)}
              >
                {strings.chat.pinJumpDefs}
              </button>
              <span className="bear-study-count">{exerciseStrings.studyTerms(defs.items.length)}</span>
            </div>
          )}
        </>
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
