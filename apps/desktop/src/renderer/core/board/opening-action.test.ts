import { describe, expect, it } from "vitest";
import { openingAction, startedTodayMap, type OpeningInput } from "./opening-action.js";

describe("openingAction", () => {
  const today = "2026-11-04";
  const base: OpeningInput = {
    slug: "ctm",
    today,
    courseStartedOn: {},
    lessonSessions: {},
    lessonId: null,
    activeCourse: null,
    openSessionFile: null,
  };

  it("sends when the course has not been opened today", () => {
    expect(openingAction(base)).toBe("send-opening");
    expect(openingAction({ ...base, courseStartedOn: { ctm: "2026-11-03" }, activeCourse: "ctm" })).toBe("send-opening");
  });

  it("switches without sending when the course was opened today without naming a lesson", () => {
    expect(openingAction({ ...base, courseStartedOn: { ctm: today } })).toBe("switch-only");
    expect(openingAction({ ...base, courseStartedOn: { ctm: today }, activeCourse: "other" })).toBe("switch-only");
  });

  it("only focuses when the course is already active without naming a lesson", () => {
    expect(openingAction({ ...base, courseStartedOn: { ctm: today }, activeCourse: "ctm" })).toBe("focus-only");
  });

  it("switches to today's named lesson session and focuses when it is already open", () => {
    const lessonSessions = { ctm: { day: today, lessons: { D6: "/d6.jsonl", D8: "/d8.jsonl" } } };
    expect(
      openingAction({
        ...base,
        courseStartedOn: { ctm: today },
        lessonSessions,
        lessonId: "D8",
        activeCourse: "ctm",
        openSessionFile: "/d6.jsonl",
      }),
    ).toBe("switch-only");
    expect(
      openingAction({
        ...base,
        courseStartedOn: { ctm: today },
        lessonSessions,
        lessonId: "D8",
        activeCourse: "ctm",
        openSessionFile: "/d8.jsonl",
      }),
    ).toBe("focus-only");
  });

  it("sends when the named lesson has no session today or only yesterday's", () => {
    expect(
      openingAction({ ...base, courseStartedOn: { ctm: today }, lessonId: "D8", activeCourse: "ctm" }),
    ).toBe("send-opening");
    expect(
      openingAction({
        ...base,
        courseStartedOn: { ctm: today },
        lessonSessions: { ctm: { day: "2026-11-03", lessons: { D8: "/old.jsonl" } } },
        lessonId: "D8",
        activeCourse: "ctm",
        openSessionFile: "/old.jsonl",
      }),
    ).toBe("send-opening");
  });
});

describe("startedTodayMap", () => {
  it("keeps only the courses whose day is today", () => {
    expect(startedTodayMap({ ctm: "2026-11-04", algebra: "2026-11-03" }, "2026-11-04")).toEqual({
      ctm: true,
    });
  });

  it("is empty when nothing was started", () => {
    expect(startedTodayMap({}, "2026-11-04")).toEqual({});
  });
});
