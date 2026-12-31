// useControlPlanbook 的测试：组装处本身（不是 ControlPanel，也不是 useControlPlan）。
// 假 client 按 kind 回答，断面板拿到的是「翻页后的数据」、今日卡随今天 / 点选的日期、
// 周视图的 week 跟着 ‹ › 翻页（v0.12.0 曾把 month 写死成 null、week 用面板自己的本周）。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type {
  CycleDay,
  CycleDayType,
  CycleMonth,
  CycleOverview,
  CycleSlot,
  ShelfBook,
  StudiedSpan,
  SubjectsOverview,
} from "@shared/data-protocol.js";
import type { Paper } from "@shared/shelf-reading.js";
import { setTodayOverride } from "../today.js";
import type { ControlPlanbookInput } from "./use-control-planbook.js";
import { useControlPlanbook, type ControlPlanbook } from "./use-control-planbook.js";
import { digestTodayPrompt } from "./control-prompts.js";
import { strings } from "../strings.js";
import { boardStrings } from "./strings.js";
import type { BoardResource } from "./use-resource.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const TODAY = "2026-11-11";
/** The cycle week C1 W1 is 11-06 – 11-12; the plain Monday week of 11-11 is 11-09 – 11-15. */
const NEXT_WEEK_START = "2026-11-16";

function slot(type: CycleDayType, week = 1): CycleSlot {
  return { cycle: "C1", week, type, subject: null, course: null, aux: null, auxCourse: null, auxBook: null };
}

const CYCLE_NOV: CycleMonth = {
  month: "2026-11",
  days: {
    "2026-11-06": slot("整合"),
    "2026-11-07": slot("低强度"),
    "2026-11-08": slot("休息"),
    "2026-11-09": slot("深度"),
    "2026-11-10": slot("深度"),
    "2026-11-11": slot("深度"),
    "2026-11-12": slot("深度"),
  },
  lessons: {},
  names: {},
  subjects: {},
  roles: {},
  cycles: [{ cycle: "C1", start: "2026-11-06", end: "2026-12-24" }],
  recovery: [],
};

function emptyCycle(month: string): CycleMonth {
  return { month, days: {}, lessons: {}, names: {}, subjects: {}, roles: {}, cycles: [], recovery: [] };
}

/** A cycle day (so the 今日卡 has rows). */
function day(date = TODAY): CycleDay {
  return {
    date,
    weekday: "周三",
    cycle: "C1",
    week: 1,
    type: "深度",
    subject: "discrete-math",
    course: "discrete-math",
    aux: null,
    auxCourse: null,
    auxBook: null,
    names: { "discrete-math": "离散" },
    subjects: {},
    roles: { "discrete-math": "main" },
    lessons: [{ course: "discrete-math", id: "D3", content: "Ch2 有效论证" }],
    overdue: [],
  };
}

const OVERVIEW: CycleOverview = { date: TODAY, route: null, cycle: null, courses: [] };
const SUBJECTS: SubjectsOverview = { date: TODAY, cycle: null, subjects: [] };

function mockClient(studied: StudiedSpan[] = [], cycleMonth: CycleMonth = CYCLE_NOV): void {
  clientMock.data.mockImplementation((request: { kind: string; month?: string; date?: string }) => {
    const ok = (data: unknown) => Promise.resolve({ ok: true, data });
    switch (request.kind) {
      case "cycle.month":
        return ok(request.month === "2026-11" ? cycleMonth : emptyCycle(request.month ?? ""));
      case "calendar.month":
        return ok({ month: request.month, days: {} });
      case "cycle.day":
        return ok(day(request.date ?? TODAY));
      case "shelf.today":
        return ok({ planned: null, guided: [], free: null });
      case "shelf.list":
        return ok([]);
      case "cycle.overview":
        return ok(OVERVIEW);
      case "subjects.list":
        return ok(SUBJECTS);
      case "cards.stats":
        return ok({ total: 0, unsynced: 0, broken: 0, decks: [], pendingExtracts: 0 });
      case "courses.list":
        return ok([]);
      case "anki.status":
        return ok({ running: false });
      case "sessions.studied":
        return ok(studied);
      case "course.stop":
      case "course.resume":
        return ok(null);
      default:
        return Promise.resolve({ ok: false, code: "script-failed", error: `unexpected ${request.kind}` });
    }
  });
}

function resource<T>(value: T): BoardResource<T> {
  return { state: { status: "ready", value }, reload: vi.fn(), mutate: vi.fn() };
}

/** The minimal input App builds for the assembly hook; resources are ready fakes. */
function input(overrides: Partial<ControlPlanbookInput> = {}): ControlPlanbookInput {
  const today = resource(day());
  return {
    cycle: {
      today,
      tomorrow: resource(day("2026-11-12")),
      month: resource(CYCLE_NOV),
      overview: resource(OVERVIEW),
      reload: vi.fn(),
    },
    reading: {
      items: resource([]),
      queue: resource([]),
      stats: resource({
        reading: { queued: 0, active: 0, paused: 0, done: 0 },
        dueToday: 0,
        overdue: 0,
        reviewsLast7: 0,
        cardsPending: 0,
      }),
      sources: resource([]),
      shelf: {
        today: resource({ planned: null, guided: [], free: null }),
        list: resource([]),
        week: resource({ from: "2026-11-30", to: "2026-12-06", cap: 30, days: [] }),
        drafts: { state: { status: "loading" }, reload: vi.fn(), mutate: vi.fn() },
        done: vi.fn(),
        acceptDraft: vi.fn(),
        dropDraft: vi.fn(),
        extract: vi.fn(),
        setMode: vi.fn(),
        setCards: vi.fn(),
        digestShow: vi.fn(),
        digestSeen: vi.fn(),
        reload: vi.fn(),
      },
      papers: {
        list: resource({ inbox: [], done: [] }),
        setPriority: vi.fn(),
        setCards: vi.fn(),
        drop: vi.fn(),
        show: vi.fn(),
        focusN: null,
        focus: vi.fn(),
        reload: vi.fn(),
      },
      add: vi.fn(),
      review: vi.fn(),
      reload: vi.fn(),
    } as unknown as ControlPlanbookInput["reading"],
    routine: {
      state: { date: TODAY, due: [], done: [], items: [], week: [] },
      error: null,
      edit: vi.fn(),
    },
    controller: {
      streaming: false,
      disabled: false,
      messages: [],
      systemNotes: [],
      send: vi.fn(),
    } as unknown as ControlPlanbookInput["controller"],
    control: { isControl: true, openControl: vi.fn(), askBrief: vi.fn(), sendInControl: vi.fn() },
    fold: { messages: [], systemNotes: [], older: null, open: false, toggle: vi.fn() },
    courses: resource([]),
    calendar: {
      month: "2026-11",
      setMonth: vi.fn(),
      resource: resource({ month: "2026-11", days: {} }),
      selected: TODAY,
      select: vi.fn(),
      writeNote: vi.fn(),
    },
    cards: {
      stats: resource({ total: 0, unsynced: 0, broken: 0, decks: [], pendingExtracts: 0 }),
      add: vi.fn(),
      reload: vi.fn(),
    },
    subjects: resource(SUBJECTS),
    studyCourse: vi.fn(),
    startSession: vi.fn(),
    openTool: vi.fn(),
    setActiveCourse: vi.fn(),
    bookSession: { openWith: vi.fn() },
    showStudied: true,
    // The 领域 row reads the subject list; a fake keeps this assembly test free of requests.
    domainSession: { current: null, subjects: null, open: vi.fn(), send: vi.fn() },
    ...overrides,
  };
}

/** Flush the loader's promise chain (cycle.month, then the rest in parallel). */
async function settle(): Promise<void> {
  await act(async () => {
    for (let index = 0; index < 12; index += 1) await Promise.resolve();
  });
}

function render(props: ControlPlanbookInput = input()): { current(): ControlPlanbook } {
  const { result } = renderHook<ControlPlanbook, void>(() => useControlPlanbook(props));
  return { current: () => result.current };
}

describe("useControlPlanbook 组装", () => {
  beforeEach(() => {
    setTodayOverride(TODAY);
    mockClient();
  });
  afterEach(() => {
    setTodayOverride(null);
    clientMock.data.mockReset();
  });

  it("初始：面板是周视图、右块有本周、今日卡跟着显示", async () => {
    const hook = render();
    await settle();
    expect(hook.current().panelProps.view).toBe("week");
    expect(hook.current().card).not.toBeNull();
    expect(hook.current().panelShowCard).toBe(true);
    expect(hook.current().panelProps.week).not.toBeNull();
    expect(hook.current().panelProps.week?.start).toBe("2026-11-06");
    expect(hook.current().panelProps.month).toBeNull();
    expect(hook.current().panelProps.dayNote).toBe(strings.planbook.otherDayNote);
  });

  it("没有周期时今天块按当天有没有事项写提示", async () => {
    const base = input();
    const noCycleDay: CycleDay = {
      ...day(),
      cycle: null,
      week: null,
      type: null,
      subject: null,
      course: null,
      lessons: [],
      overdue: [],
    };
    const hook = render({ ...base, cycle: { ...base.cycle, today: resource(noCycleDay) } });
    await settle();
    expect(hook.current().panelProps.dayNote).toBe(boardStrings.planbook.todayEmptyNote);
    expect(hook.current().props.dayNote).toBe(strings.planbook.otherDayNote);

    act(() => hook.current().panelProps.onOpenDay("2026-11-09"));
    await settle();
    expect(hook.current().panelProps.dayNote).toBe(strings.planbook.otherDayNote);
    act(() => hook.current().panelProps.onBackToToday());
    await settle();

    clientMock.data.mockReset();
    mockClient([], {
      ...CYCLE_NOV,
      lessons: { [TODAY]: [{ course: "discrete-math", id: "D3", content: "Ch2 有效论证" }] },
    });
    const withItems = render({ ...base, cycle: { ...base.cycle, today: resource(noCycleDay) } });
    await settle();
    expect(withItems.current().panelProps.dayNote).toBe(boardStrings.planbook.todayItemsNote);
  });

  it("panelProps 带上每日必做的状态与写入口", async () => {
    const edit = vi.fn();
    const routine = {
      date: TODAY,
      due: ["锻炼 20 分钟"],
      done: [],
      items: [{ name: "锻炼 20 分钟", days: [1] }],
      week: [],
    };
    const hook = render(input({ routine: { state: routine, error: null, edit } }));
    await settle();
    expect(hook.current().panelProps.routine).toEqual(routine);
    hook.current().panelProps.onRoutineEdit?.("check", "锻炼 20 分钟");
    expect(edit).toHaveBeenCalledWith("check", "锻炼 20 分钟");
  });

  it('panelProps.onView("month") 后右块拿到当月每天，今日卡仍在', async () => {
    const hook = render();
    await settle();
    act(() => hook.current().panelProps.onView("month"));
    await settle();
    expect(hook.current().panelProps.view).toBe("month");
    const month = hook.current().panelProps.month;
    expect(month).not.toBeNull();
    // 2026-11 has 30 days.
    expect(month).toHaveLength(30);
    expect(month?.[0]?.date).toBe("2026-11-01");
    expect(hook.current().panelShowCard).toBe(true);
  });

  it("周视图 onNext() 后右块的 week 是下一周（不是面板自己的本周）", async () => {
    const hook = render();
    await settle();
    expect(hook.current().panelProps.week?.start).toBe("2026-11-06");
    act(() => hook.current().panelProps.onNext());
    await settle();
    expect(hook.current().panelProps.week?.start).toBe(NEXT_WEEK_START);
    expect(hook.current().panelProps.week?.start).not.toBe("2026-11-06");
  });

  it("onOpenDay 到本周另一天：今天块换成那天、今日卡收起，回到今天后恢复", async () => {
    const hook = render();
    await settle();
    act(() => hook.current().panelProps.onOpenDay("2026-11-09"));
    await settle();
    expect(hook.current().panelProps.shownToday).toBe(false);
    expect(hook.current().panelShowCard).toBe(false);
    expect(hook.current().panelProps.day?.date).toBe("2026-11-09");

    act(() => hook.current().panelProps.onBackToToday());
    await settle();
    expect(hook.current().panelProps.shownToday).toBe(true);
    expect(hook.current().panelShowCard).toBe(true);
    expect(hook.current().panelProps.day?.date).toBe(TODAY);
  });

  it("今天开过周核实（sessions.studied）→ 今日卡核实行读作进行中", async () => {
    clientMock.data.mockReset();
    mockClient([{ slug: "discrete-math", action: "verify", pin: null, from: 1, to: 2 }]);
    const base = input();
    const verifyDay: CycleDay = { ...day(), type: "整合", subject: null, course: null, lessons: [] };
    const hook = render({ ...base, cycle: { ...base.cycle, today: resource(verifyDay) } });
    await settle();
    const rows = hook.current().card?.view.rows ?? [];
    expect(rows.find((row) => row.action?.kind === "verify")?.mark).toBe("now");
  });

  it("panelProps.courseStop 读课程表里停用的课（logic-ui-1116 B）", async () => {
    const courses = resource([
      {
        slug: "ctm",
        title: "CTM",
        weekLabel: null,
        week: { done: 0, total: 0, tasks: [] },
        overall: { done: 0, total: 0 },
        lastRecord: null,
        nextSession: null,
        styleHint: null,
        archived: true,
        archivedOn: "2026-11-15",
      },
      {
        slug: "ep",
        title: "EP",
        weekLabel: null,
        week: { done: 0, total: 0, tasks: [] },
        overall: { done: 0, total: 0 },
        lastRecord: null,
        nextSession: null,
        styleHint: null,
        archived: false,
        archivedOn: null,
      },
    ]);
    const hook = render(input({ courses }));
    await settle();
    expect(hook.current().panelProps.courseStop?.stopped).toEqual([{ slug: "ctm", name: "CTM", on: "11-15" }]);
  });

  it("course.stop 成功后重读周表格，不刷新也能少掉那门课（返修 #28-2）", async () => {
    const courses = resource([
      {
        slug: "ctm",
        title: "CTM",
        weekLabel: null,
        week: { done: 0, total: 0, tasks: [] },
        overall: { done: 0, total: 0 },
        lastRecord: null,
        nextSession: null,
        styleHint: null,
        archived: false,
        archivedOn: null,
      },
    ]);
    const hook = render(input({ courses }));
    await settle();
    // The week table's data is the cycle overview request made by usePlanbook.
    const weekReads = () =>
      clientMock.data.mock.calls.filter(([request]) => (request as { kind: string }).kind === "cycle.overview").length;
    const before = weekReads();
    act(() => hook.current().panelProps.courseStop?.onStop("ctm"));
    await settle();
    expect(weekReads()).toBe(before + 1);
  });

  it('panelProps.onOpenShelf() 调 openTool("reading")（批 6b-2）', async () => {
    const openTool = vi.fn();
    const hook = render(input({ openTool }));
    await settle();
    act(() => hook.current().panelProps.onOpenShelf());
    expect(openTool).toHaveBeenCalledWith("reading");
    expect(openTool).toHaveBeenCalledTimes(1);
  });

  it('panelProps.onOpenShelf("ctm") 直接开阅读，不再预选书（12-06 删整本进度表）', async () => {
    const openTool = vi.fn();
    const hook = render(input({ openTool }));
    await settle();
    act(() => hook.current().panelProps.onOpenShelf("ctm"));
    expect(openTool).toHaveBeenCalledWith("reading");
    expect(openTool).toHaveBeenCalledTimes(1);
  });

  it("papers 就绪时 panel props 带上待读 / 读完两组", async () => {
    const paper: Paper = {
      slug: "attention",
      title: "Attention Is All You Need",
      authors: "Vaswani et al.",
      year: "2017",
      url: "https://arxiv.org/abs/1706.03762",
      file: "raw/papers/attention.pdf",
      pages: 15,
      priority: "high",
      cards: "on",
      mode: "",
      added: "2026-12-03",
      read: "",
    };
    const reading = {
      ...input().reading,
      papers: {
        ...input().reading.papers,
        list: resource({ inbox: [paper], done: [] }),
      },
    };
    const hook = render(input({ reading }));
    await settle();
    expect(hook.current().panelProps.papers?.inbox[0]?.slug).toBe("attention");
    expect(hook.current().panelProps.papers?.done).toEqual([]);
  });

  it("onSetCards 把做卡开关直接写给书页", async () => {
    const setCards = vi.fn(async (slug: string, cards: "on" | "off") => {
      await clientMock.data({ kind: "shelf.cards", slug, cards });
      return true;
    });
    const reading = {
      ...input().reading,
      shelf: { ...input().reading.shelf, setCards },
    };
    const hook = render(input({ reading }));
    await settle();
    act(() => hook.current().panelProps.onSetCards?.("models-mark-manson", "on"));
    await settle();
    expect(setCards).toHaveBeenCalledWith("models-mark-manson", "on");
    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "shelf.cards",
      slug: "models-mark-manson",
      cards: "on",
    });
  });

  it("onViewDigest 先读要点、打开阅读框，再记「要点已看」（U4a）", async () => {
    const digestShow = vi.fn(() => Promise.resolve({ heading: "第 2 段", text: "## 一句话\n要点。" }));
    const digestSeen = vi.fn(() => Promise.resolve(true));
    const reading = {
      ...input().reading,
      shelf: { ...input().reading.shelf, digestShow, digestSeen },
    };
    const hook = render(input({ reading }));
    await settle();
    act(() => hook.current().panelProps.onViewDigest?.("systems", "Systems", 2));
    await settle();
    expect(digestShow).toHaveBeenCalledWith("systems", 2);
    expect(digestSeen).toHaveBeenCalledWith("systems", 2);
  });

  it("onViewPaper 走 papers.show 读回要点（不拼 wiki 相对路径）", async () => {
    const paper: Paper = {
      slug: "2026-11-30-why-fp",
      title: "Why FP",
      authors: "Hughes",
      year: "1989",
      url: "",
      file: "raw/papers/why-fp.pdf",
      pages: 20,
      priority: "medium",
      cards: "off",
      mode: "self",
      added: "2026-11-30",
      read: "2026-12-01",
    };
    const show = vi.fn(() => Promise.resolve({ ...paper, digest: "函数式更易推理。" }));
    const reading = {
      ...input().reading,
      papers: { ...input().reading.papers, show },
    };
    const hook = render(input({ reading }));
    await settle();
    act(() => hook.current().panelProps.onViewPaper?.("2026-11-30-why-fp", "Why FP"));
    await settle();
    expect(show).toHaveBeenCalledWith("2026-11-30-why-fp");
    expect(hook.current().feed?.reader?.title).toBe("Why FP");
    expect(hook.current().feed?.reader?.external).toBeNull();
  });
});

describe("useControlPlanbook — 陪读与写要点进书的会话", () => {
  const SHELF_BOOK: ShelfBook = {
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
  };

  beforeEach(() => {
    setTodayOverride(TODAY);
    mockClient();
  });
  afterEach(() => {
    setTodayOverride(null);
    clientMock.data.mockReset();
  });

  function shelfWith(book: typeof SHELF_BOOK): ControlPlanbookInput["reading"] {
    return {
      ...input().reading,
      shelf: {
        ...input().reading.shelf,
        today: resource({ planned: book, guided: [], free: null }),
      },
    };
  }

  it("陪读带着这本书打开书的会话", async () => {
    const openWith = vi.fn();
    const hook = render(input({ reading: shelfWith(SHELF_BOOK), bookSession: { openWith } }));
    await settle();
    const row = hook.current().card?.view.rows.find((entry) => entry.side?.action.kind === "accompany");
    if (!row?.side) throw new Error("expected an accompany row");
    act(() => hook.current().card?.onAction({ ...row, action: row.side!.action }));
    expect(openWith).toHaveBeenCalledTimes(1);
    const [slug, short, message] = openWith.mock.calls[0] ?? [];
    expect(slug).toBe("epp");
    expect(short).toBe("Epp");
    expect(message).toContain("陪读");
    expect(message).toContain("⟦xuegen:accompany⟧");
  });

  it("写要点先在书的会话打开，再发写要点的提示", async () => {
    const openWith = vi.fn();
    const proxy: ShelfBook = { ...SHELF_BOOK, mode: "proxy" };
    const reading = {
      ...input().reading,
      shelf: {
        ...input().reading.shelf,
        today: resource({ planned: null, guided: [], free: null, self: [proxy] }),
      },
    };
    const hook = render(input({ reading, bookSession: { openWith } }));
    await settle();
    const row = hook.current().card?.view.rows.find((entry) => entry.action?.kind === "digestWrite");
    if (!row?.action) throw new Error("expected a digestWrite row");
    act(() => hook.current().card?.onAction(row));
    expect(openWith).toHaveBeenCalledWith("epp", "Epp", digestTodayPrompt({ slug: "epp", short: "Epp" }));
  });

  it("没有书的课后读陪读仍走自由会话", async () => {
    clientMock.data.mockImplementation((request: { kind: string; month?: string }) => {
      if (request.kind === "calendar.month") {
        return Promise.resolve({
          ok: true,
          data: {
            month: request.month,
            days: {
              [TODAY]: {
                records: [],
                plans: [],
                readingDue: [{ slug: "ctm#讲后读-t-1", title: "课后读 · §1.1 · CTM", book: "t", index: 1 }],
                log: [],
                note: null,
              },
            },
          },
        });
      }
      const ok = (data: unknown) => Promise.resolve({ ok: true, data });
      switch (request.kind) {
        case "cycle.month":
          return ok(request.month === "2026-11" ? CYCLE_NOV : emptyCycle(request.month ?? ""));
        case "cycle.day":
          return ok(day());
        case "shelf.today":
          return ok({ planned: null, guided: [], free: null });
        case "shelf.list":
          return ok([]);
        case "plan.drafts":
          return ok([]);
        case "cycle.overview":
          return ok(OVERVIEW);
        case "subjects.list":
          return ok(SUBJECTS);
        case "cards.stats":
          return ok({ total: 0, unsynced: 0, broken: 0, decks: [], pendingExtracts: 0 });
        case "courses.list":
          return ok([]);
        case "anki.status":
          return ok({ running: false });
        case "sessions.studied":
          return ok([]);
        case "terms.list":
          return ok([]);
        default:
          return ok(null);
      }
    });
    const openWith = vi.fn();
    const openSession = vi.fn(() => Promise.resolve("/sessions/free.jsonl"));
    const sendCommand = vi.fn();
    const controller = {
      streaming: false,
      messages: [],
      systemNotes: [],
      send: vi.fn(),
      guardSwitch: vi.fn((run: () => void) => run()),
      openSession,
      sendCommand,
    } as unknown as ControlPlanbookInput["controller"];
    const setActiveCourse = vi.fn();
    const hook = render(input({ controller, setActiveCourse, bookSession: { openWith } }));
    await settle();
    const row = hook.current().card?.view.rows.find((entry) => entry.side?.action.kind === "accompany");
    if (!row?.side) throw new Error("expected an accompany row");
    act(() => hook.current().card?.onAction({ ...row, action: row.side!.action }));
    await settle();
    expect(openWith).not.toHaveBeenCalled();
    expect(openSession).toHaveBeenCalledWith(null, { kind: "free" });
    expect(sendCommand).toHaveBeenCalledTimes(1);
    expect(sendCommand.mock.calls[0]?.[0]).toContain("⟦xuegen:accompany⟧");
  });
});

describe("useControlPlanbook — 学习设定 weekly", () => {
  beforeEach(() => {
    setTodayOverride(TODAY);
    mockClient();
  });
  afterEach(() => {
    setTodayOverride(null);
    clientMock.data.mockReset();
  });

  it("learning.weekly=false 传到 planbook 的周模型", async () => {
    const hook = render(input({ learning: { weekly: false } }));
    await settle();
    expect(hook.current().panelProps.week?.weekly).toBe(false);
  });
});

describe("useControlPlanbook — disabled", () => {
  beforeEach(() => {
    setTodayOverride(TODAY);
    mockClient();
  });
  afterEach(() => {
    setTodayOverride(null);
    clientMock.data.mockReset();
  });

  it("controller.disabled 时今日卡和面板都 busy", async () => {
    const controller = {
      streaming: false,
      disabled: true,
      messages: [],
      systemNotes: [],
      send: vi.fn(),
    } as unknown as ControlPlanbookInput["controller"];
    const hook = render(input({ controller }));
    await settle();
    expect(hook.current().card?.busy).toBe(true);
    expect(hook.current().panelProps.busy).toBe(true);
  });
});
