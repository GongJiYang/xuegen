/**
 * 「检查理解」答题栏的状态机（纯函数，不碰 React / client）。
 *
 * One panel can hold several rounds: each assistant message that carries
 * question callouts is a round keyed by the message id. Closing the panel only
 * hides it; the round state stays so reopening shows the earlier grading.
 */

export type QuestionStatus = "open" | "grading" | "right" | "partial" | "wrong" | "skipped";

export interface QuestionState {
  /** 1-based; matches the question order in the message (see message-renderer). */
  index: number;
  stem: string;
  draft: string;
  status: QuestionStatus;
  /** The submitted answer. */
  answer: string | null;
  /** Grading text. */
  feedback: string | null;
  hints: string[];
  followups: { ask: string; reply: string | null }[];
  pending: "grade" | "hint" | "followup" | null;
  error: string | null;
  /** Already sent to 学根 in the result message. */
  reported: boolean;
}

export interface Round {
  key: string;
  round: number;
  questions: QuestionState[];
}

export interface AnswerPanelState {
  rounds: Record<string, Round>;
  openKey: string | null;
  focus: number | null;
}

export type AnswerAction =
  | { kind: "open"; key: string; round: number; stems: string[]; focus: number }
  | { kind: "close" }
  | { kind: "draft"; index: number; text: string }
  | { kind: "focus"; index: number }
  | { kind: "submit"; index: number }
  | { kind: "graded"; index: number; verdict: "right" | "partial" | "wrong" | null; text: string }
  | { kind: "hint-requested"; index: number }
  | { kind: "hinted"; index: number; text: string }
  | { kind: "followup"; index: number; ask: string }
  | { kind: "followed-up"; index: number; reply: string }
  | { kind: "failed"; index: number; error: string }
  | { kind: "skip"; index: number }
  | { kind: "reported"; key: string; indexes: number[] }
  | { kind: "reset" };

export const initialAnswerPanel: AnswerPanelState = { rounds: {}, openKey: null, focus: null };

function newQuestion(index: number, stem: string): QuestionState {
  return {
    index,
    stem,
    draft: "",
    status: "open",
    answer: null,
    feedback: null,
    hints: [],
    followups: [],
    pending: null,
    error: null,
    reported: false,
  };
}

function updateOpen(
  state: AnswerPanelState,
  index: number,
  update: (question: QuestionState) => QuestionState,
): AnswerPanelState {
  if (state.openKey === null) return state;
  const round = state.rounds[state.openKey];
  if (!round) return state;
  const question = round.questions.find((q) => q.index === index);
  if (!question) return state;
  const questions = round.questions.map((q) => (q.index === index ? update(q) : q));
  return {
    ...state,
    rounds: { ...state.rounds, [state.openKey]: { ...round, questions } },
  };
}

export function answerReducer(state: AnswerPanelState, action: AnswerAction): AnswerPanelState {
  if (action.kind === "reset") return initialAnswerPanel;
  if (action.kind === "reported") {
    const round = state.rounds[action.key];
    if (!round) return state;
    const indexes = new Set(action.indexes);
    const questions = round.questions.map((q) =>
      indexes.has(q.index) ? { ...q, reported: true } : q,
    );
    return { ...state, rounds: { ...state.rounds, [action.key]: { ...round, questions } } };
  }
  if (action.kind === "open") {
    const existing = state.rounds[action.key];
    const round = existing ?? {
      key: action.key,
      round: action.round,
      questions: action.stems.map((stem, i) => newQuestion(i + 1, stem)),
    };
    return { ...state, rounds: { ...state.rounds, [action.key]: round }, openKey: action.key, focus: action.focus };
  }
  if (state.openKey === null) return state;
  if (action.kind === "close") return { ...state, openKey: null, focus: null };
  if (action.kind === "focus") return { ...state, focus: action.index };

  switch (action.kind) {
    case "draft":
      return updateOpen(state, action.index, (q) => ({ ...q, draft: action.text }));
    case "submit": {
      const round = state.rounds[state.openKey];
      const question = round?.questions.find((q) => q.index === action.index);
      const answer = question?.draft.trim() ?? "";
      if (answer === "") return state;
      return updateOpen(state, action.index, (q) => ({
        ...q,
        answer,
        status: "grading",
        pending: "grade",
        error: null,
      }));
    }
    case "graded":
      return updateOpen(state, action.index, (q) => ({
        ...q,
        status: action.verdict ?? "partial",
        feedback: action.text,
        pending: null,
      }));
    case "hint-requested":
      return updateOpen(state, action.index, (q) => ({ ...q, pending: "hint" }));
    case "hinted":
      return updateOpen(state, action.index, (q) => ({
        ...q,
        hints: [...q.hints, action.text.replace(/^\s*(提示|Hint)\s*[:：]\s*/i, "")],
        pending: null,
      }));
    case "followup":
      return updateOpen(state, action.index, (q) => ({
        ...q,
        followups: [...q.followups, { ask: action.ask, reply: null }],
        pending: "followup",
      }));
    case "followed-up":
      return updateOpen(state, action.index, (q) => ({
        ...q,
        followups: q.followups.map((f, i) =>
          i === q.followups.length - 1 ? { ...f, reply: action.reply } : f,
        ),
        pending: null,
      }));
    case "failed":
      return updateOpen(state, action.index, (q) => ({
        ...q,
        pending: null,
        error: action.error,
        status: q.status === "grading" ? "open" : q.status,
      }));
    case "skip":
      return updateOpen(state, action.index, (q) => ({ ...q, status: "skipped", pending: null }));
  }
}

/** Questions that are graded or skipped and not yet reported to 学根. */
export function settledUnreported(round: Round): QuestionState[] {
  return round.questions.filter(
    (q) => (q.status === "right" || q.status === "partial" || q.status === "wrong" || q.status === "skipped") && !q.reported,
  );
}

/** The panel's exchanges with one question, as plain text for the backend `prior`. */
export function priorText(question: QuestionState): string {
  const lines: string[] = [];
  if (question.answer !== null) lines.push(`学生的答案：${question.answer}`);
  if (question.feedback !== null) lines.push(`批改：${question.feedback}`);
  for (const hint of question.hints) lines.push(`提示：${hint}`);
  for (const followup of question.followups) {
    if (followup.reply !== null) lines.push(`追问：${followup.ask} → ${followup.reply}`);
  }
  return lines.join("\n");
}
