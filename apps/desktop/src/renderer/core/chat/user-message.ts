import { splitActionMarker, splitPreface, type ActionKind } from "./action-marker.js";
import { splitStyleTag } from "./style-prefix.js";
import { stripLeadingNote } from "./strip-note.js";

export interface UserMessage {
  styleTag: string | null;
  preface: string | null;
  action: ActionKind | null;
  slug: string | null;
  courseTitle: string | null;
  body: string;
}

export function readUserMessage(markdown: string): UserMessage {
  const { styleTag, body: styled } = splitStyleTag(markdown);
  const afterNote = stripLeadingNote(styled);
  const { preface, rest } = splitPreface(afterNote);
  const marked = splitActionMarker(preface !== null ? rest : afterNote);
  return {
    styleTag,
    preface,
    action: marked.action,
    slug: marked.slug,
    courseTitle: marked.courseTitle,
    body: marked.body,
  };
}

export function learnerWords(markdown: string): string {
  const { action, body } = readUserMessage(markdown);
  if (action !== null) return "";
  return body
    .replace(/^\/skill:\S+\s*/, "")
    .trim();
}
