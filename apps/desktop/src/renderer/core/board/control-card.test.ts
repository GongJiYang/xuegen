import { describe, expect, it } from "vitest";
import type {
  CalendarMonth,
  CourseSummary,
  CycleDay,
  ShelfAfterRead,
  ShelfBook,
  ShelfListItem,
  ShelfToday,
} from "@shared/data-protocol.js";
import type { RoutineState } from "@shared/routine.js";
import { strings } from "../strings.js";
import {
  controlCard,
  owedItems,
  parsePageInput,
  withExtractCount,
  withPendingRead,
  withPendingShelf,
  type ControlCardView,
} from "./control-card.js";

const TODAY = "2026-11-11";

function day(overrides: Partial<CycleDay>): CycleDay {
  return {
    date: TODAY,
    weekday: "周三",
    cycle: "C1",
    week: 1,
    type: "深度",
    subject: "discrete-math",
    course: "discrete-math-epp",
    aux: null,
    auxCourse: null,
    auxBook: null,
    names: { "discrete-math-epp": "离散", ctm: "CTM", "effective-c": "Effective C" },
    subjects: {},
    roles: { "discrete-math-epp": "main", ctm: "main", "effective-c": "aux" },
    lessons: [],
    overdue: [],
    ...overrides,
  };
}

function month(days: CalendarMonth["days"]): CalendarMonth {
  return { month: "2026-11", days };
}

const EMPTY_MONTH = month({});

/** A course whose week holds one 「周核实」 task, checked or not. */
function courseSummary(slug: string, verified: boolean): CourseSummary {
  return {
    slug,
    title: slug,
    weekLabel: "第 1 周",
    week: { done: verified ? 1 : 0, total: 2, tasks: [{ label: "周核实", done: verified }] },
    overall: { done: 0, total: 10 },
    lastRecord: null,
    nextSession: null,
    styleHint: null,
    verified: [],
    archived: false,
    archivedOn: null,
  };
}

describe("controlCard", () => {
  it("returns null outside every cycle or without a day", () => {
    expect(controlCard({ today: TODAY, day: null, calendar: EMPTY_MONTH })).toBeNull();
    expect(
      controlCard({
        today: TODAY,
        day: day({ cycle: null, week: null, type: null }),
        calendar: EMPTY_MONTH,
      }),
    ).toBeNull();
  });

  it("rest day with no lessons: one faint line, no routine rows", () => {
    const view = controlCard({
      today: TODAY,
      day: day({ type: "休息", weekday: "周日" }),
      calendar: EMPTY_MONTH,
    });
    expect(view?.headline).toBe("C1 · 第 1 周 · 周日 · 休息日");
    expect(view?.rows).toEqual([
      { mark: "faint", text: strings.plan.restItem, button: null, action: null, hint: null },
    ]);
  });

  it("deep day: main lessons (aux produces no row), overdue, 讲后读 — in that order", () => {
    const calendar = month({
      "2026-11-10": {
        records: [],
        plans: [],
        readingDue: [{ slug: "ctm#讲后读-t-1", title: "课后读 · Ch2 §2.2 · CTM", book: "t", index: 1 }],
        log: [],
        note: null,
      },
      "2026-11-11": {
        records: [],
        plans: [],
        readingDue: [
          {
            slug: "discrete-math-epp#讲后读-epp-2",
            title: "课后读 · §1.1–1.4 · 离散数学（Epp, 5th ed）",
            book: "epp",
            index: 2,
          },
        ],
        log: [],
        note: null,
      },
      "2026-11-12": {
        records: [],
        plans: [],
        readingDue: [{ slug: "ctm#讲后读-t-3", title: "课后读 · Ch3 · CTM", book: "t", index: 3 }],
        log: [],
        note: null,
      },
    });
    const view = controlCard({
      today: TODAY,
      day: day({
        lessons: [
          { course: "discrete-math-epp", id: "D3", content: "Ch2 §2.3：有效论证" },
          { course: "effective-c", id: "D1", content: "Ch1 起步" },
        ],
        overdue: [{ course: "ctm", id: "D1", date: "2026-11-10", content: "Ch1" }],
      }),
      calendar,
    });
    // Panel v2: nothing is a yellow warning any more — a lesson not taken on its
    // day and an overdue 课后读 are plain ○ rows with a grey 「原排 …」 sub.
    // 导读课改书房导读后 the aux 课次 (effective-c) produces no 上课 row.
    expect(view?.rows.map((row) => row.mark)).toEqual(["now", "plan", "plan", "plan"]);
    expect(view?.rows.map((row) => row.group)).toEqual(["lesson", "lesson", "read", "read"]);
    expect(view?.rows[0]?.text).toBe("离散 D3 · Ch2 §2.3：有效论证");
    expect(view?.rows.some((row) => row.text.includes("Effective C"))).toBe(false);
    expect(view?.rows[1]?.text).toBe(strings.control.card.missedRow("CTM", "D1", "Ch1"));
    expect(view?.rows[1]?.sub).toBe(strings.control.card.missedSub("2026-11-10"));
    // The overdue 课后读 sorts before today's, flagged with its due date.
    expect(view?.rows[2]?.text).toBe("课后读 · CTM Ch2 §2.2");
    expect(view?.rows[2]?.sub).toBe(strings.control.card.missedSub("2026-11-10"));
    expect(view?.rows[3]?.text).toBe("课后读 · 离散 §1.1–1.4");
    expect(view?.rows[3]?.sub).toBeNull();
    expect(view?.rows[2]?.action).toEqual({
      kind: "afterRead",
      slug: "ctm",
      entries: [{ course: "ctm", index: 1 }],
    });
    expect(view?.rows[3]?.action).toEqual({
      kind: "afterRead",
      slug: "discrete-math-epp",
      entries: [{ course: "discrete-math-epp", index: 2 }],
    });
  });

  it("a done main lesson: ✓ mark and the 回到这节课 → button; the rest stay as they are", () => {
    const view = controlCard({
      today: TODAY,
      day: day({
        lessons: [
          { course: "discrete-math-epp", id: "D3", content: "Ch2 §2.3：有效论证", done: true },
          { course: "effective-c", id: "D1", content: "Ch1 起步", done: true },
        ],
        overdue: [{ course: "ctm", id: "D1", date: "2026-11-10", content: "Ch1" }],
      }),
      calendar: EMPTY_MONTH,
    });
    expect(view?.rows.slice(0, 1)).toEqual([
      {
        group: "lesson",
        mark: "done",
        text: "离散 D3 · Ch2 §2.3：有效论证",
        button: strings.control.card.backToLesson,
        action: { kind: "study", slug: "discrete-math-epp", lesson: "D3" },
        hint: strings.control.card.studyHint,
      },
    ]);
    // The aux 课次 (effective-c, already done) produces no row either.
    expect(view?.rows.some((row) => row.text.includes("Effective C"))).toBe(false);
    // 过期课次不受影响：普通 ○ + 开课 →，只多一行灰字「原排 …」。
    expect(view?.rows[1]).toEqual({
      group: "lesson",
      missed: true,
      lessons: [{ slug: "ctm", name: "CTM", id: "D1", content: "Ch1", date: "2026-11-10" }],
      mark: "plan",
      text: strings.control.card.missedRow("CTM", "D1", "Ch1"),
      sub: strings.control.card.missedSub("2026-11-10"),
      button: strings.control.card.study,
      action: { kind: "study", slug: "ctm", lesson: "D1" },
      hint: strings.control.card.studyHint,
    });
  });

  it("an undone (or old data without the flag) main lesson keeps ● + 开课 →", () => {
    const view = controlCard({
      today: TODAY,
      day: day({
        lessons: [
          { course: "discrete-math-epp", id: "D3", content: "Ch2 §2.3：有效论证", done: false },
          { course: "effective-c", id: "D1", content: "Ch1 起步" },
        ],
      }),
      calendar: EMPTY_MONTH,
    });
    expect(view?.rows.slice(0, 1).map((row) => row.mark)).toEqual(["now"]);
    expect(view?.rows[0]?.button).toBe(strings.control.card.study);
    // The aux 课次 produces no row, so nothing follows the main lesson.
    expect(view?.rows).toHaveLength(1);
  });

  it("verify day, not started: ○ + 开始 →, one row per main course", () => {
    const view = controlCard({
      today: TODAY,
      day: day({ type: "整合", subject: null, course: null }),
      calendar: EMPTY_MONTH,
    });
    expect(view?.rows.slice(0, 2)).toEqual([
      {
        group: "lesson",
        mark: "plan",
        text: "离散 · 周核实",
        sub: strings.control.card.verifySub,
        button: strings.control.card.verify,
        action: { kind: "verify", slug: "discrete-math-epp" },
        hint: strings.control.card.verifyHint,
      },
      {
        group: "lesson",
        mark: "plan",
        text: "CTM · 周核实",
        sub: strings.control.card.verifySub,
        button: strings.control.card.verify,
        action: { kind: "verify", slug: "ctm" },
        hint: strings.control.card.verifyHint,
      },
    ]);
  });

  it("verify day, started today but not finished: ● + 回到核实 →", () => {
    // 今天开过周核实会话（`sessions.studied` 里 action 为 verify）而课程页还没写完
    // 「完成：周核实Wn」的读作进行中，按钮只回到那次核实；只有课次会话的不算。
    const started = controlCard({
      today: TODAY,
      day: day({ type: "整合", subject: null, course: null }),
      calendar: EMPTY_MONTH,
      studied: [
        { slug: "discrete-math-epp", action: "verify", pin: null, from: 1, to: 2 },
        { slug: "ctm", action: "lesson", pin: "CTM D3", from: 3, to: 4 },
      ],
    });
    expect(started?.rows[0]).toEqual({
      group: "lesson",
      mark: "now",
      text: "离散 · 周核实",
      sub: strings.control.card.verifyInProgress,
      button: strings.control.card.verifyBack,
      action: { kind: "verify", slug: "discrete-math-epp" },
      hint: strings.control.card.verifyHint,
    });
    // 上周开始的那门课还是 ○ 没开始。
    expect(started?.rows[1]?.mark).toBe("plan");
    expect(started?.rows[1]?.button).toBe(strings.control.card.verify);
  });

  it("verify day, course page task checked: ✓ + 已收课 + 回到会话 →", () => {
    // Done comes from the course page (a checked 周核实 task, or the record's
    // 「完成：周核实Wn」 line) — today's verify span alone does not finish the row.
    const courses = [
      courseSummary("discrete-math-epp", true),
      courseSummary("ctm", false),
    ];
    const view = controlCard({
      today: TODAY,
      day: day({ type: "整合", subject: null, course: null }),
      calendar: EMPTY_MONTH,
      courses,
      studied: [
        { slug: "discrete-math-epp", action: "verify", pin: null, from: 1, to: 2 },
        { slug: "ctm", action: "verify", pin: null, from: 3, to: 4 },
      ],
    });
    expect(view?.rows[0]).toEqual({
      group: "lesson",
      mark: "done",
      text: "离散 · 周核实",
      sub: strings.control.card.verifyDone,
      button: strings.control.card.verifyBackSession,
      action: { kind: "verify", slug: "discrete-math-epp" },
      hint: strings.control.card.verifyHint,
    });
    // ctm's task is unchecked even though it also started today: still 进行中.
    expect(view?.rows[1]?.mark).toBe("now");
    expect(view?.rows[1]?.sub).toBe(strings.control.card.verifyInProgress);
    expect(view?.rows[1]?.button).toBe(strings.control.card.verifyBack);
  });

  it("verify day, the record says 完成：周核实W1: ✓ + 已收课", () => {
    // 周核实做完看课程页 Learning Record 的「完成：周核实Wn」行（n 是这一天的周期周号）。
    const recorded = { ...courseSummary("discrete-math-epp", false), verified: ["周核实W1"] };
    const view = controlCard({
      today: TODAY,
      day: day({ type: "整合", subject: null, course: null }),
      calendar: EMPTY_MONTH,
      courses: [recorded, courseSummary("ctm", false)],
    });
    expect(view?.rows[0]?.mark).toBe("done");
    expect(view?.rows[0]?.button).toBe(strings.control.card.verifyBackSession);
    expect(view?.rows[1]?.mark).toBe("plan");
  });

  it("每日必做: one review row per due item, done ones untick on click", () => {
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      routine: ROUTINE,
    });
    const rows = view?.rows.filter((row) => row.group === "review") ?? [];
    expect(rows).toEqual([
      {
        group: "review",
        mark: "done",
        text: "背单词 30 个",
        button: null,
        action: { kind: "routineUncheck", name: "背单词 30 个" },
        hint: null,
      },
      {
        group: "review",
        mark: "plan",
        text: "锻炼 20 分钟",
        button: null,
        action: { kind: "routineCheck", name: "锻炼 20 分钟" },
        hint: null,
      },
    ]);
    expect(view?.rows.some((row) => row.text.includes("Anki"))).toBe(false);
  });

  it("每日必做: nothing due today means no review rows", () => {
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      routine: { ...ROUTINE, due: [], done: [] },
    });
    expect(view?.rows.some((row) => row.group === "review")).toBe(false);
  });

  it("休息日也出每日必做的两行（阅读行之后）", () => {
    const view = controlCard({
      today: TODAY,
      day: day({ type: "休息", weekday: "周日", lessons: [], overdue: [] }),
      calendar: EMPTY_MONTH,
      routine: ROUTINE,
    });
    expect(view?.rows[0]?.mark).toBe("faint");
    expect(view?.rows.filter((row) => row.group === "review").map((row) => row.text)).toEqual([
      "背单词 30 个",
      "锻炼 20 分钟",
    ]);
  });

  it("takes the 课后读 label from between 「课后读 · 」 and 「 · 课名」, keeping the course name's parens", () => {
    const calendar = month({
      [TODAY]: {
        records: [],
        plans: [],
        readingDue: [
          {
            slug: "epp#讲后读-epp-1",
            title: "课后读 · §1.1–1.4 · 离散数学（Epp, 5th ed）",
            book: "epp",
            index: 1,
          },
          { slug: "plain#讲后读-b-2", title: "课后读 · 第 3 章 · 普通书名", book: "b", index: 2 },
        ],
        log: [],
        note: null,
      },
    });
    const view = controlCard({ today: TODAY, day: day({}), calendar });
    // 数据里仍写「讲后读」，给人看的是「课后读」。
    expect(view?.rows[0]?.text).toBe("课后读 · §1.1–1.4 · 离散数学（Epp, 5th ed）");
    expect(view?.rows[0]?.action).toEqual({
      kind: "afterRead",
      slug: "epp",
      entries: [{ course: "epp", index: 1 }],
    });
    expect(view?.rows[1]?.action).toEqual({
      kind: "afterRead",
      slug: "plain",
      entries: [{ course: "plain", index: 2 }],
    });
  });

  it("merges one course's 课后读 into one row: ranges joined, 「原排 … 起」 from the earliest, one tick reads them all", () => {
    const due = (n: number, range: string) => ({
      slug: `discrete-math-epp#讲后读-epp-${n}`,
      title: `课后读 · ${range} · 离散数学`,
      book: "epp",
      index: n,
    });
    const entry = (readingDue: { slug: string; title: string; book?: string; index?: number }[]) => ({
      records: [],
      plans: [],
      readingDue,
      log: [],
      note: null,
    });
    const calendar = month({
      "2026-11-09": entry([due(1, "§1.1–1.4")]),
      "2026-11-10": entry([due(2, "§2.1–2.2"), due(3, "§2.3")]),
      [TODAY]: entry([
        { slug: "ctm#讲后读-t-1", title: "课后读 · Ch2 §2.2 · CTM", book: "t", index: 1 },
      ]),
    });
    const view = controlCard({ today: TODAY, day: day({}), calendar });
    const reads = view?.rows.filter((row) => row.action?.kind === "afterRead") ?? [];
    expect(reads.map((row) => row.text)).toEqual([
      "课后读 · 离散 §1.1–1.4、§2.1–2.2、§2.3",
      "课后读 · CTM Ch2 §2.2",
    ]);
    expect(reads[0]?.sub).toBe(strings.control.card.afterReadManySub("2026-11-09", 3));
    expect(reads[0]?.action).toEqual({
      kind: "afterRead",
      slug: "discrete-math-epp",
      entries: [
        { course: "discrete-math-epp", index: 1 },
        { course: "discrete-math-epp", index: 2 },
        { course: "discrete-math-epp", index: 3 },
      ],
    });
    expect(reads[1]?.sub).toBeNull();
  });

  describe("课后读 from earlier months", () => {
    const book = (slug: string, afterReads: ShelfAfterRead[]): ShelfListItem =>
      ({
        slug,
        title: slug,
        short: slug,
        slot: "planned",
        mode: "self",
        cards: "off",
        digests: [],
        order: 1,
        status: "reading",
        total: 10,
        position: 0,
        started: "2026-11-01",
        end: "2026-12-31",
        target: null,
        targetLate: null,
        extracts: [],
        coreRead: [],
        afterReads,
        upcoming: [],
      }) as ShelfListItem;
    const ar = (
      index: number,
      label: string,
      course: string,
      date: string,
      done = false,
    ): ShelfAfterRead => ({ index, label, pages: "pp.1–2", course, date, done, readOn: done ? date : null });

    it("上个月没读的照样出行", () => {
      const view = controlCard({
        today: "2026-12-01",
        day: day({}),
        calendar: month({}),
        books: [
          book("epp", [
            ar(1, "§1.1–1.4", "discrete-math-epp", "2026-11-10"),
            ar(2, "§2.3", "discrete-math-epp", "2026-11-12"),
          ]),
        ],
      });
      const rows = view?.rows.filter((row) => row.action?.kind === "afterRead") ?? [];
      expect(rows).toHaveLength(1);
      expect(rows[0]?.text).toBe("课后读 · 离散 §1.1–1.4、§2.3");
      expect(rows[0]?.sub).toBe(strings.control.card.afterReadManySub("2026-11-10", 2));
      expect(rows[0]?.action).toEqual({
        kind: "afterRead",
        slug: "discrete-math-epp",
        entries: [
          { course: "discrete-math-epp", index: 1 },
          { course: "discrete-math-epp", index: 2 },
        ],
      });
    });

    it("勾过的不出", () => {
      const view = controlCard({
        today: "2026-12-01",
        day: day({}),
        calendar: month({}),
        books: [
          book("epp", [
            ar(1, "§1.1–1.4", "discrete-math-epp", "2026-11-10"),
            ar(2, "§2.3", "discrete-math-epp", "2026-11-12", true),
          ]),
        ],
      });
      const rows = view?.rows.filter((row) => row.action?.kind === "afterRead") ?? [];
      expect(rows).toHaveLength(1);
      expect(rows[0]?.text).toBe("课后读 · 离散 §1.1–1.4");
      expect(rows[0]?.sub).toBe(strings.control.card.missedSub("2026-11-10"));
    });

    it("本月的不从书页重复取", () => {
      const view = controlCard({
        today: "2026-12-01",
        day: day({}),
        calendar: month({}),
        books: [book("epp", [ar(3, "§3.1", "discrete-math-epp", "2026-12-01")])],
      });
      expect(view?.rows.some((row) => row.action?.kind === "afterRead")).toBe(false);
    });

    it("和日历合并成一行、按日期排", () => {
      const view = controlCard({
        today: "2026-12-01",
        day: day({}),
        calendar: month({
          "2026-12-01": {
            records: [],
            plans: [],
            readingDue: [
              {
                slug: "discrete-math-epp#讲后读-epp-5",
                title: "课后读 · §3.3 · 离散数学",
                book: "epp",
                index: 5,
              },
            ],
            log: [],
            note: null,
          },
        }),
        books: [book("epp", [ar(1, "§1.1–1.4", "discrete-math-epp", "2026-11-10")])],
      });
      const rows = view?.rows.filter((row) => row.action?.kind === "afterRead") ?? [];
      expect(rows).toHaveLength(1);
      expect(rows[0]?.text).toBe("课后读 · 离散 §1.1–1.4、§3.3");
      expect(rows[0]?.action).toEqual({
        kind: "afterRead",
        slug: "discrete-math-epp",
        entries: [
          { course: "discrete-math-epp", index: 1 },
          { course: "discrete-math-epp", index: 5 },
        ],
      });
      expect(rows[0]?.sub).toBe(strings.control.card.afterReadManySub("2026-11-10", 2));
    });

    it("两本书两门课", () => {
      const view = controlCard({
        today: "2026-12-01",
        day: day({}),
        calendar: month({}),
        books: [
          book("epp", [ar(1, "§1.1–1.4", "discrete-math-epp", "2026-11-10")]),
          book("ctm", [ar(1, "Ch1–Ch2", "ctm", "2026-11-16")]),
        ],
      });
      const texts = (view?.rows.filter((row) => row.action?.kind === "afterRead") ?? []).map(
        (row) => row.text,
      );
      expect(texts).toEqual(["课后读 · 离散 §1.1–1.4", "课后读 · CTM Ch1–Ch2"]);
    });

    it("日历还没载入时不出课后读行", () => {
      const view = controlCard({
        today: "2026-12-01",
        day: day({}),
        calendar: null,
        books: [book("epp", [ar(1, "§1.1–1.4", "discrete-math-epp", "2026-11-10")])],
      });
      expect(view?.rows.some((row) => row.action?.kind === "afterRead")).toBe(false);
    });
  });

  it("a 讲后读 item without book/index produces no row (legacy title-only shape is dropped)", () => {
    const calendar = month({
      [TODAY]: {
        records: [],
        plans: [],
        readingDue: [{ slug: "epp#讲后读-1", title: "讲后读 §1.1–1.4 核心页（离散数学（Epp, 5th ed））" }],
        log: [],
        note: null,
      },
    });
    const view = controlCard({ today: TODAY, day: day({}), calendar });
    expect(view?.rows.some((row) => row.action?.kind === "afterRead")).toBe(false);
  });

  it("CTM 的 D6、D7、D8 没学：一节一行，按原排日期排，点哪行开哪节", () => {
    const view = controlCard({
      today: TODAY,
      day: day({
        overdue: [
          { course: "ctm", id: "D8", content: "软实时编程", date: "2026-11-11" },
          { course: "ctm", id: "D6", content: "合一", date: "2026-11-09" },
          { course: "ctm", id: "D7", content: "惰性求值", date: "2026-11-10" },
        ],
      }),
      calendar: EMPTY_MONTH,
    });
    expect(view?.rows.slice(0, 3)).toEqual([
      {
        group: "lesson",
        missed: true,
        lessons: [{ slug: "ctm", name: "CTM", id: "D6", content: "合一", date: "2026-11-09" }],
        mark: "plan",
        text: strings.control.card.missedRow("CTM", "D6", "合一"),
        sub: strings.control.card.missedSub("2026-11-09"),
        button: strings.control.card.study,
        action: { kind: "study", slug: "ctm", lesson: "D6" },
        hint: strings.control.card.studyHint,
      },
      {
        group: "lesson",
        missed: true,
        lessons: [{ slug: "ctm", name: "CTM", id: "D7", content: "惰性求值", date: "2026-11-10" }],
        mark: "plan",
        text: strings.control.card.missedRow("CTM", "D7", "惰性求值"),
        sub: strings.control.card.missedSub("2026-11-10"),
        button: strings.control.card.study,
        action: { kind: "study", slug: "ctm", lesson: "D7" },
        hint: strings.control.card.studyHint,
      },
      {
        group: "lesson",
        missed: true,
        lessons: [{ slug: "ctm", name: "CTM", id: "D8", content: "软实时编程", date: "2026-11-11" }],
        mark: "plan",
        text: strings.control.card.missedRow("CTM", "D8", "软实时编程"),
        sub: strings.control.card.missedSub("2026-11-11"),
        button: strings.control.card.study,
        action: { kind: "study", slug: "ctm", lesson: "D8" },
        hint: strings.control.card.studyHint,
      },
    ]);
    expect(view?.rows[2]?.action).toEqual({ kind: "study", slug: "ctm", lesson: "D8" });
  });

  it("两门课没学的混在一起按日期排，各有各的行", () => {
    const view = controlCard({
      today: TODAY,
      day: day({
        overdue: [
          { course: "ctm", id: "D2", content: "Ch2", date: "2026-11-10" },
          { course: "discrete-math-epp", id: "D1", content: "Ch1", date: "2026-11-09" },
          { course: "ctm", id: "D1", content: "Ch1", date: "2026-11-09" },
          { course: "discrete-math-epp", id: "D0", content: "导言", date: "2026-11-08" },
        ],
      }),
      calendar: EMPTY_MONTH,
    });
    expect(view?.rows.slice(0, 4).map((row) => row.text)).toEqual([
      strings.control.card.missedRow("离散", "D0", "导言"),
      strings.control.card.missedRow("CTM", "D1", "Ch1"),
      strings.control.card.missedRow("离散", "D1", "Ch1"),
      strings.control.card.missedRow("CTM", "D2", "Ch2"),
    ]);
    expect(view?.rows.slice(0, 4).map((row) => row.sub)).toEqual([
      strings.control.card.missedSub("2026-11-08"),
      strings.control.card.missedSub("2026-11-09"),
      strings.control.card.missedSub("2026-11-09"),
      strings.control.card.missedSub("2026-11-10"),
    ]);
    expect(view?.rows.slice(0, 4).map((row) => row.action)).toEqual([
      { kind: "study", slug: "discrete-math-epp", lesson: "D0" },
      { kind: "study", slug: "ctm", lesson: "D1" },
      { kind: "study", slug: "discrete-math-epp", lesson: "D1" },
      { kind: "study", slug: "ctm", lesson: "D2" },
    ]);
  });});

describe("withPendingRead", () => {
  const calendar = month({
    [TODAY]: {
      records: [],
      plans: [],
      readingDue: [
        { slug: "ctm#讲后读-t-1", title: "课后读 · Ch2 §2.2 · CTM", book: "t", index: 1 },
      ],
      log: [],
      note: null,
    },
  });

  it("turns the matching 读完了 row into ✓ with a 撤销 button, leaving the rest", () => {
    const view = controlCard({ today: TODAY, day: day({}), calendar });
    if (view === null) throw new Error("sample inside a cycle");
    const shown = withPendingRead(view, {
      slug: "ctm",
      entries: [{ course: "ctm", index: 1 }],
      left: 7,
    });
    const row = shown.rows.find((entry) => entry.text === "课后读 · CTM Ch2 §2.2");
    // Panel v2: the ✓ row keeps its group, loses the 陪读 side action and shows 「已记下」.
    expect(row).toEqual({
      group: "read",
      mark: "done",
      text: "课后读 · CTM Ch2 §2.2",
      sub: strings.control.card.shelfPendingSub,
      side: null,
      button: strings.control.card.undo(7),
      action: { kind: "undoRead" },
      hint: null,
    });
  });

  it("leaves the view untouched with a null or unmatched pending", () => {
    const view = controlCard({ today: TODAY, day: day({}), calendar });
    if (view === null) throw new Error("sample inside a cycle");
    expect(withPendingRead(view, null)).toBe(view);
    expect(
      withPendingRead(view, { slug: "other", entries: [{ course: "ctm", index: 9 }], left: 3 }).rows,
    ).toEqual(view.rows);
  });
});

// ---- 书房行（shelfRows / controlCard 的 shelf 输入）----

/** One shelf book with the fields a row reads; overrides change the block state. */
function book(overrides: Partial<ShelfBook> = {}): ShelfBook {
  return {
    slug: "epp",
    title: "Discrete Mathematics with Applications",
    short: "Epp",
    slot: "planned",
    mode: "self",
    cards: "off",
    digests: [],
    digestSeenToday: false,
    subject: null,
    days: null,
    limit: null,
    nextDay: null,
    total: 81,
    position: 1,
    chunk: { index: 2, title: "Ch1 §1.1–1.4", from: 10, to: 18 },
    coreOverlap: null,
    doneToday: false,
    doneChunk: null,
    resumedToday: false,
    plannedEnd: "2027-01-28",
    end: "2027-01-28",
    late: 0,
    afterReads: [],
    ...overrides,
  };
}

/** 每日必做 with one done and one still due. */
const ROUTINE: RoutineState = {
  date: TODAY,
  due: ["背单词 30 个", "锻炼 20 分钟"],
  done: ["背单词 30 个"],
  items: [],
  week: [],
};

const AFTER_READ_MONTH = month({
  [TODAY]: {
    records: [],
    plans: [],
    readingDue: [
      { slug: "ctm#讲后读-t-1", title: "课后读 · Ch2 §2.2 · CTM", book: "t", index: 1 },
    ],
    log: [],
    note: null,
  },
});

/** One 导读书 due today, as `bookshelf today --json`'s `guided` reports it. */
function guidedBook(overrides: Partial<ShelfBook> = {}): ShelfBook {
  return book({
    slug: "algs",
    title: "Algorithms, 4th Edition",
    short: "算法",
    slot: "guided",
    subject: "data-structures",
    days: "tue,thu",
    limit: 20,
    nextDay: TODAY,
    total: 8,
    position: 1,
    chunk: { index: 2, title: "§1.3 背包、队列和栈", from: 74, to: 107 },
    plannedEnd: "",
    end: "",
    ...overrides,
  });
}

describe("controlCard 导读行", () => {
  it("leads the 阅读 group, before the 课后读 rows", () => {
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: AFTER_READ_MONTH,
      shelf: { planned: null, guided: [guidedBook()], free: null },
    });
    expect(view?.rows[0]).toEqual({
      group: "read",
      side: {
        label: strings.control.card.accompany,
        action: {
          kind: "accompany",
          prompt: strings.control.card.accompanyBookPrompt(
            guidedBook().title,
            "algs",
            guidedBook().chunk!,
          ),
          book: { slug: "algs", short: "算法" },
        },
      },
      mark: "plan",
      text: "自己读 · 算法 §1.3 背包、队列和栈 · pp.74–107",
      sub: "第 2 / 8 节 · ≤ 20 分钟",
      button: strings.control.card.shelfDone,
      action: { kind: "shelfDone", slug: "algs" },
      hint: strings.control.card.shelfDoneHint,
    });
    expect(view?.rows[1]?.text).toBe("课后读 · CTM Ch2 §2.2");
  });

  it("drops the minute part when the book has no limit", () => {
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: { planned: null, guided: [guidedBook({ limit: null })], free: null },
    });
    expect(view?.rows[0]?.sub).toBe("第 2 / 8 节");
  });

  it("a 导读 segment read today shows the same done look as 自读", () => {
    const card = strings.control.card;
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: {
        planned: null,
        guided: [
          guidedBook({
            position: 2,
            doneToday: true,
            doneChunk: { index: 2, title: "§1.3 背包、队列和栈", from: 74, to: 107 },
            chunk: { index: 3, title: "§1.4 分析", from: 108, to: 140 },
          }),
        ],
        free: null,
      },
    });
    expect(view?.rows[0]).toEqual({
      group: "read",
      side: null,
      mark: "done",
      text: "自己读 · 算法 §1.3 背包、队列和栈 · pp.74–107",
      sub: card.shelfDoneSub({ from: 108, to: 140 }),
      button: card.extract,
      action: { kind: "extract", slug: "algs", pages: "pp.74–107" },
      hint: card.extractHint,
    });
  });
});

describe("controlCard 书房行", () => {
  it("sits after the 课后读 rows", () => {
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: AFTER_READ_MONTH,
      shelf: { planned: book(), guided: [], free: null },
    });
    const texts = view?.rows.map((row) => row.text) ?? [];
    expect(texts[0]).toBe("课后读 · CTM Ch2 §2.2");
    expect(texts[1]).toBe("自己读 · Epp Ch1 §1.1–1.4 · pp.10–18");
    expect(texts).toHaveLength(2);
  });

  it("keeps the 阅读 group to 导读 / 课后读 / 书房 rows with no queue rows", () => {
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: AFTER_READ_MONTH,
      shelf: { planned: book(), guided: [guidedBook()], free: null },
    });
    const reads = view?.rows.filter((row) => row.group === "read") ?? [];
    expect(reads.length).toBeGreaterThanOrEqual(3);
    expect(reads.map((row) => row.action?.kind)).not.toContain("read");
  });

  it("shows 书房 rows on a rest day too, after the faint line", () => {
    const view = controlCard({
      today: TODAY,
      day: day({ type: "休息", weekday: "周日", lessons: [], overdue: [] }),
      calendar: EMPTY_MONTH,
      shelf: { planned: book(), guided: [], free: null },
    });
    expect(view?.rows.map((row) => row.mark)).toEqual(["faint", "plan"]);
    expect(view?.rows[0]?.text).toBe(strings.plan.restItem);
    expect(view?.rows[1]?.text).toBe("自己读 · Epp Ch1 §1.1–1.4 · pp.10–18");
  });

  it("marks a late block plan too (no warning), an on-time block plan, a block done today done", () => {
    // Panel v2: a block behind its planned end is no longer a warning — the dates
    // live in the 书房; the card row stays a plain ○.
    const late = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: { planned: book({ late: 1, end: "2027-01-29" }), guided: [], free: null },
    });
    expect(late?.rows[0]?.mark).toBe("plan");
    expect(late?.rows[0]?.sub).toBe(strings.control.card.shelfDay(2, 81));
    const plan = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: { planned: book(), guided: [], free: null },
    });
    expect(plan?.rows[0]?.mark).toBe("plan");
    const done = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: {
        planned: book({
          position: 2,
          doneToday: true,
          doneChunk: { index: 2, title: "Ch1 §1.1–1.4", from: 10, to: 18 },
        }),
        guided: [], free: null,
      },
    });
    expect(done?.rows[0]?.mark).toBe("done");
  });

  it("joins the sub in order: 第 n 段 → 课后读重叠（不再写「晚了 N 天」）", () => {
    const card = strings.control.card;
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: { planned: book({ late: 2, end: "2027-01-30", coreOverlap: "pp.12–15" }), guided: [], free: null },
    });
    expect(view?.rows[0]?.sub).toBe([card.shelfDay(2, 81), card.shelfCore("pp.12–15")].join(" · "));
    expect(view?.rows[0]?.sub).not.toContain("晚了");
    // Without 晚 and overlap only the day line is left.
    const plain = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: { planned: book(), guided: [], free: null },
    });
    expect(plain?.rows[0]?.sub).toBe(card.shelfDay(2, 81));
  });

  it("has a 读完这段 row that records the block, and a 摘几句 row once done today", () => {
    const card = strings.control.card;
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: { planned: book(), guided: [], free: null },
    });
    expect(view?.rows[0]).toEqual({
      group: "read",
      side: {
        label: card.accompany,
        action: {
          kind: "accompany",
          prompt: card.accompanyBookPrompt(book().title, "epp", book().chunk!),
          book: { slug: "epp", short: "Epp" },
        },
      },
      mark: "plan",
      text: "自己读 · Epp Ch1 §1.1–1.4 · pp.10–18",
      sub: card.shelfDay(2, 81),
      button: card.shelfDone,
      action: { kind: "shelfDone", slug: "epp" },
      hint: card.shelfDoneHint,
    });

    const doneChunk = { index: 2, title: "Ch1 §1.1–1.4", from: 10, to: 18 };
    const done = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: {
        planned: book({
          position: 2,
          doneToday: true,
          doneChunk,
          chunk: { index: 3, title: "Ch1 §1.5", from: 19, to: 27 },
        }),
        guided: [], free: null,
      },
    });
    expect(done?.rows[0]).toEqual({
      group: "read",
      side: null,
      mark: "done",
      text: "自己读 · Epp Ch1 §1.1–1.4 · pp.10–18",
      sub: card.shelfDoneSub({ from: 19, to: 27 }),
      button: card.extract,
      action: { kind: "extract", slug: "epp", pages: "pp.10–18" },
      hint: card.extractHint,
    });
  });

  it("a block read today that finished the book reads 「已记下，这本读完了」", () => {
    const card = strings.control.card;
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: {
        planned: book({
          position: 4,
          total: 4,
          chunk: null,
          doneToday: true,
          doneChunk: { index: 4, title: "Ch1", from: 28, to: 36 },
        }),
        guided: [], free: null,
      },
    });
    // The last block read today still shows: ✓ with the finished sub.
    expect(view?.rows[0]).toEqual({
      group: "read",
      side: null,
      mark: "done",
      text: "自己读 · Epp Ch1 · pp.28–36",
      sub: card.shelfFinished,
      button: card.extract,
      action: { kind: "extract", slug: "epp", pages: "pp.28–36" },
      hint: card.extractHint,
    });
    // The planned slot is a finished book (no row of its own): only the finished block.
    expect(view?.rows.map((row) => row.text)).toEqual(["自己读 · Epp Ch1 · pp.28–36"]);
  });

  it("a book resumed today shows the block without the 读完这段 button", () => {
    const card = strings.control.card;
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: { planned: book({ resumedToday: true }), guided: [], free: null },
    });
    expect(view?.rows[0]).toEqual({
      group: "read",
      mark: "plan",
      text: "自己读 · Epp Ch1 §1.1–1.4 · pp.10–18",
      sub: card.shelfResumed,
      button: null,
      action: null,
      hint: null,
    });
    expect(card.shelfResumed).toBe("今天恢复，明天接着读");
    // Not resumed (the default): the row keeps its 读完这段 button.
    const plain = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: { planned: book(), guided: [], free: null },
    });
    expect(plain?.rows[0]?.button).toBe(card.shelfDone);
    expect(plain?.rows[0]?.sub).toBe(card.shelfDay(2, 81));
  });

  it("a finished book produces no row, and a free book of its own still shows", () => {
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: {
        planned: book({ position: 81, chunk: null, doneToday: false, doneChunk: null }),
        guided: [], free: book({ slug: "free", short: "Free", slot: "free", position: 81, chunk: null }),
      },
    });
    expect(view?.rows.some((row) => row.text.startsWith("自己读 · "))).toBe(false);
    expect(view?.rows).toHaveLength(0);
  });

  it("no 计划外 hint line, whether or not a planned book exists", () => {
    const withPlanned = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: { planned: book(), guided: [], free: null },
    });
    expect(withPlanned?.rows.map((row) => row.text)).toEqual(["自己读 · Epp Ch1 §1.1–1.4 · pp.10–18"]);
    // A finished planned book produces no row of its own either.
    const finished = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: { planned: book({ position: 81, chunk: null }), guided: [], free: null },
    });
    expect(finished?.rows).toHaveLength(0);
    // A free book of its own still shows, with the 计划外 prefix.
    const onlyFree = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: { planned: null, guided: [], free: book({ slot: "free", slug: "free", short: "Free" }) },
    });
    expect(onlyFree?.rows.map((row) => row.text)).toEqual([
      "自己读 · Free Ch1 §1.1–1.4 · pp.10–18",
    ]);
    const none = controlCard({ today: TODAY, day: day({}), calendar: EMPTY_MONTH, shelf: null });
    expect(none?.rows).toHaveLength(0);
  });
});

describe("withPendingShelf", () => {
  const shelf: ShelfToday = { planned: book(), guided: [], free: null };
  const view = controlCard({ today: TODAY, day: day({}), calendar: EMPTY_MONTH, shelf });
  if (view === null) throw new Error("sample inside a cycle");

  it("turns the matching 书房 row into ✓ with 「已记下」 and a 撤销 button", () => {
    const card = strings.control.card;
    const shown = withPendingShelf(view, { slug: "epp", left: 7 });
    expect(shown.rows[0]).toEqual({
      group: "read",
      side: null,
      mark: "done",
      text: "自己读 · Epp Ch1 §1.1–1.4 · pp.10–18",
      sub: card.shelfPendingSub,
      button: card.undo(7),
      action: { kind: "undoShelf" },
      hint: null,
    });
    // The other rows stay as they were.
    expect(shown.rows).toHaveLength(view.rows.length);
  });

  it("leaves the view untouched with a null or unmatched pending", () => {
    expect(withPendingShelf(view, null)).toBe(view);
    expect(withPendingShelf(view, { slug: "other", left: 3 }).rows).toEqual(view.rows);
  });
});

describe("withExtractCount", () => {
  const view: ControlCardView = {
    headline: "C1",
    rows: [
      {
        mark: "done",
        text: "自己读 · Epp Ch1 §1.1–1.4 · pp.10–18",
        sub: strings.control.card.shelfDoneSub({ from: 19, to: 27 }),
        button: strings.control.card.extract,
        action: { kind: "extract", slug: "epp", pages: "pp.10–18" },
        hint: null,
      },
      {
        group: "review",
        mark: "plan",
        text: "背单词 30 个",
        button: null,
        action: { kind: "routineCheck", name: "背单词 30 个" },
        hint: null,
      },
    ],
  };

  it("appends 「· 摘了 N 句」 when the book gained a line, leaves a count of 0 alone", () => {
    const card = strings.control.card;
    const none = withExtractCount(view, {});
    expect(none.rows[0]?.sub).toBe(card.shelfDoneSub({ from: 19, to: 27 }));
    const zero = withExtractCount(view, { epp: 0 });
    expect(zero.rows[0]?.sub).toBe(card.shelfDoneSub({ from: 19, to: 27 }));
    const twice = withExtractCount(view, { epp: 2 });
    expect(twice.rows[0]?.sub).toBe(`${card.shelfDoneSub({ from: 19, to: 27 })} · ${card.extracted(2)}`);
    expect(twice.rows[0]?.text).toBe(view.rows[0]?.text);
  });

  it("never touches a non-extract row", () => {
    const shown = withExtractCount(view, { epp: 5 });
    expect(shown.rows[1]).toBe(view.rows[1]);
  });
});

describe("parsePageInput", () => {
  it("accepts 11, p.11 and p 11", () => {
    for (const text of ["11", "p.11", "p 11", "p11", "P.11", " 11 ", "00011"]) {
      expect(parsePageInput(text)).not.toBeNull();
    }
    expect(parsePageInput("p 11")).toBe(11);
  });

  it("rejects 0, 100000, 11a and an empty string", () => {
    for (const text of ["0", "100000", "11a", "", "   ", "11 12", "p.", "-1", "1.5"]) {
      expect(parsePageInput(text)).toBeNull();
    }
  });
});

describe("lesson refs (总控 v3)", () => {
  const CARD = TODAY;
  const TODAY_LESSON_DATE = "2026-11-15";

  it("a not-done main lesson carries one ref to that day and no missed flag", () => {
    const view = controlCard({
      today: TODAY_LESSON_DATE,
      day: day({
        date: TODAY_LESSON_DATE,
        names: { ctm: "CTM" },
        lessons: [{ course: "ctm", id: "D3", content: "Ch3", done: false }],
      }),
      calendar: EMPTY_MONTH,
    });
    const row = view?.rows.find((entry) => entry.group === "lesson");
    expect(row?.lessons).toEqual([
      { slug: "ctm", name: "CTM", id: "D3", content: "Ch3", date: TODAY_LESSON_DATE },
    ]);
    expect(row?.missed).toBeUndefined();
  });

  it("a done lesson carries no refs at all", () => {
    const view = controlCard({
      today: TODAY_LESSON_DATE,
      day: day({
        date: TODAY_LESSON_DATE,
        names: { ctm: "CTM" },
        lessons: [{ course: "ctm", id: "D3", content: "Ch3", done: true }],
      }),
      calendar: EMPTY_MONTH,
    });
    const row = view?.rows.find((entry) => entry.group === "lesson");
    expect(row?.mark).toBe("done");
    expect(row?.lessons).toBeUndefined();
  });

  it("a course's missed lessons become one 原排 row each, oldest first, each with its own date", () => {
    const view = controlCard({
      today: CARD,
      day: day({
        names: { ctm: "CTM" },
        overdue: [
          { course: "ctm", id: "D2", date: "2026-11-12", content: "Ch2" },
          { course: "ctm", id: "D1", date: "2026-11-10", content: "Ch1" },
        ],
      }),
      calendar: EMPTY_MONTH,
    });
    const rows = (view?.rows ?? []).filter((entry) => entry.missed === true);
    expect(rows.map((row) => row.lessons?.map((lesson) => lesson.id))).toEqual([["D1"], ["D2"]]);
    expect(rows.map((row) => row.lessons?.[0]?.date)).toEqual(["2026-11-10", "2026-11-12"]);
  });

  it("an aux lesson today produces no row at all (导读课改书房导读)", () => {
    const view = controlCard({
      today: TODAY_LESSON_DATE,
      day: day({
        date: TODAY_LESSON_DATE,
        roles: { ctm: "aux" },
        names: { ctm: "CTM" },
        lessons: [{ course: "ctm", id: "D1", content: "Ch1", done: false }],
      }),
      calendar: EMPTY_MONTH,
    });
    expect(view?.rows.some((entry) => entry.group === "lesson")).toBe(false);
    expect(view?.rows).toHaveLength(0);
  });

  it("周核实、讲后读 and 每日必做 rows carry no refs", () => {
    const calendar = month({
      [CARD]: {
        records: [],
        plans: [],
        readingDue: [{ slug: "ctm#讲后读-t-1", title: "课后读 · Ch3 · CTM", book: "t", index: 1 }],
        log: [],
        note: null,
      },
    });
    const view = controlCard({
      today: CARD,
      day: day({ type: "整合", subject: null, course: null }),
      calendar,
      routine: ROUTINE,
    });
    const verify = view?.rows.filter((entry) => entry.action?.kind === "verify") ?? [];
    const read = view?.rows.find((entry) => entry.action?.kind === "afterRead");
    const routine = view?.rows.find((entry) => entry.group === "review");
    expect(verify.length).toBeGreaterThan(0);
    expect(read).toBeDefined();
    expect(routine).toBeDefined();
    for (const row of verify) expect(row.lessons).toBeUndefined();
    expect(read?.lessons).toBeUndefined();
    expect(routine?.lessons).toBeUndefined();
  });
});

describe("陪读 prompt", () => {
  it("books the 「陪读」 section of the reading skill for a 导读 chunk", () => {
    expect(
      strings.control.card.accompanyBookPrompt("Effective C（第 2 版）", "effective-c", {
        title: "Ch1 起步",
        from: 1,
        to: 11,
      }),
    ).toBe(
      "/skill:reading 陪读《Effective C（第 2 版）》（书房 effective-c）Ch1 起步 pp.1–11，按 reading 技能「陪读」一节做。",
    );
  });

  it("books the 「陪读」 section for a 课后读 title", () => {
    expect(strings.control.card.accompanyAfterReadPrompt("§3.1–3.2", "discrete-math-epp")).toBe(
      "/skill:reading 陪读「§3.1–3.2」（课程 discrete-math-epp 的课后读），按 reading 技能「陪读」一节做。",
    );
  });
});

// ---- 代读行（proxyRows / ShelfToday.self）----

/** A 代读 book whose digest for `index` is (or is not yet) written today. */
function proxyBook(overrides: Partial<ShelfBook> = {}): ShelfBook {
  return book({
    slug: "systems",
    title: "Systems",
    short: "Systems",
    mode: "proxy",
    position: 3,
    chunk: { index: 3, title: "第 3 段", from: 35, to: 58 },
    ...overrides,
  });
}

describe("controlCard 代读行", () => {
  it("shows 写今天的要点 for a proxy book still to write, last in the 阅读 group", () => {
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: AFTER_READ_MONTH,
      shelf: { planned: null, guided: [], free: null, self: [proxyBook()] },
    });
    const reads = view?.rows.filter((row) => row.group === "read") ?? [];
    const last = reads.at(-1);
    expect(last?.text).toBe("Systems · 第 3 段要点");
    expect(last?.sub).toBe("代读 · pp.35–58");
    expect(last?.button).toBe("写今天的要点");
    expect(last?.action).toEqual({ kind: "digestWrite", slug: "systems", short: "Systems" });
    expect(last?.mark).toBe("plan");
  });

  it("shows 看要点 once written today, plan until seen and done after", () => {
    const card: ShelfToday = {
      planned: null,
      guided: [],
      free: null,
      self: [
        proxyBook({
          doneToday: true,
          doneChunk: { index: 3, title: "第 3 段", from: 35, to: 58 },
          digestSeenToday: false,
        }),
      ],
    };
    const unseen = controlCard({ today: TODAY, day: day({}), calendar: EMPTY_MONTH, shelf: card });
    const unseenRow = unseen?.rows.find((row) => row.action?.kind === "digestView");
    expect(unseenRow?.text).toBe("Systems · 第 3 段要点");
    expect(unseenRow?.sub).toBe("代读 · 学根已读 pp.35–58");
    expect(unseenRow?.button).toBe("看要点");
    expect(unseenRow?.mark).toBe("plan");
    expect(unseenRow?.action).toEqual({ kind: "digestView", slug: "systems", short: "Systems", index: 3 });

    const seen = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: { ...card, self: [proxyBook({ ...card.self![0]!, digestSeenToday: true })] },
    });
    expect(seen?.rows.find((row) => row.action?.kind === "digestView")?.mark).toBe("done");
  });

  it("never gives a proxy book a 读完这段 row even when it sits in a shelf slot", () => {
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: { planned: null, guided: [], free: proxyBook({ slot: "free" }), self: [proxyBook()] },
    });
    expect(view?.rows.some((row) => row.action?.kind === "shelfDone")).toBe(false);
  });

  it("shows no 代读 row when today has no self list", () => {
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: { planned: null, guided: [], free: null },
    });
    expect(view?.rows.some((row) => row.action?.kind === "digestWrite" || row.action?.kind === "digestView")).toBe(
      false,
    );
  });

  it("a 按星期读 (guided) proxy book gets 写今天的要点 and never 读完这段", () => {
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: {
        planned: null,
        guided: [proxyBook({ slug: "algs", title: "Algorithms", short: "算法", slot: "guided" })],
        free: null,
      },
    });
    expect(view?.rows.some((row) => row.action?.kind === "shelfDone")).toBe(false);
    const write = view?.rows.find((row) => row.action?.kind === "digestWrite");
    expect(write?.button).toBe("写今天的要点");
    expect(write?.action).toEqual({ kind: "digestWrite", slug: "algs", short: "算法" });
  });

  it("a 按星期读 (guided) self book still gets 读完这段", () => {
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: {
        planned: null,
        guided: [proxyBook({ slug: "algs", title: "Algorithms", short: "算法", slot: "guided", mode: "self" })],
        free: null,
      },
    });
    expect(view?.rows.some((row) => row.action?.kind === "shelfDone")).toBe(true);
    expect(view?.rows.some((row) => row.action?.kind === "digestWrite")).toBe(false);
  });

  it("a guided proxy book listed in both lists yields one 写今天的要点 row", () => {
    const guidedProxy = proxyBook({ slug: "algs", title: "Algorithms", short: "算法", slot: "guided" });
    const view = controlCard({
      today: TODAY,
      day: day({}),
      calendar: EMPTY_MONTH,
      shelf: { planned: null, guided: [guidedProxy], free: null, self: [guidedProxy] },
    });
    expect(view?.rows.filter((row) => row.action?.kind === "digestWrite")).toHaveLength(1);
  });
});

describe("owedItems", () => {
  it("只留未完成行的标题，最多 6 条", () => {
    const row = (mark: ControlCardView["rows"][number]["mark"], text: string) => ({
      mark,
      text,
      button: null,
      action: null,
      hint: null,
    });
    const card: ControlCardView = {
      headline: "C1",
      rows: [
        row("now", "离散 D5"),
        row("done", "已经做完"),
        row("faint", "休息"),
        row("plan", "读 §1"),
        row("plan", "读 §2"),
        row("plan", "读 §3"),
        row("plan", "读 §4"),
        row("plan", "读 §5"),
        row("plan", "读 §6"),
        row("plan", "读 §7"),
      ],
    };
    expect(owedItems(card)).toEqual(["离散 D5", "读 §1", "读 §2", "读 §3", "读 §4", "读 §5"]);
    expect(owedItems(null)).toEqual([]);
  });
});

describe("lessonRows 取 course.today 的今天这节（#492）", () => {
  const lesson = (id: string, date: string, overrides: Record<string, unknown> = {}) => ({
    id,
    date,
    plannedDate: date,
    kind: "new" as const,
    content: `${id} 的内容`,
    material: "书",
    doneWhen: "能复述",
    done: false,
    ...overrides,
  });

  it("今天这节的内容取 course.today（任意编号原样透传，不用周期日的旧内容）", () => {
    const card = controlCard({
      today: TODAY,
      day: day({ lessons: [{ course: "ctm", id: "第2讲", content: "旧内容" }] }),
      calendar: null,
      courseToday: {
        ctm: {
          slug: "ctm",
          title: "编程范式",
          hasSchedule: true,
          archived: false,
          todayLesson: lesson("第2讲", TODAY),
          nextLesson: lesson("第2讲", TODAY),
          defaultLesson: lesson("第2讲", TODAY),
          upcoming: null,
          plannedToday: [lesson("第2讲", TODAY)],
          overdue: [],
        },
      },
    });
    const row = card?.rows.find((item) => item.group === "lesson" && item.missed !== true);
    expect(row?.text).toBe("CTM 第2讲 · 第2讲 的内容");
    expect(row?.mark).toBe("now");
  });

  it("今天这节是别的课次时，这一行让给「原排 …」，不冒充今天这节", () => {
    const card = controlCard({
      today: TODAY,
      day: day({
        lessons: [{ course: "ctm", id: "D6", content: "今天排的" }],
        overdue: [{ course: "ctm", id: "D5", content: "之前没学", date: "2026-11-09" }],
      }),
      calendar: null,
      courseToday: {
        ctm: {
          slug: "ctm",
          title: "编程范式",
          hasSchedule: true,
          archived: false,
          todayLesson: lesson("D5", TODAY, { plannedDate: "2026-11-09" }),
          nextLesson: lesson("D5", TODAY, { plannedDate: "2026-11-09" }),
          defaultLesson: lesson("D5", TODAY, { plannedDate: "2026-11-09" }),
          upcoming: lesson("D6", TODAY),
          plannedToday: [],
          overdue: [lesson("D5", TODAY, { plannedDate: "2026-11-09" })],
        },
      },
    });
    const rows = card?.rows.filter((item) => item.group === "lesson") ?? [];
    expect(rows.some((row) => row.missed !== true)).toBe(false);
    expect(rows.map((row) => row.missed)).toEqual([true]);
    expect(rows[0]?.lessons?.map((item) => item.id)).toEqual(["D5"]);
  });

  it("D6 没学、今天排 D8：两行各自带上自己那一节的编号", () => {
    const D6 = lesson("D6", "2026-11-09");
    const D8 = lesson("D8", TODAY);
    const card = controlCard({
      today: TODAY,
      day: day({
        lessons: [{ course: "ctm", id: "D8", content: "今天这节" }],
        overdue: [{ course: "ctm", id: "D6", content: "之前没学", date: "2026-11-09" }],
      }),
      calendar: null,
      courseToday: {
        ctm: {
          slug: "ctm",
          title: "编程范式",
          hasSchedule: true,
          archived: false,
          todayLesson: D8,
          nextLesson: D6,
          defaultLesson: D8,
          upcoming: null,
          plannedToday: [D8],
          overdue: [D6],
        },
      },
    });
    const rows = card?.rows.filter((item) => item.group === "lesson") ?? [];
    expect(rows.find((row) => row.missed !== true)?.action).toEqual({
      kind: "study",
      slug: "ctm",
      lesson: "D8",
    });
    expect(rows.find((row) => row.missed === true)?.action).toEqual({
      kind: "study",
      slug: "ctm",
      lesson: "D6",
    });
  });

  it("停用的课不出今日卡的上课行", () => {
    const card = controlCard({
      today: TODAY,
      day: day({ lessons: [{ course: "ctm", id: "D5", content: "内容" }] }),
      calendar: null,
      courseToday: {
        ctm: {
          slug: "ctm",
          title: "编程范式",
          hasSchedule: true,
          archived: true,
          todayLesson: null,
          nextLesson: null,
          defaultLesson: null,
          upcoming: null,
          plannedToday: [],
          overdue: [],
        },
      },
    });
    expect(card?.rows.some((row) => row.group === "lesson")).toBe(false);
  });
});

describe("周核实关着", () => {
  it("今日卡：没做完的不出，已做完的照旧显示", () => {
    const none = controlCard({
      today: TODAY,
      day: day({ type: "整合", subject: null, course: null }),
      calendar: EMPTY_MONTH,
      courses: [courseSummary("discrete-math-epp", false), courseSummary("ctm", false)],
      weekly: false,
    });
    expect(none?.rows.filter((row) => row.group === "lesson")).toEqual([]);
    const oneDone = controlCard({
      today: TODAY,
      day: day({ type: "整合", subject: null, course: null }),
      calendar: EMPTY_MONTH,
      courses: [courseSummary("discrete-math-epp", true), courseSummary("ctm", false)],
      weekly: false,
    });
    expect(oneDone?.rows.filter((row) => row.group === "lesson")).toEqual([
      expect.objectContaining({
        text: "离散 · 周核实",
        mark: "done",
        button: strings.control.card.verifyBackSession,
      }),
    ]);
  });
});
