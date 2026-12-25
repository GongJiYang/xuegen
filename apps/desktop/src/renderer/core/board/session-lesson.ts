import type { ChatMessage } from "@shared/protocol.js";

const ID_TOKEN = /^(?:R\d+-)?(?:第\d+讲|[\p{L}\p{N}]*\d+(?:[-.][\p{L}\p{N}]+)*)$/u;
const DATE_LIKE = /^\d{2,4}-\d{1,2}(?:-\d{1,2})?$/;
const TODAY_LESSON = /今天这节[：:]\s*([^\s（(。，,]+)/u;
const FROM_LESSON = /从\s+([^\s（(。，,]+)(?:（[^）]*）|\([^)]*\))?\s*开始/u;

export function lessonIdFromTitle(title: string | null | undefined): string | null {
  const text = (title ?? "").trim();
  if (text === "") return null;
  const tokens = text.split(/\s+/).filter(Boolean);
  const first = tokens[0];
  const last = tokens[tokens.length - 1];
  for (const token of [first, last]) {
    if (token !== undefined && ID_TOKEN.test(token) && !DATE_LIKE.test(token)) return token;
  }
  return null;
}

export function lessonIdFromMessages(messages: readonly ChatMessage[]): string | null {
  for (const message of messages) {
    if (message.role !== "user") continue;
    const today = TODAY_LESSON.exec(message.markdown)?.[1];
    if (today !== undefined) return today;
    const from = FROM_LESSON.exec(message.markdown)?.[1];
    if (from !== undefined) return from;
  }
  return null;
}

export function sessionLessonId(
  messages: readonly ChatMessage[],
  title: string | null | undefined = null,
): string | null {
  return lessonIdFromMessages(messages) ?? lessonIdFromTitle(title);
}
