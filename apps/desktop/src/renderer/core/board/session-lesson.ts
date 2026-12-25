import type { ChatMessage } from "@shared/protocol.js";
import { splitActionMarker, splitPreface, type ActionKind } from "../chat/action-marker.js";

const ID_TOKEN = /^(?:R\d+-)?(?:第\d+讲|[\p{L}\p{N}]*\d+(?:[-.][\p{L}\p{N}]+)*)$/u;
const DATE_LIKE = /^\d{2,4}-\d{1,2}(?:-\d{1,2})?$/;
const TODAY_LESSON = /今天这节[：:]\s*([^\s（(。，,]+)/u;
const FROM_LESSON = /从\s+([^\s（(。，,]+)(?:（[^）]*）|\([^)]*\))?\s*开始/u;
const AHEAD_LESSON = /接着学下一节\s+([^\s：:。，,（(]+)/u;

function validLesson(token: string | undefined): string | null {
  if (token === undefined || DATE_LIKE.test(token) || !ID_TOKEN.test(token)) return null;
  return token;
}

export function lessonIdFromTitle(
  title: string | null | undefined,
  courseTitle: string | null | undefined = null,
): string | null {
  let text = (title ?? "").trim();
  if (text === "") return null;
  const course = (courseTitle ?? "").trim();
  if (course !== "") text = text.split(course).join(" ").trim();
  if (text === "") return null;
  const tokens = text.split(/\s+/).filter(Boolean);
  const first = tokens[0];
  const last = tokens[tokens.length - 1];
  for (const token of [first, last]) {
    if (token !== undefined && ID_TOKEN.test(token) && !DATE_LIKE.test(token)) return token;
  }
  return null;
}

export function splitLessonTitle(
  title: string | null | undefined,
  courseTitle: string | null | undefined = null,
): { id: string; content: string } | null {
  let text = (title ?? "").trim();
  if (text === "") return null;
  const course = (courseTitle ?? "").trim();
  if (course !== "") text = text.split(course).join(" ").trim();
  if (text === "") return null;
  const id = lessonIdFromTitle(text);
  if (id === null) return null;
  const tokens = text.split(/\s+/).filter(Boolean);
  const at = tokens.indexOf(id);
  if (at >= 0) tokens.splice(at, 1);
  return { id, content: tokens.join(" ").trim() };
}

function lessonFromAction(action: ActionKind | null, body: string): string | null {
  if (action === "open") return validLesson(TODAY_LESSON.exec(body)?.[1]);
  if (action === "resume") return validLesson(FROM_LESSON.exec(body)?.[1]);
  if (action === "ahead") return validLesson(AHEAD_LESSON.exec(body)?.[1]);
  return null;
}

function markedLesson(markdown: string): { action: ActionKind | null; lesson: string | null } {
  const source = splitPreface(markdown).preface ?? markdown;
  const split = splitActionMarker(source);
  return { action: split.action, lesson: lessonFromAction(split.action, split.body) };
}

export function lessonIdFromPreface(preface: string | null | undefined): string | null {
  if (preface === null || preface === undefined || preface.trim() === "") return null;
  const split = splitActionMarker(preface);
  return lessonFromAction(split.action, split.body);
}

export function lessonIdFromMessages(messages: readonly ChatMessage[]): string | null {
  let found: string | null = null;
  for (const message of messages) {
    if (message.role !== "user") continue;
    const lesson = markedLesson(message.markdown).lesson;
    if (lesson !== null) found = lesson;
  }
  return found;
}

export function aheadLessonIds(messages: readonly ChatMessage[]): string[] {
  const ids: string[] = [];
  for (const message of messages) {
    if (message.role !== "user") continue;
    const marked = markedLesson(message.markdown);
    if (marked.action !== "ahead" || marked.lesson === null || ids.includes(marked.lesson)) continue;
    ids.push(marked.lesson);
  }
  return ids;
}

export function currentSessionLessonId(
  messages: readonly ChatMessage[],
  preface: string | null | undefined,
  title: string | null | undefined,
  courseTitle: string | null | undefined = null,
): string | null {
  return lessonIdFromMessages(messages) ?? lessonIdFromPreface(preface) ?? lessonIdFromTitle(title, courseTitle);
}

export function sessionLessonId(
  messages: readonly ChatMessage[],
  title: string | null | undefined = null,
  courseTitle: string | null | undefined = null,
  preface: string | null | undefined = null,
): string | null {
  return currentSessionLessonId(messages, preface, title, courseTitle);
}
