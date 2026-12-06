/**
 * 「检查理解」答题栏的控制器：把纯状态机接上对话消息和后端请求。界面（下一张单）
 * 只通过它打开某条消息的一轮、读写草稿、提交、提示、追问、跳过和关栏。
 */

import { useCallback, useEffect, useReducer, useRef } from "react";
import type { ChatMessage } from "@shared/protocol.js";
import { parseContent } from "../content/parse-content.js";
import {
  answerReducer,
  initialAnswerPanel,
  priorText,
  settledUnreported,
  type AnswerPanelState,
  type QuestionState,
  type QuestionStatus,
  type Round,
} from "./answer-state.js";
import { answersMessage } from "./result-message.js";
import { requestExercise } from "./request.js";

function questionStems(markdown: string): string[] {
  return parseContent(markdown)
    .filter((node) => node.kind === "callout" && node.calloutType === "question")
    .map((node) => (node.kind === "callout" ? node.body : ""));
}

/** The 1-based count of assistant messages with question callouts up to `messageId`. */
function roundNumber(messages: ChatMessage[], messageId: string): number {
  let count = 0;
  for (const message of messages) {
    if (message.role === "assistant" && questionStems(message.markdown).length > 0) count += 1;
    if (message.id === messageId) return count;
  }
  return count;
}

export function useAnswerPanel(opts: {
  messages: ChatMessage[];
  sessionFile: string | null;
  send(text: string): void;
}): {
  state: AnswerPanelState;
  /** Open this message's round and put the cursor on question `index`. */
  open(messageId: string, index: number): void;
  /** Close the panel, reporting settled questions to 学根 once. */
  close(): void;
  draft(index: number, text: string): void;
  focus(index: number): void;
  submit(index: number): void;
  hint(index: number): void;
  skip(index: number): void;
  followup(index: number, ask: string): void;
  /** The status of question `index` in this message (never opened → "open"). */
  statusOf(messageId: string, index: number): QuestionStatus;
} {
  const { messages, sessionFile, send } = opts;
  const [state, dispatch] = useReducer(answerReducer, initialAnswerPanel);
  const inFlight = useRef(new Set<string>());

  useEffect(() => {
    inFlight.current.clear();
    dispatch({ kind: "reset" });
  }, [sessionFile]);

  const currentRound = useCallback((): Round | undefined => {
    return state.openKey === null ? undefined : state.rounds[state.openKey];
  }, [state]);

  const currentQuestion = useCallback(
    (index: number): QuestionState | undefined =>
      currentRound()?.questions.find((q) => q.index === index),
    [currentRound],
  );

  const open = useCallback(
    (messageId: string, index: number) => {
      const stems = questionStems(messages.find((m) => m.id === messageId)?.markdown ?? "");
      if (stems.length === 0) return;
      dispatch({
        kind: "open",
        key: messageId,
        round: roundNumber(messages, messageId),
        stems,
        focus: index,
      });
    },
    [messages],
  );

  const close = useCallback(() => {
    const round = currentRound();
    if (round) {
      const settled = settledUnreported(round);
      if (settled.length > 0) {
        send(answersMessage(round, settled));
        dispatch({ kind: "reported", key: round.key, indexes: settled.map((q) => q.index) });
      }
    }
    dispatch({ kind: "close" });
  }, [currentRound, send]);

  const draft = useCallback((index: number, text: string) => {
    dispatch({ kind: "draft", index, text });
  }, []);

  const focus = useCallback((index: number) => {
    dispatch({ kind: "focus", index });
  }, []);

  const submit = useCallback(
    (index: number) => {
      const question = currentQuestion(index);
      const answer = question?.draft.trim() ?? "";
      if (!question || question.pending !== null || answer === "") return;
      const key = `${state.openKey}:${index}`;
      if (inFlight.current.has(key)) return;
      inFlight.current.add(key);
      const prior = priorText(question);
      dispatch({ kind: "submit", index });
      void requestExercise({ kind: "grade", question: question.stem, answer, prior })
        .then((reply) => {
          if (reply.ok) {
            dispatch({ kind: "graded", index, verdict: reply.verdict ?? null, text: reply.text });
          } else {
            dispatch({ kind: "failed", index, error: reply.error });
          }
        })
        .finally(() => inFlight.current.delete(key));
    },
    [currentQuestion, state.openKey],
  );

  const hint = useCallback(
    (index: number) => {
      const question = currentQuestion(index);
      if (!question || question.pending !== null) return;
      if (question.hints.length >= 3) return;
      const key = `${state.openKey}:${index}`;
      if (inFlight.current.has(key)) return;
      inFlight.current.add(key);
      const prior = priorText(question);
      dispatch({ kind: "hint-requested", index });
      void requestExercise({ kind: "hint", question: question.stem, prior })
        .then((reply) => {
          if (reply.ok) dispatch({ kind: "hinted", index, text: reply.text });
          else dispatch({ kind: "failed", index, error: reply.error });
        })
        .finally(() => inFlight.current.delete(key));
    },
    [currentQuestion, state.openKey],
  );

  const skip = useCallback((index: number) => {
    dispatch({ kind: "skip", index });
  }, []);

  const followup = useCallback(
    (index: number, ask: string) => {
      const question = currentQuestion(index);
      if (!question || question.pending !== null || ask.trim() === "") return;
      const key = `${state.openKey}:${index}`;
      if (inFlight.current.has(key)) return;
      inFlight.current.add(key);
      const prior = priorText(question);
      dispatch({ kind: "followup", index, ask });
      void requestExercise({ kind: "followup", question: question.stem, followup: ask, prior })
        .then((reply) => {
          if (reply.ok) dispatch({ kind: "followed-up", index, reply: reply.text });
          else dispatch({ kind: "failed", index, error: reply.error });
        })
        .finally(() => inFlight.current.delete(key));
    },
    [currentQuestion, state.openKey],
  );

  const statusOf = useCallback(
    (messageId: string, index: number): QuestionStatus =>
      state.rounds[messageId]?.questions.find((q) => q.index === index)?.status ?? "open",
    [state],
  );

  return { state, open, close, draft, focus, submit, hint, skip, followup, statusOf };
}
