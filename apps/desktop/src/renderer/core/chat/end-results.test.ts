import { beforeEach, describe, expect, it } from "vitest";
import type { ChatMessage } from "@shared/protocol.js";
import type { CourseEndResult } from "@shared/course-end.js";
import { withActionMarker } from "./action-marker.js";
import { endPromptFields, endStrings } from "./end-strings.js";
import { endCardOf, endResultFor, forgetEnds, rememberEnd } from "./end-results.js";

const RESULT: CourseEndResult = {
  slug: "ctm",
  lesson: { id: "D5", content: "第 5 天" },
  heading: "2026-12-14-01（下课：D5 · 小结待写）",
  next: { id: "D6", date: "2026-12-16" },
};

const BODY = endStrings.prompt("D5", RESULT.heading);

function user(text: string): ChatMessage {
  return { id: "u1", role: "user", markdown: text, streaming: false, toolCalls: [] };
}

function answer(streaming = false): ChatMessage {
  return { id: "a1", role: "assistant", markdown: "补完了", streaming, toolCalls: [] };
}

beforeEach(forgetEnds);

describe("endPromptFields", () => {
  it("splits the lesson and the record heading back out of the prompt", () => {
    expect(endPromptFields(BODY)).toEqual({ lesson: "D5", heading: RESULT.heading });
  });

  it("returns null for anything that is not a 下课 prompt", () => {
    expect(endPromptFields("今天学到这里")).toBeNull();
  });
});

describe("end-results", () => {
  it("keeps the result under its record heading", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    expect(endResultFor(RESULT.heading)).toEqual({ result: RESULT, time: "09:05" });
    expect(endResultFor("别的标题")).toBeNull();
    expect(endResultFor(null)).toBeNull();
  });

  it("ignores an empty heading", () => {
    rememberEnd("", RESULT, "09:05");
    expect(endResultFor("")).toBeNull();
  });
});

describe("endCardOf", () => {
  it("shows 回答中 while 学根 has not answered yet", () => {
    const card = user(withActionMarker(BODY, "close-finish", { slug: "ctm", title: "离散" }));
    const view = endCardOf(BODY, [card], 0);
    expect(view).toEqual({
      lesson: "D5",
      time: null,
      next: null,
      answering: true,
      done: false,
    });
  });

  it("fills in the time and the next lesson once the end result is known", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const card = user(withActionMarker(BODY, "close-finish", { slug: "ctm", title: "离散" }));
    const view = endCardOf(BODY, [card, answer()], 0);
    expect(view).toEqual({
      lesson: "D5",
      time: "09:05",
      next: { id: "D6", date: "2026-12-16" },
      answering: false,
      done: true,
    });
  });

  it("stays 回答中 while the answer is still streaming", () => {
    const card = user(withActionMarker(BODY, "close-finish", { slug: "ctm", title: "离散" }));
    const view = endCardOf(BODY, [card, answer(true)], 0);
    expect(view.answering).toBe(true);
    expect(view.done).toBe(false);
  });
});
