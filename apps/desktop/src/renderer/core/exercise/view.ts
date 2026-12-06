/**
 * The view model a skin's answer panel receives. It is a plain snapshot of the
 * open round plus the core hook's actions, so skins never touch the reducer.
 */

import type { useAnswerPanel } from "./use-answer-panel.js";
import type { QuestionState, QuestionStatus } from "./answer-state.js";

/** 皮肤拿到的答题栏：打开时有值，关着为 null。 */
export interface AnswerPanelView {
  round: number;
  questions: QuestionState[];
  focus: number | null;
  onClose(): void;
  onDraft(index: number, text: string): void;
  onFocus(index: number): void;
  onSubmit(index: number): void;
  onHint(index: number): void;
  onSkip(index: number): void;
  onFollowup(index: number, ask: string): void;
}

/** The open round as a view model, or null while the panel is closed. */
export function answerPanelView(
  panel: ReturnType<typeof useAnswerPanel>,
): AnswerPanelView | null {
  const { openKey, rounds, focus } = panel.state;
  if (openKey === null) return null;
  const round = rounds[openKey];
  if (!round) return null;
  return {
    round: round.round,
    questions: round.questions,
    focus,
    onClose: panel.close,
    onDraft: panel.draft,
    onFocus: panel.focus,
    onSubmit: panel.submit,
    onHint: panel.hint,
    onSkip: panel.skip,
    onFollowup: panel.followup,
  };
}

/** right / partial / wrong / skipped. */
export function isSettled(status: QuestionStatus): boolean {
  return status === "right" || status === "partial" || status === "wrong" || status === "skipped";
}
