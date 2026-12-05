import { describe, expect, it } from "vitest";
import { isExerciseRequest } from "./exercise.js";

describe("isExerciseRequest", () => {
  it("accepts valid grade, hint and followup requests", () => {
    const valid = [
      { type: "exercise", requestId: "r1", kind: "grade", question: "q", answer: "a" },
      { type: "exercise", requestId: "r2", kind: "hint", question: "q" },
      { type: "exercise", requestId: "r3", kind: "followup", question: "q", followup: "why" },
    ];
    for (const request of valid) expect(isExerciseRequest(request)).toBe(true);
  });

  it("rejects a grade without an answer", () => {
    expect(isExerciseRequest({ type: "exercise", requestId: "r1", kind: "grade", question: "q" })).toBe(false);
  });

  it("rejects a followup without followup text", () => {
    expect(isExerciseRequest({ type: "exercise", requestId: "r1", kind: "followup", question: "q" })).toBe(false);
  });

  it("rejects an unknown kind", () => {
    expect(isExerciseRequest({ type: "exercise", requestId: "r1", kind: "other", question: "q" })).toBe(false);
  });

  it("rejects an empty requestId", () => {
    expect(isExerciseRequest({ type: "exercise", requestId: "", kind: "hint", question: "q" })).toBe(false);
  });
});
