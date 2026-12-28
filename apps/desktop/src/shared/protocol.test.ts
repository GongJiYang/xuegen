import { describe, expect, it } from "vitest";
import type { ChatMessage } from "./protocol.js";
import {
  assertNever,
  isBodyFont,
  isRetryState,
  withValidRetry,
  isDesktopSettings,
  isHostToAgentMessage,
  isSessionRole,
  sessionRoleOrFree,
  normalizeCourseLessonSessions,
  normalizeCourseStartedOn,
  normalizeDesktopSettings,
  normalizeDisabledSkills,
  normalizeSkinOptions,
  BODY_FONTS,
  BODY_SCALE_MAX,
  BODY_SCALE_MIN,
  DEFAULT_DESKTOP_SETTINGS,
} from "./protocol.js";

describe("isHostToAgentMessage", () => {
  it("accepts every valid request shape", () => {
    const valid = [
      { type: "init" },
      { type: "abort" },
      { type: "retract" },
      { type: "new-session" },
      { type: "continue-session" },
      { type: "list-models" },
      { type: "list-commands", disabledSkills: [] },
      { type: "list-commands", disabledSkills: ["reading"] },
      { type: "prompt", text: "hi" },
      { type: "prompt", text: "hi", cardN: 1 },
      { type: "prompt", text: "hi", retryAskId: "user-1" },
      { type: "prompt", text: "hi", cardN: 1, sessionId: "session-1", retryAskId: "user-1" },
      { type: "set-model", provider: "anthropic", id: "claude" },
      { type: "new-session", role: { kind: "control" } },
      { type: "new-session", role: { kind: "course", slug: "discrete-math-epp" } },
      { type: "open-session", requestId: "r1", sessionFile: null, role: { kind: "free" } },
      { type: "open-session", requestId: "r1", sessionFile: "/home/sessions/a.jsonl" },
      { type: "exercise", requestId: "r1", kind: "hint", question: "q" },
      { type: "route-read", requestId: "r1", slug: "my-plan", text: "计划正文" },
      { type: "route-read", requestId: "r1", slug: "c1", path: "/tmp/plan.md" },
      { type: "route-read", requestId: "r1", slug: "c1", path: "C:\\plans\\plan.md" },
      { type: "lesson-call", requestId: "r1", kind: "review", toolCallId: "call_1" },
    ];
    for (const message of valid) {
      expect(isHostToAgentMessage(message)).toBe(true);
    }
  });

  it("rejects malformed and unknown messages", () => {
    const invalid: unknown[] = [
      null,
      undefined,
      42,
      "prompt",
      {},
      { type: "unknown" },
      { type: "prompt" },
      { type: "prompt", text: 7 },
      { type: "prompt", text: "hi", cardN: 0 },
      { type: "prompt", text: "hi", cardN: -1 },
      { type: "prompt", text: "hi", cardN: 1.5 },
      { type: "prompt", text: "hi", cardN: "1" },
      { type: "prompt", text: "hi", cardN: null },
      { type: "prompt", text: "hi", retryAskId: "" },
      { type: "prompt", text: "hi", retryAskId: "   " },
      { type: "prompt", text: "hi", retryAskId: 7 },
      { type: "prompt", text: "hi", retryAskId: null },
      { type: "prompt", text: "hi", retryAskId: { id: "user-1" } },
      { type: "set-model", provider: "anthropic" },
      { type: "set-model", provider: 1, id: "x" },
      { type: "list-commands" },
      { type: "list-commands", disabledSkills: "reading" },
      { type: "list-commands", disabledSkills: [1] },
      { type: "ready", state: {} },
      // A role the guard cannot turn into a permission set is refused outright.
      { type: "new-session", role: { kind: "admin" } },
      { type: "new-session", role: { kind: "course" } },
      { type: "new-session", role: { kind: "course", slug: "Discrete Math" } },
      { type: "new-session", role: "free" },
      { type: "open-session", requestId: "r1", sessionFile: null, role: { kind: "course", slug: "../x" } },
      { type: "open-session", requestId: "r1" },
      { type: "route-read", requestId: "r1", slug: "my-plan" },
      { type: "route-read", requestId: "r1", slug: "my-plan", path: "/tmp/plan.md", text: "计划" },
      { type: "route-read", requestId: "r1", slug: "My Plan", text: "计划" },
      { type: "route-read", requestId: "r1", slug: "-plan", text: "计划" },
      { type: "route-read", requestId: "r1", slug: "my-plan", path: "plan.md" },
      { type: "route-read", requestId: "r1", slug: "my-plan", path: "/tmp/pl\nan.md" },
      { type: "route-read", requestId: "r1", slug: "my-plan", text: "" },
      { type: "route-read", requestId: "r1", slug: "my-plan", text: "a".repeat(200001) },
      { type: "route-read", requestId: "", slug: "my-plan", text: "计划" },
      { type: "lesson-call", requestId: "r1", kind: "other", toolCallId: "call_1" },
      { type: "lesson-call", requestId: "r1", kind: "review" },
    ];
    for (const message of invalid) {
      expect(isHostToAgentMessage(message)).toBe(false);
    }
  });
});

describe("isHostToAgentMessage: sessionId", () => {
  it("accepts the four session-scoped requests with and without a session id", () => {
    const valid = [
      { type: "prompt", text: "hi" },
      { type: "prompt", text: "hi", sessionId: "session-1" },
      { type: "abort" },
      { type: "abort", sessionId: "session-1" },
      { type: "compact" },
      { type: "compact", sessionId: "session-1" },
      { type: "retract" },
      { type: "retract", sessionId: "session-1" },
    ];
    for (const message of valid) expect(isHostToAgentMessage(message)).toBe(true);
  });

  it("rejects a session id that is not a string", () => {
    const invalid: unknown[] = [
      { type: "prompt", text: "hi", sessionId: 7 },
      { type: "prompt", text: "hi", sessionId: null },
      { type: "prompt", text: "hi", sessionId: { id: "session-1" } },
      { type: "prompt", text: "hi", sessionId: ["session-1"] },
      { type: "abort", sessionId: 7 },
      { type: "abort", sessionId: null },
      { type: "abort", sessionId: { id: "session-1" } },
      { type: "compact", sessionId: 7 },
      { type: "compact", sessionId: null },
      { type: "compact", sessionId: { id: "session-1" } },
      { type: "retract", sessionId: 7 },
      { type: "retract", sessionId: null },
      { type: "retract", sessionId: { id: "session-1" } },
    ];
    for (const message of invalid) expect(isHostToAgentMessage(message)).toBe(false);
  });

  it("still requires the prompt text once a session id is present", () => {
    expect(isHostToAgentMessage({ type: "prompt", sessionId: "session-1" })).toBe(false);
    expect(isHostToAgentMessage({ type: "prompt", text: 7, sessionId: "session-1" })).toBe(false);
  });
});

describe("isSessionRole / sessionRoleOrFree", () => {
  it("accepts the four role shapes with a slug-shaped course id or subject", () => {
    expect(isSessionRole({ kind: "control" })).toBe(true);
    expect(isSessionRole({ kind: "free" })).toBe(true);
    expect(isSessionRole({ kind: "course", slug: "discrete-math-epp" })).toBe(true);
    expect(isSessionRole({ kind: "domain", subject: "programming-paradigms" })).toBe(true);
    expect(isSessionRole({ kind: "book", slug: "epp" })).toBe(true);
    expect(isSessionRole({ kind: "book", slug: "models-mark-manson" })).toBe(true);
  });

  it("rejects a malformed role: a role the guard cannot enforce must not arrive", () => {
    for (const value of [
      null,
      undefined,
      "control",
      {},
      { kind: "admin" },
      { kind: "course" },
      { kind: "course", slug: "" },
      { kind: "course", slug: "Discrete Math" },
      { kind: "course", slug: "../ctm" },
      { kind: "course", slug: 7 },
      { kind: "domain" },
      { kind: "domain", subject: "Programming Paradigms" },
      { kind: "domain", subject: "a/b" },
      { kind: "book" },
      { kind: "book", slug: "" },
      { kind: "book", slug: "Epp X" },
      { kind: "book", slug: "../epp" },
      { kind: "book", slug: 7 },
    ]) {
      expect(isSessionRole(value)).toBe(false);
    }
  });

  it("falls back to free instead of guessing a permission set", () => {
    expect(sessionRoleOrFree({ kind: "course", slug: "ctm" })).toEqual({ kind: "course", slug: "ctm" });
    expect(sessionRoleOrFree(undefined)).toEqual({ kind: "free" });
    expect(sessionRoleOrFree({ kind: "course" })).toEqual({ kind: "free" });
  });
});

describe("assertNever", () => {
  it("throws when reached, so an unhandled variant is loud", () => {
    expect(() => assertNever("oops" as never)).toThrow(/Unhandled variant/);
  });
});

describe("isDesktopSettings", () => {
  it("accepts a well-formed object and rejects other shapes", () => {
    expect(isDesktopSettings({ skin: "bare", bodyScale: 1 })).toBe(true);
    for (const value of [null, undefined, 1, "bare", {}, { skin: "bare" }, { skin: 1, bodyScale: 1 }]) {
      expect(isDesktopSettings(value)).toBe(false);
    }
  });
});

describe("normalizeDesktopSettings", () => {
  it("returns defaults for anything that is not a settings object", () => {
    expect(normalizeDesktopSettings(null)).toEqual(DEFAULT_DESKTOP_SETTINGS);
    expect(normalizeDesktopSettings({})).toEqual(DEFAULT_DESKTOP_SETTINGS);
  });

  it("falls back to the default skin when the stored one is blank", () => {
    expect(normalizeDesktopSettings({ skin: "  ", bodyScale: 1 }).skin).toBe(
      DEFAULT_DESKTOP_SETTINGS.skin,
    );
  });

  it("defaults a missing or unknown bodyFont to pixel", () => {
    expect(normalizeDesktopSettings({ skin: "bare", bodyScale: 1 }).bodyFont).toBe("pixel");
    expect(normalizeDesktopSettings({ skin: "bare", bodyScale: 1, bodyFont: "comic" }).bodyFont).toBe(
      "pixel",
    );
    expect(normalizeDesktopSettings({ skin: "bare", bodyScale: 1, bodyFont: "kai" }).bodyFont).toBe(
      "kai",
    );
  });

  it("recognizes only the four body fonts", () => {
    for (const font of BODY_FONTS) expect(isBodyFont(font)).toBe(true);
    for (const value of ["comic", "", null, 1]) expect(isBodyFont(value)).toBe(false);
  });

  it("clamps bodyScale into the allowed range", () => {
    expect(normalizeDesktopSettings({ skin: "bare", bodyScale: 0.1 }).bodyScale).toBe(BODY_SCALE_MIN);
    expect(normalizeDesktopSettings({ skin: "bare", bodyScale: 99 }).bodyScale).toBe(BODY_SCALE_MAX);
    expect(normalizeDesktopSettings({ skin: "bare", bodyScale: 1.25 }).bodyScale).toBe(1.25);
  });

  it("keeps per-skin options and drops non-string leaves", () => {
    const normalized = normalizeDesktopSettings({
      skin: "chicago",
      bodyScale: 1,
      skinOptions: { chicago: { palette: "amber", bad: 3 }, bare: { "": "x" } },
      windowBackground: "#17130e",
    });
    expect(normalized.skinOptions).toEqual({ chicago: { palette: "amber" }, bare: { "": "x" } });
    expect(normalized.windowBackground).toBe("#17130e");
  });

  it("defaults an absent or non-object skinOptions to an empty map", () => {
    expect(normalizeDesktopSettings({ skin: "bare", bodyScale: 1 }).skinOptions).toEqual({});
    expect(normalizeSkinOptions("nope")).toEqual({});
    expect(normalizeSkinOptions({ chicago: 7 })).toEqual({});
  });

  it("drops a windowBackground that is not a hex colour", () => {
    expect(normalizeDesktopSettings({ skin: "bare", bodyScale: 1, windowBackground: "red" }).windowBackground).toBe("");
    expect(normalizeDesktopSettings({ skin: "bare", bodyScale: 1, windowBackground: "#fff" }).windowBackground).toBe("#fff");
  });

  it("normalizes disabledSkills", () => {
    const normalized = normalizeDesktopSettings({
      skin: "bare",
      bodyFont: "song",
      bodyScale: 1,
      disabledSkills: ["reading", "reading", 7, "  ", "calendar"],
    });
    expect(normalized.disabledSkills).toEqual(["reading", "calendar"]);
  });

  it("defaults the new fields when absent", () => {
    const normalized = normalizeDesktopSettings({ skin: "bare", bodyScale: 1 });
    expect(normalized.disabledSkills).toEqual([]);
    expect(normalized.courseStartedOn).toEqual({});
    expect(normalized.courseLessonSessions).toEqual({});
  });

  it("drops the legacy verifiedOn key (old desktop.json still loads)", () => {
    const normalized = normalizeDesktopSettings({
      skin: "bare",
      bodyScale: 1,
      verifiedOn: { ctm: "2026-11-04" },
    });
    expect(normalized).not.toHaveProperty("verifiedOn");
  });

  it("defaults showStudied to true and keeps an explicit false", () => {
    expect(normalizeDesktopSettings({ skin: "bare", bodyScale: 1 }).showStudied).toBe(true);
    expect(
      normalizeDesktopSettings({ skin: "bare", bodyScale: 1, showStudied: false }).showStudied,
    ).toBe(false);
  });

  it("keeps only real dates in courseStartedOn", () => {
    const normalized = normalizeDesktopSettings({
      skin: "bare",
      bodyScale: 1,
      courseStartedOn: {
        ctm: "2026-11-04",
        bad: "2026-13-40",
        short: "2026-1-4",
        empty: "",
        "": "2026-11-04",
        number: 20261104,
      },
    });
    expect(normalized.courseStartedOn).toEqual({ ctm: "2026-11-04" });
  });

  it("defaults bookSessions and keeps valid files", () => {
    expect(normalizeDesktopSettings({ skin: "bare", bodyScale: 1 }).bookSessions).toEqual({});
    const normalized = normalizeDesktopSettings({
      skin: "bare",
      bodyScale: 1,
      bookSessions: { epp: "/sessions/epp.jsonl", bad: "not-a-file", "": "/sessions/x.jsonl" },
    });
    expect(normalized.bookSessions).toEqual({ epp: "/sessions/epp.jsonl" });
  });
  it("defaults bookShorts and keeps only non-empty short names", () => {
    expect(normalizeDesktopSettings({ skin: "bare", bodyScale: 1 }).bookShorts).toEqual({});
    const normalized = normalizeDesktopSettings({
      skin: "bare",
      bodyScale: 1,
      bookShorts: { ctm: "CTM", epp: "Epp", empty: "", blank: "   ", number: 42, "": "x" },
    });
    expect(normalized.bookShorts).toEqual({ ctm: "CTM", epp: "Epp" });
  });

  it("defaults learning to an empty object and drops unknown or default entries", () => {
    expect(normalizeDesktopSettings({ skin: "bare", bodyScale: 1 }).learning).toEqual({});
    const normalized = normalizeDesktopSettings({
      skin: "bare",
      bodyScale: 1,
      learning: {
        depth: "deep",
        points: "standard",
        recall: false,
        segmentPages: 99,
        bogus: true,
      },
    });
    expect(normalized.learning).toEqual({ depth: "deep", recall: false });
  });

  it("keeps a valid learning object from an older file that had no learning field", () => {
    expect(DEFAULT_DESKTOP_SETTINGS.learning).toEqual({});
    expect(normalizeDesktopSettings({ skin: "bare", bodyScale: 1, learning: { dailyPages: 45 } }).learning).toEqual({
      dailyPages: 45,
    });
  });
});

describe("normalizeCourseStartedOn", () => {
  it("returns empty for non-objects and rejects malformed days", () => {
    expect(normalizeCourseStartedOn(null)).toEqual({});
    expect(normalizeCourseStartedOn(["2026-11-04"])).toEqual({});
    expect(normalizeCourseStartedOn({ ctm: "2024-02-30" })).toEqual({});
    expect(normalizeCourseStartedOn({ ctm: "today" })).toEqual({});
  });

  it("accepts a leap day", () => {
    expect(normalizeCourseStartedOn({ ctm: "2024-02-29" })).toEqual({ ctm: "2024-02-29" });
  });
});

describe("normalizeCourseLessonSessions", () => {
  it("returns empty for non-objects and keeps only valid course days and lesson files", () => {
    expect(normalizeCourseLessonSessions(null)).toEqual({});
    expect(normalizeCourseLessonSessions({ ctm: "2026-12-15" })).toEqual({});
    expect(
      normalizeCourseLessonSessions({
        ctm: {
          day: "2026-12-15",
          lessons: { D6: "/sessions/d6.jsonl", D8: "/sessions/d8.jsonl", bad: "not-jsonl", "": "/sessions/x.jsonl" },
        },
        badDay: { day: "2026-13-40", lessons: { D6: "/sessions/d6.jsonl" } },
        badLessons: { day: "2026-12-15", lessons: [] },
        emptyLessons: { day: "2026-12-15", lessons: { bad: "x" } },
        "": { day: "2026-12-15", lessons: { D6: "/sessions/d6.jsonl" } },
      }),
    ).toEqual({
      ctm: { day: "2026-12-15", lessons: { D6: "/sessions/d6.jsonl", D8: "/sessions/d8.jsonl" } },
    });
  });

  it("normalizes old and malformed settings without failing", () => {
    const old = normalizeDesktopSettings({ skin: "bare", bodyScale: 1 });
    expect(old.courseLessonSessions).toEqual({});
    const bad = normalizeDesktopSettings({
      skin: "bare",
      bodyScale: 1,
      courseLessonSessions: { ctm: { day: "today", lessons: { D6: 7 } } },
    });
    expect(bad.courseLessonSessions).toEqual({});
  });
});

describe("normalizeDisabledSkills", () => {
  it("returns empty for non-array inputs", () => {
    expect(normalizeDisabledSkills("reading")).toEqual([]);
    expect(normalizeDisabledSkills(null)).toEqual([]);
  });
});

describe("isRetryState / withValidRetry", () => {
  const failed: ChatMessage = {
    id: "a1",
    role: "assistant",
    markdown: "",
    streaming: false,
    toolCalls: [],
    errorMessage: "terminated",
  };

  it("accepts the valid marker shapes and rejects others", () => {
    expect(isRetryState("recovered")).toBe(true);
    expect(isRetryState("superseded")).toBe(true);
    expect(isRetryState({ attempt: 1, maxAttempts: 3 })).toBe(true);
    expect(isRetryState({ attempt: "1", maxAttempts: 3 })).toBe(false);
    expect(isRetryState({ attempt: 1 })).toBe(false);
    expect(isRetryState(null)).toBe(false);
  });

  it("keeps a valid marker and drops only a malformed one", () => {
    expect(withValidRetry({ ...failed, retry: "recovered" }).retry).toBe("recovered");
    expect(withValidRetry({ ...failed, retry: "superseded" }).retry).toBe("superseded");
    expect(withValidRetry({ ...failed, retry: { attempt: 2, maxAttempts: 3 } }).retry).toEqual({
      attempt: 2,
      maxAttempts: 3,
    });
    expect(withValidRetry(failed).retry).toBeUndefined();
    expect(withValidRetry({ ...failed, retry: "bogus" as never }).retry).toBeUndefined();
  });

  it("drops a retry count that is not a positive whole number", () => {
    expect(withValidRetry({ ...failed, retry: "recovered", retryCount: 3 }).retryCount).toBe(3);
    for (const bad of [0, -1, 1.5, Number.NaN]) {
      const kept = withValidRetry({ ...failed, retry: "recovered", retryCount: bad });
      expect(kept.retryCount).toBeUndefined();
      // Only the count goes: the marker it belongs to stays.
      expect(kept.retry).toBe("recovered");
    }
  });
});
