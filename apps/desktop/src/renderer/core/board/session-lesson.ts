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

type CourseNameInput = string | readonly string[] | null | undefined;

function courseNameList(courseTitle: CourseNameInput): string[] {
  if (courseTitle === null || courseTitle === undefined) return [];
  if (typeof courseTitle === "string") {
    const name = courseTitle.trim();
    return name === "" ? [] : [name];
  }
  const names = courseTitle.map((name) => name.trim()).filter((name) => name !== "");
  return [...new Set(names)].sort((a, b) => b.length - a.length);
}

function stripCoursePrefix(text: string, courseTitle: CourseNameInput): string {
  for (const name of courseNameList(courseTitle)) {
    if (!text.startsWith(name)) continue;
    if (text === name) return "";
    const rest = text.slice(name.length);
    if (!/^\s/.test(rest)) continue;
    const candidate = rest.trimStart();
    const first = candidate.split(/\s+/, 1)[0];
    if (first !== undefined && ID_TOKEN.test(first) && !DATE_LIKE.test(first)) return candidate;
  }
  return text;
}

export function lessonIdFromTitle(
  title: string | null | undefined,
  courseTitle: CourseNameInput = null,
): string | null {
  let text = (title ?? "").trim();
  if (text === "") return null;
  text = stripCoursePrefix(text, courseTitle).trim();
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
  courseTitle: CourseNameInput = null,
): { id: string; content: string } | null {
  let text = (title ?? "").trim();
  if (text === "") return null;
  text = stripCoursePrefix(text, courseTitle).trim();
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
