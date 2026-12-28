import type { ChatMessage } from "@shared/protocol.js";
import { learnerWords, readUserMessage } from "../chat/user-message.js";
import type { ArticleLayout } from "./layout.js";
import { articleStrings } from "./strings.js";

export type FailureSubject =
  | { kind: "question"; text: string }
  | { kind: "next" }
  | { kind: "action" };

export interface CanvasFailureInfo {
  failure: ChatMessage;
  subject: FailureSubject;
  partial: string | null;
}

const MAX_QUESTION_CHARS = 24;

function graphemes(text: string): string[] {
  if (typeof Intl.Segmenter === "function") {
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(segmenter.segment(text), (entry) => entry.segment);
  }
  return [...text];
}

export function truncateQuestion(text: string, max = MAX_QUESTION_CHARS): string {
  const chars = graphemes(text);
  if (chars.length <= max) return text;
  return `${chars.slice(0, max - 1).join("")}…`;
}

function failureIndex(messages: readonly ChatMessage[], failure: ChatMessage): number {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.id === failure.id) return index;
  }
  return messages.lastIndexOf(failure);
}

function userBefore(messages: readonly ChatMessage[], failure: ChatMessage): ChatMessage | null {
  const index = failureIndex(messages, failure);
  if (index === -1) return null;
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const message = messages[cursor];
    if (message?.role === "user") return message;
  }
  return null;
}

function isNextPrompt(action: string | null, body: string, nextPrompt: string): boolean {
  if (action === null) return body === nextPrompt;
  if (action !== "answers") return false;
  return body === nextPrompt || body.endsWith(`\n${nextPrompt}`);
}

function subjectOf(user: ChatMessage | null, nextPrompt: string): FailureSubject {
  if (user === null) return { kind: "action" };
  const parsed = readUserMessage(user.markdown);
  const body = parsed.body.trim();
  if (isNextPrompt(parsed.action, body, nextPrompt)) return { kind: "next" };
  const question = learnerWords(user.markdown);
  if (parsed.action === null && question !== "") return { kind: "question", text: question };
  return { kind: "action" };
}

function partialOf(
  layout: ArticleLayout,
  failure: ChatMessage,
  user: ChatMessage | null,
): string | null {
  const text = failure.markdown.trim();
  if (text === "") return null;
  if (user === null) return text;
  const key = user.askId ?? user.id;
  const shown = layout.notes.some((note) => note.key === key && note.answer.includes(text));
  return shown ? null : text;
}

export function canvasFailureOf(
  messages: readonly ChatMessage[],
  layout: ArticleLayout,
  nextPrompt: string = articleStrings.nextPrompt,
): CanvasFailureInfo | null {
  if (layout.failure === null) return null;
  const user = userBefore(messages, layout.failure);
  return {
    failure: layout.failure,
    subject: subjectOf(user, nextPrompt),
    partial: partialOf(layout, layout.failure, user),
  };
}
