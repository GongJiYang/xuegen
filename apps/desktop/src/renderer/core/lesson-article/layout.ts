import type { ChatMessage } from "@shared/protocol.js";
import { splitActionMarker } from "../chat/action-marker.js";
import { askCardOf } from "../chat/ask.js";
import { retryDisplayOf } from "../chat/retry-state.js";
import { askStrings } from "../chat/ask-strings.js";
import { learnerWords, readUserMessage } from "../chat/user-message.js";
import { wrapUpOf } from "../chat/wrap-up.js";

export interface ArticleNote {
  key: string;
  cardN: number;
  question: string;
  answer: string;
  streaming: boolean;
}

export interface ArticleLayout {
  opening: string[];
  notes: ArticleNote[];
  failure: ChatMessage | null;
  ending: ChatMessage | null;
}

function firstCardIndex(messages: readonly ChatMessage[]): number {
  return messages.findIndex(
    (message) =>
      message.role === "assistant" &&
      message.toolCalls.some((call) => call.toolName === "lesson_card" && call.card !== undefined),
  );
}

function maxCardBefore(messages: readonly ChatMessage[], end: number): number {
  let max = 0;
  for (let index = 0; index < end; index += 1) {
    const message = messages[index];
    if (message?.role !== "assistant") continue;
    for (const call of message.toolCalls) {
      if (call.toolName !== "lesson_card" || call.card === undefined) continue;
      if (call.card.n > max) max = call.card.n;
    }
  }
  return max;
}

function minCardBefore(messages: readonly ChatMessage[], end: number): number | null {
  let min: number | null = null;
  for (let index = 0; index < end; index += 1) {
    const message = messages[index];
    if (message?.role !== "assistant") continue;
    for (const call of message.toolCalls) {
      if (call.toolName !== "lesson_card" || call.card === undefined) continue;
      if (min === null || call.card.n < min) min = call.card.n;
    }
  }
  return min;
}

function fallbackCardN(messages: readonly ChatMessage[], end: number): number {
  const max = maxCardBefore(messages, end);
  const min = minCardBefore(messages, end);
  if (min !== null && max > min) return max - 1;
  return max;
}

function readOpening(messages: readonly ChatMessage[], firstCard: number): string[] {
  const opening: string[] = [];
  for (let index = 0; index <= firstCard; index += 1) {
    const message = messages[index];
    if (message?.role !== "assistant") continue;
    if (message.markdown.trim() === "") continue;
    opening.push(message.markdown);
  }
  return opening;
}

function hasCardN(messages: readonly ChatMessage[], n: number): boolean {
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    for (const call of message.toolCalls) {
      if (call.toolName !== "lesson_card" || call.status === "error") continue;
      if (call.card?.n === n) return true;
    }
  }
  return false;
}

function readNote(messages: readonly ChatMessage[], index: number, question: string): ArticleNote {
  const answers: string[] = [];
  let answered = false;
  let streaming = false;
  for (let cursor = index + 1; cursor < messages.length; cursor += 1) {
    const message = messages[cursor];
    if (message?.role === "user") break;
    if (message?.role !== "assistant") continue;
    answered = true;
    if (message.streaming || retryDisplayOf(message).kind === "retrying") streaming = true;
    const text = message.markdown.trim();
    if (text !== "") answers.push(text);
  }
  const source = messages[index];
  const asked = source?.role === "user" ? source.askedCardN : undefined;
  return {
    key: source?.askId ?? source?.id ?? "",
    cardN: asked !== undefined && hasCardN(messages, asked) ? asked : fallbackCardN(messages, index),
    question,
    answer: answers.join("\n\n"),
    streaming: answered ? streaming : source?.unanswered !== true,
  };
}

function inWrapUp(messages: readonly ChatMessage[], index: number): boolean {
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const message = messages[cursor];
    if (message?.role !== "user") continue;
    const action = splitActionMarker(message.markdown).action;
    if (action !== "close" && action !== "close-finish") continue;
    return wrapUpOf(messages, cursor).end >= index;
  }
  return false;
}

function askQuestionText(question: string, answer: string): string {
  const shown = answer.startsWith(askStrings.answerPrefix)
    ? answer.slice(askStrings.answerPrefix.length)
    : answer;
  return shown === "" ? question : `${question} → ${shown}`;
}

function readEnding(messages: readonly ChatMessage[], firstCard: number): ChatMessage | null {
  let ending: ChatMessage | null = null;
  for (let index = firstCard + 1; index < messages.length; index += 1) {
    const message = messages[index];
    if (message?.role !== "user") continue;
    const action = splitActionMarker(message.markdown).action;
    if (action === "close-finish") ending = message;
    else if (action === "undo-close") ending = null;
  }
  return ending;
}

export function articleLayout(messages: readonly ChatMessage[], nextPrompt: string): ArticleLayout {
  const firstCard = firstCardIndex(messages);
  if (firstCard === -1) return { opening: [], notes: [], failure: null, ending: null };
  const opening = readOpening(messages, firstCard);
  const notes: ArticleNote[] = [];
  for (let index = firstCard + 1; index < messages.length; index += 1) {
    const message = messages[index];
    if (message?.role !== "user") continue;
    if (readUserMessage(message.markdown).action !== null) continue;
    const previous = index > 0 ? messages[index - 1] : undefined;
    const answeredAsk = previous?.role === "assistant" ? askCardOf(messages, index - 1) : null;
    if (answeredAsk !== null) {
      if (inWrapUp(messages, index)) continue;
      const question = askQuestionText(answeredAsk.view.question, answeredAsk.answer ?? "");
      const note = readNote(messages, index, question);
      if (note.answer.trim() !== "") notes.push(note);
      continue;
    }
    const question = learnerWords(message.markdown);
    if (question === "" || question === nextPrompt) continue;
    notes.push(readNote(messages, index, question));
  }
  const last = messages[messages.length - 1];
  const failure =
    last !== undefined && last.role === "assistant" && last.errorMessage !== undefined ? last : null;
  return { opening, notes, failure, ending: readEnding(messages, firstCard) };
}
