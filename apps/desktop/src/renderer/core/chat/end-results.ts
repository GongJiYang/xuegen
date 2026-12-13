import type { ChatMessage } from "@shared/protocol.js";
import type { CourseEndResult } from "@shared/course-end.js";
import { endPromptFields } from "./end-strings.js";

export interface EndResultEntry {
  result: CourseEndResult;
  time: string;
}

export interface EndCardView {
  lesson: string;
  time: string | null;
  next: { id: string; date: string } | null;
  answering: boolean;
  done: boolean;
}

const results = new Map<string, EndResultEntry>();

export function rememberEnd(heading: string, result: CourseEndResult, time: string): void {
  if (heading === "") return;
  results.set(heading, { result, time });
}

export function endResultFor(heading: string | null): EndResultEntry | null {
  if (heading === null) return null;
  return results.get(heading) ?? null;
}

export function forgetEnds(): void {
  results.clear();
}

export function clockTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function endCardOf(body: string, messages: readonly ChatMessage[], index: number): EndCardView {
  const fields = endPromptFields(body);
  const entry = endResultFor(fields?.heading ?? null);
  const after = messages.slice(index + 1);
  const answer = after.find((message) => message.role === "assistant");
  const answering = answer === undefined || answer.streaming === true;
  return {
    lesson: entry?.result.lesson.id ?? fields?.lesson ?? "",
    time: entry?.time ?? null,
    next: entry?.result.next ?? null,
    answering,
    done: !answering,
  };
}
