/**
 * A lesson's verbatim transcript (#414 1/4): what you said and what 学根
 * taught, with tool steps and internal markers stripped. Pure — it does not
 * call a model, so the text is exactly the lesson's own words.
 *
 * `ChatMessage.markdown` already leaves out tool calls and thinking; the only
 * extra noise is the `⟦xuegen:…⟧` action marker. An assistant message that only
 * ran tools restores as empty, so it is skipped rather than written as a blank
 * section.
 */

import type { LessonCardView } from "../shared/lesson-card.js";
import type { ChatMessage } from "../shared/protocol.js";

/** The in-band action marker (e.g. a close trigger); not part of the lesson. */
const ACTION_MARKER = /⟦xuegen:[^⟧]*⟧/g;
/** The opening prompt's internal note (course file / vault paths); user-invisible. */
const OPENING_NOTE = /（课程文件：[^）]*）/g;

export interface LectureRawInput {
  messages: readonly ChatMessage[];
  slug: string;
  /** Local `YYYY-MM-DD`. */
  date: string;
  sessionId: string;
}

export interface CanvasLectureRawInput {
  slug: string;
  date: string;
  id: string;
  body: string;
}

interface Section {
  role: "user" | "assistant";
  text: string;
}

export function cardMarkdown(card: LessonCardView, pagesText?: string): string {
  const meta: string[] = [];
  if (card.section !== undefined) meta.push(card.section);
  if (card.pages !== undefined) meta.push(pagesText ?? `原书 pp.${card.pages.from}–${card.pages.to}`);
  const suffix = meta.length > 0 ? `（${meta.join(" · ")}）` : "";
  const lines = [`### 第 ${card.n} 张 · ${card.title}${suffix}`, "", card.paragraphs.join("\n\n")];
  if (card.check !== undefined) lines.push("", `小题：${card.check}`);
  if (card.review !== undefined) {
    if (card.review.verdict === "doubt") {
      lines.push("", "审核存疑：");
      for (const issue of card.review.issues) {
        lines.push(`- 「${issue.claim}」原书：${issue.book}；建议：${issue.fix}`);
      }
    } else if (card.review.verdict === "ok") {
      lines.push("", `审核：已对照原书（${card.review.model}）`);
    } else {
      lines.push("", `审核：没对照（${card.review.reason ?? ""}）`);
    }
  }
  if (card.notes !== undefined && card.notes.length > 0) {
    lines.push("", "页边提问：");
    for (const note of card.notes) {
      lines.push(`- 第 ${note.paragraph + 1} 段 · 问：${note.question}`);
      lines.push(`  答：${note.answer.replace(/\r?\n|\r/g, " ")}`);
    }
  }
  return lines.join("\n");
}

export function cardPromptMarkdown(card: LessonCardView): string {
  return cardMarkdown({ ...card, review: undefined, notes: undefined });
}

/** Collapse consecutive same-role messages into one section. */
function toSections(messages: readonly ChatMessage[]): Section[] {
  const sections: Section[] = [];
  for (const message of messages) {
    let text = message.markdown.replace(ACTION_MARKER, "");
    if (message.role === "user") text = text.replace(OPENING_NOTE, "");
    if (message.role === "assistant") {
      const cards = message.toolCalls
        .map((call) => call.card)
        .filter((card): card is LessonCardView => card !== undefined)
        .map((card) => cardMarkdown(card));
      if (cards.length > 0) text = [text.trim(), ...cards].filter((part) => part !== "").join("\n\n");
    }
    text = text.trim();
    if (text === "") continue;
    const last = sections[sections.length - 1];
    if (last !== undefined && last.role === message.role) {
      last.text = `${last.text}\n\n${text}`;
      continue;
    }
    sections.push({ role: message.role, text });
  }
  return sections;
}

function lectureHeader(slug: string, date: string, sessionId: string): string {
  return [
    "---",
    "kind: lecture-raw",
    `course: ${slug}`,
    `date: ${date}`,
    `session: ${sessionId}`,
    "---",
    "",
    `# ${slug} · ${date} 上课原文`,
    "",
  ].join("\n");
}

export function lectureRawMarkdown(input: LectureRawInput): string {
  const header = lectureHeader(input.slug, input.date, input.sessionId);
  const body = toSections(input.messages)
    .map((section) => `## ${section.role === "user" ? "你" : "学根"}\n\n${section.text}`)
    .join("\n\n");
  return body === "" ? header : `${header}\n${body}\n`;
}

export function canvasLectureRawMarkdown(input: CanvasLectureRawInput): string {
  const header = lectureHeader(input.slug, input.date, input.id);
  const body = input.body.trim();
  return body === "" ? header : `${header}\n${body}\n`;
}
