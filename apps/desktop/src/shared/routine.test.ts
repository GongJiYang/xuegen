// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ROUTINE_KINDS, isRoutineRequest } from "./routine.js";

describe("isRoutineRequest", () => {
  const base = { kind: "routine.edit", op: "check", name: "背单词", date: "2026-12-05" };

  it("accepts routine.list with a real date", () => {
    expect(isRoutineRequest({ kind: "routine.list", date: "2026-12-05" })).toBe(true);
  });

  it("rejects a missing or impossible date", () => {
    expect(isRoutineRequest({ kind: "routine.list" })).toBe(false);
    expect(isRoutineRequest({ kind: "routine.list", date: "2026-02-30" })).toBe(false);
    expect(isRoutineRequest({ kind: "routine.list", date: "2026-12-5" })).toBe(false);
  });

  it("exposes both kinds", () => {
    expect(ROUTINE_KINDS).toEqual(["routine.list", "routine.edit"]);
  });

  it("accepts each op with its required fields", () => {
    expect(isRoutineRequest(base)).toBe(true);
    expect(isRoutineRequest({ ...base, op: "uncheck" })).toBe(true);
    expect(isRoutineRequest({ ...base, op: "remove" })).toBe(true);
    expect(isRoutineRequest({ ...base, op: "add", days: [1, 3, 5] })).toBe(true);
    expect(isRoutineRequest({ ...base, op: "add" })).toBe(true);
    expect(isRoutineRequest({ ...base, op: "rename", to: "锻炼" })).toBe(true);
    expect(isRoutineRequest({ ...base, op: "days", days: [1, 3, 5] })).toBe(true);
    expect(isRoutineRequest({ ...base, op: "move", index: 0 })).toBe(true);
  });

  it("rejects unknown op or missing name", () => {
    expect(isRoutineRequest({ ...base, op: "delete" })).toBe(false);
    expect(isRoutineRequest({ ...base, name: "" })).toBe(false);
    expect(isRoutineRequest({ ...base, name: "   " })).toBe(false);
    expect(isRoutineRequest({ ...base, name: 3 })).toBe(false);
  });

  it("rename needs a non-empty to", () => {
    expect(isRoutineRequest({ ...base, op: "rename" })).toBe(false);
    expect(isRoutineRequest({ ...base, op: "rename", to: "" })).toBe(false);
  });

  it("days needs a non-empty list of 1–7 integers", () => {
    expect(isRoutineRequest({ ...base, op: "days" })).toBe(false);
    expect(isRoutineRequest({ ...base, op: "days", days: [] })).toBe(false);
    expect(isRoutineRequest({ ...base, op: "days", days: [0] })).toBe(false);
    expect(isRoutineRequest({ ...base, op: "days", days: [8] })).toBe(false);
    expect(isRoutineRequest({ ...base, op: "days", days: [1.5] })).toBe(false);
    expect(isRoutineRequest({ ...base, op: "days", days: ["1"] })).toBe(false);
    expect(isRoutineRequest({ ...base, op: "add", days: [] })).toBe(false);
  });

  it("move needs a non-negative integer index", () => {
    expect(isRoutineRequest({ ...base, op: "move" })).toBe(false);
    expect(isRoutineRequest({ ...base, op: "move", index: -1 })).toBe(false);
    expect(isRoutineRequest({ ...base, op: "move", index: 1.5 })).toBe(false);
  });
});
