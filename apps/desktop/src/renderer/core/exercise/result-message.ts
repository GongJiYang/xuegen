/**
 * The result message the answer panel sends to 学根 when it closes: a plain-text
 * digest of what the learner answered and how it was graded, folded to one line
 * in the transcript by its `answers` action marker.
 */

import { withActionMarker } from "../chat/action-marker.js";
import type { QuestionState, Round } from "./answer-state.js";

const VERDICT_LABEL: Record<"right" | "partial" | "wrong", string> = {
  right: "对",
  partial: "部分对",
  wrong: "没对",
};

/** Squash Markdown into one line so a multi-line stem does not break the digest. */
function oneLine(text: string): string {
  return text.replace(/\s*\n+\s*/g, " ").replace(/\s+/g, " ").trim();
}

function verdictLabel(question: QuestionState): string {
  if (question.status === "right" || question.status === "partial" || question.status === "wrong") {
    return VERDICT_LABEL[question.status];
  }
  return "部分对";
}

function section(question: QuestionState): string {
  const head = `${question.index}. 题目：${oneLine(question.stem)}`;
  if (question.status === "skipped") return `${head}\n    跳过了`;

  const lines = [
    head,
    `    我的答案：${question.answer ?? ""}`,
    `    批改：${verdictLabel(question)}。${oneLine(question.feedback ?? "")}`,
  ];
  if (question.hints.length > 0) lines.push(`    （用了 ${question.hints.length} 次提示）`);
  for (const followup of question.followups) {
    if (followup.reply !== null) lines.push(`    追问：${oneLine(followup.ask)} → ${oneLine(followup.reply)}`);
  }
  return lines.join("\n");
}

function counts(questions: QuestionState[]): string {
  const parts: string[] = [];
  const tally = (status: QuestionState["status"]): number =>
    questions.filter((q) => q.status === status).length;
  const entries: [QuestionState["status"], string][] = [
    ["right", "对"],
    ["partial", "部分对"],
    ["wrong", "没对"],
    ["skipped", "跳过"],
  ];
  for (const [status, label] of entries) {
    const n = tally(status);
    if (n > 0) parts.push(`${label} ${n}`);
  }
  return parts.join(" · ");
}

/** Build the closing message for a round and the settled questions to report. */
export function answersMessage(round: Round, questions: QuestionState[]): string {
  const body = [...questions]
    .sort((a, b) => a.index - b.index)
    .map(section)
    .join("\n\n");
  const text = [
    `检查理解 · 第 ${round.round} 轮的结果（我在答题栏里答的，批改已经看过了）：`,
    "",
    body,
    "",
    "请根据这些结果调整接下来的讲解：没答对或跳过的地方先用一两句话补上，答对的不用再讲；然后接着上课。不要再批改一遍。",
  ].join("\n");
  const tally = counts(questions);
  const label = tally ? `第 ${round.round} 轮 · ${tally}` : `第 ${round.round} 轮`;
  return withActionMarker(text, "answers", { slug: null, title: label });
}
