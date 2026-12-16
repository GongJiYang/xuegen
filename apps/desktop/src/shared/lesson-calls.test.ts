import { describe, expect, it } from "vitest";
import {
  isLessonCallRequest,
  lessonReviewFrom,
  type LessonCallRequest,
  type LessonReview,
} from "./lesson-calls.js";

describe("isLessonCallRequest", () => {
  it("accepts a valid review request", () => {
    const valid: LessonCallRequest[] = [
      { type: "lesson-call", requestId: "r1", kind: "review", toolCallId: "call_1" },
      { type: "lesson-call", requestId: "r2", kind: "review", toolCallId: "call_2", sessionId: "s1" },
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
    ];
    for (const value of invalid) expect(isLessonCallRequest(value)).toBe(false);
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
