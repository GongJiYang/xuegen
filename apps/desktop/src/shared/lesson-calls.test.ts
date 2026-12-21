import { describe, expect, it } from "vitest";
import {
  CANVAS_CALL_ID,
  canvasStateFromEntries,
  isLessonCallReply,
  isLessonCallRequest,
  lessonAskFrom,
  lessonNoteFrom,
  lessonNotesFromEntries,
  lessonReviewFrom,
  type LessonCallRequest,
  type LessonNote,
  type LessonReview,
} from "./lesson-calls.js";
import { emptyCanvasState, type CanvasState } from "./lesson-canvas.js";

describe("isLessonCallRequest", () => {
  it("accepts a valid review request", () => {
    const valid: LessonCallRequest[] = [
      { type: "lesson-call", requestId: "r1", kind: "review", toolCallId: "call_1" },
      { type: "lesson-call", requestId: "r2", kind: "review", toolCallId: "call_2", sessionId: "s1" },
      {
        type: "lesson-call",
        requestId: "r3",
        kind: "ask",
        toolCallId: "call_1",
        paragraph: 0,
        question: "为什么？",
      },
      {
        type: "lesson-call",
        requestId: "r4",
        kind: "ask",
        toolCallId: "call_2",
        sessionId: "s1",
        paragraph: 3,
        question: "问".repeat(400),
      },
    ];
    for (const request of valid) expect(isLessonCallRequest(request)).toBe(true);
  });

  it("rejects malformed requests", () => {
    const invalid: unknown[] = [
      null,
      "lesson-call",
      [],
      {},
      { type: "lesson-call", requestId: "", kind: "review", toolCallId: "call_1" },
      { type: "lesson-call", requestId: "r1", kind: "review", toolCallId: "" },
      { type: "lesson-call", requestId: "r1", kind: "ask", toolCallId: "call_1" },
      { type: "lesson-call", requestId: "r1", kind: "review" },
      { type: "lesson-call", requestId: "r1", kind: "review", toolCallId: "call_1", sessionId: 7 },
      { type: "lesson-call", requestId: "r1", kind: "ask", toolCallId: "call_1", paragraph: 0 },
      { type: "lesson-call", requestId: "r1", kind: "ask", toolCallId: "call_1", paragraph: 0, question: "  " },
      { type: "lesson-call", requestId: "r1", kind: "ask", toolCallId: "call_1", paragraph: 0, question: 7 },
      { type: "lesson-call", requestId: "r1", kind: "ask", toolCallId: "call_1", paragraph: -1, question: "问" },
      { type: "lesson-call", requestId: "r1", kind: "ask", toolCallId: "call_1", paragraph: 1.5, question: "问" },
      { type: "lesson-call", requestId: "r1", kind: "ask", toolCallId: "call_1", paragraph: "0", question: "问" },
    ];
    for (const value of invalid) expect(isLessonCallRequest(value)).toBe(false);
  });
});

describe("lessonNoteFrom", () => {
  const note: LessonNote = {
    paragraph: 1,
    question: "为什么？",
    answer: "因为这样。",
    at: "2026-12-16T10:00:00.000Z",
  };

  it("accepts a well-formed note", () => {
    expect(lessonNoteFrom(note)).toEqual(note);
  });

  it("clips an oversized question and answer", () => {
    const parsed = lessonNoteFrom({
      ...note,
      question: "问".repeat(301),
      answer: "答".repeat(1201),
    });
    expect([...(parsed?.question ?? "")]).toHaveLength(301);
    expect([...(parsed?.answer ?? "")]).toHaveLength(1201);
    expect(parsed?.question.endsWith("…")).toBe(true);
    expect(parsed?.answer.endsWith("…")).toBe(true);
  });

  it("returns null for malformed notes", () => {
    const invalid: unknown[] = [
      null,
      {},
      { ...note, paragraph: -1 },
      { ...note, paragraph: 1.5 },
      { ...note, paragraph: "1" },
      { ...note, question: "" },
      { ...note, answer: "   " },
      { ...note, at: "not-a-time" },
      { ...note, at: 7 },
    ];
    for (const value of invalid) expect(lessonNoteFrom(value)).toBeNull();
  });
});

describe("lessonAskFrom / lessonNotesFromEntries", () => {
  const note: LessonNote = {
    paragraph: 0,
    question: "为什么？",
    answer: "因为这样。",
    at: "2026-12-16T10:00:00.000Z",
  };
  const entry = (toolCallId: string, value: unknown) => ({
    type: "custom",
    customType: "xuegen.lesson-ask",
    data: { toolCallId, note: value },
  });

  it("reads a persisted ask entry", () => {
    expect(lessonAskFrom(entry("call_1", note))).toEqual({ toolCallId: "call_1", note });
  });

  it("skips malformed or unrelated entries when collecting a card's notes", () => {
    const entries = [
      entry("call_1", { ...note, answer: "第一答" }),
      entry("call_1", { ...note, answer: "" }),
      entry("call_2", { ...note, answer: "别的卡" }),
      { type: "custom", customType: "other", data: { toolCallId: "call_1", note } },
      { type: "custom", customType: "xuegen.lesson-ask", data: { note } },
      null,
      entry("call_1", { ...note, answer: "第二答" }),
    ];
    expect(lessonNotesFromEntries(entries, "call_1").map((item) => item.answer)).toEqual([
      "第一答",
      "第二答",
    ]);
  });
});

describe("lessonReviewFrom", () => {
  it("accepts a well-formed review", () => {
    const review: LessonReview = {
      verdict: "doubt",
      issues: [{ claim: "卡里那句", book: "原书那句", fix: "建议改法" }],
      model: "review-model",
      same: false,
    };
    expect(lessonReviewFrom(review)).toEqual(review);
    expect(
      lessonReviewFrom({ verdict: "unchecked", issues: [], reason: "卡片没页码", model: "m", same: true }),
    ).toEqual({ verdict: "unchecked", issues: [], reason: "卡片没页码", model: "m", same: true });
  });

  it("clips each issue field to 200 chars and keeps at most 6 issues", () => {
    const issues = Array.from({ length: 8 }, (_, index) => ({
      claim: `c${index}`.repeat(150),
      book: `b${index}`.repeat(150),
      fix: `f${index}`.repeat(150),
    }));
    const parsed = lessonReviewFrom({ verdict: "doubt", issues, model: "m", same: false });
    expect(parsed?.issues).toHaveLength(6);
    expect(parsed?.issues[0]?.claim).toBe(`${"c0".repeat(100)}…`);
    expect([...(parsed?.issues[0]?.claim ?? "")]).toHaveLength(201);
    expect(parsed?.issues[0]?.book.endsWith("…")).toBe(true);
    expect(parsed?.issues[0]?.fix.endsWith("…")).toBe(true);
  });

  it("turns doubt with no issues into ok", () => {
    expect(lessonReviewFrom({ verdict: "doubt", issues: [], model: "m", same: false })).toEqual({
      verdict: "ok",
      issues: [],
      model: "m",
      same: false,
    });
  });

  it("returns null for malformed reviews", () => {
    const invalid: unknown[] = [
      null,
      {},
      { verdict: "bad", issues: [], model: "m", same: false },
      { verdict: "ok", issues: "none", model: "m", same: false },
      { verdict: "ok", issues: [{ claim: "c", book: "b" }], model: "m", same: false },
      { verdict: "ok", issues: [], model: 1, same: false },
      { verdict: "ok", issues: [], model: "m", same: "no" },
      { verdict: "ok", issues: [], model: "m", same: false, reason: 7 },
    ];
    for (const value of invalid) expect(lessonReviewFrom(value)).toBeNull();
  });
});

describe("canvas lesson calls", () => {
  const state: CanvasState = {
    version: 1,
    positions: { "note:1": { x: 10, y: 20 } },
    colors: { "note:1": "2" },
    notes: [{ id: "note:1", parent: null, paragraph: 0, quote: null, text: "甲", shape: "box" }],
    links: [],
  };

  it("accepts canvas-load and canvas-save with a bounded state", () => {
    const valid: LessonCallRequest[] = [
      { type: "lesson-call", requestId: "r5", kind: "canvas-load", toolCallId: CANVAS_CALL_ID },
      {
        type: "lesson-call",
        requestId: "r6",
        kind: "canvas-save",
        toolCallId: CANVAS_CALL_ID,
        state,
      },
    ];
    for (const request of valid) expect(isLessonCallRequest(request)).toBe(true);
  });

  it("rejects bad canvas-save states", () => {
    const base = {
      type: "lesson-call",
      requestId: "r1",
      kind: "canvas-save",
      toolCallId: CANVAS_CALL_ID,
    };
    const invalid: unknown[] = [
      base,
      { ...base, state: null },
      { ...base, state: [] },
      { ...base, state: "state" },
      { ...base, state: { pad: "x".repeat(1_000_001) } },
    ];
    for (const value of invalid) expect(isLessonCallRequest(value)).toBe(false);
  });

  it("guards canvas replies by state object", () => {
    const reply = {
      type: "lesson-call-reply",
      requestId: "r1",
      toolCallId: CANVAS_CALL_ID,
      ok: true,
      kind: "canvas",
      state,
    };
    expect(isLessonCallReply(reply)).toBe(true);
    for (const badState of [null, [], "state"]) {
      expect(isLessonCallReply({ ...reply, state: badState })).toBe(false);
    }
  });

  it("reads the last canvas entry, ignoring malformed and unrelated ones", () => {
    const entries = [
      { type: "custom", customType: "xuegen.lesson-canvas", data: { state: emptyCanvasState() } },
      { type: "custom", customType: "xuegen.lesson-ask", data: { state } },
      { type: "custom", customType: "xuegen.lesson-canvas", data: { state } },
    ];
    expect(canvasStateFromEntries(entries)).toEqual(state);
  });

  it("returns an empty canvas when there is no canvas entry or the data is bad", () => {
    expect(canvasStateFromEntries([])).toEqual(emptyCanvasState());
    expect(
      canvasStateFromEntries([
        { type: "custom", customType: "xuegen.lesson-canvas", data: null },
      ]),
    ).toEqual(emptyCanvasState());
    expect(
      canvasStateFromEntries([
        { type: "custom", customType: "xuegen.lesson-canvas", data: { state: { version: 2 } } },
      ]),
    ).toEqual(emptyCanvasState());
  });
});
