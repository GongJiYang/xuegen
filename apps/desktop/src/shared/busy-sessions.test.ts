import { describe, expect, it } from "vitest";
import { isBusySessionsEvent } from "./busy-sessions.js";

describe("isBusySessionsEvent", () => {
  it("accepts a list of session files", () => {
    expect(isBusySessionsEvent({ type: "busy-sessions", sessionFiles: [] })).toBe(true);
    expect(isBusySessionsEvent({ type: "busy-sessions", sessionFiles: ["/sessions/a.jsonl"] })).toBe(
      true,
    );
  });

  it("rejects a malformed or foreign message", () => {
    expect(isBusySessionsEvent(null)).toBe(false);
    expect(isBusySessionsEvent("busy-sessions")).toBe(false);
    expect(isBusySessionsEvent({})).toBe(false);
    expect(isBusySessionsEvent({ type: "state", sessionFiles: [] })).toBe(false);
    expect(isBusySessionsEvent({ type: "busy-sessions" })).toBe(false);
    expect(isBusySessionsEvent({ type: "busy-sessions", sessionFiles: "a.jsonl" })).toBe(false);
    expect(isBusySessionsEvent({ type: "busy-sessions", sessionFiles: [1] })).toBe(false);
  });
});
