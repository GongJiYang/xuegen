import { describe, expect, it } from "vitest";
import type { CourseSummary, CycleMonth, StudiedSpan } from "@shared/data-protocol.js";
import type { PlanbookInput } from "./planbook.js";
import { verifyDone, verifyItems, weekGoals } from "./planbook-items.js";

const TODAY = "2026-11-13";

function course(overrides: Partial<CourseSummary> = {}): CourseSummary {
  return {
    slug: "ctm",
    title: "CTM",
    weekLabel: "W6",
    week: { done: 0, total: 1, tasks: [{ label: "周核实：能独立画出声明式模型的图", done: false }] },
    overall: { done: 0, total: 10 },
    lastRecord: null,
    nextSession: null,
    styleHint: null,
    verified: [],
    archived: false,
    archivedOn: null,
    ...overrides,
  };
}

const CYCLE: CycleMonth = {
  month: "2026-11",
  days: {
    "2026-11-13": {
      cycle: "C1",
      week: 6,
      type: "整合",
      subject: null,
      course: null,
      aux: null,
      auxCourse: null,
      auxBook: null,
    },
    "2026-11-14": {
      cycle: "C1",
      week: 6,
      type: "深度",
      subject: "ctm",
      course: "ctm",
      aux: null,
      auxCourse: null,
      auxBook: null,
    },
  },
  lessons: {},
  names: { ctm: "CTM" },
  subjects: { ctm: "CTM" },
  roles: { ctm: "main" },
  cycles: [{ cycle: "C1", start: "2026-11-06", end: "2026-12-24" }],
  recovery: [],
};

function input(overrides: Partial<PlanbookInput> = {}): PlanbookInput {
  return {
    today: TODAY,
    cycleMonths: [CYCLE],
    calendarMonths: [],
    shelf: [],
    overview: null,
    courses: [course()],
    anki: null,
    ...overrides,
  };
}

const VERIFY_SPAN: StudiedSpan = { slug: "ctm", action: "verify", pin: null, from: 1, to: 2 };

describe("verifyDone", () => {
  it("reads the Learning Record's 完成：周核实W<week> line", () => {
    expect(verifyDone([course({ verified: ["周核实W6"] })], "ctm", 6)).toBe(true);
    expect(verifyDone([course({ verified: ["周核实W5"] })], "ctm", 6)).toBe(false);
  });

  it("still counts a checked 周核实 week task (older course pages)", () => {
    const checked = course({
      week: { done: 1, total: 1, tasks: [{ label: "周核实：能独立画图", done: true }] },
    });
    expect(verifyDone([checked], "ctm", 6)).toBe(true);
    expect(verifyDone([checked], "ctm", null)).toBe(true);
  });

  it("is false when neither the record nor the task says done, or the course is gone", () => {
    expect(verifyDone([course()], "ctm", 6)).toBe(false);
    expect(verifyDone([course()], "nope", 6)).toBe(false);
  });

  it("with no cycle week (null) reads only the checked task", () => {
    expect(verifyDone([course({ verified: ["周核实W6"] })], "ctm", null)).toBe(false);
  });
});

describe("verifyItems", () => {
  it("a 整合日 gives one main-lane 周核实 item per main course", () => {
    expect(verifyItems(input(), TODAY)).toEqual([
      {
        lane: "main",
        text: "CTM · 周核实",
        short: "CTM 周核实",
        mark: "now",
        slug: "ctm",
        id: null,
      },
    ]);
  });

  it("today's 周核实 session in `studied` reads 进行中 without any settings stamp", () => {
    const items = verifyItems(input({ studied: [VERIFY_SPAN] }), TODAY);
    expect(items.map((item) => item.mark)).toEqual(["now"]);
  });

  it("today's spans never mark another day: a past 整合日 stays ○", () => {
    const items = verifyItems(input({ today: "2026-11-14", studied: [VERIFY_SPAN] }), TODAY);
    expect(items.map((item) => item.mark)).toEqual(["plan"]);
  });

  it("a 完成：周核实W<week> record reads ✓ even before any span", () => {
    const items = verifyItems(input({ courses: [course({ verified: ["周核实W6"] })] }), TODAY);
    expect(items.map((item) => item.mark)).toEqual(["done"]);
  });

  it("other days carry no 周核实 item", () => {
    expect(verifyItems(input(), "2026-11-14")).toEqual([]);
  });
});

describe("周核实关着", () => {
  it("verifyItems：没做完的不出，已做完的照旧显示", () => {
    expect(verifyItems(input(), TODAY, false)).toEqual([]);
    const done = verifyItems(
      input({ courses: [course({ verified: ["周核实W6"] })] }),
      TODAY,
      false,
    );
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ slug: "ctm", text: "CTM · 周核实", mark: "done" });
  });

  it("weekGoals：关着时本周目标为空", () => {
    expect(weekGoals(input())).toHaveLength(1);
    expect(weekGoals(input(), false)).toEqual([]);
  });
});
