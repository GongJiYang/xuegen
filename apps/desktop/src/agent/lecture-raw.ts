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

interface Section {
  role: "user" | "assistant";
  text: string;
}

/** Collapse consecutive same-role messages into one section. */
function toSections(messages: readonly ChatMessage[]): Section[] {
  const sections: Section[] = [];
  for (const message of messages) {
    let text = message.markdown.replace(ACTION_MARKER, "");
    if (message.role === "user") text = text.replace(OPENING_NOTE, "");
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

/** The lesson transcript as Markdown, with a small frontmatter block. */
export function lectureRawMarkdown(input: LectureRawInput): string {
  const header = [
    "---",
    "kind: lecture-raw",
    `course: ${input.slug}`,
    `date: ${input.date}`,
    `session: ${input.sessionId}`,
    "---",
    "",
    `# ${input.slug} · ${input.date} 上课原文`,
    "",
  ].join("\n");
  const body = toSections(input.messages)
    .map((section) => `## ${section.role === "user" ? "你" : "学根"}\n\n${section.text}`)
    .join("\n\n");
  return body === "" ? header : `${header}\n${body}\n`;
}
