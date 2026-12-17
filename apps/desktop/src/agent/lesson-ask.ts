import { clip } from "../shared/clip.js";
import {
  LESSON_ANSWER_MAX,
  LESSON_QUESTION_MAX,
  type LessonAskRequest,
  type LessonCallReply,
  type LessonNote,
} from "../shared/lesson-calls.js";
import type { LessonCardView } from "../shared/lesson-card.js";
import { compareText } from "../shared/text-order.js";
import { courseBook, type BookTextResult } from "./book-text.js";
import { cardPromptMarkdown } from "./lecture-raw.js";

const SYSTEM_PROMPT =
  "你在学习卡的页边回答读者对某一段的提问。只回答这个问题，用中文，三到六句，必要时用 $…$ 写公式。依据是这张卡和给你的原书文字；原书没有写到的要说明是你的补充。不要重写或复述整段正文，不要出题，不要说「好问题」之类的话。";

export interface LessonAskDeps {
  findCard(toolCallId: string): LessonCardView | null;
  courseText(): string | null;
  bookText(book: string, from: number, to: number): Promise<BookTextResult>;
  complete(systemPrompt: string, user: string): Promise<string>;
  save(note: LessonNote): void | Promise<void>;
  now(): string;
}

function priorNotes(card: LessonCardView, paragraph: number): LessonNote[] {
  const notes = (card.notes ?? [])
    .filter((note) => note.paragraph === paragraph)
    .sort((a, b) => compareText(a.at, b.at));
  return notes.slice(-4);
}

async function bookPart(
  card: LessonCardView,
  deps: LessonAskDeps,
): Promise<{ ok: true; label: string; text: string } | { ok: false }> {
  if (card.pages === undefined) return { ok: false };
  const course = deps.courseText();
  const book = course === null ? null : courseBook(course);
  if (book === null) return { ok: false };
  const source = await deps.bookText(book, card.pages.from, card.pages.to);
  if (!source.ok) return { ok: false };
  return { ok: true, label: source.label, text: source.text };
}

export async function runLessonAsk(
  request: LessonAskRequest,
  deps: LessonAskDeps,
): Promise<LessonCallReply> {
  const failReply = (error: string): LessonCallReply => ({
    type: "lesson-call-reply",
    requestId: request.requestId,
    toolCallId: request.toolCallId,
    ok: false,
    error,
  });
  try {
    const card = deps.findCard(request.toolCallId);
    if (card === null) return failReply("找不到这张卡");
    const paragraph = request.paragraph;
    const paragraphText =
      Number.isInteger(paragraph) && paragraph >= 0 ? card.paragraphs[paragraph] : undefined;
    if (paragraphText === undefined) return failReply("这张卡没有这一段");
    const question = clip(request.question.trim(), LESSON_QUESTION_MAX);
    if (question === "") return failReply("没有提问");
    const source = await bookPart(card, deps);
    const prior = priorNotes(card, paragraph);
    const parts = [
      cardPromptMarkdown(card),
      `读者问的是第 ${paragraph + 1} 段：${paragraphText}`,
      ...(prior.length > 0
        ? ["以前的问答：", ...prior.map((note) => `问：${note.question}\n答：${note.answer}`)]
        : []),
      `这次的问题：${question}`,
      source.ok ? `原书（${source.label}）：\n${source.text}` : "这次没有原书文字",
    ];
    const raw = await deps.complete(SYSTEM_PROMPT, parts.join("\n\n"));
    const answer = clip(raw.trim(), LESSON_ANSWER_MAX);
    if (answer === "") return failReply("没有得到回答");
    const note: LessonNote = { paragraph, question, answer, at: deps.now() };
    await deps.save(note);
    return {
      type: "lesson-call-reply",
      requestId: request.requestId,
      toolCallId: request.toolCallId,
      ok: true,
      kind: "ask",
      note,
    };
  } catch (error) {
    return failReply(error instanceof Error ? error.message : String(error));
  }
}
